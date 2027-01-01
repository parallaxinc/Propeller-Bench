// Extra P2 Knowledge Base documents for the assistant panel, for things the P2 Knowledge Base doesn't explain.
// Searched and read along with it (kb_search / kb_read). Written from the P2 Verilog (cog_csc.sv, cog_csc_mod.sv,
// cog_xfr_hdmi.sv) and Chip Gracey's VGA / HDTV / NTSC-PAL drivers.
window.P2KB_EXTRA = {
'guides/propeller-bench.md': `# Propeller Bench, the app this assistant lives in: everything a P2 program's person can use

Category: This app. Aliases: app, toolbar, buttons, windows, what can I do, Virtual P2, board, Chips, PSRAM, flash,
SD card, microSD, boot, Boot from, Terminal, TAQOZ, monitor, Load RAM, Load Flash, real board, Prop Plug, serial
port, Board memory, Decode, Monitor, Listen, Memory window, Clock, Step, breakpoint, profile, hover, tabs,
objects, Save All, Styles, Pipes, Load binary, scope block, breadboard block.

One HTML file: an editor, the compilers (PNut-TS for a .spin2 file = a P2 program; OpenSpin for a .spin file = a
P1 program, which gets its own assistant and guide), loaders for real boards, and clock-exact simulators. Know what
is here so you can SEND THE PERSON TO THE RIGHT WINDOW and WRITE PROGRAMS THAT USE WHAT THE BOARD HAS. Each part
below has its own page where one is named.

## The top toolbar (the editor and the real board)

WHERE THINGS ARE (v238): the bar shows, left to right: the title with the version and, under it at the right, the chip
the app is set for (P2 or P1, by the TOP file) as a badge - orange P2, blue P1; File, Edit, View; Compile and, for a P2 program, the debug( ) box (DEBUG mode: the program's debug() statements compiled in; it read DEBUG until v263); a green frame VIRTUAL (Run and Step - Step starts the chip stopped at its first line, what F7 does with nothing running; pressing either replaces both with one Stop; and its own
Board menu); a blue frame REAL (the serial port as a button - click it to choose the port -, Load RAM, its own Board
menu, and Stop - always there, ready whenever a serial port is chosen, dimmed with none); and at the right end AI Access, Knowledge Base, Comment and Getting Started (the "?": the app's own guide for a person, twelve topics read step by step; "Show me" beside a step rings the control it speaks of, and for a row of a menu opens the menu; on a first visit it opens docked, a narrow column beside the code (floating, on a page under 1000 px wide), and after that as the person left it; docked it keeps the top of its column and, while another docked window shares the column, is short - the step being read with its Show me, Back and Next going step by step - until a click on its title bar opens it whole; F9, F5 and the other F keys work while it is read). WHILE A PROGRAM RUNS ON THE VIRTUAL CHIP THE VIRTUAL SIDE STAYS THAT CHIP'S - its button, its Tools list and its panel - even when a file for the other chip becomes the top file; Compile and the REAL side follow the top file, and the Virtual side turns when the run stops. THE WORDS VIRTUAL AND REAL ARE SWITCHES:
a click on VIRTUAL shows or hides the virtual chip's side (its panel under the editor, the Tools bar - headed VIRTUAL P2 -,
its windows) WITHOUT stopping the chip; a click on REAL shows or hides the Terminal. THERE IS NO ASSISTANT PANE
(until v237 there was): the AI is the person's own AI app - you -, let in by AI Access. The rest is in
the Ins key: Insert / Overstrike - in Overstrike what is typed takes the place of the characters under the caret (to the line's end; past it, it is added) and Backspace steps back and leaves a blank, so nothing on the line moves: for a label typed into a drawing or a table. The status bar says Insert or Overstrike; a click on the word changes it too. The caret is a block in Overstrike.
A DRAG WITH THE RIGHT MOUSE BUTTON PANS THE EDITOR both ways (v255; a right-click that does not move is a right-click as before).
menus: File (New .spin2 (P2), New .spin (P1), Open, Starter programs, Add files..., Choose folder..., Save, Save As, Save .bin... (v264: the compiled binary; the panel has the same button), Save All, Reset Propeller Bench...), Edit (Undo, Redo, Cut, Copy, Paste, Select all, Find / Replace…, Diagram…, Add-ons…; with nothing selected the two read "Cut this line" and "Copy this line"), View (EVERY SWITCH IN IT IS A NAME WITH A TICK WHEN IT IS ON - Tools, Pipes, App map, Minimap, Live schematic, Live currents, Plain text; the names never change: Tools - shows or hides the tools list -, A- / A+ text size, Pipes, App map (a map of the program's objects and methods at the left of the code - see THE APP MAP), Minimap (the whole file small at the editor's right edge, as in VS Code - press on it to go there, drag to scroll), Live schematic (a running program's schematic shown as the run has it - see THE LIVE SCHEMATIC), Live currents (each part's current written beside it in the live schematic), Plain
text, Styles…, App theme - the colours of the WHOLE APP: Dark (the built-in), Dark high contrast (its dim text brighter), Light
(dark words on a pale page), Light high contrast; each is a scheme of real colours, nothing is filtered, and every picture - the editor, the instruments' screens, an
HDMI / VGA monitor - keeps exactly its own colours -
and Editor theme - the editor's text only: Classic, High contrast, Keycap, Neon, Glass, Minimal, Phosphor, Maui. Both
choices are kept), and TWO Board menus (v238), one in each frame - VIRTUAL's Board: Chips..., Boot from..., Run binary file..., Load binary file...; REAL's Board: Load Flash - a board-level act -,
Load binary file... (the same thing as in the other menu: one file in place of the editor's program, for both chips), Board memory..., Terminal - which shows the Terminal in the bottom panel (it opens no window, so its name has no dots). When you send someone to one of those, name its frame and its menu.
- AI Access (v238), at the right of the bar: a panel with two ticks - "This page" (an AI program on this computer may work here through the Bench's helper: the editor, the virtual chip and its windows) and "The real board" (an AI may load programs into the real P2's RAM, never its flash, run them with DEBUG and read what they print; with a P1 program: the real P1's RAM, never its EEPROM, run and debug them, read its pins). Both are off until the person ticks them, and are kept. A third tick (v267-pre5), "The AI may see this tab", lets an AI have the page's real picture when it asks: the browser asks the person which tab, and it lasts for the visit only. The button is a brain: grey when off, dull rose while an AI is waited for, pink when one is connected. WHAT AN AI CHANGES IN A FILE (propose_edits, bench_edit) goes into the editor at once, its lines marked amber, and a bar above the code gives the person Keep and Undo, a button for each changed place that goes to its lines and - while the virtual chip is still running the program as it was before the change - Run it, which runs the changed program. What an AI draws (show_display) opens as a window of its own.
- AN AI'S CHANGE IN THE EDITOR (v260): the amber bar above the program says "Changed by the AI:" and the AI's note, has a button for each changed
  place that fits, Keep and Undo. THE NOTE IS A BUTTON: a click on it, or on "+N more", opens a panel under the bar with every change's whole note
  and a button for every changed place, file by file (Esc or a click elsewhere shuts it). The changed lines have amber marks at their numbers.
- The port button in the REAL frame (v238): it reads "no port" until a serial port is chosen, then the adapter's short name (Prop Plug, CP210x ...; its hover carries the rest, as "Prop Plug (FTDI) 0403:6015"; a browser never tells a COM number). A click opens the browser's list of ports - the same as Port... in the Terminal. Its edge is green while the port is open.
- File > Starter programs (v243): opens the two starters, blink.spin2 and blink.spin, beside whatever is open, blink.spin2 in front; the top file stays the top file, and the line at the foot of the page says so ("... is still the TOP file: to build a starter, double-click its tab."). Only when the one file open is an empty Untitled does blink.spin2 take its place as the top file - as it is on a page that opens with nothing kept, and after Getting Started's own "Put them in the editor".
- File > Reset Propeller Bench... (v238): for a Bench that has got into a state where nothing works. It asks which: the SETTINGS (everything the page remembers of how it was set - windows and their places, the board's chips, the Scope, the look, AI Access) or the settings AND the stored chips (what the virtual SD card, flash and EEPROM hold). The open files are always kept. For a page too stuck to reach the menu: add ?reset to the page's address.
- New .spin2 (P2) and New .spin (P1): a new, empty file of that chip's kind in a tab, and it is the TOP file at once, so the app
  is that chip's; the line at the foot of the page says so and how to build the file that was ("double-click its tab"). Ctrl+N: the same, a file of the kind the top file is.
- Open... (each file a tab; an opened .spin2 or .spin that the top file does not name as an object becomes the TOP file and the line at the foot of the page says so, one it names stays its object), Save, Save As..., Save All (where the page cannot write files: the whole project
  as a .zip), Find / Replace. A FILE CHANGED BY ANOTHER PROGRAM (an outside editor; v254): when the app's window comes to the front again it sees that a tab's file
  is not what it was and asks whether to reload it (Reload is one undo step; a tab opened or saved through the file window only). The top file is the program (double-click a tab, or right-click it, to make it the top file: the line at the foot of the page says which file it is now); the other tabs are its objects (OBJ children) and FILE
  data. File > Add files... and Choose folder... give the compiler the OBJ and FILE files a program needs
  (a folder chosen is read and saved into; in a browser other than Chrome or Edge it is only read, and a saved file
  goes to the Downloads folder). THE FOLDER IS REMEMBERED (v255, Chrome and Edge): on the next visit the first Compile
  that needs a file from it has the browser ask whether the page may use that folder again (allowed on every visit:
  nothing is asked); a compile with no key or click behind it cannot ask, and the message's "Allow folder NAME" does;
  "clear" in the messages forgets the folder. Listing shows the compile listing; Save .bin saves the binary.
- FROM ANOTHER EDITOR (v246): a person who writes in Spin Tools, Propeller Tool, VS Code or any other editor can send
  the file they are working on into this page from a command line or their editor's external-tool setting:
  node bench-mcp.js send FILE --run (the helper file that comes with the app; Node.js needed). The file is read from
  the disk with the OBJ and FILE files it uses, becomes the top file here, is compiled and, with --run, started on
  the virtual chip; --debug compiles a P2 program with DEBUG; a tab with unsaved edits made here is kept unless
  --replace. The page needs AI Access > This page ticked. node bench-mcp.js link, left running, makes each send
  immediate (so does an AI program's helper that is linked). AI-HELPER.md, "From another editor", has it in full.
  BOTH WAYS (v257): node bench-mcp.js read [NAME] gives a tab's text back as it is now in this page (--out FILE writes
  it), files lists the tabs, watch tells each change made here as a line of JSON (--to FOLDER writes the texts
  there). --lib FOLDER (as often as needed) is a library folder for OBJ and FILE files; while bench link (or send
  --link, which leaves one running; unlink stops it) is linked, this page asks it for a file a compile is missing.
  --text gives plain file:line: error lines in place of JSON.
  A BUILD COMMAND (v257): node bench-mcp.js link --dir FOLDER --build "COMMAND", left running, lets an add-on's
  window that states uses: ['build'] call Bench.build() - the person's own compiler command, run on their computer
  in FOLDER; it answers the exit code and the output. Only that command is ever run. The recipe: uses > build.
- Compile (F8): it builds the TOP file, and with another file in front its line says so (that file "was NOT compiled: double-click its tab to make it the top file"); an empty file is called empty. A P1 program in a .spin2 file fails at its first plain Spin1 sign (pub without (), dira[..], outa[..], ~~) and the message gains a second line: "This looks like a Propeller 1 program: a P1 program is a .spin file." DEBUG (the checkbox): compiles with the debugger in the program; DEBUG() text and the DEBUG
  windows (TERM, SCOPE, SCOPE_XY, PLOT, LOGIC, BITMAP, FFT, SPECTRO, MIDI) then show for a real board and for the
  Virtual P2 alike, each P2 with its own windows; PC_KEY and PC_MOUSE answer from the host's keyboard and mouse.
  A breakpoint (click a line number) stops the Virtual P2 there and the debugger's panel, at the right under the editor, shows the cog (a real P2 with debug( ) ticked: the PASM debugger window opens where the program stops). (v228) A RIGHT-CLICK on a line's number chooses WHICH COGS its breakpoint stops - eight chips, Any cog, Remove; the dot then carries the cogs' numbers (one cog: in that cog's colour) and the other cogs run through the line. (v228) UNDER THE CHIPS, THE BREAKPOINT'S RULE: "only when" - a condition, such as k > 100, idx == 3 and flag, buf[2] <> $FF, (acc & $80) or total => 1000: the names are those a hover reads at that line for the cog that comes to it (a local or parameter of the line's method, a VAR, a DAT name, a register; an array's element by a number or a name in [ ]), compared as Spin compares longs - and "every N pass": of the passes that count (for the chosen cogs, the condition true) only each Nth stops. Enter sets it; the dot then carries a ?. A stop there says its condition and which pass it is in the state badge ("when total > 100 · pass 3, every 3"); a condition with a name that cannot be read stops the cog and the status line says so. (v228) A TAB'S BREAKPOINTS - with their cogs and rules - AND ITS WATCH MARKS ARE KEPT in the browser with the tab's text: they are there again when the page is opened again.
  AN AI SEES WHAT YOU SEE (v267-pre5): an AI working in the page can ask for its MAP - which windows are open, where, which is in front, what is
  covered - and for what is wrong to the eye (a field under a window, a title bar out of reach, a sideways scroll); it gets these in words, at any
  time. For the REAL PICTURE of the page it needs your leave: AI Access (the brain) > "The AI may see this tab" - the browser asks you which tab,
  once a visit; untick it, or press the browser's Stop sharing, to end it. An AI can also set the write-watch itself and read what it caught.
  AN AI WORKS THE PAGE AS YOU DO (v267): an AI working in the page can PRESS whatever you can - a button, a menu and its entry, a tick, a tab, a
  list's entry, a field it types in, a push button of the Breadboard or of the live drawing held down and let go, a drag, the wheel, a key - found
  by the words the control shows and worked with a mouse's events at its place, so the app answers as it does to your hand. It is refused as a hand
  is: a dimmed control says why, one under a window says it is covered. It can ARRANGE the windows too: move one by its title bar, size the Scope,
  bring one to the front, dock, float or close it, or tidy them all side by side with none over another. THREE THINGS IT MAY NOT PRESS: your own
  leaves (AI Access and its ticks, the board's Allow), the app's Reset, and the Comment's Send; the REAL group and the board's Terminal are its to
  press only while you let it use the board. A file picker, the list of serial ports and the tab's picture do not open for it: the browser gives
  those only to your own press, and the AI then asks you.
  THE WRITE-WATCH (v263; both Virtual chips, alike): STOP, OR LOG, WHEN A PLACE IS WRITTEN - AND SEE WHICH COG WROTE IT. In a run, a right click on a variable's
  name in the source (or on a cell of the Memory window: a hub byte, a cog's register, on the P2 a LUT long) has three rows under "Copy its address":
  "Stop when written", "Log when written" (a tick shows which is on; press again to take it off) and "Which writes...", the chooser: which cogs' writes
  count, a value to wait for with an optional mask (it counts when (written AND mask) = (value AND mask); empty: any value / all bits), every Nth write,
  and stop or log. A watched name is underlined in the source - solid red: stops, dotted blue: logged. AT A STOP the pill is red: AT A WRITE - cog N wrote
  NAME - file line L, the line of the instruction that wrote; the chip stands just after that instruction (the P1: at the write's clock). The debugger's
  panel gains two lists under the line: WATCHED WRITES - the last 12 writes that counted, of every cog: name, address, the value written, what it was, the
  cog and line, "this step" or "N ago" (stops) - and HUB RECENTLY WRITTEN - the shown cog's own last writes to hub, by long. While one cog is being
  stepped another cog's watched write is listed and does not stop (as its breakpoint would not). The list of watches is kept between visits; a watch set on
  a name finds the name's address again in each run. A REAL BOARD cannot tell a write as it happens: there the rows are dimmed. Not yet: a watch set on a
  register's NAME in PASM source (use the Memory window's cog view), and no AI tool sets one.
- AI notes (n), a link at the foot of the AI Access panel (v238; until v237 in the Assistant pane's title bar): shown once an assistant has left a note about THIS APP
  (note_problem: what misled it, failed or was missing). It opens the notes as assistant-notes.md, for the person
  to save or send to the app's makers. Nothing is sent anywhere by itself.
- HOW AN AI GETS IN (v235, v238): an AI PROGRAM on the person's computer - Claude Desktop, a coding tool, any that
  speaks MCP - has the Propeller Bench helper installed (Propeller_Bench.mcpb, or bench-mcp.js run by Node). The
  helper compiles and runs programs by itself; with AI Access > This page ticked the page connects to it, on this
  computer only, and that AI then works on what the person sees: the editor, the visible simulator and its windows,
  changes marked in the editor. The AI Access button says AI Access (off), AI: waiting… (ticked, no helper found yet -
  an AI program starts its helper when it starts or first uses it; with two Bench pages ticked the AI works in the one that connected last) or AI connected (its hint names whose helper). Off until ticked, and
  remembered. The real board keeps its own leave (AI Access > The real board) whatever is connected.
- Comment, at the right end of the bar (v242): a box where the person writes a short message to the maker of Propeller
  Bench - a problem or an idea - sent with the app's version, the chip and their browser, and their program if they
  tick it; Copy report puts the same on the clipboard. Point them to it when they have found a fault in the app.
- Share run (v252), after the state badge on the control row's second line, while a Virtual P2 or P1 runs or is paused (also "Something
  wrong? Share this run" in the status line when the Bench notices trouble, and in the Comment box): saves the run as a
  .benchrun file - the program's files, the run's start (image, crystal, boot mode, breadboard and add-on blocks, PSRAM,
  the flash's and the card's used pages, a P1's EEPROM) and every input at its system clock - after a panel that lists
  what goes in (a tick leaves out what was typed); a forum post goes on the clipboard (the Comment form takes no files).
  Dropping the file on the page (or File > Open) replays it exactly and pauses where it was saved: REPLAY in the status
  line (details on hover), Keep its settings, X. Its settings are for that run only. test_program run_file replays one
  in private ("@open": the one the person opened).
- TWO GUIDES FOR BUILDING A BYTECODE ENGINE ON XBYTE (v263; P2): guides/xbyte-engine-design.md - two tables in one LUT, a table no byte can leave,
  one routine for several bytecodes by skip patterns, branches, calls kept in hub RAM, a second cog as a service, code overlays in the LUT, and what
  each part costs in clocks - and guides/xbyte-engine-programs.md, thirteen programs to run: its list says where each begins (kb_read's from and
  chars), and one read alone runs with test_program.
- Knowledge Base (Ctrl+Shift+K), at the right of the bar beside AI Access: a window where the PERSON searches and reads the P2
  and P1 Knowledge Bases themselves - the same pages kb_search and kb_read give you, this guide and the silicon
  findings among them. A search box (every page's whole text, as they type), a list of P2 / P1 / both, the results
  by title with the place the words were found, and the page beside them with its words marked and the pages it
  names as links; Back; with nothing typed, the sections to browse. F1 in the editor looks up the word at the
  cursor, in the pages of the chip that word's own file is for (a .spin: the P1's; a .spin2: the P2's). When you cite a page, tell them they can read it there: "Knowledge Base, search waitxmt".
- Load binary file... (in both Board menus; until v237 "Load binary..."): takes a .binary / .bin image in place of the program in the editor; Load RAM, Load Flash and
  Virtual P2 then use that file. A P1 image (.binary / .eeprom from the Propeller
  Tool or OpenSpin) is known by its header and goes to a P1 - the Virtual P1, or a real one by Load RAM / Load EEPROM (v219).
- Load RAM (F10) and Load Flash (F11): compile and download to a REAL P2 through a Prop Plug chosen with the
  REAL group's port button (Web Serial: Chrome or Edge; reset by DTR+RTS). After Load RAM or Load Flash the port
  stays open: the Terminal pane shows what the program sends at once, at the baud chosen. THE PORT BUTTON IS A MENU ONCE A PORT IS CHOSEN (v264): Choose port...,
  Disconnect (it frees the port; Connect opens it again), Baud, Reset line, Reset P2, AI may use the board; Clear is in the Terminal pane's heading. Stop, at the end of
  the REAL group (always there, ready whenever a serial port is chosen, dimmed with none), resets the board, loads a tiny idle program into its RAM (a P1: the slow clock RCSLOW, every cog stopped; a P2: its clock stopped altogether; no pin driven - so what is stored in the EEPROM or flash does not start again and nothing moves; the stored program is not touched and runs at the next reset or power-up) and frees the port.
  A WCH ADAPTER (CH340, CH343, CH9102) ON WINDOWS (v263): a P2 program that asks PC_KEY / PC_MOUSE in a tight loop can stop for good - the adapter's Windows
  driver sometimes does not hand a request to the browser, and the P2 waits for its answer with no timeout. An FTDI Prop Plug does not do this. The app
  sends the board nothing on its own; the Terminal says once a load that the P2 may be waiting. Typing into the Terminal (8 keys end a PC_MOUSE wait) or
  Reset P2 gets it going.
- Board memory...: the real board's memories from this computer, over the same port, by a small helper loaded
  into RAM (nothing is installed on the board). A P2 board's boot flash: read into a file, write a file (only the
  sectors that differ are erased and programmed), compare, copy into or out of the Virtual P2's flash. A P2
  board's SD card: its files (FAT32 / FAT16: list a folder, save a file to this computer, copy files on, delete)
  and its raw sectors. (A P1 board's EEPROM too.)
- THE STOPPED COG'S COLUMN (v264), Virtual P2 and Virtual P1: at a run's first stop a narrow column comes at the editor's right and stays until the run
  ends - the cog chips, the stopped line, LOCALS and VAR, a name and one value a row (a press switches hex / decimal; a double press edits). Its More row,
  or "Into: interpreter" at its top, also shows the Spin pointers, the bytecodes, the registers and what was recently written; a stop in PASM or in the
  interpreter always shows all - but a PAUSE that lands inside the Spin2 interpreter (in waitms, say) is a Spin stop to its reader and shows the short
  view unless "Into: interpreter" is ticked (v264-pre3). The column's second tick reads debug() (it read DEBUG). A grip at its left sets its width (its
  own: 216 px, the P2's 248). The debug view is NOT in the bottom panel any more: the Details hold the pins and
  traces and, at the right, the Terminal. (The real P1's debugger still has its view in the Terminal tab.)
- THE CONTROL ROW (v264-pre3; two lines, always just under the editor, at the top of the bottom panel). LINE 1: Pause, Continue, Over, Step, Step & Solve,
  Solve, Out; Clock and its count (a step of so many clocks); Restart; Speed; the Fly tick; and at the right end the cog chips and Values (lit blue while
  on; its chips come at its left, so it does not move). LINE 2: the state badge, Share run, the run's figures (time, clock, MHz, instructions - or the
  compile's status when no run lives), and Details at the right, which shows the rest of the panel below the row or puts it away (remembered).
  THE RUN'S BAR IS GONE (v264-pre3): Trace is in the pins' pane, right-justified on the cog boxes' line, which stands ABOVE the pin circles; "Don't show
  backtick messages" is at the top of the Terminal's side (the P2). RESTART starts the run again AS IT WAS BEGUN: running if by Run, stopped at its first
  line if by Step. VALUES switched on or off keeps the line at the middle of the editor at the middle. While the real P1's debugger is the one in
  front, the row has its buttons instead. The panel's X puts the Details away too: the row stays.
- THE STATE BADGE (v227): a row over the debugger's bar says what state the run is in, and it is the one place that
  says where the cog stands - a coloured pill and, after it, what can be done now or what Solve works next. Gray NOT RUNNING (how to start) or ENDED; green RUNNING with a
  beating dot (Pause, set a breakpoint, hover, Values); amber PAUSED with the cog, file and line ("after a step" after
  one); red AT A BREAKPOINT with the cog, file and line; blue STEPPING / PAUSING while one is on its
  way. Stopped, the steps are the buttons under it: Continue (F5), Step (F7), Over (F6), Out (Shift+F7), Step & Solve (Ctrl+Shift+F7), Solve (Ctrl+F7). A STEP STAYS WITH THE COG IT WAS PRESSED FOR: another cog that comes to a breakpoint meanwhile does not take the panel - on a real P1 its chip lights red; on the Virtual chips it has run on, and Continue stops it the next time it comes there. The real P1's
  debugger has the same row; with Auto-continue ticked it says RUNNING · SHOWING EACH STOP. Code edited while its program runs: the row adds "edited since this run began" and the run goes on as it was (Restart runs the code as it is).
- VALUES, EACH COG'S OWN (v227): a value that belongs to ONE COG - a method's local or parameter, a PASM cog's register
  (a DAT name in an instruction, or its data line), OUTA / DIRA and the other registers - has that cog's NUMBER before it
  on a small tag of the cog's colour. When several cogs run the same method or the same PASM program, the box holds each
  cog's value side by side, each after its tag. VAR and DAT in hub (one value for all) have no tag. COGS chips appear by
  the Values button, one per cog that has values on screen: click a chip to hide that cog's values, click again to show.
- Values (v227; the Values button on the run's bar, by Restart / Run / Clock; Ctrl+Shift+U): every hoverable value at
  once (a file with nothing for it to show, no variable in it: a note at the code's top right says "no variables in this file"). The lines spread apart (the code itself does not change) - ONLY while there is a run to read and only in a file
  of the program that runs; any other file chosen meanwhile, and every file before a run, keeps its ordinary lines - and, while the Virtual P2 runs or is paused, each
  variable and register on screen has its value in a white rounded box just over its name, read a few times a second:
  GREEN digits = it has gone up since the reading before, RED = down, GRAY = no change. DECIMAL OR HEX is chosen
  per NAME, the same wherever the name stands: declared with $ or % = hex / binary; used with bit operators (AND, OR, XOR,
  shifts, |=, &) = hex; counted or compared (ADD, SUB, ++, a REPEAT's index) = decimal; used as an address (long[p], RDLONG's
  second operand) = hex at an address's width; compared with a "c" = that character; no clue = decimal, unless the value
  itself looks like a mask (one bit, a solid run, a big negative). A CLICK ON A BOX flips that name between decimal and hex
  ((v228) kept for that file between visits, as are the cogs' chips that are off; and YOU can work the mode for the person - the values action of live_p2, or of real_board while its debugger is on: on / off, what the boxes show, the chips, a flip). (v228) HOW A NAME IS SHOWN CAN BE SAID IN THE SOURCE: a tag in braces after the name - {dec} {sdec} {hex} {shex} {bin} {sbin} {chr} {str N} {zstr} {lstr} (also DEBUG's udec, uhex, ubin; any case). It is an inline comment, so no compiler sees it. AT THE DECLARATION (long total {hex} / word w {sdec} / byte msg[16] {zstr} / PRI show(p {zstr}) | i {dec}) it is the name's for the whole file - a local's for its method. AT A USE (flags {bin} := x) it APPLIES TO THAT OCCURRENCE ONLY: every other one is shown as the declaration says. In long a, b, c {hex} it is c's; after buf[i] it is buf's; on a DAT line of data it is the line's label's. {sdec}, {shex} and {sbin} are signed at the name's own size (a word holding $FFFD reads -3, -$0003, -%00000000_00000011); {bin} shows every bit of the name's size; THE STRING TAGS go by what the name is - on bytes (a byte array, a DAT byte line) the bytes are the string, on a long, a word, a local or a parameter the value is a pointer and the string is read where it points (at most 48 characters; on a real P1 that is read from the chip at each look). A tag wins over the rules and over a kept flip; a click on a tagged box goes round - as tagged, hex, decimal - for this visit only. (v228) SPIN2'S STRUCTURES AND POINTERS have values too. A STRUCTURE VARIABLE shows its members at its declaration (point pt: x 5, y -5; a structure inside it in brackets, an array as its length); in the code the LAST member of a chain carries the box - the x of pt.x, of sg.b.x, of pts[1].y - and an index that is not a plain number shows a dash. A TYPED POINTER (^BYTE, ^WORD, ^LONG, ^structure) shows WHAT IT POINTS AT, as the code reads it, and through it a structure's members (pp.x); IN BRACKETS - [bp] - it shows the ADDRESS it holds; at its declaration, the address, an arrow and what is there; a pointer that holds 0 shows null. The tags apply to what is pointed at (^byte p {zstr}: the string there), and a structure variable's declaration tag to its members. A hover gives the same with the hub address, and a breakpoint's condition can name a member or a pointer (pt.y == -3 and pp.x > 0). A name after @ shows its ADDRESS (@$0090), not what it holds; an array shows its length
  and first elements ([20] $FFFFFFFF, ...). (v231) AN ARRAY shows [N] and its FIRST FOUR elements; THE [N] IS A BUTTON: a click opens a small floating
  pane of ALL its elements - rows of four longs (eight words or bytes) with the row's first index, scrolled, in the base of the box,
  an element that changed lit a moment; drag it by its head, shut it with its x or a second click on [N]. WRITING: a click on an
  element in the pane, or a DOUBLE click on a single variable's box, puts a field there - type decimal, $hex or %binary, Enter writes
  it into the running or paused chip, Esc leaves it (hub variables: VAR, DAT, arrays' elements, a method's parameters, results and locals; not a cog's own register: the status line says so).
  The same on the Virtual P2, the Virtual P1 and a real P1 under its debugger. (v232) A BIT FIELD named after a name in a Spin line is shown as
  that many BITS (%1010), the first number the field's top bit: on a P1 a register's - outa[16..23], dira[LED]; in Spin2 a register's or any
  variable's - outa.[16..23], flags.[3..0], x.[BIT]; numbers or CON names. Paused, the colours stay until
  the next step or run - so after a Step, green and red are what that step raised and lowered. Every special register
  (OUTA, DIRA, INA, PTRA, PA ...) is in 32-bit hex ($00FF0000), a pin register being the one of the cog that runs that line - and on a line that works
  on INA / OUTA / DIRA every other value is in 32-bit hex too (the mask in "mov dira, mask"). At a stop, a
  conditional PASM line (IF_Z ...) that the cog's flags will skip is dimmed and C / Z lamps sit over WC / WZ / WCZ (lit = 1). A gray
  box with a dash is a local no cog is in the method of (inactive: nothing to read); a string over 16 characters is cut (the hover gives the whole). With no run
  there are no boxes and the lines are not spread; pressed then, Values says at the foot of the page that the values show when a program runs or is stopped. A local label (a P2's .name, a P1's :name) has its value where an
  instruction names it, and its own hover (value, hex, the cog's register, the hub copy). RES n shows all n registers. In DAT, a line of data (BYTE / WORD / LONG / RES ..., with
  a symbol or without) has a value over EACH DATA ELEMENT, not over the symbol - the registers of the cog that runs that
  DAT block, or hub RAM for a block no cog runs. A real P1 is read by it under the app's debugger; a real P2 is not.
- Virtual P2 (F9): compile and run on the simulator. A−, A+ (text size), Pipes (flow lines beside nested code),
  Plain text, Styles (colours and effects per kind of word; each section kind has two background shades, and a
  "Backgrounds" select under the preset says how all of them are used: Alternate section by section, No
  alternation, Fade at top (first to second over the section's first 1 to 8 text lines), or Fade at bottom (the
  mirror: second to first over its last lines); a "Key badges" select under the preset builds the keys behind PUB, DAT ... from the
  word's colour or from the section's background, the word keeping its own colours - v217; a "Diagrams" slider picks the one colour of the
  diagram characters - and (v256) at the end of the list, under DIAGRAMS IN COMMENTS, four kinds of them can each have one solid colour of their
  own in every comment: Wires, Components, Waveforms, Boxes and tables - each row has "Use the comment's colour" (ticked at first), a colour picker and a
  Glow slider; a part of two or three characters is one colour (a switch's wire tee is the switch's), and line characters are wires in a drawing
  that has a part, a ground or a supply, a box's or a table's elsewhere - and a "Line spacing" slider sets how far apart the editor's lines are, from 1.50 of the text size (roomy) down to 1.20
  (tight: there a drawing has the proportions it has in the Propeller Tool; drawings join from line to line at every setting), and a "Fly time" slider sets how long the debugger's
  flights take, 0.5 to 2 seconds (1 at first); each group's Effects list also has four
  glass effects laid over the word's box: Glass gloss, Glass rim, Glass glint (Drift makes it move) and Glass tint; the six section keywords CON VAR OBJ PUB PRI DAT each keep their own colours,
  background, fade and shimmer but share one weight, slant and set of effects: change one of those in any of them and all six change; Comments and Doc comments
  have a Section selector CON VAR OBJ PUB PRI DAT: colours, fade and shimmer are set per kind of section, weight, slant and effects once for all - v217);
  the last row of the Styles window is Interlopers (called Figures before v221) - None (the default), Snakes, Looters, Hippos or All three, an "after" slider (5 seconds to
  10 minutes, 2 minutes to begin with) and a "Come out now" button (the slider and the button show once a kind is chosen): little animated interlopers that come out over the code when nobody has
  typed for that long AND the editor has the focus (v222: with the focus on anything else IN THE APP - a window, a box, a button - they do not come, and any that are out leave at once; the wait starts again when the focus returns; "Come out now" puts the focus in the editor. v225: when the whole app loses the focus to another program, those that are out carry on; nobody new comes until the app is in front again), appear to carry off, eat or smash the words, and are gone - with every word back - at the first keystroke; they
  never change the text - v218; with All three the hippos wait ten seconds before they start coming out, and a hippo that runs into a
  looter flings him and breaks what he was carrying into letters - v220; what they take is always a piece with no space in it, a hippo
  bites one snake in three and shakes it, and any button or key anywhere sends them off - v221; so does a mouse press in the editor - v223; the looters are of fifteen builds and heights and take words from any line within their reach as they run out - v223; a hippo flings only half the looters it meets, by chance, and a looter hit by what a hippo sprays wears it and runs off the page - v242),
  AI Access (how you were let in).

IN THE EDITOR, COMPLETION (v226): typing "." after an object's name (a P1: also "#") opens a list under the caret of
that object's PUB methods and constants, read from the object's own file - a tab, or a file added with Add files... /
Choose folder... (if it is neither, the list says so). Beside the list: the chosen method's declaration and the
comment its author wrote with it. Arrows choose, Enter or Tab puts the name in (with "(" when it takes parameters),
Esc shuts it, typing narrows it. Ctrl+Space opens it by hand; on a plain word Ctrl+Space lists this file's own
methods, constants, variables, labels and objects that begin with it. Hovering obj.method shows the same declaration
and comment. In a Spin2 program "." after a STRUCTURE variable lists its members, and a member that is itself a
structure lists its own (seg.a.x).

## The Virtual P2 bar

WHERE THINGS ARE (v226, after a user's list on the forum): the bar under the editor shows Speed, Trace and the run's
buttons Restart, Run / Pause (one button: Run before a run, Pause during it, and Pause dimmed while the chip is stopped - Continue goes on), Clock and its clocks box, and Values. CONTINUE, STEP, OVER, SOLVE AND OUT ARE OVER THE DEBUG VIEW - the
panel at the right that shows the selected cog when the run is paused - so they show when there is something to step
(the keys F5, F7, F6, Ctrl+F7, Shift+F7 work always). THE TOOLS BUTTON IS IN THE VIEW MENU (it shows or hides the tools
list); the "Into" boxes are there too, after Out and Fly (they are the Virtual P2's only: a real board has no such stepping); Run binary file... (a raw image run on the Virtual P2;
it was "Load binary" on the bar) is in the VIRTUAL frame's Board menu. THE TOOLS ARE A LIST DOWN THE LEFT SIDE OF THE PAGE, beside the code, while the Virtual P2
panel is open (before v225 they were rows of buttons under the bar). ITS ORDER (v242: what is used most comes first):
Terminal at the top; "on the pins" - Add-ons, Breadboard, Scope, Decode, Monitor, Listen (BENCH and SIGNALS below:
one group in the list); "on the board" - Boot, Load flash, Flash, SD card, PSRAM, HyperRAM, USB keyboard (a P1: Boot, Load EEPROM, EEPROM;
BOARD below); "in the chip" - Pin map, Hub, Memory, a small gap, then CORDIC, FIFO, Streamer, Colorspace, Smart pin, Events,
Executor (a P1: Pin map, Hub, Memory, then Counters, Video, Executor; the P2 GROUP below); "profiler" and "next run"
(Pins, Timing, serial from other pins) last. The View menu's Tools button shows or hides the
list; it is shown unless the person hid it, and comes back by itself when you open a tool with live_p2. Tell a
person "in the Tools list at the left, Scope...". CHIPS... AND BOOT FROM... ARE IN THE VIRTUAL FRAME'S BOARD MENU (v238):
the board is set up before a program is run.
THE DOCK (v211): every window has a dock button in its title bar, left of its close box. Docked, a window sits
in a column at the right of the page, beside the code and the Virtual P2 panel, not over them; floating, it can
be dragged anywhere. The Scope and the Breadboard dock when first opened; the other windows float until the
person docks them; each kind's choice is remembered. If a person says a window covers their code, tell them
its dock button; if the column is too narrow for their screen, the same button floats it.
(v224) The column's WIDTH is the person's: drag the grip at its left edge (remembered; double-click the grip for
the width its windows need; it scrolls sideways when narrower). Its ORDER too: each docked window has up and down
arrows beside its dock button, and a window docked later returns to its place. A { scope } block opens the Scope the
first time a program is run with it; closed by the person, it stays closed on later runs until the block changes.
DETACHED WINDOWS (v260): the button with two squares moves a window into a browser window of its own, as tall as its
content; one the person makes smaller stays so. The white address line ("about:blank") on it is the browser's own, and no page can
take it off. On Windows, Propeller_Bench.bat (it comes with the app; keep it beside Propeller_Bench.html) starts the app
in a window without tabs or address line, and the windows detached from that one have none either.
A detached window has a ZOOM OF ITS OWN: the browser keeps one for the page and one for all detached windows, and the
page cannot set it. If the page is magnified and a detached window comes out small: Ctrl + in the detached window, once -
the browser remembers it for every detached window, and each is then fitted to its content at that zoom.
THE DEBUGGER'S PANEL has its width by the person too (v260): drag the divider at its left edge - on the Virtual chips the
pins and traces give way, on the real P1 the Terminal's text; remembered; a double-click gives the usual width back.

THE CALL PATH (v259): while a debugger has the program - either Virtual chip, or a real P1 - a strip over the code says who called the
method the cog is stopped in, from the cog's first method on the left to where it stands on the right, each with the line its call is made from:
cog 0 > go :14 > draw :20 > video.plot :21. It is read from the chip's own stack at each stop. CLICK A CALLER: its line is shown (in blue - the
stop's own line is yellow), and the names there, hovered or in the Values boxes, have the values of that call; the last name, or a step, comes
back. A method calling itself is one name with a count (fact x4): click it again and again to go back through its calls. When the path is longer
than the strip its middle is behind "...", which lists it. METHOD POINTERS, SEND AND RECV
show as any call; an object's method called through a pointer has the object's OBJ name; WHICH ONE of an array is told, dev[1].poll, also where the call says dev[i]. A cog running PASM has no such path: the strip names its label and line. The real P2
has no debugger here, so no strip.

THE APP MAP (v259; View, App map; off at first, remembered): a panel at the left of the code with every object of the program in order,
the top file first - the name its OBJ line gives it with its count (snd[2]), its file, and under it its methods (PUB and PRI). Click a method to go
to it, an object to open its file, the small triangle to fold an object's methods away; a file used a second time starts folded (at a stop the objects on the shown cog's call path open by themselves, and fold again when the debugging ends). Drag its right edge for the
width. It is read from the files' text, so it needs no compile and stays right while a program is half typed; a file in no tab and not in the chosen folder is
shown as not found. AT A STOP of a debugger (either Virtual chip, a real P1) the methods on the call path are tinted, the one shown has a yellow band (a
caller picked in the call path moves it), and each cog's number is on the method it is in - a PASM cog's on the object its code is in; click a number to
show that cog. On a real P1 only stopped cogs have a number. Clicking about in the map moves no cog: the line under the list says so.
The band slides from method to method as the stops go (with the Fly box ticked). The methods on the call path carry small numbers, 1 for the cog's first
method, in the order of the calls. Each cog's number is a chip in that cog's colour, as in Values and the Pin map. A thin bar marks the method the caret
is in. THE MOUSE OVER A METHOD shows its relations, read from the text: an arrow pointing left marks each method that calls it, an arrow pointing right each
method it calls, and the line under the list names them (work <- go -> leaf.beat) - or says "nothing calls it", or "the program starts here" for the top
file's first method. A call through a pointer kept in a variable is not seen there.
THE FILTER BOX over the list (v260) keeps only the methods and objects with the typed letters in their names, every fold open while it holds; Esc
clears it. THE CALLS BUTTON in the map's head opens a pane under the list (off at first, remembered): for the method shown at a stop - else the one the
caret is in - it lists what calls it (arrow left) and what it calls (arrow right); a click on one goes there, so a program can be walked call by call.
WITH PROFILE ON (v260, a Virtual chip): at the right of each method its row has the times it was ENTERED (a call or a cog started on it; a
recursion call by call; "0" = not entered since the profile began) and its share of the clocks (its own lines: what it calls is counted
there); an object's row has its file's totals, also folded. All cogs together, every object of one file together. Reset starts them again.

SOLVE (Ctrl+F7; v259), before Out: AN EXPRESSION WORKED THROUGH ONE OPERATION AT A TIME, on both Virtual chips and on a real P1. Each press runs
the chip to just before the next operation of the line's expressions and shows the WORKING LINE under the line in the editor (the lines
below move down to make room, and back afterwards): the line again, each part already worked out standing as its value on a tile as wide as the
text it came from, a bracket reaching up to that text; variables that have been read show their values; the operation to come is boxed, its operands as numbers (also in
the status line: next: 7 + 12). With all of it worked out the value is green, and the next press goes on to the next line. A line with
no operations is one step. The order is the chip's own, so it shows how precedence really went. It is the running program, not
a copy: a side effect (i++) happens once, the other cogs keep time. A variable changed on the way - y++, --y,
buf[i]++, y~, (z := a * 2) - is an operation too, and behind the line stands what it is now, read from the chip: <- y is now 4.
A method called is ONE operation, run whole.
STEP & SOLVE (Ctrl+Shift+F7), the button beside it, does both: it goes INTO the method that is boxed (the page flies or glides there as with
Step), works its lines the same way, and after its last is back in the line that called it, half worked as it was left, the result in the
call's place. Out does the rest of the method at once and lands in that line too. Addresses are in hex, comparisons and logic TRUE / FALSE, floating-point operations as
decimals. It is for Spin: in a PASM cog Solve is a Step. ON A REAL P1 it is the Solve button of
the P1 debugger's bar, and the cog waits on the silicon in the middle of its line; a real P2 has no Solve. AN AI has it too: live_p2
and real_board { action: step, kind: solve } - count: 0 works the whole line and gives every stage.

RUN GROUP - on the bar (Values is its last button, see below): Restart, Run / pause (F5), Clock (run exactly N system clocks; the small box beside it is N).
Over the debug view, while paused: Continue (F5), Step (F7), Over (F6), Out (Shift+F7), Step & Solve (Ctrl+Shift+F7), Solve (Ctrl+F7, below) by source line or instruction. After Out,
"Fly", then the "Into" boxes: interpreter (Step goes into the Spin2 interpreter's own PASM) and DEBUG (into the DEBUG interrupt). The "Fly" box (a real P1's debugger bar has it too: one setting)
beside them (ticked at first): when a step takes the debugger into another file, the two pages fly - the one
left grows past and clears as the other arrives, and a step to a line out of view in the same file
glides there (the text draws back, travels and comes in again, 0.6 s); unticked, the place is simply shown. A step that
has to scroll lands with the new line a third of the way down the editor (v249), leaving room for the steps that follow. Speed, trace
length, pin timing (real / ideal), the Pins setting (each pin's ADC as on a real chip). Profile: beside each source
line its share, the time (the clocks at the clock frequency), the clocks and the hits (the times the line was
come to); a line with a block under it, a method's line and an assembly label also have the total of their block. Run binary file... (VIRTUAL's Board menu): run a raw image with no source.
While stopped, the stepper panel shows the selected cog (code rows with what the queued SKIP pattern will skip,
registers, recently changed values, the DEBUG section); hovering a name in the source shows its value.
(A .spin tab is read as the P1's language - its own words, hover text and constant arithmetic; a .spin2 tab as
Spin2. The file's name decides - v218.)

P2 GROUP (windows on the chip's insides, replayed clock by clock; each opens beside the others):
- Smart pin...: one smart pin's registers by their Verilog names (architecture/smart-pin-registers.md).
- Streamer...: a cog's streamer (architecture/streamer-registers.md). Colorspace... ("Converter..." before v242): its colour-space converter
  (architecture/colorspace-converter.md).
- FIFO..., Events..., CORDIC..., Hub..., Executor... (guides/system-windows.md). Memory...: a cog's registers, its
  LUT (128 longs from an address) or hub RAM (v242: a byte at a time, 256 from an address, with their text), changed
  values highlighted. v242: IT WRITES, in place as a hex editor - press a value and type hex over it: a full value
  (2 digits of a hub byte, 8 of a register or LUT long) is written into the Virtual chip as it stands, running or
  paused, and the box moves to the next location; Space writes what is typed and moves on, Enter ends, Esc leaves,
  Backspace and the arrows move (the P1: a cog's RAM, OUTA, DIRA, FRQx, PHSx and hub RAM, not the ROM). The mouse wheel scrolls it a page a notch (Shift: one row), the bar at its right is the whole space and is dragged, over the list of
  spaces it changes the space. The Hub window (P2) has the random generator: Xoroshiro128** now, and each cog's GETRND.
- Pin map... (v233; also on the Virtual P1): every pin at once - its level, the cogs whose DIR bit is set on it in
  their colours, its smart pin mode - and what looks wrong: two cogs driving one pin (the pin is the OR of their
  outputs), OUT high with DIR low (not said on a smart pin). live_p2 pin_map gives it as data.

BOARD GROUP (what is soldered to the Virtual P2, as on a P2 Edge; set for the next run):
- Chips...: Board - P2 Edge (P2-EC, no PSRAM), P2 Edge 32MB (P2-EC32MB: sets the four PSRAM chips on its fixed pins,
  data P40..P55, CLK P56, CE P57) or your own; it is another way to set the PSRAM line under it. (The HyperRAM /
  HyperFlash add-on board has its own line, HyperRAM.)
- Chips...: PSRAM - 0, 1, 2, 4 or 8 APS6404L-style 64 Mbit (8 MB) QSPI chips on CSn P57, CLK P56, data P55 downwards
  (SPI and QPI protocol; real or ideal read timing, with notes on marginal reads); the boot flash - a Winbond
  W25Q128JV on P61 CS#, P60 CLK, P59 DI, P58 DO; a 32 GB SDHC card in the microSD socket - CS P60, CLK P61, DI
  P59, DO P58 (the flash's pins with CS and CLK swapped; SPI mode). The flash's and the card's contents are kept
  from run to run and across page reloads.
- Chips...: USB - a low-speed USB HID keyboard plugged into a pair of pins you choose (D- on the even pin with its
  1.5 k pull-up, D+ on the next), from the next run. A program that runs a USB host on those pins (the smart pins'
  USB mode) finds it, resets it, reads its descriptors, configures it and polls its interrupt endpoint for the
  8-byte reports (modifiers, 0, six keys); it takes SET_IDLE, SET_PROTOCOL and the LED report. One keyboard, no
  hub, no mouse.
- Chips...: HyperRAM - one or two HyperBus chips, from the next run: Parallax's HyperRAM / HyperFlash add-on board
  (64004) on a group of 16 pins (P0, P16, P32 or P48), or "chips on pins you choose": a grid of two rows, each chip
  none, HyperRAM or HyperFlash, with its own DQ0..7 (eight pins in a row), CK, RWDS, CS# and RESET# (a pin, or none:
  tied high). Two chips on the same DQ pins share one 8-bit bus and CS# picks the chip; on other pins each has a bus of
  its own; CK, RWDS and RESET# may be shared. A wiring that cannot be (one CS# for both, buses that overlap, a control
  pin among DQ) is marked red and fits nothing. A board choice fills the grid with its pins. The board: 16 MB of HyperRAM (ISSI IS66WVH16M8BLL: two stacked 8 MB dies) and 32 MB of
  HyperFlash (ISSI IS26KL256S) on one 8-bit HyperBus. DQ0..7 = base..base+7; the RAM's CK base+8, RWDS base+10, CS#
  base+12; the flash's CK base+9, RWDS base+11, CS# base+13; RESET# base+15 is held LOW by the board: the program
  drives it high first. A transfer is CS# low, six Command-Address bytes (one on each CK edge, CK idling low), a
  latency, then a byte on each edge. The RAM always doubles its latency on this part (CR0's 6 clocks = 12; it holds
  RWDS high through Command-Address to say so), has ID0 / ID1 / CR0 / CR1 for each die, wrapped and linear bursts,
  RWDS as the write mask, and wants CS# low for 4 us at most. The flash reads with its VCR's latency (16 clocks at
  power-up) and is written by its command sequences: unlock 555 = AA, 2AA = 55; A0 word program (or a run of words
  in one 512-byte line); 25 / 29 write to buffer; 80 .. 10 chip erase, 80 .. 30 sector erase (256 KB sectors);
  70 / 71 status read / clear; 98 the ID / CFI words; 38 / C7 load / read VCR; F0 reset; 33 blank check - with the
  datasheet's typical program and erase times. Real or ideal timing (the real read delays suit rogloh's hyperdrv /
  hypermemory driver at its default settings). The flash's contents are kept from run to run and across page
  reloads. Not modelled: the flash's INT#, sector protection, suspend / resume, deep power-down.
- HyperRAM...: its window (HyperRAM and HyperFlash) - each chip's pins and RESET#, a RAM's CR0, latency and wrap, a
  flash's status word, VCR, latency and whether it is busy; the transfers as they were sent (chip, what, address,
  bytes, latency, CK rate; status polling in one row); the timing and protocol notes by chip; and either chip's memory
  (chip 1 or chip 2, the address of bytes), with Erase chip / Load image... / Save image... for a flash.
- USB... (v264; the button was "USB keyboard...", and its window is still "USB keyboard"): its window - click the box and type (every key down and up goes to the keyboard as its HID
  usage; keys are let go when the box loses the focus), the Num / Caps / Scroll lamps as the host sets them, its
  address and whether it is configured, what the host asked of it, notes on packets it could not read, and
  Unplug / Plug in.
- PSRAM..., Flash..., SD card...: each chip's window - its state, the commands as they were sent (status polling
  counted), timing and protocol notes, its memory. Flash: Load image / Save image / Save whole chip, Erase chip.
  SD card: its files as FAT32 (add files or a folder, save a file, load or save a disk image, format), any
  sector.
- Boot from...: what the boot ROM does at power-on, by the pull resistors on P61 / P60 / P59 as on a real board -
  serial load (60 s), serial only (P59 up), the flash after a 100 ms serial window (P61 up), flash only (P61 up,
  P59 down), the SD card (P60 up: _BOOT_P2.BIX or _BOOT_P2.BIY in its root). Conflicts between chips and pulls
  are prompted with a fix.
- THE SD CARD'S OWN BUS (v260; "SD mode", "SDIO-style", the fast 4-line mode): the card speaks it as well as SPI, and takes the bus the
  host starts on - CMD0 with CS (DAT3) low makes it an SPI card, any command with DAT3 high an SD-bus card, for the run. Lines: CLK; CMD
  (a 48-bit command in, the response out on the same pin); DAT0, or DAT0..DAT3 after ACMD6. In the socket (Chips..., SD card: "in the
  socket"): ONE data line - CLK P61, CMD P59, DAT0 P58, DAT3 P60 kept high. FOUR lines: Chips..., the card's second box, "breakout on
  Pn..Pn+5" - DAT0..DAT3 = n..n+3, CMD = n+4, CLK = n+5, with pull-ups (test_program board { sd: true, sd_base: 8 }; live_p2 set chips
  sd_base). It needs CRC7 on every command and checks each data line's CRC16; a written block gets the CRC status (010) and busy on DAT0;
  CMD6 switches to high speed (outputs then change on CLK's rising edge). The SD card window shows the bus, the card's state (idle, ready,
  ident, stby, tran, data, rcv, prg), its address, every command with its response, and notes: a wrong CRC7 or CRC16, a command out of
  place, CMD still driven when the card answers ("fight"), 4 lines asked for at the socket, CLK too fast. Reference driver and demo:
  SD_Native.spin2, SD_Native_Demo.spin2; the protocol in words: SD_Native_Mode.md.
- A NAME'S RIGHT-CLICK MENU, WRITING LOCALS, THE MEMORY WINDOW'S NAMES (v260): while a program runs or is stopped, a RIGHT CLICK on a variable's
  name in the program (Values on or off) gives: Change its value... (decimal, $hex, %binary; an array: its pane of elements), Show in Memory
  (the Memory window at its hub address), Copy its address; its top line says the value and the address. A method's PARAMETERS, RESULTS and
  LOCALS can be written as VAR and DAT can (they are in hub memory, in the method's frame at DBASE) - by the menu, a double click on the
  Values box, or the AI's values set; with several cogs in one method the box's menu and field are for the cog whose value is
  pointed at (the menu's top line names it), the name's for the cog shown. Not a PASM cog's register (the Memory window
  writes those). In a stopped Spin cog's panel DBASE, VBASE and PBASE are links: the Memory window, hub, at that address. The Memory
  window's hub view NAMES what it shows for its cog: the stopped method's parameters, results and locals, its callers' (each at its own
  DBASE), and the VAR of their objects - tinted (blue: a frame's; amber: VAR), joined as wide as the variable, the names beginning in a row
  listed at its right; a byte's tip gives name, kind, method or object, and the value at the variable's size. A byte array that holds text
  (two or more printing characters up to a zero) shows as "text" in its Values box, and its pane has the text under the elements.
  In the stopped cog's panel each variable's NAME (the method's, and on a P2 the VAR's) is a link too: the Memory window at that variable. A
  value written from the program shows at once in the open Memory window and in the panel - no step is needed.
- A PROGRAM THAT STOPS THE CLOCK (v269): HUBSET that chooses the PLL as the clock (%SS = 11) while the PLL is off (bit 24 clear) -
  HUBSET #3, the program the real P2's Stop button loads - stops the Virtual P2 as it stops the chip: the run ENDS, saying
  "the clock is stopped", every pin stays as it was, nothing runs until Restart. test_program reports halted and halted_why.
  (A program that turns the PLL on first, waits, then chooses it - every compiler's start-up - is not touched by this.)
- A PROGRAM THAT RESETS THE CHIP (v260): HUBSET with %0001 in its top four bits (hubset($1000_0000)) is taken as the chip takes it - every cog stops,
  every pin floats, the clock is RCFAST and, after the chip's 3 ms reset timer, the boot ROM runs again, by the Boot from... setting: a program in the flash or on the card starts over
  (no RAM is cleared - hub, cog registers, LUTs: only what a loader loads is overwritten), and a program that was only loaded into RAM is gone - the ROM waits for a serial
  load, then gives up. The run goes on; the status line says "reset by the program", and a private run's result has resets and reset_note. (Until v259
  the run ended there, "stopped: reset".) Hub RAM, every cog's registers and every LUT survive the reset, as on the chip (Chip Gracey, 22 Dec 2026); cog 0's registers are then the booter's.
- Load flash: runs the compiler's flash loader with the program in the simulator, which writes it into the
  simulated flash and runs it. Boot: power-on through the real boot ROM, which then boots from the flash or the
  card, or waits for a serial load.
- Terminal: a serial terminal on P63 (RX) / P62 (TX) - keys go in as a real 8N1 waveform at the baud chosen,
  so the ROM's autobaud answers: with Boot and serial mode, "> " then Ctrl+D is the ROM Monitor, "> " then Esc
  is TAQOZ (Forth). A line under the pane shows what was typed; Clear empties it.
  (v252) It notices a mismatch: the program's async receiver on P63 or transmitter on P62 at another rate than the
  Terminal's ("Baud: P63's receiver is at 230,400, the Terminal sends 115,200", with Match it), and a chip clock that is
  not the program's clock record ("Clock: the program expects 200 MHz, the chip runs at 160 MHz", with Crystal...). The
  Virtual P1's Terminal and a real board's say when what arrives is garbled or has framing errors, with the rate the
  program's source seems to use.

BENCH GROUP - Breadboard... (parts on the pins from the program's { breadboard } block: guides/breadboard.md) and
Scope... (a triggered scope on up to four pins or nodes, set by the program's { scope } block:
guides/scope-window.md).

SIGNALS GROUP - Decode...: adds decoder rows to the trace - serial (a pin, baud), SPI (SCK, MOSI, MISO, CS) or
I2C (SCL, SDA) - showing the bytes under the waveforms. Monitor...: a display on the pins - VGA (R, G, B as DACs
or digital, H and V sync), HDMI, composite / S-video / component from the colour-space converter - found from
what the program sets up, or set up by hand; it shows the picture the pins make. Listen...: plays any pin or breadboard
node through the speakers at its real speed, as a speaker would make of its voltage (v242: one list for all of them,
DAC pins first, then the busiest) - a DAC pin's levels, a pin's digital output averaged over each 1/48000 s (a PWM or NCO smart pin,
a pin the program toggles), a breadboard or add-on node (a pin after an RC filter, a 24 V output) - or the sound an
HDMI monitor decoded. A pin on the breadboard is heard at its node. The same on a P1 (no DAC there: a counter in DUTY
mode or PWM is heard as its sound). The last 12 s are kept.

THE PIN STRIP AND TRACE - 64 pins with their state, wrapped into more rows where the panel is narrow (click an undriven pin to set its level; right-click a pin for
an analog voltage or source, or its Smart pin window); the rolling trace has a row per active pin, analog rows
for DAC and breadboard pins, and the decoder rows; the scroll wheel changes its length.

## SEVERAL CHIPS ON A BOARD (v242: a first stage - your tool test_board; there is no window for it yet)

Projects with several Propellers talking to each other can be run whole: test_board takes a BOARD, a text of lines,

    chip M  p2 master.spin2            a chip: its name, p1 or p2, its program (.spin: P1, .spin2: P2)
    chip N1 p1 node.spin               several chips may run one program
    chip N2 p1 node.spin
    wire BUS M.P0 N1.P0 N2.P0 pullup   a wire: its name and the pins on it - two or more; pullup, pulldown or nothing
    low  N1.P4                         a pin held low / high from outside (an address strap)
    high N2.P4
    delay 1us                          the wires' delay (1 us when not given)

WHICH CHIP AM I (v245). After its program a chip line may have  id=N  and symbols of your own, a name or NAME=number:

    chip logger p1 logger.spin id=7 ROLE=3 HAS_DISPLAY

Each chip's program is compiled with these symbols, as if #define had given them: _CHIP_ID (the id - with no id= the
chip's place among the chip lines, from 1), _CHIP_<NAME> (_CHIP_LOGGER: only for the chip of that name) and the line's
own (ROLE is 3, HAS_DISPLAY is defined). So ONE source file can run on several chips and know which it is: _CHIP_ID is
a constant in code (tx(_CHIP_ID)), and #IFDEF _CHIP_LOGGER ... #ENDIF takes a path for one chip at compile time. P1
and P2 alike; every object of the program has them. Write them IN CAPITALS in the program (the compilers' #define
names are told apart by case). A program that must also compile alone gives itself a default:

    #IFNDEF _CHIP_ID
    CON _CHIP_ID = 0
    #ENDIF

Two chips may not have one id. The result's chips say their id.

(' or // begins a comment), and runs every chip's program at once for seconds of the board's time (the seconds option, default 0.05;
continue: true runs the same board on). Each chip is a private simulated chip with its own clock; the programs come
from files: { name: source } or the open files, each compiled under its own name.

A pin on a wire reads what the other pins make of it: 0 if any drives low, else 1 if any drives high, else the pull
(with no pull: what it was). So an open-drain bus that several chips talk and listen on works as it does on a board,
and so does a smart pin: a P2's async receiver takes its bytes from the wire's own edges. A change reaches the other
chips one wire delay later - the same for every edge, so bits keep their length. Say less than 1us only for signals
faster than about 250 kHz between chips: the run is slower for it.

The result has each chip (its time, DEBUG text, serial text, running cogs), each wire (its level and what every pin
on it drives now) and CONTENTION: two pins driving one wire against each other - which pins, from when to when. With
uart: [{ wire: 'BUS', baud: 9600 }] a wire is read as 8N1 serial and each run of bytes says the chip that sent it -
the thing a logic analyser on a real bus cannot say. look: { chip, pins } gives one chip's pin edges.

Not on a board yet: breadboard parts and add-ons, the P2's flash / SD / PSRAM, the kept EEPROM, expect, and
inspect_run / decode of a board's chips (they read test_program's run). A P2's Spin2 program is up about 10 ms
after its start (the clock's setting): give a board that long before anything is said.

## What YOUR test runs have (v197)

test_program / continue_run / inspect_run use a private Virtual P2 with the program's { breadboard } block,
analog sources, inputs and wires - and THE BOARD YOU ASK FOR with test_program's board option: psram (1, 2, 4 or
8 chips), flash (the W25Q128JV, erased at the start of each run), sd (a 32 GB SDHC card holding the files you
give as FAT32), usb_keyboard (a USB keyboard on the pin pair you name, with usb_type typed on it once your
program's host has configured it), hyper (the HyperRAM / HyperFlash board on the pin group you name: 0, 16, 32 or
48; or { chips: [...] }, one or two chips of either kind on pins of your choice), real or ideal timing; none is fitted unless asked. serial_in types text on P63 as the Terminal
does (8N1 at baud). So code for these chips CAN BE RUN: fit the chip, run, then check - the summary's board field
lists the flash's sectors that hold data and the card's files; inspect_run reads flash bytes ('flash'), PSRAM
bytes ('psram'), a file from the card ('sd_file'), the keyboard's state ('usb_keyboard') and the HyperRAM board ('hyper': its
chips' state, transfers, notes and bytes); decode reads the SPI traffic on the pins. The context line
of each message says what the person's own board has fitted (Chips...): write for that, or tell them to fit what
the program needs.
THE BOOT PATH (v203): board { boot: 'flash' } puts the program into the flash with Load flash's own loader and then
POWERS THE CHIP ON - its ROM boots from the flash (P61 pulled up, P59 down: at once); board { boot: 'sd' } puts it
on the card as _BOOT_P2.BIX and the ROM boots that. The clocks then count from power-on (the program starts about
200,000 clocks in from the flash, 5,000,000 from the card: board.boot in the summary says). board.flash_data puts bytes of your own
into the flash first ([{ addr, hex or text }]) - a program that reads settings or data from its flash can be run.
BY NAME (v203): inspect_run what 'value' (name or names; line for a parameter or local) reads a VAR, a DAT label
or a register as hovering it in the editor does - use it rather than working an address out.
PICTURES (v203): your private runs draw nothing, but THEIR run does: live_p2 'picture' gives what each open DEBUG
display, Monitor, Scope or Breadboard window shows as a coarse grid of colours - enough to tell whether the
picture is there, its colours and where things are.
A DAC PIN NEEDS DIR (v204): with the smart pin off, a pin in a DAC mode puts its level out only while its DIR is
high - WRPIN alone leaves it floating, here as on the chip (and P_OE is not the cure: in a DAC mode that bit picks
the cog DAC channels). Use dirh / dira.[pin] := 1, not pinhigh (OUT turns the pin's ADC on).
NOT in your private runs: the DEBUG windows' PC_KEY / PC_MOUSE replies, and the windows themselves.

## By keyboard alone, and what a press does (v261)

- A RIGHT CLICK NEVER GIVES THE BROWSER'S MENU, anywhere on the app (Firefox alone still shows its own on Shift +
  right click): a box that is typed into has the app's own Cut, Copy, Paste, Select all (the Menu key or
  Shift+F10 there too; an entry that cannot be done is dimmed and its hover says why), a link Open and Copy its
  address, chosen text Copy, a Terminal's pane Copy (the selected output) and Paste (sent to the board; the Menu key or Shift+F10 there too).
- A NUMBER TYPED ANYWHERE - a value's box over the code, an array's pane, a name's menu, a Breadboard part's value,
  an add-on's number setting - may be written $FF, 0xFF, 255, %1111_1111, 0b1111_1111 or in quaternary %%3333,
  with spaces or underscores. One that cannot be read is NOT written: its box says why and what was typed stays
  in it.
- A VALUE - its box over the code or its row in the debugger's panel, on the Virtual P2, the Virtual P1 and a
  real P1 alike: one click flips hex / decimal, a double click opens its field (in the panel by keyboard: Space
  flips, Enter or F2 opens), a right click gives its menu - Change its value..., Show in Memory, Copy its
  address and, on a Virtual chip, Stop when written, Log when written, Which writes... (the write-watch, v263). Its field reads one character too ("A"). A value that cannot be set flips too and says why. Resting on a box names the variable, the whole
  value of the cog pointed at, and these three. Boxes too long for their line (many cogs, a narrow page) are
  reached with the code's sideways bar.
- A WINDOW OF MEMORY IS DRAGGED TALLER FOR MORE ROWS (v269): the Memory window opens with 16 rows; drag its lower
  right corner down and it has as many rows as it is dragged to (4 to 64), kept for the next time. A page - the
  wheel, the arrows beside the address, the keys - is then what the window shows, and a jump from a name keeps the
  view while the value is between line 4 and four lines above the last. The same on the Virtual P2, the Virtual P1
  and a real P1 (there a taller window reads more of the chip at each look). A screen too short for the rows gives
  as many as it holds. An AI sets it with arrange (window "Memory", h in pixels). The memory in a P2's Flash,
  PSRAM and HyperRAM windows and in a P1's EEPROM window (8 rows as they open) is dragged the same way; the SD
  card's window is a whole sector, always.
- A NAME IN THE PANEL GOES TO THE MEMORY WINDOW (v268), on the three chips alike: a variable's or a pointer's to the
  hub's bytes; in a PASM cog a register's - a DAT label that is in the cog, or one of the cog's own (PAR, OUTA,
  PTRA...) - to THAT COG'S REGISTERS (the row's menu goes there too). What was gone to is marked by a wave of
  brightness until the next press (in the hub its name at the right too; among a cog's registers the long alone)
  and written IN THE COLOUR THE SYMBOL HAS IN THE CODE, all of it - a byte, a word, a long, the whole of an array -
  and the view moves only as far as it must: nothing if the value is on lines 4 to 12, else to line 4 or 12.
  EVERY NAMED VARIABLE IS WRITTEN IN ITS SYMBOL'S COLOUR, marked or not - its bytes, with a tint of that colour, and
  its name at the right: a method's parameters, result and locals, the object's VAR, and the open file's DAT
  variables. In a cog's registers each named register has its symbol's colour and its name in its hover. A label of
  several longs (buf res 8) is one row of the panel with its count and values. A register's name in the code has the
  same door in its menu.
- THE CODE: a right click gives its own menu - Cut, Copy, Paste, Select all (with nothing selected, Cut and Copy
  take the cursor's line); in a run, on a variable's name, the value's entries stand over them. The Menu
  key or Shift+F10 opens it at the cursor; the arrows, Enter and Esc work it. If the browser does not let the
  page read the clipboard, Paste says so: Ctrl+V always pastes.
- An array's pane: Enter or F2 in its table opens an element (Tab writes it and opens the next, Shift+Tab the one
  before), the wheel moves a page (Shift: one row), its hex button shows every element in hex or in decimal and
  the box over the name with it, a new pane opens clear of the open ones and a press brings one to the front.
- A press on a line's number is always its breakpoint; Ctrl+B does the same for the cursor's line. A right click:
  its cogs and its rule, where the space bar works a cog's chip. (Shift+click, the P1's watch mark, sets nothing in a
  P2 program: the status line says so.) Resting there says what the line has.
- THE APP'S SHORTCUTS WORK WHEREVER THE KEYBOARD IS, not only in the code: Ctrl+S, Ctrl+O, Ctrl+N, Ctrl+F, Ctrl+H,
  Ctrl+, and Ctrl+PageDown (the next tab). Ctrl+M takes the keyboard to the File menu; Ctrl+M again or Esc gives
  it back to the code. With two debuggers alive - the Virtual chip's and a real P1's - the debug keys (F5 to F7) act on the one whose tab was last chosen
  in the bottom panel (a small dot on that tab; the other session goes on); when a key cannot act, the status line says why.
- The menus (File, Edit, View, the Board menus): Down on a menu's button opens it, the arrows go along its rows,
  Right and Left go to the next menu, Enter chooses, Esc shuts it. With one open, the pointer over another opens it.
- The Find bar: Tab goes through every field and button and Esc shuts it from any of them; Ctrl+H goes straight to
  "Replace with" when there is something to find.
- The tabs: the tab in front is one stop of Tab; Left / Right bring the next file forward, Enter goes to the text,
  Shift+F10 gives the tab's menu. A right click anywhere on a tab, its close mark too, gives its menu. The
  control row's four buttons - Pins, Terminal, Messages, Listing - take Left / Right / Home / End; Enter or Space
  shows that pane under the row or puts it away.
- The app's own boxes (a question, Comment, Reset): Tab stays in the box, Enter presses the button that has the
  keyboard, Esc leaves; Reset opens on Cancel; their buttons are the app's own. A save that cannot be written
  says why and offers Save As.
- Styles (Ctrl+,) takes the keyboard: Tab goes through it, Enter opens a kind's row, Esc shuts it. On a small
  screen it scrolls, Save and its neighbours staying in sight; Revert, Defaults and Import ask first when a
  change is unsaved.
- The Messages list: a message that goes to a line is a stop of Tab and answers Enter; Up / Down go along them.
- THE DEBUGGER'S PANEL: a row is pressed anywhere along it - a pointer's row opens Memory there, a value's row is
  the value (its name: Memory). Tab stops once at each group - the cogs' chips, the pointers, each table - and the arrow keys move inside a group; Enter or Space
  presses a chip. F5, F6 and F7 work while a value's field is open (they leave it, nothing written). The app map:
  press anywhere along a row; by keyboard Up / Down and Home / End walk it, Left goes to the object and folds
  it, Right shows its methods. The call path's "..." list shuts on Esc. A double click on a divider (the bottom
  panel's, the app map's, the debugger panel's) gives its usual size back; the bottom panel's height is remembered. Its head stays one row: a long status is cut with dots and is whole in its hover.
- THE CHIP WINDOWS: a field that takes a number - a cog, a pin, a Memory address, Decode's and Monitors' pins -
  reads $FF, 0xFF, 255 and %1111_1111 (a bare number in an ADDRESS field is hex); what cannot be read stays in the
  field, its edge red, the reason in its hover. The Memory window's address: Enter or Tab goes there, Esc or a
  press elsewhere leaves it and nothing moves. The mouse wheel and the up / down keys step a cog's or a pin's
  field. Esc shuts Decode, Listen, Monitors, a pin's analog source and the Scope's trace list. Monitor... opens
  ONE box and a second press shuts it. A row's value flips hex / decimal on a click; a double click (or Enter)
  opens a row that is a cog's register (PTRA, PTRB and the other named registers of a P2 cog; OUTA, DIRA,
  FRQA / B, PHSA / B of a P1's) and on the Virtual chips the value typed is written to the cog. Memory's cells
  keep their single press. The "?" in the title bar of a window with a strip, and of a memory window, folds
  away its paragraph on how to read it.
- The Breadboard window: the arrows walk the parts, Enter opens the selected one's properties (as a double click or
  a right click does), Space works its switch or button, Up / Down turn its knob (Shift: 1%), Delete removes it;
  Ctrl+Z / Ctrl+Y take back and redo what was done there; Esc drops a knob being dragged, shuts a menu, leaves the
  properties writing nothing. Docked, it is no wider than its column: a wide circuit scrolls inside it and the
  rows' names stay at the left. Its picture is dark in every theme, as the Scope's screen. The "?" in its bar folds
  the paragraph under the picture. Which sub-circuits stand open is kept over a reload.
- An add-on's window: Esc in a setting's or a node name's box puts back what the program says. In the code window
  Tab indents; Esc, then Tab, leaves the box.
- EVERY WINDOW OPENS WHERE IT WAS LEFT: the Breadboard, the Add-ons window, the code window, each add-on's
  window, and a chip window that was dragged - that one also after the page is loaded again. No window is lost
  when the page is made smaller: a floating one is moved in whole. A window that is called up (Memory from a
  pointer of the panel) does not land on what called it.

## Buttons inside the windows (v215)

- The Scope: Stop / Run, Single (one capture at the next trigger), Force (capture now), Stack 4 (all four channels
  on, one above the other, 2 V/div each), Reset (every channel 500 mV/div, 0 .. 3.3 V filling the screen), Source
  (put or show the { scope } block in the program).
- The Breadboard: Add part, Examples, Delete, Make sub..., From drawing..., Source (under "More"
  what the bar has no room for: the last three first, then Examples and Delete), and "live" or "off" in its bar; a click selects a part, a double click or a right
  click opens its box - its values, then Apply, Delete part, Close. A part added from Add part is selected: Delete takes it out again, Enter opens its box.
- A Monitor: Crop (only the picture, without the blanking around it) and the 1 .. 4 zoom buttons; an HDMI monitor
  with sound has Play / Stop.
- An analog source on a pin (right-click a pin circle): its kind and values, and Remove.
- The SD card window: Add files..., Add folder... (with its subfolders), Load image..., Save image..., Format (an
  empty FAT32 card).
- Every window: detach, dock and close at the right end of its title bar, each 22 x 20, side by side.

## Your hands on THEIR Virtual P2 (live_p2, v201)

Everything a person does at the Virtual P2's bar you can do on their visible run, and read back: start, restart,
run, pause, stop; step (into / over / out / back / N clocks), debugger (where each cog is), breakpoints; open
any window named above; type into the Terminal; part (a knob, button, switch or light sensor of their
breadboard), input (a pin from outside), set_analog; scope_set and scope (what it captured: each channel's
lowest, highest and mean, the period); breadboard (their node voltages and LED currents); decoder and decoded;
board (fit chips, set the boot mode), boot, load_flash; card_files / card_read / card_put; flash_read; peek;
profile. So the boot path CAN be tried - on their run: board { flash: true, boot: 'flash' }, load_flash, boot.
Use them: look at their run before explaining it, and open the window you tell them to look at. The Terminal's
line is on P63 from the start of a run (idle high, as a Prop Plug holds it), so what is typed reaches a
receiver the program set up. A real board is never touched from here: a real P2 is loaded (Load RAM / Load Flash)
and its DEBUG read by the person - or, with their leave (AI Access > The real board), by YOU through the real_board
tool (v243): load compiles with DEBUG and loads its RAM, text / wait read what its debug() lines print, stop
resets it (the first call that touches the board asks the person at the top of the page: Allow or Not now), type queues the answers to its PC_KEY requests (a whole long each); the program must leave P62 / P63 alone (the debugger's). No debugger actions on a real P2 yet - but with the small MONITOR
you put in the program (bench_guide part tools, THE MONITOR) you have stops and memory on the silicon while DEBUG and its displays keep working:
mon(true) always stops, mon(1) .. mon(31) are NUMBERED BREAKPOINTS (v246) switched on and off by a mask while the program runs, mon(false) is a look
while it runs; at a stop or a look you read and write longs and send go. They are stops the source names, not breakpoints on any line. (For a P1 program real_board has the debugger too.)

## When to suggest what

- "Why is my pin doing that?" - the trace, the pin's Smart pin window, the Scope for a repeating waveform.
- Timing of a loop - Profile, or measure edges in a test run. A wrong value - Step and hover, Memory....
- A serial, SPI or I2C device - Decode... on the trace; your own decode tool in a test run.
- Video - Monitor... (and Colorspace... / Streamer... for how it is made). Sound - Listen....
- A USB host program - plug the keyboard in with Chips... (USB), type in the USB keyboard window (the Tools list's USB...).
- HyperRAM / HyperFlash code - fit the board with Chips... (HyperRAM), watch HyperRAM....
- Storage - fit the chip in Chips..., watch Flash... / SD card... / PSRAM...; files go on and off the card in its
  window; a real board's flash and card through Board memory....
- A circuit - the { breadboard } block; signals worth seeing - a { scope } block as well.
- Talking to the program - Terminal (P63 / P62), or DEBUG windows with PC_KEY / PC_MOUSE.
`,
'architecture/colorspace-converter.md': `# Colorspace converter (SETCMOD, SETCY, SETCI, SETCQ, SETCFRQ)

Category: Color Space Converter. Aliases: colour-space converter, CSC, YIQ, YUV, YPbPr, NTSC, PAL, composite,
S-video, VGA sync, chroma modulator, colorburst, Colorspace Converter window (was Colour converter), Colorspace… button (was Converter…).

Each cog has a colorspace converter between its four DAC channels and the pins. Its input is the cog's 32-bit DAC
word ("dac_in"): from SETDACS, or from the streamer while it runs (the streamer's output long). Its output replaces
that word, and the pins in DAC mode that follow this cog's DAC channels (WRPIN DAC mode with TT = %01, i.e.
P_DAC_xxx + P_CHANNEL, with the cog number in WRPIN bits 11:8) show it: a pin shows channel (pin & 3), so a block
of 4 pins base+0..base+3 shows dac0..dac3 (dac0 = byte 0 of the word, dac3 = byte 3).

The input word:
  bits 31:24 = R, 23:16 = G, 15:8 = B (unsigned 0..255)
  bits  7:0  = "p", a control / offset byte (sync and blank flags, see below)

## SETCMOD {#}D  (D[8:0])

  D[8]    1 = HDMI: the streamer's output goes through the TMDS encoder (separate from the converter)
  D[7]    HDMI pin order reversed
  D[6:5]  converter mode:
            %00  off: the DAC word passes straight through
            %01  VGA / YPbPr (SDTV, HDTV): dac3 = Y (or R), dac2 = I (or G / Pb), dac1 = Q (or B / Pr), dac0 = sync
            %10  NTSC/PAL composite + S-video: dac3 = composite, dac2 = composite, dac1 = chroma (C), dac0 = luma (Y)
            %11  NTSC/PAL composite on all four channels
  D[4]    1 = the matrix coefficients are signed (-128..+127); 0 = unsigned (0..255)
  D[3]    mode %01: add p (byte 0) to the Y output
  D[2]    mode %01: add p to the I output
  D[1]    mode %01: add p to the Q output
  D[0]    mode %01: invert the sync output

Turning the converter on (D[6:5] from %00 to non-zero) starts the chroma NCO from phase 0. Turning it off clears
it. Clocks: 2.

## SETCY / SETCI / SETCQ {#}D  (D[31:0]; use ## or a register for full values)

Each sets one row of a 3 x 3 matrix and an offset:
  bits 31:24 = R coefficient, 23:16 = G coefficient, 15:8 = B coefficient, 7:0 = offset
Coefficients are /128: 128 = 1.0 (unsigned), and with SETCMOD D[4] = 1 they are signed, so -128..+127 = -1.0..+0.99.
  Y = (R*yr + G*yg + B*yb) >> 7     (from SETCY)
  I = (R*ir + G*ig + B*ib) >> 7     (from SETCI)
  Q = (R*qr + G*qg + B*qb) >> 7     (from SETCQ)
The products are summed in 15 bits and the result is the 8 bits above bit 7 (it wraps; no clamping). Each output
byte is (offset + result) mod 256.

## Mode %01: VGA, YPbPr

  dac3 = CY[7:0] + Y (+ p if D[3])
  dac2 = CI[7:0] + I (+ p if D[2])
  dac1 = CQ[7:0] + Q (+ p if D[1])
  dac0 = $FF if (p[0] XOR D[0]) else $00     ← the sync channel: bit 0 of the DAC word is the sync bit

RGB VGA with a brightness scale (Chip's VGA driver; intensity = 0..128):
        setcy   ##intensity << 24       'R → dac3
        setci   ##intensity << 16       'G → dac2
        setcq   ##intensity << 08       'B → dac1
        setcmod #%01_0_000_0            'VGA mode: dac0 = sync from bit 0
The pins: base+3 = R, base+2 = G, base+1 = B, base+0 = H sync (a DAC pin used as a digital sync).

YPbPr (HDTV), signed coefficients, Pb/Pr centred on 128, the syncs come from p added to all three (D[3:1] = %111):
  s = 60                    'scales the DAC output (0..128; Chip's HDTV driver)
  cy_  long ((+27*s/128) & $FF) << 24 + ((+92*s/128) & $FF) << 16 + (( +9*s/128) & $FF) << 8 + 80    'Y, black at 80
  ci_  long ((-15*s/128) & $FF) << 24 + ((-49*s/128) & $FF) << 16 + ((+64*s/128) & $FF) << 8 + 128   'Pb
  cq_  long ((+64*s/128) & $FF) << 24 + ((-58*s/128) & $FF) << 16 + (( -6*s/128) & $FF) << 8 + 128   'Pr
        setcy   cy_
        setci   ci_
        setcq   cq_
        setcmod #%01_1_111_0
Tri-level sync is made by putting a signed sync level in p (e.g. -105 and +105 * s/128) while R, G, B are 0.

Standard matrices (rows Y, I/Pb/U, Q/Pr/V; columns R, G, B), times 128 for the coefficient bytes:
  RGB:          1 0 0 / 0 1 0 / 0 0 1
  YPbPr HDTV:   +.213 +.715 +.072 / -.115 -.385 +.500 / +.500 -.454 -.046
  YPbPr SDTV:   +.299 +.587 +.114 / -.169 -.331 +.500 / +.500 -.419 -.081
  YIQ NTSC:     +.299 +.587 +.114 / +.596 -.274 -.322 / +.212 -.523 +.311     (I, Q rows times 0.607, see below)
  YUV PAL:      +.299 +.587 +.114 / -.147 -.289 +.436 / +.615 -.515 -.100     (U, V rows times 0.607)

## Modes %10, %11: NTSC / PAL

The luma, by the two low bits of p:
  p[1] = 1          luma = 0                      sync tip
  p[1:0] = %01      luma = CI[7:0]                blank level (used for blanking and during the colorburst)
  p[1:0] = %00      luma = CY[7:0] + Y            the picture (CY[7:0] = the black level)
The chroma: (I, Q) is rotated by the chroma NCO's phase in a CORDIC, giving iq, a signed 8-bit subcarrier sample.
The CORDIC has a gain of 1.646, so the I and Q (or U and V) coefficients must be prescaled by 1/1.646 = 0.607.
  composite = luma + iq
  chroma (S-video C, mode %10's dac1) = CQ[7:0] + iq    (CQ[7:0] is usually 128, the C signal's centre)
The chroma is made from whatever R, G, B are in the word, also during blanking: during the colorburst, put the
burst's colour in R, G, B with p = %01, e.g. NTSC burst = $809000_01 (Chip's driver), which gives the -U phase
(180°) at about 40 IRE p-p. With R = G = B = 0 there is no chroma (and no burst: a TV then shows black and white).

## SETCFRQ {#}D: the colour subcarrier

The NCO's 32-bit phase goes DOWN by D every clock: subcarrier = D / 2^32 × clock frequency. In Spin2:
  cf := 3_579_545 frac clkfreq          'NTSC  (PAL: 4_433_618)
        setcfrq cf
SETCFRQ while the converter runs keeps the phase continuous. The streamer's pixel clock (SETXFRQ) should be an
exact multiple / ratio of the line so the subcarrier is locked to the lines (227.5 cycles per NTSC line,
283.7516 per PAL line).

PAL: V alternates in sign every line: keep two SETCQ values, the normal Q (V) row and the negated one, and switch
between them in the H sync code, e.g.
        bitnot  md_,#31     wcz     'alternate every line
  if_nc setcq   cq_
  if_c  setcq   ca_                 'V row negated

NTSC levels (Chip's driver, for a 75 Ω DAC at 2.0 V full scale, which the 75 Ω TV load halves): in IRE with
blank = 40 and peak = 180, scale = 127 / 180 × 128;
  CY[7:0] = black = round(scale × 2 × 47.5 / 180), CI[7:0] = blank = round(scale × 2 × 40 / 180), CQ[7:0] = 128.
  Y row = scale × (.299, .587, .114); I row = scale / 1.646 × (.596, -.274, -.322); Q row = scale / 1.646 × (.212, -.523, .311)
  setcmod #%11_1_0000      'composite on all four channels, signed coefficients
The pin: P_DAC_75R_2V + P_CHANNEL with the cog number in bits 11:8 (WRPIN), then DIRH.
The streamer then sends commands whose immediate data is the p byte: #2 during sync, #1 for blank, the burst colour
long during the burst, and the pixels (e.g. LUT longs with RGB in bytes 3..1 and p = 0) for the picture.

## Timing

The converter is a pipeline: its output reaches the DAC pins 5 clocks after the DAC word goes in (products, sums,
[14:7], alignment, the output register; the p byte is delayed 4 clocks to match). The chroma NCO is held at 0 while
the converter is off and steps down by SETCFRQ every clock from the first clock it is on; SETCMOD / SETCFRQ take
effect on the clock after the instruction's first.

The pipeline's registers only clock while the converter is on. Turned off (SETCMOD D[6:5] = %00), the pins get the
DAC word straight away and the pipeline keeps what it last held; turned on again, the pins take the converter's
output at once: the held output register on the first clock, then levels made from the held stages (with the new
settings) until the new word gets through on the 6th. In composite modes the first three keep the chroma rotation of
their own clocks before the stop, the next two are rotated by the NCO's 0 and -SETCFRQ. After reset everything held
is zero: the first clock is 0, then black (SETCY's low byte) with no chroma. A cog that stops or
restarts has SETCY / SETCI / SETCQ / SETCFRQ / SETCMOD (and the HDMI bits) cleared (cog_csc.sv: !ena).

## In this simulator

All modes reach the pins with the converter's 5-clock pipeline (checked against cog_csc.sv / cog_csc_mod.sv clock
by clock). Mode %01 is exact at the pins. Modes %10 / %11 are rebuilt bit for bit (matrix, CORDIC, NCO, SETCQ per
line) for the NTSC / PAL monitor, which decodes the composite signal, and for the pin trace, which draws the
composite pins' real waveform (chroma included, every clock when zoomed in) over the last ~15 ms; further back it
draws each level's chroma swing as a band. inspect_run's DAC levels for those pins are [clock, luma, lowest,
highest]: the subcarrier swings the pin between lowest and highest. A VGA or component monitor watching such a pin
sees the subcarrier too (each pixel takes the composite level at its own clock); Listen hears the luma (the chroma
is far above audio). Turning the converter on is modelled register by register: the pins' levels and the trace's
waveform show the held registers' output clock by clock (the DAC word over those 5 clocks before a stop is taken as
the one at the stop), and the trace draws no composite waveform while the converter is off.

## The Colorspace Converter window (titled "Colour converter" before v242; its button is "Colorspace...")

The Tools list's "Colorspace…" button ("Converter…" before v242) opens a window on a cog's converter (each click another, on the next cog
with its converter or HDMI on); the Streamer window's Scene shows a "colour converter" stage after its "out to" box
whenever SETCMOD has the converter or HDMI on, and a click on it opens the same window. Like the Streamer window it
has two views, remembered per window, a cog picker, a span (the last 16 .. 65536 clocks; the scroll wheel over the
rows steps it) and the Speed menu.
- bench/converter-modes.spin2 (v103) runs the converter every way SETCMOD sets it, 14 lines of a table, a click on P0
  stepping to the next (its number on P56..P63): off with SETDACS levels and with the streamer's colour bars; VGA
  with an identity matrix, the sync inverted (D[0]), the p byte added to all three channels and to Y only (D[3:1]);
  signed Y Pb Pr (D[4]); one SETDACS colour through the matrix; composite + S-video and composite (NTSC), composite
  of one SETDACS colour, the PAL carrier; HDMI and HDMI with its pins reversed (D[8], D[7]) on P8..P15. The bars are
  a long a sample, R G B in bytes 3 2 1 and the p byte (bit 1 sync, bit 0 blank) in byte 0, 16 clocks a sample.
  Open "Colorspace…" and "Streamer…" beside it; the VGA, NTSC and HDMI monitors find the picture by themselves.
- HDMI sound (v122). HDMI carries sound in "data islands" in the blanking; the P2's HDMI encoder only makes pixels
  and passes raw symbols (a streamer long with bit 1 set: red D[31:22], green D[21:12], blue D[11:2], each 10 bits,
  bit 0 out first), so a program builds the islands itself. bench/hdmi-audio.spin2 is the example: 640 x 480 colour
  bars at 250 MHz (10 clocks a pixel), cog 1 streaming the picture and each line's island from a hub buffer
  (X_RFLONG_32P_4DAC8 through RDFAST, 68 longs), cog 0 building the next line's island (about 5000 of the line's
  8000 clocks) when cog 1's ATN says a line has begun. An island: 8 control characters with CTL0 and CTL2 high
  (green %01, red %01: the preamble), a 2-character guard band (green = red = %0100110011, blue = TERC4 of %11vh),
  packets of 32 characters, the guard band again. In a packet every channel is a TERC4 symbol (4 bits): blue =
  bit 3, header bit n, VSYNC, HSYNC; green bit k = bit 2n of subpacket k; red bit k = bit 2n+1. A packet is a
  3-byte header + 8 check bits and four 7-byte subpackets + 8 check bits each (BCH, 1 + x^6 + x^7 + x^8:
  check = (check >> 1) ^ $83 when check[0] ^ bit). Audio sample packet: header $02, byte 1 bits 3:0 = which
  subpackets hold a sample, byte 2 bits 7:4 = channel status block start; a subpacket = left 24 bits, right 24
  bits, then V U C P for left and right (P: even parity). Audio clock packet: header $01, CTS then N (20 bits
  each, high byte first), 128 x fs = pixel clock x N / CTS (48 kHz at 25 MHz: N 6144, CTS 25000). AVI InfoFrame
  $82, Audio InfoFrame $84. Before picture: 8 characters with CTL0 high, then a 2-character video guard band.
  The HDMI monitor decodes the islands (sync is taken from blue inside them too): under the picture it shows the
  rate (from N / CTS, else the channel status, else counted), the sample size, the seconds decoded and a Play
  button; its hover text has the packet counts, the InfoFrames and the errors (wrong check bits, parity, a symbol
  that is not TERC4, an island cut short or without its preamble). Bad packets are left out, not corrected.
  "Listen…" lists the monitor's sound as a source too. Not run on a real display yet.
- Scene (the default): "DAC channels in" (the R, G, B bytes as a colour and the p byte in words: sync / blank /
  visible, and where the word comes from: the streamer's mode, a link to its window, or SETDACS) → the matrix (the
  three rows' coefficients as the converter takes them, signed or not, each row's sum ÷ 128 and its offset) → in the
  composite modes the carrier (its phase as a wheel, its frequency from SETCFRQ, the chroma's amplitude) → "out to":
  a row per channel X3..X0 with what it carries (Y / R, I / G, Q / B, sync; composite, chroma, luma), what it is made
  of, its level now (and volts at its pin), its swing with the carrier, and its pins (a click: the pin's Smart pin
  window). The sample shown is the one at the pins now, which went in 5 clocks ago. Rows under it: the colour going
  in, p, the carrier's phase, and each output as a level (a band where the chroma swings within a column). Off, it
  says so and shows the channels passing through. With HDMI on, a box lists the eight TMDS pins (R±, G±, B±, CK±) in
  SETCMOD D[7]'s order.
- Details: cmod's bits, the rows for R / G / B in, p, the y / i / q registers, the carrier and all four outputs, and
  every register by cog_csc.sv / cog_csc_mod.sv's names (cy, ci, cq, cfrq, phs, the nine products, the sums, yx ix qx,
  y i q, the p delay, the rotator's rx2 ry2 ra2 / rx4 ry4 ra4, dac_csc, dac), the mode in words, the cog's last
  converter instructions.
It is replayed register by register over the clocks shown: dac_in from the streamer's replay, the settings from the
cog's own SETCMOD / SETCY / SETCI / SETCQ / SETCFRQ instructions (each from the clock after its instruction), the
carrier's phase from the simulator's. "exact" when paused; if the converter was turned off inside the clocks shown,
the carrier's phase before that is taken from 0. The HDMI encoder is not replayed (the HDMI monitor shows its picture).
`,
'guides/video-drivers-chip.md': `# Chip Gracey's P2 video drivers: what they show

Aliases: NTSC, PAL, composite, VGA, HDTV, YPbPr, text driver, bitmap, interrupt-driven video, REGEXEC ISR,
streamer-empty interrupt, XMT. See architecture/colorspace-converter.md for the converter itself.

## Drivers (all run in the simulator, which shows them on its monitors)
- NTSC_PAL.spin2 (8bpp LUT bitmap, own cog): start(pal, interlaced, x_total, x_pixels, x_tweak, y_pixels, y_tweak,
  palette, bitmap, pin). pal = 0 NTSC, 1 625-line PAL, 2 621-line PAL (310 lines per field, slightly faster).
  x_total = pixel periods per line (at least 1.25 × x_pixels); the dot clock is x_total per line exactly, so the
  subcarrier is locked: dotf = x_total × fsc × 4 / (cycles per line × 4), xf from it with FRAC so there is no dot crawl.
  Palette longs are $RR_GG_BB_00 (the demo shifts a .bmp palette left 8). Interlaced: y_pixels doubled.
- NTSC_PAL_4bpp_interrupt.spin2: the same, 4bpp, but the video runs as an INT1 interrupt service routine INSIDE the
  Spin2 cog, beside the interpreter (no cog of its own). See "video from an ISR" below.
- NTSC_256_x_192.spin2 / _interrupt.spin2: bare PASM, NTSC 256 × 192 × 8bpp LUT, 400 pixels per line,
  _clkfreq = 3_579_545 × 85 so everything divides evenly:
    f_xfr = f_pixel / clkfreq × $7FFF_FFFF (SETXFRQ: the streamer NCO is 31 bits)
    f_csc = f_color / clkfreq × $7FFF_FFFF × 2 (SETCFRQ: 32 bits)
  The bitmap is placed at $1000 with its palette at $1000-$400 (ORGH $1000-$436 then FILE "x.bmp").
  Lines: m_rf = $7F08_0000 + 256 (RFLONG 8bpp through the LUT), blanks/syncs $7F01_0000 + n with #0 / #1 / #2 (the p
  byte: picture / blank / sync), burst $507000_01.
- VGA_640x480_text_80x40, VGA_1280x1024_text_160x85 (108 MHz pixels, _clkfreq >= 216 MHz), HDTV_1920x1080_text_240x90,
  HDTV_1920x1080_text_135x160 (a portrait-monitor layout: text runs up the screen; 1139 lines per frame, which TVs
  accept): text in a byte screen, font in the LUT, 1-bit pixels via $0F0C_0000 + n (LUT $180/$181 hold the two colours;
  BITC on the mode long picks the colour pair from the character's msb). VGA uses the converter's RGB mode; HDTV uses
  YPbPr with tri-level sync made from signed p values (sync_color2/3 = ∓105 × s / 128).
- Each takes a base pin of 4 (VGA: base+0 H sync, +1 B, +2 G, +3 R, V sync on base+4; HDTV: +1 Pr, +2 Pb, +3 Y).

## Video from an ISR beside Spin2 (NTSC_PAL_4bpp_interrupt)
- PUB start fills a parameter block, then pr0 := @params and REGEXEC(@chunk): the chunk (two header words: first
  register, register count; code ORG $030) is loaded into the Spin2 cog's free registers ($000..$11F) and called.
- The setup sets the converter and DAC pin, then
      mov ijmp1,#field_         'where the ISR starts
      setint1 #10               'INT1 on event 10, XMT: the streamer took its buffered command (room for the next)
      _ret_ xcont #10,#0        'a first short command starts the chain; return to Spin2
- The ISR gives the streamer one command per interrupt and then RESI1 ("resume": CALLD IJMP1,IRET1 WCZ), so the next
  interrupt continues right after it, with the ISR's own C and Z (an interrupt entry is CALLD IRETx,IJMPx WCZ, which
  loads C/Z from IJMPx[31:30]). Flags tested after a RESI1 are the ISR's, not Spin2's.
- The pixel loop uses ALTS x,pindex (pindex = 1<<9 + buffer: S = buffer + x, then x += 1) to feed 8 pixels per command.
- The palette goes into LUT $000..$00F (SETQ2 #$10-1 / RDLONG 0,pl_), which the interpreter leaves free.
- The Spin2 program must keep running (if it returns, the cog stops and the video with it). Spin2's bytecodes run
  under XBYTE / SKIPF patterns; on silicon the pattern waits while an ISR runs, so the ISR is unaffected. The longest
  interrupt delay comes from Spin2's CORDIC operations (the interpreter puts them in REP blocks, which hold interrupts
  off); the demo multiplies in its main loop to show the driver copes.
- The pure-PASM version (NTSC_256_x_192_interrupt) does the same with the cog's main program free (it toggles P0).

## Old files and new keywords
These drivers are from 2021; their label "field" is now a Spin2 keyword (FIELD[...]), so current compilers stop at
it ("Expected a unique name ..."). Rename the label (e.g. field_) and its JMPs, and they build and run unchanged.
`,
'architecture/pin-input-modes-sim.md': `# The pins' input modes in the simulator (WRPIN %M: logic, Schmitt, comparators, feedback)

Category: Simulator. Aliases: P_SCHMITT_A, P_SCHMITT_A_FB, P_SCHMITT_B_FB, P_COMPARE_AB, P_COMPARE_AB_FB, P_LEVEL_A,
P_LEVEL_A_FBN, P_LEVEL_B_FBP, P_LEVEL_B_FBN, P_LOGIC_A_FB, P_LOGIC_B_FB, P_SYNC_IO, P_INVERT_IN, P_INVERT_OUTPUT,
Schmitt trigger, hysteresis, comparator, level comparator, feedback, relaxation oscillator, pin threshold.

WRPIN D[20:8] (%M) picks what feeds IN and what drives the pin (datasheet: "Equivalent Schematics for Each Unique I/O
Pin Configuration"):

| M[12:9] | constant | IN is | the pin drives (DIR high) |
| %0000 | P_LOGIC_A | pin > 1.545 V | OUT |
| %0001 | P_LOGIC_A_FB | pin > 1.545 V | IN's source (feedback: a latch, or with P_INVERT_OUTPUT an oscillator) |
| %0010 | P_LOGIC_B_FB | the neighbour (P0/P1, P2/P3, ...) > 1.545 V | the neighbour's level (a repeater) |
| %0011 | P_SCHMITT_A | pin, Schmitt: high above 2.06 V, low below 1.12 V | OUT |
| %0100 | P_SCHMITT_A_FB | pin, Schmitt | the Schmitt's output (inverted: a relaxation oscillator) |
| %0101 | P_SCHMITT_B_FB | the neighbour, Schmitt | the Schmitt's output |
| %0110 | P_COMPARE_AB | pin > neighbour | OUT |
| %0111 | P_COMPARE_AB_FB | pin > neighbour | the comparison |
| %1100 | P_LEVEL_A | pin > level | OUT through 1.5k |
| %1101 | P_LEVEL_A_FBN | pin > level | NOT the comparison through 1.5k (it dithers round the level) |
| %1110 | P_LEVEL_B_FBP | neighbour > level | the comparison through 1.5k |
| %1111 | P_LEVEL_B_FBN | neighbour > level | NOT the comparison through 1.5k |

The level is M[7:0] (D): about D/256 x 3.3 V (WRPIN(pin, P_LEVEL_A | 128 << 8): 1.65 V). In the logic modes M[8] = C
(P_SYNC_IO: IN and the output a clock later, registered), M[7] = I (P_INVERT_IN), M[6] = O (P_INVERT_OUTPUT, also on
smart pin outputs), HHH / LLL the drive strengths (fast, 1k5, 15k, 150k, 1 mA, 100 uA, 10 uA, float).

Measured on a P2 Edge (benches 52-54) and simulated that way:
- thresholds: logic 1.545 V (no hysteresis), Schmitt 2.06 V rising / 1.12 V falling, the comparators no offset of
  their own (two DACs used to test them differ by a few mV), the level D x 3.3 / 256 within ~3 mV.
- per pin they differ (bench62, P0..P3 through the jumpers): logic 1.540 .. 1.568 V, Schmitt rising 2.050 .. 2.064 V,
  falling 1.121 V on all four (within 0.5 mV), the level comparator -1 .. +5 mV off its curve. With the Pins setting
  'chip' P0..P3 have these (other pins weren't measurable: no jumpers there); 'random' draws every pin with those
  spreads (sd: logic 13 mV, Schmitt rising 7, falling 0.5, level 3).
- drive strengths: the same in the logic modes as in ADC mode (bench61, every strength, high and low): 1k5 ~1.3k,
  15k ~13k, 150k ~140k ohms; 10 uA ~10.5 uA (10.4 at 1.8 V of headroom, 11.1 at 3.1 V), like ~48k within ~0.5 V of
  its rail (bench67: its edges slow down past ~2.5 V); 100 uA ~111 uA, like ~7.4k within ~0.8 V of its rail; 1 mA ~1.08 mA
  while it has over ~1.3 V of headroom, then like ~1.2k to its rail (0.76 mA at 0.9 V, 0.34 mA at 0.36 V).
  While a node moves, the current drives deliver a little less than their static current (bench69): 100 uA's edges
  match ~104 uA, 10 uA's ~10.3 uA (1 mA's its static 1.08). A P_LOGIC_B_FB repeater driving its pin through 1k5 / 15k
  acts ~20% stronger than the same resistor driven from OUT (bench53 / bench66 repeater edges; the comparators' FBP /
  FBN don't).
- a DAC pin's own IN never follows its DAC level (it reads 0, or its ADC's bits with OUT high): a DAC pin can't
  measure its own logic threshold.
- delays past plain logic: P_SYNC_IO +1 clock; Schmitt ~1.6 ns; the comparators ~8-47 ns (longer the further the
  input was past the threshold the other way before it crossed: a 0-3.3 V step through a 0.41 V level is ~12 ns
  rising and ~37 ns falling; slow ramps ~45 ns). That recovery is the level comparator's apparent rise / fall
  asymmetry (bench66, 100..250 MHz): through level 64 a step rises in ~13 ns and falls in ~27 ns, level 192 the
  reverse, level 128 ~18 ns both ways. A comparator with P_SYNC_IO is +1 clock less ~2.5 ns (its register takes the
  comparator before the unclocked path reaches IN). The pin comparator (P_COMPARE_AB) is as fast as the level
  comparator at the same threshold when the adjacent pin is held stiffly (a 124R / 75R DAC), and ~2.5 ns slower
  against a 990R or 600R DAC (~0.5 ns when the threshold is near the rail the edge leaves; ~4 ns for a slow 1k5
  edge): the pin's edge couples into the adjacent pin's node (~5 pF between neighbouring pins / jumpers) and moves
  the reference with it until the DAC pulls it back (bench76). A P_SYNC_IO pin's output, as a breadboard sees it, is a clock
  after the pin's OUT / DIR change.
- a pin's own capacitance ~19 pF plus its receiver's (~22 pF with a Schmitt; a jumpered pair ~48 pF: bench69's 150k edges
  on a bare pin and on the pair, ~2.55x apart): a Schmitt feedback pin with P_INVERT_OUTPUT oscillates at
  ~280 kHz through 150k, ~2.8 MHz through 15k, ~250 kHz on 10 uA; with P_SYNC_IO and a fast drive it toggles every
  clock; P_LOGIC_A_FB without inversion holds its level (a keeper); P_LEVEL_A_FBN at level D sits round D/256 x 3.3 V
  with IN high about 1 - D/256 of the time.

How: pins in these modes (and the neighbours and jumpered pins they involve) are nodes of the breadboard's solver
(voltages over time, with their capacitance); a source on the pin (setSource), a DAC, a jumper or breadboard parts
all reach them as voltages, so a Schmitt trigger on an RC, a comparator against a pot, or a 1-pin delta-sigma loop
work as on the chip. The trace shows such a pin's voltage (labelled with its mode). Plain logic pins stay digital.
`,

'architecture/adc-pins-sim.md': `# ADC pins: per-pin spread, step response and overdrive (measured on a P2 Edge, bench55-57)

Per-pin spread (SINC2, 8192 clocks, 200 MHz, all of P0..P55 on Chip's P2 Edge):
- GIO reads 2258 .. 3286 counts of 16384 (sd 221), VIO 13092 .. 13965 (sd 192), FLOAT (P_ADC_FLOAT) each pin's own
  midpoint (GIO + VIO) / 2 within ~27 counts. The span VIO - GIO varies ~1% (sd 102): each pin's gain.
- The same within ~20 counts at 20 MHz, and steady over a run. So: calibrate each pin against its own GIO and VIO.
- Input load (bench67): in 1x ADC mode the pin loads its own node like ~540k to VIO / 2 (the modulator's input
  resistor). The pin's own 150k drive to GND reads ~0.33 V, 15k ~40 mV; a 10 uA drive with nothing else on the node
  stops ~0.14 V off its rail. Higher gains load the node harder (bench68: a DAC near VIO / 2 through 990R vs 124R):
  3x ~380k, 10x ~46k, 30x ~17.5k, 100x ~5.6k (about 550k / gain from 10x up), each to within a few mV of VIO / 2. So
  at 100x a source of even 1k reads ~15% low in gain: drive a high-gain ADC pin from a low impedance (124R / 75R DAC,
  or a buffered source), or calibrate it through the same source. GIO / VIO / FLOAT don't connect the pin at all.
  The simulator includes these loads in every gain (P2_ADC_RIN / _RIN3 / _RIN10 / _RIN30 / _RIN100 to change them).
  Through a 990R source the gains read 3.17 / 9.72 / 29.6 / 80.9 (bench48); taking the load out, the amplifier's own
  are ~3.18 / 9.93 / 31.3 / 95.2, close to the nominal 3.16 / 10 / 31.6 / 100. The load returns to the pin's own null
  (VIO / 2 less its input offset), not exactly VIO / 2: a high-gain pin's null doesn't move with the source resistance.
- Near GND the 1x transfer bows (bench70: a 124R DAC swept 0 .. 3.3 V into P2 and P3): from GND up to ~0.6 V both pins
  read as if the input were ~5 mV higher (~18 counts of an 8192-clock SINC2), fading out by ~1.25 V. So calibrating
  against GIO alone puts readings near GND ~5 mV high; a two-point calibration should use a low point near the
  signal's range, not GIO.
- The offset is mostly after the gain stage: a pin's null (the input that reads half scale) moves as 1 / gain from 1x
  to 100x, plus a few mV at the input (P0..P3: -12 .. +0 mV, including the DAC's own error).
- In the simulator: the Virtual P2 bar's Pins setting (P2.setAdcSpread 'chip' | 'random' | 'off'; the assistant's
  test_program adc_spread). 'chip' gives P0..P55 as measured; 'random' draws each pin (seeded) with those spreads.
  The same setting shifts each pin's input thresholds (see pin-input-modes-sim.md).
- DAC levels per pin (bench62: every pin's 990R DAC at levels 16 / 128 / 240 read by its own ADC): once each pin's
  ADC spread is taken out, the DACs agree within ~4 mV (sd), no more than the ADC references drift: no per-pin DAC
  spread is modelled.

Step response (raw-bitstream smart mode, a DAC on P0 stepped by DRVH through the P0-P2 jumper):
- The bits follow a step within a few clocks: the pad's references (WRPIN GIO <-> VIO) at once, a 990-ohm DAC
  through the jumpered pins' ~48 pF (an RC of ~50 ns: 1 clock at 20 MHz, ~10 at 200).
- Overdriven (a level past full scale at 10x or 100x), the modulator's integrator winds up to its rail; back in
  range the bits stay stuck until it has unwound: ~0.5 us at 100x (11 / 43 / 105 clocks at 20 / 80 / 200 MHz), ~1.1 us
  at 10x from slightly past full scale. Then the density is right at once.
- A SINC / raw smart pin's period starts when DIR goes high (3 clocks after the instruction), not at WRPIN; a WRPIN that
  keeps the smart mode (changing the ADC's gain or reference) doesn't restart it.
`,
'architecture/dac-modes-sim.md': `# The DAC modes and a DAC pin's own ADC (measured on a P2 Edge, bench60)

Category: Simulator / pins. Aliases: P_DAC_990R_3V, P_DAC_600R_2V, P_DAC_124R_3V, P_DAC_75R_2V, DAC output resistance,
DAC full scale, DAC settling, BIT_DAC, DAC ADC, OUT enables ADC, P_DAC_DITHER_PWM, P_DAC_DITHER_RND, 16-bit DAC, audio,
sound quality, which dither mode.

Measured on Chip's P2 Edge (P0 the DAC, jumpered to P2's 1x ADC; 20 / 80 / 200 MHz) and simulated that way:

| WRPIN mode       | output resistance | open-circuit full scale (level 255) |
|------------------|-------------------|-------------------------------------|
| P_DAC_990R_3V    | 990 ohms          | 3.300 V                             |
| P_DAC_600R_2V    | 573 ohms          | 1.884 V (not 2.0)                   |
| P_DAC_124R_3V    | 110 ohms          | 3.300 V                             |
| P_DAC_75R_2V     | 67 ohms           | 1.992 V                             |

- Each is linear in the level (V = full scale x level / 255) within a few mV. The 2 V modes behave as the 3.3 V
  ladders with a shunt to GND (990 || 1.32k, 110 || 168), so their full scale sags a little below 2 V unloaded.
- Into a load, a DAC pin is that voltage behind that resistance (a 75 ohm video load on the 75R mode halves it).
- A step into a jumpered pin follows an RC curve: the resistance above times the pair's ~48 pF (990R ~48 ns, 600R
  ~29 ns, 124R ~6 ns, 75R ~4 ns); a logic input on the other pin sees the step when the node crosses its 1.545 V
  threshold (a 600R level of 204 is 1.51 V there: never high). Within a clock of silicon at 20 / 80 / 200 MHz.
- A DAC pin's own ADC (OUT high, smart pin off or a DAC dither mode with TT < %10) is the pin's ordinary 1x ADC on
  its own node: a jumpered pin's drive pulling the node shows in it, as do an analog source and the breadboard. It
  has the measured modulator (lag, flicker noise) and the pin's own offset / gain (the "like Chip's P2 Edge" spread:
  P0 reads ~10 counts above P2 at GND, ~65 at VIO). Count its bitstream with a SINC smart pin on a neighbour
  (P_MINUS1_A | P_ADC on the next pin, say). OUT low: IN reads 0.
- The 1 mA drive against these resistances (bench61): ~1.08 mA with over ~1.3 V of headroom, like ~1.2k to its rail
  below that; simulated so (within ~140 counts at the knee, where silicon's curve is round). Per-pin DAC levels:
  within ~4 mV of each other (bench62), not modelled.

## Sound from a DAC pin: use P_DAC_DITHER_PWM, with a period that is a multiple of 256 clocks (Chip Gracey, 28 Nov 2026)

Both dither modes make a 16-bit level (WYPIN's Y[15:0]) from the 8-bit DAC by switching the pin between two ADJACENT
DAC levels. From the chip's designer:
- P_DAC_DITHER_PWM gives MUCH BETTER SOUND than P_DAC_DITHER_RND, because it makes far fewer transitions.
- Set P_DAC_DITHER_PWM's sample period (X[15:0], in clocks) to a MULTIPLE OF 256 CLOCKS: each period then sees only
  2 transitions between the adjacent DAC values. That means less noise, and the pin's propagation asymmetries (a
  rising step and a falling step not being alike) are not amplified.
- P_DAC_DITHER_RND switches far more often - on any clock, at random - so there is more switching noise and those
  asymmetries ARE amplified.
So for audio: pinstart(pin, P_DAC_DITHER_PWM | P_DAC_990R_3V | P_OE, 256, 0) (or 512, 768 ... clocks for a slower
sample rate), then WYPIN each new 16-bit sample; the pin takes a new Y at the start of its next period, and raises IN
each period, which is the program's sample clock.
In this app the simulated levels of both modes follow the chip's Verilog clock by clock; the difference in SOUND
QUALITY above is analog (noise, edge asymmetry) and is not modelled - Listen and the sound check play both alike.
`,
'architecture/other-output-rnd.md': `# The OTHER output (TT = %1x), differential pairs, pin noise and GETRND (measured on a P2 Edge, bench58)

Category: Simulator / pins. Aliases: P_TT_10, P_TT_11, OTHER, differential output, noise pin, GETRND, xoroshiro128,
HUBSET seed, BIT_DAC, out_adj.

What a pin outputs with TT = %1x (smart pin off, or a smart mode that doesn't drive its own output):
- An odd pin outputs NOT its even neighbour's output state (out_loc): the neighbour's OUT, its smart output (an NCO,
  PWM, serial transmitter ...) or its own OTHER, taken before the neighbour's P_INVERT_OUTPUT. OUT counts only from
  cogs with the neighbour's DIR high (see below): with no DIR set the odd pin outputs high. On silicon the pair
  switch on the same clock at 20, 80 and 200 MHz: a differential pair from one OUT bit or one smart pin.
- An even pin outputs its own noise bit: bit [pin] of the hub's 64-bit random output x, inverted on some pins
  (hub.sv pin_rnd), a new one every clock. Its odd neighbour then outputs the inverse.
- In DAC mode with the smart pin off, TT = %11 picks BIT_DAC's level by OTHER (TT = %10 by OUT): an odd DAC pin
  follows NOT its neighbour; an even one dithers between its two levels by the noise (an ADC reads their mean).
- OUT bits count only where the same cog's DIR bit is high (cog.sv pin_out = DIR AND OUT, then ORed across the
  cogs): a cog toggling OUT on a pin only another cog has DIR set on moves nothing, and nothing reaches an odd
  neighbour either.

The random generator (hub_rnd.sv): xoroshiro128** [24,16,37], stepped every clock from reset, x = 9 * rotl(5 * s0, 7).
- Each cog's GETRND (and WAITX WC/WZ, DIRRND/OUTRND/DRVRND, BITRND) reads its own fixed selection of 32 of x's 64
  bits (some inverted), from the same x on the same clock: on silicon seven cogs' GETRNDs on one clock agreed bit for
  bit, and the generator's state worked back from them predicted every pin's noise bit for 512 clocks.
- A pin's noise bit shows on INA 7 clocks after a GETRND on the same x would (8 at 200 MHz, the pad's extra clock).
- HUBSET ##$8000_0000 | D puts {1, D[30:0]} into half the state on its clock; the sequence depends on the clock
  count since reset, so on a chip it is different every boot.
- In the simulator all of this is exact; it starts from reset at clock 0 (a chip's sequence starts wherever its boot
  left it). Noise pins are taken as their mean where an ADC or a DAC level reads them.

Also seen: undriven P2 pins hold the last level they were driven to (no pull); the simulator reads them as low.
`,
'architecture/hub-fifo-timing.md': `# Hub timing with the FIFO: RDFAST, hub-exec, RDLONG / WRLONG and the CORDIC (measured on a P2 Edge, bench78 / bench79)

Each cog gets one hub slot per long address every 8 clocks (address bits 4:2 pick the slot). A RDLONG takes 9 clocks
plus the wait for its address's slot (9 .. 16), a WRLONG 3 plus the wait (3 .. 10). Two things make them slower.

**The FIFO goes first.** RDFAST, and hub-exec (which fetches its instructions through the same FIFO), read hub memory
on their own: the FIFO takes the next long whenever that long's slot comes round and it is not full, and since the
next long's slot is the next clock, it reads on consecutive clocks. Cleared by RDFAST or by any branch into hub code,
it takes 19 longs on 19 clocks in a row; later, each time the program has used 6 longs, about 6 more. On a clock where
the FIFO reads, a RDxxxx / WRxxxx of the same cog cannot: it waits 8 clocks for its slot to come round again
(cog_mem.sv: slow_rd = !fast_rw && slow_slot ...). So:

- RDFAST itself takes 10 clocks plus the wait for its start address's slot: 10 .. 17 (2 with D[31] set: no wait).
- A RDLONG in the 20 or so clocks after a RDFAST or a branch into hub code takes up to 8 clocks more (15 .. 22
  right after RDFAST); the same for WRLONG, and a SETQ block loses 8 clocks for each long whose slot is taken.
- In hub-exec every instruction uses a long, so the FIFO tops up every 6 instructions: a hub-exec loop of RDLONGs
  sees one in three of them 8 clocks longer. This is the "9 .. 26" of the instruction table.
- A SETQ + RDLONG block from an address that is not long-aligned takes one clock more (each long spans two).
- _RET_ on an instruction that takes time (RDLONG, WRLONG, a block), returning into hub code: the branch (13 .. 20
  clocks) starts when the instruction ends, not with it.

**The CORDIC waits for the slot too.** QMUL, QDIV, QFRAC, QSQRT, QROTATE, QVECTOR, QLOG, QEXP take 2 clocks plus a wait
of 0 .. 7 for the cog's hub slot, and the result is ready 58 clocks after that: QDIV followed by GETQX takes
60 .. 67 clocks.

Spin2 code feels all of this: the interpreter's bytecode stream is a RDFAST, restarted after every method call, and
its larger handlers (inline PASM, WAITUS / WAITMS, LONGFILL, PINSTART) are hub-exec code. From a PINSTART to the
first instruction of an inline PASM block is 179 clocks on silicon. The simulator follows all of the above clock for
clock (v95); before that it ran Spin2 a few percent fast.
`,

'guides/simulator-repeatability.md': `# The virtual P2 is repeatable: what the trace, the rows, the scope and the windows show

Category: Simulator. Aliases: repeatable, deterministic, same result twice, trace accuracy, busy stretch, shaded trace, pin log.

The simulator's result does not depend on how fast it is shown. The same program gives the same hub, cog registers,
smart pin states and pin edges at every clock whether it runs at full speed, in slow motion, is paused and continued,
or stepped by Clock; and opening or closing a window (Smart pin, Streamer, Colorspace Converter,
Scope) never changes the run. tests/run.js holds this (v96): a pin one cog toggles while another cog's streamer puts
samples on pins keeps its own clocks however the run is sliced.
- The trace is the pin log: every change of every pin with its clock. A cog's OUT / DIR write is logged at the clock it
  reaches the pin; a streamer's samples at their own clocks, with the cogs' registers, the hub, the LUT and the pin
  modes as they were at that clock; a smart pin's own output (pulses, transitions, NCO, PWM, serial, SMPS, OTHER) edge
  for edge as the pin has it - through the pad's O inversion (P_INVERT_OUTPUT) and at the pad's delay for the clock
  rate. A pulse / transition pin re-armed by WYPIN again and again (an SPI clock) has every train in the trace.
- Where a smart pin's output has too many edges to keep (thousands in one screen update: an NCO toggling every clock
  or two at full speed) the trace shades that stretch of the pin's row ("busy") instead of drawing a level that was
  not there, and logs the last part of it edge for edge, so the latest clocks at a pause are exact. Slow motion, or a
  pause and Clock steps, show every edge.
- The pin rows (OUT / pin / IN), the Smart pin window's rows and the Scope read a waveform pin's past from the same
  log, so they agree with the trace clock for clock.
- A Smart pin window opened at any time replays its pin from clock 0 while the logs still reach back that far
  ("exact"); otherwise it says it started later.
- A pause is at a whole clock.
- What the page is sent does not depend on the run's slices either (v97, tests/audit/a8.js): the monitors' frames
  (each stamped with its V sync's time), the DAC levels, the serial text, the composite waveform, the HDMI bits, the
  breadboard's voltages and the pin changes are the same. Pin changes too many for one report (more than 6000) are
  left out as a busy stretch, never silently: also when a pin makes more changes between two reports than the
  simulator's own log holds.
- The decoders (async serial, SPI, I2C) never make a byte out of edges the trace doesn't have: a decoder whose pins
  moved in a busy stretch shows a red "…" mark over it and starts again after it. When the trace drops its oldest
  part, each decoder goes on from the first whole byte (I2C: START) after the cut, so an SPI bus without CS keeps
  its byte boundaries as the trace scrolls. After a stretch left out in the middle of a byte, an SPI bus with no CS
  has no way to find the boundary again: use CS, or slow the run down.
- The assistant's own test runs say what they no longer have: \`historyFrom\` (the clock the kept pin history starts
  at, in a long run) and \`notKept\` (smart pin stretches with too many edges to list).
`,
'guides/scope-window.md': `# The Scope window: triggered captures of the virtual P2's pins

Category: Simulator. Aliases: scope, oscilloscope, trigger, triggered capture, single shot, time/div, volts/div.

The Virtual P2 bar's "Scope..." button opens a window of its own (the rolling pin trace keeps rolling beside it; the
scroll wheel over that trace steps its length through the bar's Trace list, 200 ns .. 5 s, forward = zoom in (shorter; v212); the wheel never
lands on "auto", which stays in the list, and from auto it starts at the timed length nearest auto's span).
- THE { scope } BLOCK (v185): a program can carry the Scope's settings in its source, as it carries its breadboard. A comment block, one setting a line (anything after ' is a note):
    { scope
      ch1      P16     1V/div     pos -3        ' a pin (16 or P16) or a breadboard node's name; volts per division; where its 0 V sits, in divisions from the centre line (not given: -3)
      ch2      dac     500mV/div  pos 0
      time     100us/div
      trigger  ch1 rising 1.65V  pre 50  auto   ' the channel; rising / falling / either; the level; the percent of the screen before the trigger; auto / normal / single
    }
  A channel the block does not name is off; volts / div and time / div go to the nearest step of the window's lists. When the program is run (Simulate, Restart) the Scope takes the block's settings and its window opens; editing the block changes the Scope at once. The other way too: while the program has a { scope } block, whatever is changed in the Scope window is written back into it (a line keeps its note). The window's "Source" button puts a block with the present settings at the top of a program that has none, and shows it. A program without a block leaves the Scope as it was. What the block says wrongly is named in the status line.
- Up to 4 channels, each a pin (8 or P8) or a breadboard node by its name (a, led1, GND, 3V3; the rails also work with no circuit), with its own volts/div (10 mV to 10 V) and its vertical position ("0 V at": where its 0 V sits, in divisions above or below the centre line, as a scope's position knob; it stays when volts/div changes). The scroll wheel over V/div, time/div (or over the display itself: time/div), the position, the trigger level or the pre-trigger % changes it at once (up = larger; the position and level step a tenth of a division, Shift a hundredth). What a channel
  shows: a logic pin's drive (0 / 3.3 V; a gap where nothing drives it, a jumpered partner's drive), a smart pin's own
  output (NCO, PWM, serial, OTHER) edge for edge, a DAC pin's level (dither / noise modes clock by clock, a composite
  converter pin with its chroma), an analog source, or a breadboard node's voltage. A breadboard node is drawn from the solver's history of steps and, further back, from a thinned history kept at
  half a column while the scope is open (a pad node such as a 1k5 PWM pin takes steps of a fraction of a clock, so its
  16384 steps can be well under a millisecond); further back than that (a window just widened) it shows the coarser
  64-step lowest / highest band until the run has filled the new window.
- Time/div from 10 ns to 1 s over 10 divisions; the trigger: a channel, rising / falling / either, a level in volts,
  and how much of the screen comes before it (pre-trigger %). The markers drag (v209): a channel's 0 V arrow at the
  left edge up and down, the trigger point along the top left and right, the trigger level arrow at the right edge
  up and down - the boxes below follow. LOOKING BACK (v216): with the Scope stopped (Stop, or a Single that has
  fired) or the chip paused, a drag on the screen scrolls the record left and right, and the wheel zooms about the
  time under the pointer - scroll to the pattern, hover on it, zoom in. Run, Single or Force goes back to live.
  An analog trigger needs the signal to go 40 mV past the
  level the other way first (noise doesn't retrigger); a source's crossing is found to a fraction of a clock, so a
  repeating signal sits still capture after capture.
- Auto free-runs (an untriggered capture of the latest stretch) when nothing triggers for two screens; Normal waits;
  Single takes one capture and stops. Force captures now. Stopped (or the run paused), changing time/div or the
  trigger position shows the same trigger again: zoom into a single capture.
- Hovering shows the time from the trigger and each channel's voltage; below the picture: each channel's min / max /
  mean and the trigger channel's period and frequency.
- The captures are made where the simulator runs and are display only: they never change the run.
`,
'architecture/smart-pin-registers.md': `# Smart pin internals: the shared state registers and what each mode calls them (from the Verilog)

Category: Smart Pins. Aliases: smart pin state, smart pin registers, internal states, sq xq yq zq, pin.sv, pin_mod, pin_mtr,
pin_snc, pin_scp, pin_usb, pin_ser, Smart pin window.

Every smart pin (pin.sv) has ONE pool of state registers that all its modes share: sq[15:0], xq[31:0], yq[31:0], zq[31:0]
and the A / B input histories a[1:0], b[1:0] (a[0] the input now, a[1] a clock ago): 116 bits. Besides them: the mode
word wq (what WRPIN wrote), the A / B filters, pin_in (IN) and pin_czr (the C flag and the 32-bit result RDPIN / RQPIN
read). The mode (WRPIN M[5:1], with the DAC pad bit) picks one of six modules (pin_mod: %00001-%01010, pin_mtr:
%01011-%10111, pin_snc: %11000-%11001, pin_scp: %11010, pin_usb: %11011, pin_ser: %11100-%11111), and that module reads
and writes the pool, giving its bits names of its own. Changing the mode doesn't clear the pool: only DIR low (reset)
resets what each module resets.

Commands reach the pin as pin_cmd: WRPIN (bit 0 of D must be 0; WRPIN with D[0] = 1 is an acknowledge, which is what
AKPIN is), WXPIN, WYPIN, and RDPIN, which also acknowledges (clears IN); RQPIN doesn't. IN (pin_in) is set by the
mode's signal and cleared by an acknowledge; the result register (C/Z/R) changes only when the mode says (update).

The Virtual P2's "Smart pin..." button (or a pin's right-click popup) opens a window that shows one pin this way: the
mode, each named field with its value and meaning, the pool's 116 bits coloured by name, and DIR / IN / OUT / A / B / C
/ R. It replays the pin bit for bit (a port of pin.sv and its modules) beside the run: live while running, exact to
the clock when paused or stepping. Opened before the program loads, it is exact from the
start; opened later in a long run, it starts a million clocks back from the simulator's X / Y / Z and says so.
Several windows can be open at once, each on its own pin and span: each click of "Smart pin..." opens another (on the
next smart pin not shown yet), a pin's right-click brings up the window already on that pin or opens a new one. Each
watched pin is replayed separately, clock by clock, so the run slows a little with every open window. The scroll wheel
over a window's rows steps its span (up = more clocks).

The window opens on its Scene (two buttons in its head, Scene / Details, the choice kept per window): one picture per
family of mode, like the Streamer window's. Boxes show where the input comes from (the A / B pins by their selectors,
the A / B logic or filter), what the mode does with it, with the few registers that matter and their live values (NCO:
the base period and Z += Y on a phase wheel; PWM: the frame counter against the duty; counters: Z and Y, the period
counter; SINC: the integrators or the raw bits and the window; scope: the tap line, the sample, the trigger; serial:
the word waiting, the shift register and the bit; USB: the line state, receiver and transmitter), and where the result
goes (OUT to the pin if TT bit 0 drives it, IN, RDPIN's R and C). Then only the rows that mode needs, from the replay
(OUT, A / B, Z as a ramp or a value, the frame / period counters, the pin's voltage for ADC / DAC modes, IN rising),
and "now / next": where the mode is and when the next IN / result comes. Off, or held in reset by DIR low, it says so
in words. Details is the full view above: named registers, the coloured pool, both sides of pin.sv as rows.

Every Scene, whatever the mode (smart pin off too), is in two halves under the WRPIN value (v100). On top, the value
itself, all 32 bits in order, field by field: %AAAA_BBBB_FFF_MMMMMMMMMMMMM_TT_SSSSS_0 - each field's bits in its own
colour, its name, and what it says in a word or two (AAAA "-1": the A input is the pin below; the pad mode by its
constant, P_SCHMITT_A, P_ADC_1X, P_DAC_990R_3V, P_LEVEL_A_FBN ..., with its own sub-fields: C I O HHH LLL in the logic
modes, O HHH LLL in the ADC modes, the 8-bit level D in the DAC and level-comparator modes; TT; SSSSS). Hover a field
for what it says in full; the boxes of the pad it sets stay lit, the others dim. Then "the smart pin mode" (SSSSS: the
picture described above), and below it "the pad": what the rest of the value makes of the pin itself.
- As an output: what the output follows (OUT; OTHER - an odd pin NOT its even neighbour's output, an even pin a
  pseudo-random bit; the smart output; in a feedback pad mode the receiver's own output, not OUT; in a DAC mode the
  level D, a cog's DAC channel, the smart pin's noise / dithered level, or BIT_DAC with its two levels in volts), what
  enables it (DIR; in a smart mode TT bit 0, DIR being the reset), how it drives (high and low strengths: fast,
  1.5 k, 15 k, 150 k, 1 mA, 100 uA, 10 uA, float - "open drain" where only low drives; the DAC's impedance and range;
  1.5 k in the level modes), and the pin's voltage now.
- As an input: the receiver (the pin or its neighbour against the 1.55 V logic threshold, a Schmitt trigger, the
  comparator against the neighbour or against the level D in volts, an ADC's bit stream and what it converts, a DAC
  pin's ADC while OUT is high), inverted (I) / registered (C), then the A and B inputs by their selectors (each a
  link to that pin) with the logic or filter FFF, and IN: the A input with the smart pin off, the mode's flag with it
  on. Each box carries the letters of the fields that set it, in the fields' colours, and its level now.

bench/smart-pin-modes.spin2 (v101) runs every smart pin mode in turn on P8, 37 lines of a table from "smart pin off"
through the repository, the three DAC modes, pulses, transitions, the NCOs, the PWMs, the counters and timers, the
SINC / scope modes, USB and the serial modes: each click on P0 steps to the next, its number on P56..P63. Open
"Smart pin…" on P8 and slow the run down. Its inputs are made in the program: P10 / P11 a quadrature pair from cog 1
(turning round now and then), P6 a bit stream whose duty sweeps (an NCO-duty smart pin: what an ADC's modulator
would give the SINC and scope modes), P7 async serial bytes (an async-transmit smart pin). Cog 0 services the pin:
RQPIN every pass (the register rd), and when IN rises an RDPIN and the next pulse count, byte, level, duty or long.
It found two things the cog did not see while the Smart pin window's replay showed them; both are modelled since v102:
- the smart DAC modes (%00001 .. %00011 on a DAC pad): IN rises at each sample period's end (X[15:0] clocks, counted
  from DIR high) and RDPIN reads how many of the period's clocks the A input was high - the pin's own ADC when A is
  the pin, or any other pin's level; any command to the pin (RDPIN, AKPIN, WXPIN, WYPIN) lowers IN again. So the
  usual loop works: wait for IN, WYPIN the next sample.
- async receive (%11111) from another pin: when its A input is another pin, its own OUT, or the pin is jumpered, it
  receives what that pin's waveform holds (an async-transmit smart pin's bytes, a bit-banged line), whole and
  fractional bit periods, as pin_ser.sv does it: the simulator steps the pin.sv port itself for such a pin, clock
  by clock (a run with one is a little slower). With A the pin itself and no jumper it takes the host's bytes (the
  DEBUG terminal, serial input), as before.
Both are fitted to the pin.sv port (every IN sample and RDPIN of test loops equal the port's registers at that
clock; tests/sim/pin-cog.js); bench/bench80.spin2 is the bench for a real P2 (not run yet).

What each mode calls the bits (register[bits], name, meaning):

## long repository: %00001..%00011, not DAC mode (pin_mod.sv)

  zq[31:0]    dat            the long WXPIN wrote (RDPIN / RQPIN read it)
  sq[0]       wx             a WXPIN just wrote: IN rises next clock

## DAC noise / dither: %00001..%00011 in DAC mode (P[12:10] = %101): noise, 16-bit dither (noise / PWM) (pin_mod.sv)

  xq[31:16]   per~           base-period down-counter: the period ends at 1 (trig)
  xq[15:0]    per            base period (WXPIN[15:0])
  yq[31:16]   cur            the DAC value this period (16 bits: [15:8] the level, [7:0] dithered in)
  yq[15:0]    nxt            the next value (WYPIN), taken at the end of the period
  zq[31:0]    adc            counts A highs (the ADC bits) this period, from 0 or 1; RDPIN reads it

## pulse / cycle output: %00100 (pin_mod.sv)

  xq[31:16]   per~           base-period down-counter (trig at 1)
  xq[15:0]    per            base period (WXPIN[15:0])
  yq[31:16]   lev            compare level (WXPIN[31:16]): the output is high while per~ > lev
  zq[31:0]    tra            pulses still to go (WYPIN sets it; each base period that starts a pulse takes one)
  sq[0]       pulse          a pulse is running

## transition output: %00101 (pin_mod.sv)

  xq[31:16]   per~           base-period down-counter (trig at 1)
  xq[15:0]    per            base period (WXPIN[15:0])
  zq[31:0]    tra            transitions still to go (WYPIN)
  sq[0]       out            the output: toggles on each transition

WYPIN and the base period (both modes, measured on silicon, bench77): WYPIN only loads the count; the base-period
counter runs on from DIRH and is never restarted. Seen on the pin, the new count is there from the first base period
that starts 10 or more clocks after the WYPIN instruction (2 clocks to the pin's registers, the rest the output and
pad path): with a base period of 4 the first pulse can start 10 to 13 clocks after the WYPIN. A WYPIN while a train
runs replaces what is left: the periods already begun stay, and the new count follows without a break. That still
holds in the base period right after the train's last one (the train "ends" at the next trigger, and a count loaded
before it carries on). A WYPIN later than that starts a new train at the next base period, so a gap of one or more
idle periods shows. Like every smart-pin command, WYPIN also clears IN: IN reads low from 4 clocks after the WYPIN,
unless the train ends on that very clock (then it stays high).

## NCO: %00110 / %00111 (pin_mod.sv)

  xq[31:16]   per~           base-period down-counter (trig at 1)
  xq[15:0]    per            base period (WXPIN[15:0])
  yq[31:0]    add            the NCO addend (WYPIN)
  zq[31:0]    acc            the NCO accumulator (WXPIN[31:16] sets its top half): each period adds add
  sq[0]       carry          the last add carried out of acc[31]: IN rises

## PWM: %01000 triangle, %01001 sawtooth, %01010 SMPS (pin_mod.sv)

  xq[31:16]   per~           base-period down-counter (trig at 1)
  xq[15:0]    per            base period (WXPIN[15:0])
  yq[31:16]   cur            duty this frame: high while cur >= fra~
  yq[15:0]    nxt            duty for the next frame (WYPIN), taken as the frame ends
  zq[31:16]   fra            frame (WXPIN[31:16])
  zq[15:0]    fra~           frame counter (sawtooth: 1 up to fra; triangle: fra down to 1 and back up)
  sq[0]       flag           triangle: counting up (set at the bottom, cleared at the top); SMPS: pulse cancelled by B

## measurement / counting: %01011..%10111 (pin_mtr.sv)

  xq[31:0]    period         X (WXPIN): the measurement period, or the count / timeout
  yq[31:0]    period counter counts down from X; at 1 the result is taken and it reloads (X = 0: continuous, every clock)
  zq[31:0]    accumulator    the count / time being made; RDPIN reads the finished one
  sq[6]       tmd            edge timing: A at the leading edge
  sq[5]       tma            edge timing: active (between a leading and a trailing edge)
  sq[4:2]     tmc            WYPIN[2:0]: mode options (edges, decrement on B, timeout)
  sq[1:0]     msd            counting: the z delta this clock (%01 +1, %11 -1)

## SINC2 / SINC3 / raw ADC filter: %11000 / %11001 (pin_snc.sv)

  sq[15:14]   mode           %00 SINC2 conversion, %01 SINC2 filter, %10 SINC3 filter, %11 raw bitstream (WXPIN[5:4])
  sq[13:0]    reload         counter reload: the sample period in clocks (WXPIN[3:0] = 2^n, or WYPIN)
  zq[31:27]   cntr[13:9]     clock counter, top 5 bits (raw mode: part of the bitstream)
  yq[31:27]   cntr[8:4]      clock counter, middle 5 bits
  xq[30:27]   cntr[3:0]      clock counter, low 4 bits: counts down, the sample is done at 1
  xq[26:0]    inta           first integrator (adds A, the ADC bit; SINC2 conversion: adds the bit-reversed reload)
  yq[26:0]    intb/diff      SINC3: second integrator; SINC2: the last sample's intc (the difference base)
  zq[26:0]    intc           last integrator (raw mode: zq[31:0] is the last 32 ADC bits)

## scope: %11010 (pin_scp.sv)

  xq[15:10]   level b        trigger level b (WXPIN[15:10])
  xq[7:2]     level a        trigger level a (WXPIN[7:2])
  xq[1:0]     filt           filter: %00 70-tap Tukey, %01 47-tap Tukey, %1x 30-tap Hann
  zq[23:19]   taps[68:64]    the A input's last 70 bits: oldest part
  sq[15:0]    taps[63:48]    tap line
  xq[31:16]   taps[47:32]    tap line
  yq[31:0]    taps[31:0]     tap line: newest (yq[0] is A a clock ago)
  zq[18]      armed          trigger armed (C of RDPIN): IN rises when it disarms
  zq[17:11]   inta           first integrator of the window
  zq[10:8]    intb[2:0]      second integrator, low bits
  zq[7:0]     intb[10:3]     second integrator, top 8 bits: the sample RDPIN reads

## USB host / device: %11011 (the even pin; the odd pin holds nothing) (pin_usb.sv)

  xq[31:16]   nco            bit-rate NCO
  xq[15]      host           1 = host, 0 = device
  xq[14]      fspd           1 = full speed, 0 = low speed
  xq[13:0]    nco_add        NCO addend (WXPIN[13:0])
  yq[31:28]   tmod           transmitter state (0..3 line state, 4..7 EOP, 8..15 the bits of a byte)
  yq[27:25]   tone           ones sent in a row (a stuffed 0 after six)
  yq[24:18]   tdat           byte being sent
  yq[17:16]   tout           line driven: 0 idle, 1 SE0, 2 K, 3 J
  yq[7:0]     tbuf           transmit buffer (WYPIN)
  zq[31:28]   rmod           receiver state (0 wait for SOP, 1..3 EOP, 8..15 the bits of a byte)
  zq[27:25]   rone           bit times of the same line state (saturates at 7)
  zq[24:18]   rdat           byte being received
  zq[17:16]   rpre           line state last sampled {DP, DM}
  zq[15:8]    rbuf           last byte received
  zq[7:0]     rsta           status: 7 byte toggle, 6 error, 5 EOP, 4 SOP, 3 7+ bit times idle, 2 SE0, 1 K, 0 J
  sq[7:5]     rphs           receive phase (the NCO at the last line change)
  sq[4]       rmsb           receive phase msb
  sq[3]       updt           result update (a clock after rclk)
  sq[2]       rclk           receive bit clock
  sq[1]       tful           transmit buffer full
  sq[0]       tclk           transmit bit clock

## serial: %11100..%11111 (pin_ser.sv)

  xq[31:16]   baud           bit period (WXPIN[31:16], or [15:10].[9:0] fractional when WXPIN[31:26] = 0)
  xq[15:0]    ctr            bit-period counter: the bit clock is at 1
  yq[31:0]    tx data        the word WYPIN wrote, waiting to load
  zq[31:0]    shifter        the shift register: TX shifts out bit 0, RX shifts in at bit 31
  sq[15]      done_dly       done, a clock late (sync RX result)
  sq[14]      fracw          fractional bit period: an extra clock to wait
  sq[13]      frac           fractional bit period mode
  sq[12]      full           tx data waiting (WYPIN): IN low while full
  sq[11:6]    pos            position: async TX 0 wait for data, 3 start bit, 4.. data bits, len+5 stop bit; async RX 0 wait high, 1 wait start, 2 half bit, 3 start, 4.. data; sync 4.. bits
  sq[5]       multi          sync TX: load during the first bit; sync RX: sample at the clock edge
  sq[4:0]     len            word length - 1 (WXPIN[4:0])

Found by the window's replay against the simulator's own model (Nov 2026): an async TX pin's RDPIN reads the shifter
(the simulator returns 0); after an acknowledge an async TX pin's IN stays low until the next buffer-empty event
(pin_ser: signal when full falls), where the simulator raises it again 2 clocks later; a long repository's WXPIN in
reset still writes zq (RDPIN keeps the old long, IN stays low); an A-rise / B up-down counter fed by a pulse pin that
is re-armed mid-train counts every rise in the Verilog (the simulator's counter missed about one per re-arm).
`,
'architecture/streamer-registers.md': `# The streamer's registers (cog_xfr.sv) and the Streamer window

Category: Streamer / Simulator. Aliases: streamer, cog_xfr, XINIT, XZERO, XCONT, SETXFRQ, SETDACS, GETXACC, NCO,
buff_xfull, imm2, outp, dacm, Streamer window, streamer state, m_rfbyte, m_imm, m_wfbyte, m_dds.

Each cog's streamer (cog_xfr.sv) runs one command at a time and holds one more in a buffer:
- XINIT D/#,S/# starts at once: the buffer is cleared (buff_xinit), and the next clock the command starts (inix): mod
  (D[31:16]), imm (S) and cnt (D[15:0], $FFFF = forever) are loaded and the NCO reset to frq.
- XZERO / XCONT go into the one-command buffer (buff_xfull, buff_d / buff_s / buff_q) and start on the running command's
  last rollover (go = cnt 1 (or $FFFF) and nco[31], or cnt 0: nothing running). A second one while the buffer is full
  stalls the cog until then. XZERO restarts the NCO from frq; XCONT carries its phase on ({0, nco[30:0]} + frq), even
  from idle: an idle XCONT starts from the NCO's leftover phase. Given to an idle streamer, XZERO / XCONT start a clock
  after the instruction, as XINIT does (bench71).
- The NCO: each clock nco = {0, nco[30:0]} + frq while active; nco[31] is a rollover: a sample (tic the next clock),
  cnt counts down, the XRO event. frq = SETXFRQ, or SETQ before XINIT / XZERO / XCONT (buff_xfreq). A rollover every
  2^31 / frq clocks ($8000_0000: every clock). SETXFRQ writes frq at once, so it changes the RUNNING command's rate
  from 2 clocks after the instruction on (phase kept, count untouched; its end, XFI and a buffered command's start
  move); a SETQ'd XZERO / XCONT loads frq only as it starts. POLLXRO keeps a rollover seen the clock after it
  (bench74), and POLLXMT / JXMT an XMT seen the clock after (bench75): a poll loop refilling the buffer never misses
  one.
- Pipeline: the 1st clock takes the command / rollover and issues the FIFO read (get: RFBYTE / RFWORD / RFLONG); the
  2nd puts the data in imm2 (new data each long / byte, shifted down a group each sample: {imm2[31:28], imm2[31:04]} for
  4 bits, so past the long the top group repeats, bench72) or addresses the LUT; the 3rd makes dat (imm2 masked to the
  sample size, or the LUT long); the 4th has outp (dat's low byte shifted left by pinshl in the port, rotated to the
  port pinrol, ORed with the cog's OUT where its DIR is high) and dac (the four channel bytes by dacm / dacz).
- DAC channels: D[27:24] (dddd) maps data bytes to the channels X3..X0 (cog_xfr.sv's table, e.g. 1111 = 3 2 1 0,
  0001 = 0 0 0 0, 1000 = !0 0 !0 0); unused channels keep SETDACS's value (setdacv). A pin in DAC mode with P[3:0] =
  the cog (TT = %01) shows channel pin & 3.
- WFxxxx modes read the pins (wfd: the 8-pin port mod[6:4], wrapping at P63) and write hub RAM (put, with w = 1);
  DDS / Goertzel addresses the LUT with the NCO's phase every clock and sums up to four input pins x sin / cos into
  acca / accb, accx / accy (GETXACC).

The Virtual P2's "Streamer..." button opens a window on a cog's streamer (each click another cog with a streamer). It
replays cog_xfr.sv register by register from the cog's streamer instructions as the simulator issued them, with the hub
data the simulator's FIFO gave each command: exact from the cog's first streamer instruction (or an XINIT before the
window); in a long run with no XINIT left (an HDMI / NTSC driver's endless XCONTs), synced from the simulator's own
command at its first clock (its NCO and count). It shows the command (the mode by its m_* name, mod / imm / cnt, the
buffer, frq), rows clock by clock (the instruction strobes and stalls, buff_xfull, go, inix, act, the NCO's sawtooth
and nco[31], cnt, get / put, imm2, outp as the driven pins, dac), a strip of the 64 pins (driven, read, the DAC
channels' pins: a click opens that pin's Smart pin window), every register with its meaning, the mode in words and
the cog's last streamer instructions. Live while running, exact to the clock paused or stepping (Clock), the wheel over
the rows steps the span. Hub data shows from when the window was opened (load the program with it open for all of
it); the LUT is read as it is now; the HDMI encoder is not replayed.

The scope / ADC capture modes (m_wfbyte_1a, m_wfword_8p1a, m_wfword_2a, m_wflong_16p2a, m_wflong_4a; D = $F0w?_0002 ..
_0006 with w = D[23]) write the cog's scope bus to hub: the four pins SETSCP picks (D[5:2] a group of four, D[6] on),
each pin's result byte, pin +0 in [7:0] - the same bus GETSCP reads. A scope pin (%11010) gives its filtered sample,
new every clock; a SINC pin (%11000 / %11001) its last conversion's low byte, held between conversions; a pin that
never ran a smart mode reads 0. S[1:0] picks the byte (1a, 8p1a), S[1] the word (2a, 16p2a); 8p1a / 16p2a put it over
the 8 / 16 pins from the port D[22:20] (a word / a long). Each sample takes the bus at the same clock as the pins
(bench73 on silicon). SETSCP #0 (D[6] = 0) does not clear the bus: it holds its last bytes (hub.sv scp_sigx is only
loaded while D[6] is set), and a SETSCP takes effect 3 clocks after the instruction: a GETSCP right after it still
reads the old group. (SINC3 / SINC2-filtering pins' integrators never clear, even in reset: their bytes depend on
every input edge since the WRPIN.) The sample goes two ways at once: to hub RAM through the WRFAST FIFO (w = 1), and
into the DAC data register, whose bytes D[27:24]'s dddd gives to the DAC channels - hub RAM does not feed the DACs.
The Streamer window's Scene (v99) draws exactly that: a "scope bus" box with SETSCP's four pins (each a link to its
Smart pin window; what its byte is - scope, SINC, Z[7:0]; its byte now; the bits of the sample it fills), "pins" (the
port's pins read with it), "sample" (the last one taken, as a whole and field by field: [15:8] P41's scope byte,
[7:0] P32-P39), and one box "the sample goes to": hub RAM (a byte / word / long each sample) and the DAC channels,
each with the part of the sample it gets. Its rows: each scope byte as a level 0..255 (as a scope draws it), the pins
as a number, the rollovers, the hub writes, the DAC channels.

The window opens on its Scene: one picture per kind of mode, so the registers don't swamp it. Immediate (S's bit
groups, the one going out lit, into the pins / DACs); look-up table (the offsets in S or the hub longs, LUT[base +
offset] and its long, out); hub RAM to pins / DACs (the FIFO's reads); hub RAM pixels (each pixel's colour as a scan
line, with R, G and B levels); pins to hub RAM (the pins read each rollover, the sample - in the 1 / 2 / 4-bit modes
8 / n samples fill a byte, the first in its low bits, alt: its high bits - and where it goes: hub RAM, or w = 0, and
the DAC channels, at once); DDS / Goertzel (the NCO's phase as a wheel, the LUT address and sine / cosine, and one box
for where the LUT long goes: the DACs, and - its sine and cosine times the input pins - the X / Y sum as a vector); idle (the
last command, the DAC pins' SETDACS levels). The "out to" box has a row for each DAC channel X3..X0: the bits of the
sample (or LUT long, or pixel) it gets from D[27:24]'s dddd, '!' when inverted (a bit becomes $00/$FF, a 2-bit group
is repeated x$55, a nibble x$11), its level now and its pins; a channel that dddd doesn't use shows its SETDACS level. Under it only the rows that kind needs: the pins as logic, the DAC
channels as levels (named by their pin), the samples, the hub reads / writes, the cog's streamer instructions; then
now (the command, a bar of samples done) and next (the buffer: what waits, and that one more would stall the cog).
Details (the tab beside Scene, kept per window) shows every register and row as above.

Running at real time the window shows a snapshot every 150 ms or so, hundreds of thousands of clocks apart: a
repeating program looks still. Its speed menu (the Virtual P2's Speed, kept in step with the bar's) goes down to
1/10k, 1/100k, 1/1M and 1/10M (at 200 MHz: 20k, 2k, 200 and 20 clocks a second); from 1/10k down it is lit, and the
window updates every frame: the bit group going out steps along S, the samples-done bar fills, the rows scroll clock
by clock. (The Smart pin windows update every frame in slow motion too.) bench/streamer-modes.spin2 runs every mode
in turn: each click on P0 steps to the next, and a mode with an a bit (D[16], the alternate bit order) runs with
a = 0 and then a = 1 before the next (P63 shows a, P56..P62 the mode's number).

Found by the replay against the simulator (bench71 / bench72 on silicon, v82): idle XZERO / XCONT started a clock late,
an idle XCONT restarted the NCO instead of keeping its phase, and immediate modes past their long sign-filled instead
of repeating the top group.
`,
'guides/breadboard.md': `# The breadboard: parts on the virtual P2's pins

Category: Simulator. Aliases: breadboard, circuit, potentiometer, pot, LED, button, switch, resistor, capacitor,
RC time, light sensor, LDR, photocell, signal generator, wiring, hookup.

A program can carry the circuit it runs with, in a comment block the compiler ignores:

    { breadboard
      pot  P0 10k 50%          ' a 10k pot: ends on 3V3 and GND, wiper on P0
      r    P8 a 220            ' an LED with its series resistor
      led  a GND red
      button P9 GND
    }

One part per line: [NAME:] KIND nodes... values... [key=value...]. Nodes are pins (P0..P63), GND, 3V3 (also VIO)
or any other name (a node of the circuit). Notes after ' or //. Values take SI suffixes (220, 4k7, 10k, 1M, 100n,
2.2u, 50%). Names default to R1, C1, POT1, LED1, D1, BTN1, SW1, LDR1, GEN1.

- r A B 10k: resistor. c A B 100n [v0=volts]: capacitor (starts at v0, default 0 V).
- pot A W B 10k [pos]: potentiometer, W the wiper, pos 0..1 (or %) of the way from B to A (pos 1: W at A).
  pot W 10k [pos]: the same with A = 3V3 and B = GND (pos = the fraction of 3.3 V at the wiper).
- led A K [red|orange|yellow|green|blue|white|ir] [vf= rs=]: LED, anode A, cathode K (red 1.8 V .. white 2.9 V,
  20 ohms inside). d A K [vf=0.65]: diode. One end only: the other is GND.
- button A B [nc]: push button (closed while pressed; nc: open while pressed). switch A B [on]: toggle switch.
  switch C U D [up|down] (v258): a toggle with two throws - C joined to U (up, unless down is written) or to D.
- ldr A B [light=50%]: light-dependent resistor, 1M dark .. 1k bright (dark= bright= to change them).
- photo C E [led=LED1] [ctr=100%] [light=50%] (v258): a phototransistor, collector C, emitter E. Its collector's
  current is the named LED's current times ctr (an opto-coupler); with no LED, 2 mA at full light times light (iph=
  to change it). It falls away as C comes down to E, as a saturated transistor's does.
- opamp IN+ IN- OUT [VCC VEE] [LM358|MCP6002] (v258): an op-amp - open-loop gain, gain-bandwidth, slew rate, output
  swing and current limit (VCC and VEE 3V3 and GND when not written). comp IN+ IN- OUT [VCC VEE] [LM393|MCP6541]
  [oc]: a comparator, its output high while IN+ is above IN- (oc, or the LM393: open collector - it only pulls down).
  vreg IN OUT [GND] [3.3V|LM1117-3.3|AMS1117-3.3|MCP1700-3.3|LM7805]: a linear regulator - OUT held at its volts while
  IN is above it by its dropout, then IN less the dropout; its current limit and ground current. A part number gives
  its data sheet's typical figures; part NAME opamp gbw=10M sr=5V/us ... makes another.
- A PART OF THE BLOCK'S OWN BY NAME (v258), as in SPICE, for c, l, r, led, ldr, asw too: part ELKO100 c 100u
  esr=0.1 v0=0, then c a b ELKO100 (or ELKO100 a b); part LDR_GL55 ldr dark=1M bright=1k. A plain value still works.
- HIGH VOLTAGES (v190): a generator part is bench equipment and gives up to +-400 V (250 V rms is 354 V at its peaks), so AC line circuits can be tried: "gen line GND sine 0 170 60 r=0.1" is the 120 V 60 Hz line (230 V 50 Hz: sine 0 325 50), "gen vdc GND dc 48 r=0.1" a DC supply. A pin itself is still held to -0.3 .. 3.6 V by its protection diodes (bring a high voltage to a pin through a divider or a large resistor); a source set on a pin directly (the Virtual P2's signal source) stays within that. Diodes, LEDs and transistors have no breakdown voltage in the model. The Scope goes to 200 V/div. Add part has "DC supply" and "AC line, 120 V 60 Hz".
- gen A B KIND v amp f [duty= rms= phase= f0= f1= dur= log r=50]: signal generator (KIND dc, sine, square, triangle,
  saw, sweep, noise; centre volts, amplitude, Hz) with a 50-ohm output - a dc one 0.1 ohm (v258: a bench supply).
  The figures may carry units and the amplitude a plus-minus: gen out GND sine 1.65V ±1V 1kHz.
- wire A B: joins two nodes. A wire between pins only (no parts on them) is a jumper with the bench-measured timing.
- SUB-CIRCUITS (v241): a circuit of the block's own with named nodes, written once and used as a part is.
      sub HALFBRIDGE in out vm          ' its name, then its nodes in order
        r    in g 100
        nmos out g GND AO3400A
        pmos out g vm AO3401A
      end
      U1: HALFBRIDGE P3 m1 vmot         ' a use: its nodes, in the sub's order
      U2: HALFBRIDGE P4 m2 vmot
  Each use is the sub's parts again under the use's name: U1.R1, U1.M1 ... (a use with no name is U1, U2 ...), its
  other nodes its own (U1.g - a scope channel or a reading names it so), its named nodes the ones the use's line
  gives. A pin, GND or 3V3 inside a sub is the board's. A sub may use another sub (not itself).
  VALUES (v241): after its nodes a sub may name values with what each is - sub DIV top mid r=10k c=100n - and its
  lines write one as $r (r top mid $r; also inside key=value, vf=$v, and on a use of another sub). A use gives its
  own after its nodes - U1: DIV a b r=4k7 - and the rest are the sub's. In the Breadboard window a use is ONE BOX (its name under it, a dot and the sub's node name on
  each row it joins); a click on the box opens it in place - its parts, its inner nodes' rows, a frame round them -
  and a click on the frame's header closes it. A button, switch, knob or light inside a use is on the closed box's
  face and is worked there. A right-click on a use's box (or its header) gives its name and the node each of the
  sub's nodes is on; selected so, Delete takes its line out. "Add part" lists the block's sub-circuits (a use of
  each on a free pin) and a new one to start from. Make sub... turns the selected parts (Shift-click selects
  several) into one sub-circuit, used once where they stood: their pins become its nodes (io1, io2 ...), the nodes
  only they share stay inside. A part of a use is changed in the sub's own lines (it has no properties or Delete
  in the window: its line is shared by every use). Readings (live_p2 breadboard, test_program) list every part of
  every use, open or not.
  A SUB-CIRCUIT MAY ALSO BE A FILE (an add-on that is a circuit: the add-on guide's first part) - used as
  { addon HALFBRIDGE U1 in=P8 out=m1 vm=3V3 }, it joins the breadboard as a sub-circuit named U1; a right-click on
  its box gives that block's nodes and values as a form. "Make add-on" in a use's form (a sub of the block) puts the
  sub into the person's add-ons and has the program use it from there: its lines leave the block, each use becomes
  an { addon } block. A closed box shows its LEDs lit on its face.
  FROM DRAWING... (v255): the Breadboard window's From drawing... makes the block from the SCHEMATIC DRAWN IN THE
  FILE'S COMMENTS with the diagram characters (guides/diagram-characters.md, its part "A schematic that is the
  circuit"). The drawing is read - the parts, the wires, the names at the wires' ends (P8, GND, 3.3V, 12V, a node's
  name), each part's designator and value - and SHOWN IN WORDS first: every part with the node on each of its ends,
  every node, what does not join. On a yes it is written as the block's lines: the block's parts are replaced, its
  part and sub lines stay; with no block yet, one is written under the drawing. One Undo takes it back. A box with
  a name in it becomes a use of the block's sub-circuit of that name. An AI reads a drawing the same way with the
  tool read_drawing (nothing is changed by it).
  THE DRAWING IS THE CIRCUIT (v256): a schematic whose comment opens with a name - { schematic led_driver - is run
  from directly when the block names it: { breadboard from led_driver ... }. It is read at EACH RUN: its parts and
  wires, with the block's own lines (sources with settings, part and sub definitions) joined by node name. Any
  number of schematics may be in a file; the block names one, the rest are pictures. Its parts show in the
  Breadboard window (buttons, switches and knobs work) and are changed in the drawing, not in the window; what the
  window adds goes in the block. A name that is not there, two of one name, and what does not join are said at Run.
  THE LIVE SCHEMATIC (v256): while the virtual chip runs, that schematic is shown in the editor AS THE RUN HAS IT - each
  wire in its level's colour (blue at ground to red at the top voltage) with its volts in small figures over it, an
  LED lit in its colour, a button or a switch drawn as it stands (the bar on its contacts or off them) - and a CLICK ON
  A DRAWN BUTTON OR SWITCH works it (a button while it is held, a switch at each click). It is an overlay: nothing of
  the text changes, and an edit or the run's end shows the drawing as typed. View, Live schematic turns
  it off. A person watching a run sees the circuit work in the program's own header.
  (v257) A DRAWN POT (the upright resistor with an arrow into its side) is turned in the drawing: a click on its right
  half turns it up a step (5%), on its left half down, a drag turns it; where it stands is written under it. THE MOUSE
  OVER A WIRE says its node and volts in a small plate (also where its figures had no room), over a part its volts and
  current. View, Live currents writes each part's current beside it - under the wire that leaves it, or
  beside the upright wire over or under it - where there is room; it is off at first.
  A SUB-CIRCUIT DRAWN AS A SCHEMATIC (v257): the block's ONE line  sub INVERTER in out from inverter_cell  (no end)
  makes the schematic of that name the INSIDE of the sub-circuit: its parts and wires; its nodes are that drawing's
  wire ends with those names beside them (spelled alike); GND, 3.3V and a pin drawn in it are the board's, every
  other node each use's own. It is used as any sub-circuit: a box with its name in a schematic, or a line in the
  block. Live, the sub's drawing shows the inside of ONE use - it says which after its opening line ("inside U2") -
  and in the drawing that uses it that use's box glows; the person clicks another box to look inside that one.
  ITS VALUES (v257): the line may give values after the nodes -  sub LED_DRV in r=1k from led_cell  - and in the sub's
  drawing a resistor, capacitor, inductor or pot whose value is written as the name r has what each use gives: a box
  that uses it says r=220 inside it, under the name (a line of the block: U1: LED_DRV P0 r=220). Live, the sub's
  drawing writes the chosen use's value after the name (r=220), and its opening line says them.
  A BOX NAMED FOR A KIND OF PART IS THAT PART (v257): a box in a schematic with gen, ldr, pot, asw, button, switch,
  led, d, npn, pnp, nmos, pmos, opamp, comp, vreg in it (or a part known by name) is that breadboard part, its pins
  by the kind's own names just inside the walls (gen: out; pot: a w b; led, d: a k; npn, pnp: c b e; nmos, pmos:
  d g s; asw: a b ctl; opamp, comp: in+ in- out, vcc vee; vreg: in out gnd; r, c, l, ldr, button, switch: two wires,
  no names), the other words in the box its values. The op-amp, comparator and regulator are v258's.
  CHECK (v257): the Diagram window's Check button reads the schematic the cursor is in, with no run, and lists in the
  window the breadboard lines it was understood as and what does not join, each with its line (a click goes there).

How the pins meet it: a pin drives its node through its pad: fast output ~15 ohms, or the WRPIN drive strengths
(P_HIGH_1K5 / P_LOW_1K5 ~1.3k, 15K ~13k, 150K ~140k, the 1 mA (~1.08 mA, ~1.2k near its rail) / 100 uA (~7.4k near
its rail) / 10 uA (~10.5 uA, ~48k near its rail) current drives), a DAC pin through
its output resistance (990 ohms at 3.3 V). So a pull-up for a button is WRPIN(pin, P_HIGH_15K) + PINHIGH(pin).
Each pin has clamp diodes to GND and 3V3. A pin reads its node's voltage: IN is high above 1.545 V (the logic
threshold measured on a P2; a pin driving fast
reads what it drives); an ADC pin measures the voltage clock by clock with the ADC's measured behaviour (gains, noise).
Capacitors make it a time-domain simulation (steps of 25 ns to 1 us, ending at each pin edge; a generator part or
an analog source set on a circuit pin keeps them to 1/32 of its period): RC time constants,
PWM through an RC filter (its average plus ripple), charging / discharging curves on the trace.

In the Virtual P2: the Breadboard window draws the circuit (3V3 on top, GND at the bottom, each pin and node a row,
each part a column) with live voltages, LED glow (average current), and works the knobs (drag or wheel), buttons
(click and hold), switches (click) and light sliders. Its "Add part" menu writes lines into the block; editing the
block while running rewires the running circuit. The trace shows each breadboard pin's voltage on its row. Turning a
knob or pressing a button is recorded, so a shared run replays it. Examples (Breadboard > Examples): pot into the
ADC dimming an LED, RC time with a pot and capacitor, a button toggling an LED, PWM through an RC filter into an ADC,
a light-sensor night light.

Reading a pot with the ADC (calibrated against GND and VIO):

    PRI adc(mode) : r                       ' mode: P_ADC_GIO, P_ADC_VIO or P_ADC_1X
      pinstart(POT, P_ADC | mode, %00_1101, 0)  ' SINC2 conversions of 8192 clocks
      repeat 3
        repeat until pinread(POT)
        r := rdpin(POT)
    ' millivolts := (adc(P_ADC_1X) - gio) * 3300 / (vio - gio)

RC time (a pot as a variable resistor and a capacitor, one digital pin): drive the pin high to charge the
capacitor, PINFLOAT it, and time how long until PINREAD goes low: t = R C ln(3.3 / 1.545) = 0.76 R C.

The assistant's test_program uses the block of the program it runs; its parts option sets knobs, buttons, switches
and light (by part name); the summary's breadboard field lists node voltages and LED currents.
`,
'guides/cog-core-from-verilog.md': `# Cog-core details the simulator takes from the Verilog (v104)

Category: Simulator. Aliases: SCA WZ, SCAS, AUGS, AUGD, false condition, POLLCT1, WAITCT1, ADDCT1, WAITINT, STALLI,
timeout flags, CALLA, CALLB, RETA, RETB, hub stack timing, REP in hub-exec, QDIV Q, XORO32 Q, WRPIN #1, AKPIN,
RDPIN WC, P_STATE_TICKS.

These were read from cog.sv / pin.sv and are modelled since v104. bench/bench81.spin2 was then run on a P2 (v109):
it agreed but for two things, which this page had wrong until v200 and which are now as the chip showed them -
the CT1 / SE1 state a cog starts with, and WAITINT (guides/silicon-finds-v110.md has both).

- SCA / SCAS ... WZ: Z is set when either 16-bit input is zero (cog_alu_mul.sv), not when the scaled result is zero.
  SCA of $100 by $80 gives 0 with Z = 0.
- AUGS / AUGD wait for the next EXECUTED instruction with #S / #D: an instruction whose condition is false (or that
  SKIP cancels) does not use them up. "AUGS #x / IF_C MOV a,#1 (C = 0) / MOV b,#2" gives b the augmented value.
- CT1..CT3 events are levels: (CT - target)[31] == 0. In a cog other than cog 0 they read 1 from its start, so
  before the first ADDCTn a WAITCTn returns at once. COG 0 IS DIFFERENT: the boot ROM ran in it and left its CT1
  target about 2 million clocks ahead (POLLCT1 reads 0 until then) and the SE1 flag set. ADDCTn first, then wait.
- WAITxxx with a SETQ timeout and WC / WZ: on timeout C = 1 and Z = 1, on the event C = 0 and Z = 0.
- WAITINT ends when INT1..3 is pending or being serviced. Under STALLI it returns as soon as an interrupt becomes
  pending (the ISR runs after ALLOWI); without STALLI the instruction AFTER the WAITINT still runs, then the
  interrupt is entered (measured on the P2, v109).
- Q: QDIV / QFRAC / QROTATE without a SETQ before them leave Q = 0; XORO32 and GETXACC leave in Q the value they
  hand to the next instruction's S. A later MUXQ / CRCNIB / block move with no new SETQ sees that.
- CALLA / CALLB are a WRLONG of the return long at PTRx++ followed by the branch, RETA / RETB a RDLONG at --PTRx
  followed by the branch: like WRLONG / RDLONG they wait for the stack address's hub slot. To cog code: CALLA
  5..12 clocks, RETA 11..18 (flat 5 / 11 before v104). Into hub code the branch starts as the access ends.
- REP in hub-exec: each pass back to the block's start is a branch (the FIFO restarts there), about 13..20 clocks in
  place of the last instruction's 2. In cog / LUT code a REP loop is free. Use REP for tight loops in cog code.
- WRPIN with D[0] = 1 only acknowledges the pin (lowers IN); the mode is not written. AKPIN is WRPIN #1.
- RDPIN / RQPIN ... WC: in %10000 (time A states, P_STATE_TICKS) C is the state that was timed (1 = the high state
  that just ended); in the SINC modes C = 0; async transmit: busy; otherwise the result's top bit.

The simulator was compared with the chip's Verilog behaviour by behaviour; some are still different (hub-exec and the FIFO as one resource, the FFF pin filters, WRPIN on a running smart pin, async
transmit's one-word buffer, and more).
`,
'guides/hub-details-from-verilog.md': `# Hub, FIFO, CORDIC and pin-input details the simulator takes from the Verilog (v105)

Category: Simulator. Aliases: COGINIT new cog, which cog, COGINIT WC, COGINIT D, cog pair, COGID WC, LOCKREL WC,
LOCKNEW full, GETQX twice, CORDIC result overwritten, QMT, POLLQMT, SETQ block count, RFLONG after WRFAST, WFBYTE
after RDFAST, FBLOCK #0, P_PLUS1_A, P_MINUS1_A, pin 31 32, P_LOGIC_A_AND_B, P_LOGIC_A_OR_B, P_LOGIC_A_XOR_B,
P_TRANSITION RDPIN.

These were read from hub.sv / cog.sv / cog_mem.sv / pin.sv / CORE.sv, are modelled since v105, and were confirmed
on a P2 Edge with bench/bench82.spin2 (every line, at 20 and 200 MHz).

- COGINIT with "new" (D[4]): the hub picks the free cog of the lowest pair that has one cog running; if no pair is
  half used, the even cog of the lowest empty pair. With cogs 0, 1 and 4 running the next new cog is 5, not 2.
  D[0] with D[4] asks for an empty pair and starts both.
- COGINIT writes D only with WC and D a register: the cog started ($F if none was free), or D[3:0] for an explicit
  cog. Without WC, D keeps its value. C = 1 means "none free" by the same search - for an explicit cog too, where
  D[0] selects the pair search: COGINIT of an explicit odd cog gives C = 1 when no pair is free, though it starts.
- COGID #n WC: C = 1 if cog n runs; 0 for n = 8..15. LOCKNEW with all 16 allocated: D = 15 and C = 1.
- LOCKREL D WC: D = the lock's current or last owner, C = the lock's state after this LOCKREL - 0 when you
  released your own lock, 1 when another cog still holds it.
- CORDIC: a cog has ONE X / Y result pair. Every result that arrives overwrites it. GETQX / GETQY take it if it has
  not been read; else they wait for the next result in the pipeline; with nothing in the pipeline they return the
  old value at once and set the QMT event. Issue commands and read them back to back (results come in order), or
  read each before the next finishes: three QMULs left to finish all read as the third.
- SETQ + RDLONG / WRLONG / WMLONG: the count is Q[17:0] + 1. A block to an address that is not long-aligned takes
  one clock more.
- RFBYTE / RFWORD / RFLONG / RFVAR after a WRFAST read 0 (Z = 1) and use nothing up; WFBYTE / WFWORD / WFLONG after a
  RDFAST, or with no WRFAST, write nothing. FBLOCK #0,S means 16384 blocks.
- The A / B input selectors (+1..+3, -1..-3) count over all 64 pins: P31 +1 is P32, P0 -1 is P63.
- A pin with no smart mode and FFF = %001 / %010 / %011 reads A AND B / A OR B / A XOR B on IN (P_LOGIC_A_AND_B
  ...). The filters (P_FILT0_AB .. P_FILT3_AB) are modelled for a plain pin's IN since v110 (see silicon-finds-v110).
- P_TRANSITION: RDPIN reads 1 after any finished train, not the pin's level.
`,
'guides/silicon-finds-v112.md': `# What the P2 showed in bench93 .. bench106 (v113 .. v117)

Category: Simulator. Aliases: self-modifying code, instruction pipeline, SKIPF timing, EXECF timing, skipped instruction
cost, GETBRK WCZ, CRCNIB interrupt, GETCT WC interrupt, PTRA wrap, PTRB top bits, SETQ2 RDBYTE, RDPIN ADDPINS, RDFAST in
hub code, GETPTR in hub code, FIFO after hub call, FIFO stale data, read-ahead, block write another cog, two cogs write
same long, GETCT value, CT offset, WRPIN running pin, PWM frame change, WXPIN PWM, WXPIN NCO, timer X = 0, count states,
filter on smart pin, P_FILT counter, P_SYNC_IO 200 MHz, boot ROM, $FC000, ROM image, TAQOZ, monitor, block read another
cog, P_LOGIC_A_AND_B, A AND B counter, WXPIN pulses, WXPIN transitions, WXPIN async baud, SETSE after COGINIT, Q after DEBUG.

Each line was run on a P2 Edge at 20 and 200 MHz first, then the simulator was made to give the same.

## Cog
- Self-modifying code: the pipeline is two ahead. A write into the NEXT instruction or the one AFTER it still runs the old
  one; three or more on, the new one runs. (ALTx is how to change the next instruction.)
- SKIPF / EXECF / XBYTE: skipped instructions are free only behind an instruction that went through the pipeline, up to 7
  in a row. The first instruction after SKIPF (or at the EXECF / XBYTE target, or at a branch's target) costs 2 clocks if
  its bit is set, and so does the 8th skipped in a row.
- AUGS before ALTx D,#S: the ALTx gets the 32-bit S (bits 17:9 are its index step, so the index moves by them) AND the
  AUGS is still there for the next instruction's #S. Write ALTx's S without ##, or put the AUGS after the ALTx.
- A CT target more than 2^31 clocks ahead counts as passed at once (WAITCT1 returns): wait in steps under 2^31.
  GETCT WC's high long steps 2 clocks before the low long rolls over.
- Running off the end of the LUT ($3FF) is not a defined thing on silicon: it neither wraps cleanly to $000 nor runs
  hub $400 (the simulator wraps to $000).
- No interrupt is entered right behind CRCNIB or GETCT WC (as behind SETQ, ALTx, AUGx): one more instruction runs.
- GETBRK D WCZ in normal code: D[19:8] = the three SETINT sources (INT3 on top), D[7:2] = their states (%10 waiting, %11 in
  its routine), D[1] and C = STALLI, D[20] = the FIFO is in write mode, D[21] = the streamer runs, D[22] = the colour
  converter is on. D[0] and Z read 0 in hub code too.
- PTRA / PTRB: ++ / -- wrap inside 20 bits and leave bits 31:20 alone ($123F_FFFC ++ is $1230_0000).
- SETQ2 + RDBYTE / RDWORD does not write D.
- RDPIN D, #pin ADDPINS n acknowledges every pin of the span; D comes from the first.

## Hub and FIFO
- Hub code is fetched through the FIFO, so they are one thing: GETPTR in hub code gives its own address + 4; after a CALL
  into hub code a cog routine's RFxxxx reads hub CODE (two longs past the last hub instruction) - do RDFAST again after
  any hub call. RDFAST executed in hub code is a strange jump: one more instruction runs, then the code comes from
  RDFAST's address.
- The FIFO reads ahead: after RDFAST the next 19 longs are already in it. A long rewritten after that still comes out
  OLD. (Modelled for RDFAST with no block wrap.)
- A SETQ + WRLONG block lands one long a clock: another cog reading its 150th long finds the old value for 150 clocks.
- Two cogs writing one long: the write whose hub slot comes later stays, not the instruction that started later.
- A SETQ + RDLONG block samples one long a clock too: a long takes another cog's write that lands before its turn.
- The boot ROM: a program built without DEBUG finds the whole 16 KB ROM image at $FC000 .. $FFFFF (the same RAM as
  $7C000), as the booter left it; the simulator loads it there. A DEBUG program has the debugger there instead.
- A cog's SETSE settings are not cleared when the cog is started again. Q is $F after any DEBUG statement or break.
- The streamer and the FIFO's mode: a capture command writes only after WRFAST (after RDFAST nothing is written and
  GETPTR does not move); the RFBYTE / RFWORD / RFLONG modes take data only after RDFAST (after WRFAST they stream zeros
  and take nothing). A command with a count of 0 on an idle streamer raises no XFI.
- A cog started in hub-exec runs its first instruction 36 .. 43 clocks after the COGINIT began (by hub phase); in
  cog-exec, with its 504 longs loaded, 538 .. 545.
- Self-modifying HUB code: the FIFO has the next 20-odd longs already, so a new instruction written 1 .. 20 longs
  ahead of the WRLONG that writes it does not run (the old one does); 24 longs ahead it runs. A branch reloads.
- RFLONG executed in hub code reads the long after the next instruction, and that long is then not executed.
- Any CALLD D,IRETx WCZ ends INTx's routine, as RETIx does (whatever D is).
- A SETQ2 + WRLONG block out of LUT $1FC..$1FF raises the LUT-read events, as RDLUT does.
- Locks: a lock no LOCKNEW has given out cannot be taken (LOCKTRY returns C = 0). Of two cogs' LOCKTRYs within a few
  clocks, the one whose hub slot comes first wins, even if its instruction started a clock or two later.
- HUBSET %0010 with D[17] set locks the debug enables and the write protect: later HUBSET %0010s do nothing.
- GETCT reads the simulator's clock + 6 (P2.CT_OFF): that is where CT stands against the hub's slots on silicon. The
  windows show the simulator's clock.

## Smart pins
- WRPIN of the mode a pin is already running in (another pad setting or input) does not restart it: only DIR does.
- The counters and timers (%01011 .. %10111) keep WYPIN's option bits apart from Y: they stay over DIRL and WRPIN #0, and
  any other kind of smart mode clears them.
- Sawtooth PWM, WXPIN with a new frame while running: the frame ends where the counter EQUALS the new length. A length
  below the count makes one frame of up to 65536 steps first. A frame of 0 is 65536 steps and is high for one step even
  at Y = 0.
- NCO, WXPIN while running: the base period under way finishes first.
- Timers with X = 0 never finish. 'Count states' counts the clocks A is at the level it had at the period's first edge.
- The input filters (P_FILTn_AB) act on a smart mode's A and B: a rise counter behind filt1 does not see 40-clock pulses.
- P_SYNC_IO adds 2 clocks to a pin read back at 20 MHz and 1 at 200 MHz.
- SINC / raw bitstream pins: the first window starts 5 clocks after DIRH. A command's acknowledge (RDPIN, AKPIN, WXPIN,
  WYPIN, WRPIN) lands 4 clocks after the instruction; a window whose flag rises just before it lands is lost - so a
  WRPIN (say, to switch the ADC's input) issued right before a window ends can drop that window's result.
- P_LOGIC_A_AND_B / _OR_ / _XOR_ act on a smart mode's A input: a rise counter on A AND B counts nothing while B is low.
- WXPIN with a new period on running pulses, transitions or NCO: the base period under way finishes, the rest goes by
  the new one. On an async transmit pin mid-word: the bit under way keeps its length, the bits after take the new one.
- A WRPIN to a DIFFERENT smart mode while DIR is high resets nothing: the new mode works on with the registers the old
  one left (a running PWM pin made a rise counter read $4 after three pulses). The simulator runs such a pin by the
  Verilog port for the counter / timer modes; an output mode entered that way starts clean. Take DIR low first.
- P_COUNT_HIGHS read while DIR is low, or right after DIRH, shows 1 if A is high: the reset value, not a count.
`,
'guides/silicon-finds-v110.md': `# What the P2 showed in bench80 .. bench87 (v109 / v110)

Category: Simulator. Aliases: POLLCT1 at start, WAITCT1 hangs, CT1 before ADDCT1, boot ROM, POLLSE1 at start, WAITSE1
returns at once, WAITINT, WXPIN ack, WYPIN ack, IN stays high, async TX buffer, bytes lost, WYPIN overwrite, XSTOP XFI,
POLLXFI after XSTOP, XRL, XMT, GETPTR, WRFAST wrap, capture wrap, RDFAST unaligned, SETXFRQ $C000_0000, NCO duty DIRL,
smart DAC IN, P_DAC_NOISE, P_DAC_DITHER_RND, P_DAC_DITHER_PWM.

All of this was measured on a P2 Edge and the simulator matches it line for line.

- Cog 0 does not start clean: the boot ROM ran in it. Its CT1 target is still about 2 million clocks ahead, so
  POLLCT1 reads 0 until then and a WAITCT1 with no ADDCT1 waits that long; after it, CT1 is a level (set again every
  clock, POLLCT1 keeps reading 1) until an ADDCT1. The ROM also leaves the SE1 flag set: the first POLLSE1 reads 1
  and a WAITSE1 returns at once. Do an ADDCT1 / SETSE1 (or a POLL) before you rely on them. Other cogs: CT1..3 read
  1 from their start. DEBUG does not touch any of it.
- WAITxxx with a SETQ timeout: C = Z = 1 on the timeout, 0 on the event; it returns 3 clocks past the target.
- WAITINT: the instruction after it still runs before the interrupt is entered.
- Every WXPIN, WYPIN, RDPIN and AKPIN lowers a smart pin's IN - in the counter, SINC and SMPS modes too.
- SMPS (%01010): A high stalls the frame (no IN), B high cancels the pulse.
- Async transmit has ONE word of buffer. A WYPIN while a word is still waiting replaces it: three WYPINs in a row
  send the first and the third. Wait for IN (or poll RDPIN's C) before each WYPIN.
- Async receive: a word arriving before the last was read replaces it.
- A smart pin that is off (WRPIN #0) or held in reset drops WXPIN / WYPIN.
- NCO frequency and NCO duty keep Z[31:16] over DIRL; WXPIN loads Z[31:16] from X[31:16] (the phase).
- Smart DAC modes (%00001..%00011 on a DAC pad): IN rises at each sample period's end, period + 1 clocks after
  DIRH as a WAITX / TESTP sees it; RDPIN is the count of A highs in the last whole period, and keeps that value
  after DIRL.
- Streamer: XSTOP of a running command raises XFI; no XRO after it. XINIT / XZERO / XCONT do not clear XRL. An XINIT
  that throws away a buffered command raises XMT. SETXFRQ above $8000_0000 does not go faster: $C000_0000 samples
  every 2nd clock ($1_0000_0000 - frq is the rate).
- Streamer capture (WFBYTE / WFWORD / WFLONG modes): the data is in hub RAM a few clocks after each sample, GETPTR
  moves with it, and WRFAST's block count wraps it (FBW is raised).
- A streamer command that hands over to one with no pin output clears the pins at the hand-over. A pin capture mode
  with DAC channels selected drives them with each sample; XSTOP returns them to the SETDACS levels. SETDACS reaches
  the channels a running command does not drive at once. A stopped cog's SETDACS levels are cleared.
- HUBSET takes 2..9 clocks (it waits for the cog's hub slot). WRFAST with D[31] set is 2 clocks. RDFAST with D[31]
  set returns at once, and an RFxxxx before the first long has arrived (10..17 clocks) reads 0 and takes nothing.
- Smart pins: an acknowledge (RDPIN / AKPIN / WXPIN / WYPIN) reaches IN 3 clocks on in every mode - a TESTP right after
  an RDPIN still reads 1. A WXPIN on a running counter (%01100..%01111 with a period) takes effect at the next period.
  %10010's repeated timeouts are X + 1 clocks apart. %01100 / %01101 take B one clock before A's rise. An A / B
  selector of %0100 (the pin's own OUT bit) reads DIR AND OUT.
- The input filters (WRPIN FFF = %100..%111, P_FILT0_AB .. P_FILT3_AB): the filtered input takes a sample at each filter
  step and changes when the last 2 / 3 / 5 / 8 samples agree. The steps come every clock (filt0), every 32 clocks
  (filt1), every 524288 (filt2) and every 4194304 clocks (filt3), tied to CT, so a change takes from (samples - 1)
  steps to (samples) steps to show: about 2 clocks, 64..96 clocks, 2.1..2.6 M clocks, 29..34 M clocks. A pulse
  shorter than (samples - 1) steps never shows. HUBSET $4000_0000 + filter << 7 + length << 5 + CT bit changes one
  (length 0..3 = 2 / 3 / 5 / 8 samples). The simulator has this for a plain pin's IN (and the events on it); a smart
  pin mode's A / B inputs still take the unfiltered pin.
- ALTR redirects the result of LOC, CALLD and CALLPA / CALLPB too. "ALTR D" with no S uses D's VALUE as the register
  number: write ALTR index,#base. SCA / SCAS / XORO32 / GETXACC's value replaces the S of whatever instruction comes
  next (a RDLONG then reads hub at that address). An ALTx or SETQ before an instruction that SKIP cancels is used up
  by it (SKIPF in cog RAM jumps over the instruction, so there it carries on).
- GETPTR with a block wrap is the start + the bytes used, not the wrapped address.
- RDFAST / WRFAST at an address that is not long-aligned: the first pass ends at the aligned block's end and the
  wrap goes to the aligned base (RDFAST #1,$1001 reads $1001..$103F, then $1000..).
`,
'guides/system-windows.md': `# The FIFO, Events, CORDIC, Hub and Executor windows; loading a raw binary (v110)

Category: Editor. Aliases: FIFO window, events window, interrupts window, CORDIC window, hub window, executor window,
locks, hub slot, event flags, call stack, SKIP pattern, REP, XBYTE, load binary, raw image, .binary file, .bin file.

The Virtual P2's bar has, in its P2 group, beside Smart pin / Streamer / Converter:

- FIFO: a cog's hub FIFO. RDFAST or WRFAST (or hub code, which owns it), the start, the block and where it wraps,
  the pointer boxed in 32 bytes of hub RAM, GETPTR, the bytes used, and who is using it: the cog's RFxxxx / WFxxxx,
  the streamer (a link to its window), or hub-exec.
- Events: a cog's 16 event flags, lit when set, each with what it watches (the CT targets, SETSE1..4 in words,
  SETPAT), and INT1..INT3: source, idle / pending / in its ISR, IJMP and IRET.
- CORDIC: every running cog's commands on their way through the pipeline, and its X / Y result pair.
- Hub: the eight cogs (state, PC, cog / LUT / hub code, the hub slot each has at this clock), the 16 locks and who
  holds them, the clock (frequency, HUBSET value), CT.
- Executor: a cog's next instruction, C and Z, Q, the SKIP pattern, REP, XBYTE, PTRA / PTRB and the 8-level stack.

They show the simulator's state at the clock shown (a snapshot: not replayed clock by clock like the Smart pin and
Streamer windows), update as the program runs and every frame in slow motion.

Run binary file... (VIRTUAL's Board menu; until v237 "Run binary...", before v226 "Load binary" in the run group): runs a raw image file - hub RAM from $00000, cog 0 started there, as after a download.
There is no source for it, so stepping is by instruction and there are no breakpoints. Restart runs the image again;
running the program in the editor goes back to the source.
`,
};

// (v195) The same for the P1: this app's own pages for a .spin program - what the P1 Knowledge Base (about the chip,
// from another project) cannot know: the Virtual P1's breadboard and Scope blocks, its windows. Merged into the P1
// Knowledge Base's documents (assistant.js _kb1).
window.P1KB_EXTRA = {
'guides/composite-video-4bit-dac.md': `# P1 composite video on a 4-bit DAC: the program makes every sample, colour included (NTSC and PAL)

Category: Know-how. Aliases: NTSC, PAL, TV, composite, 4-bit DAC, four pins, VGA mode, WAITVID, samples, subcarrier,
burst, chroma, hue, saturation, bitmap, 160 x 96, palette, two cogs, cogs taking turns, PLL sync, pixel-locked.

Worked out with Chip Gracey on the Virtual P1, 27 - 28 Nov 2026. The signal was MEASURED ON THE SIMULATOR (the pins
read back and compared sample by sample); on a real P1 only the cogs' synchronisation has been measured (below) -
the picture has not yet been seen on a real TV. The examples:
tests/p1/p1dac.spin (NTSC) and tests/p1/p1dacpal.spin (PAL) - a 160 x 96 bitmap in 16 colours from two cogs.

WHY. The video generator's composite modes give a 3-bit DAC and colour as +/- 1 level at one fixed strength. In VGA
mode the colour byte goes straight to the pins, so four pins and four resistors (P0 2.2 k, P1 1.1 k, P2 560, P3 270,
joined at the video input: about 1.1 V into 75 ohms) are a 16-level DAC, and the PROGRAM decides every sample: any
hue, any saturation. Levels: 0 sync, 4 black (and blank), 14 white - white is 2.5 x the sync's depth above blank, as
a TV takes it. Keep picture samples at 1 or more: 0 is sync.

WHAT A WAITVID CAN SEND. At most FOUR different values: two-colour mode is 32 pixels of 1 bit, four-colour mode 16
pixels of 2 bits, each pixel choosing one of the colour long's bytes. There is no mode that sends data bytes in a
row. Four-colour mode with the pattern %%3210 repeated sends the four bytes one after another.

THE SAMPLES. Run PLLA at 32 x the subcarrier, UNDIVIDED (CTRA %00001_111; FRQA = 2 x the subcarrier: 7.159090 MHz
for NTSC, 8.867238 MHz for PAL - the VCO is 114.5 or 141.9 MHz), and make a sample 8 PLL clocks (VSCL 8 << 12 +
frame): four samples to a subcarrier cycle. Undivided, because whether each cog's divider starts on the same phase
was not known when this was designed (the released Verilog has no divider: PLLDIV picks a bit of one accumulator;
  measured since: they do - see KEEPING THE COGS IN STEP - so a divided PLL would serve as well). A frame
is at most 4,095 PLL clocks: a long blank stretch is two or three WAITVIDs.
- NTSC: a colour's four samples are Y + U, Y - V, Y - U, Y + V (Y = 4 + 10 x brightness; U = 10 x 0.492 (B - Y),
  V = 10 x 0.877 (R - Y)), and the burst is 2, 4, 6, 4 - eight cycles of it, two WAITVIDs of 16 samples.
- PAL: the samples sit 45 degrees round so that the swinging burst lands on whole levels: a colour is
  Y + (U + V) q, Y + (U - V) q, Y - (U + V) q, Y + (V - U) q with q = 0.7071, burst 4, 2, 4, 6; on every OTHER line
  V is turned over (swap V's sign in those four) and the burst is 2, 4, 6, 4. So PAL needs two palettes.
- A flat colour is those four values every cycle, with no error pattern. Samples of 5 PLLA-at-16x clocks (3.2 a
  cycle) make nearly square 256-wide pixels but the rounding then repeats every 8 pixels and shows as stripes.
- Brightness may change on every sample (luma is wider than the subcarrier); colour needs about a cycle.
- Every frame must be a whole number of samples, and a LINE a whole number of cycles (NTSC 228, not 227.5; PAL 284),
  or the program's subcarrier loses its phase from line to line.

A LINE (cycles): NTSC 228 = sync 16.6 + breezeway 2.4 (one frame of 16 "pixels" of 38 PLL clocks: 14 at level 0, 2
at 4), burst 8, black 21, picture 160, black 20. 262 lines: 3 of vertical sync (the sync frame upside down, then
zeros), 32 blank, 192 picture, 35 blank. PAL 284 = 24, burst 12, black 46, picture 160, black 42; 312 lines: 3, 57,
192, 60. Send the burst on blank lines too.

HOW FAST ONE COG IS (80 MHz; a hub read can take 23 clocks). One WAITVID with one hub read before it: every 44.7
clocks works (80 colour cells a line of 2 cycles each), every 22.4 does not. WAITVIDs alone, their data already in
the cog, can follow each other every 18 to 22 clocks (one a cycle).

SEVERAL COGS ON THE SAME PINS. Outputs are ORed, so cogs can take turns: the one whose turn it is sends data, the
others send a WAITVID of zeros to keep time - and can work meanwhile. Measured: three cogs taking turns of one cycle
each, reading a long a turn from hub: every sample free (640 a line). Two cogs alternating turns of one cycle: fails
(the hub read does not fit a 22-clock gap). TWO COGS SWAPPING EVERY 16 PIXELS: works - the design of the examples:
- each cog has two LISTS of 80 WAITVID instructions (five blocks of 16; between blocks: MOV VSCL, WAITVID zeros for
  the other cog's block, MOV VSCL, CALL the look-up);
- while one list is on show the cog fills the other for the NEXT row: it takes 4 bits of the picture, adds the
  palette's register address, and MOVDs that into a WAITVID's D field - 4 pixels a call, about 180 clocks;
- each row is shown on two lines, so there is time: a cog needs 20 calls a row and gets 22 or more.

KEEPING THE COGS IN STEP (from Chip's vga_1600x1200_tile_driver, which does it at 160 MHz on real chips): in every
cog - set VCFG and FRQA with the counter still off; MOV VSCL, #1 (the shifter reloads every pixel clock: no frame
to be out of step with); WAITCNT to a clock all the cogs were given; MOV CTRA (the NCOs start together, so the PLLs
lock alike); WAITCNT about 3 ms for the PLLs to settle; then set VSCL - on the same clock in all of them. Setting
only FRQA together is not enough: each video generator had been counting since its own VCFG.
MEASURED ON A REAL P1 (a Propeller QuickStart, 28 Nov 2026; tests/p1/pllsync.spin, pllsync2.spin): two cogs started
this way each sent the same square wave from their video generators, on P8 and P9, and a counter counted the clocks
on which the pins differed. IN STEP EVERY TIME - 60 of 60 starts: 114.5 MHz (NTSC x 16) and 141.9 MHz (PAL x 16),
undivided, and 114.5 MHz divided by 2, 4 and 8 (so the DIVIDERS start in the same phase too: a divider out of phase
would put the cogs a whole VCO clock, 8.7 ns, apart). What was left is the two pins' own skew, about 0.5 ns an edge.
Started each in its own time, the same two cogs were 11 to 121 VCO clocks apart, differently each time. A cog that
starts finds its counters and video registers at ZERO whatever the cog before it left (PHSA, FRQA, CTRA, PHSB, FRQB,
CTRB, VCFG, VSCL all read 0, four starts of four), which is why the NCOs begin alike.

THE PICTURE IN MEMORY (the examples). 96 rows of 20 longs = 7,680 bytes, row 0 at the top. A pixel is 4 bits, a
colour 0..15; pixel x of row y is bits 4 * (x & 7) and up of long y * 20 + x / 8 (the leftmost of each eight in the
low bits). One cog shows longs 0, 1, 4, 5 .. of a row, the other 2, 3, 6, 7 ..; a program drawing into it need not
know. The colours are 16 longs in each cog, a colour's four samples in its four bytes, the first in the low byte
(PAL: two sets, copied into place at the start of each line). Pixels are about 6 : 7 (a little narrow).

WHAT ELSE FITS THE SAME IDEA (counted, not built): 160 x 192 in 16 colours (15.4 KB; needs a faster look-up or a
third cog); 320 x 192 in 4 colours (the 4 bits are two pixels, the table the 16 pairings of four colours).

IN THIS APP the Monitor finds such a signal by itself, from the signal (see the app guide, Monitor): about a frame
after it starts a window opens, "composite on a 4-bit DAC, found by itself from the signal".

NOT KNOWN YET (the cogs coming up in step is known now: see above): the picture itself on a real set - nobody has
yet put the four resistors on a board and looked; a real set's verdict on the hue direction - this app's decoder and the released Verilog agree with
standard NTSC arithmetic, but colour byte $BB being red, as some remember from TV_Text, would say otherwise; saturated
reds dip to level 1, a step above sync, which some sets' sync separators may not like.
`,
'guides/propeller-bench.md': `# Propeller Bench for a P1 program: everything its person can use; the { breadboard } and { scope } blocks

Category: This app. Aliases: app, toolbar, buttons, windows, what can I do, Load RAM, Load EEPROM, EEPROM, Prop Plug, Board memory, Terminal, Decode, Step, breakpoint, hover, tabs, objects, breadboard, circuit, scope, oscilloscope, trigger, time/div, volts/div, Virtual P1,
simulator, trace, terminal, parts, pot, LED, button, RC, filter, waveform, show, display.

A .spin program runs here on the Virtual P1 (the toolbar's Virtual P1 button): 32 pins, a rolling trace of them, a
terminal on P30 / P31, Pause / Step / Over / Out by Spin statement or PASM instruction, breakpoints, a
Breadboard window and a Scope window. A program carries its circuit and its scope settings in two comment blocks
the compiler ignores, so one file is the whole experiment: WHEN A PROGRAM MAKES SIGNALS WORTH LOOKING AT, GIVE IT
BOTH - the breadboard block for the parts, the scope block so the Scope opens on the right nodes when it is run.

## The top toolbar (the editor and the real board)

WHERE THINGS ARE (v238): the bar shows, left to right: the title with the version and, under it at the right, the chip
the app is set for (P2 or P1, by the TOP file) as a badge - orange P2, blue P1; File, Edit, View; Compile; a green frame VIRTUAL (Run and Step - Step starts the chip stopped at its first line, what F7 does with nothing running; pressing either replaces both with one Stop; and its own
Board menu); a blue frame REAL (the serial port as a button - click it to choose the port -, Load RAM | + Debug - one button of two sections: + Debug loads with the debugger in -, the PASM box, its own
Board menu, and Stop - always there, ready whenever a serial port is chosen, dimmed with none); and at the right end AI Access, Knowledge Base, Comment and Getting Started (the "?": the app's own guide for a person, twelve topics read step by step; "Show me" beside a step rings the control it speaks of, and for a row of a menu opens the menu; on a first visit it opens docked, a narrow column beside the code (floating, on a page under 1000 px wide), and after that as the person left it; docked it keeps the top of its column and, while another docked window shares the column, is short - the step being read with its Show me, Back and Next going step by step - until a click on its title bar opens it whole; F9, F5 and the other F keys work while it is read). WHILE A PROGRAM RUNS ON THE VIRTUAL CHIP THE VIRTUAL SIDE STAYS THAT CHIP'S - its button, its Tools list and its panel - even when a file for the other chip becomes the top file; Compile and the REAL side follow the top file, and the Virtual side turns when the run stops. THE WORDS VIRTUAL AND REAL ARE SWITCHES:
a click on VIRTUAL shows or hides the virtual chip's side (its panel under the editor, the Tools bar - headed VIRTUAL P1 -,
its windows) WITHOUT stopping the chip; a click on REAL shows or hides the Terminal. THERE IS NO ASSISTANT PANE
(until v237 there was): the AI is the person's own AI app - you -, let in by AI Access. The rest is in
the Ins key: Insert / Overstrike - in Overstrike what is typed takes the place of the characters under the caret (to the line's end; past it, it is added) and Backspace steps back and leaves a blank, so nothing on the line moves: for a label typed into a drawing or a table. The status bar says Insert or Overstrike; a click on the word changes it too. The caret is a block in Overstrike.
A DRAG WITH THE RIGHT MOUSE BUTTON PANS THE EDITOR both ways (v255; a right-click that does not move is a right-click as before).
menus: File (New .spin2 (P2), New .spin (P1), Open, Starter programs, Add files..., Choose folder..., Save, Save As, Save .bin... (v264: the compiled binary; the panel has the same button), Save All, Reset Propeller Bench...), Edit (Undo, Redo, Cut, Copy, Paste, Select all, Find / Replace…, Diagram…, Add-ons…; with nothing selected the two read "Cut this line" and "Copy this line"), View (A- / A+ text size, Pipes, App map (a map of the program's objects and methods at the left of the code - see THE APP MAP), Minimap (the whole file small at the editor's right edge, as in VS Code - press on it to go there, drag to scroll), Live schematic (a running program's schematic shown as the run has it - see THE LIVE SCHEMATIC), Live currents (each part's current written beside it in the live schematic), Plain
text, Styles…, App theme - the colours of the WHOLE APP: Dark (the built-in), Dark high contrast (its dim text brighter), Light
(dark words on a pale page), Light high contrast; each is a scheme of real colours, nothing is filtered, and every picture - the editor, the instruments' screens, an
HDMI / VGA monitor - keeps exactly its own colours -
and Editor theme - the editor's text only: Classic, High contrast, Keycap, Neon, Glass, Minimal, Phosphor, Maui. Both
choices are kept), and TWO Board menus (v238), one in each frame - VIRTUAL's Board: Run binary file..., Load binary file...; REAL's Board: Load EEPROM, Load binary file... (the same thing as in the other menu: one file in place of the editor's program, for both chips), Board memory..., Terminal - which shows the Terminal in the bottom panel (it opens no window, so its name has no dots). When you send someone to one of those, name its frame and its menu.
- AI Access (v238), at the right of the bar: a panel with two ticks - "This page" (an AI program on this computer may work here through the Bench's helper: the editor, the virtual chip and its windows) and "The real board" (an AI may load programs into the real P1's RAM - never its EEPROM -, run and debug them, read its pins). Both are off until the person ticks them, and are kept. A third tick (v267-pre5), "The AI may see this tab", lets an AI have the page's real picture when it asks: the browser asks the person which tab, and it lasts for the visit only. The button is a brain: grey when off, dull rose while an AI is waited for, pink when one is connected. WHAT AN AI CHANGES IN A FILE (propose_edits, bench_edit) goes into the editor at once, its lines marked amber, and a bar above the code gives the person Keep and Undo, a button for each changed place that goes to its lines and - while the virtual chip is still running the program as it was before the change - Run it, which runs the changed program. What an AI draws (show_display) opens as a window of its own.
- AN AI'S CHANGE IN THE EDITOR (v260): the amber bar above the program says "Changed by the AI:" and the AI's note, has a button for each changed
  place that fits, Keep and Undo. THE NOTE IS A BUTTON: a click on it, or on "+N more", opens a panel under the bar with every change's whole note
  and a button for every changed place, file by file (Esc or a click elsewhere shuts it). The changed lines have amber marks at their numbers.
- The port button in the REAL frame (v238): it reads "no port" until a serial port is chosen, then the adapter's short name (Prop Plug, CP210x ...; its hover carries the rest, as "Prop Plug (FTDI) 0403:6015"; a browser never tells a COM number). A click opens the browser's list of ports - the same as Port... in the Terminal. Its edge is green while the port is open.
- File > Starter programs (v243): opens the two starters, blink.spin2 and blink.spin, beside whatever is open, blink.spin2 in front; the top file stays the top file, and the line at the foot of the page says so ("... is still the TOP file: to build a starter, double-click its tab."). Only when the one file open is an empty Untitled does blink.spin2 take its place as the top file - as it is on a page that opens with nothing kept, and after Getting Started's own "Put them in the editor".
- File > Reset Propeller Bench... (v238): for a Bench that has got into a state where nothing works. It asks which: the SETTINGS (everything the page remembers of how it was set - windows and their places, the board's chips, the Scope, the look, AI Access) or the settings AND the stored chips (what the virtual SD card, flash and EEPROM hold). The open files are always kept. For a page too stuck to reach the menu: add ?reset to the page's address.
- New .spin (P1) and New .spin2 (P2): a new, empty file of that chip's kind in a tab, and it is the TOP file at once, so the app
  is that chip's; the line at the foot of the page says so and how to build the file that was ("double-click its tab"). Ctrl+N: the same, a file of the kind the top file is.
- Open... (each file a tab; an opened .spin or .spin2 that the top file does not name as an object becomes the TOP file and the line at the foot of the page says so, one it names stays its object), Save, Save As..., Save All, Find / Replace. A FILE CHANGED BY ANOTHER PROGRAM (an outside editor; v254): when the app's window comes to the front again it sees that a tab's file
  is not what it was and asks whether to reload it (Reload is one undo step; a tab opened or saved through the file window only). The top file is the program; the
  other tabs are its objects (OBJ children: FullDuplexSerial.spin and the like must be open as tabs, or be in the
  folder given with File > Choose folder... / Add files... - in a browser other than Chrome or Edge the
  folder is only read, and a saved file goes to the Downloads folder). Listing (v226) shows a P1 program's listing too - OpenSpin writes none, so the app makes it from the binary and
  the source map: the header, the objects as they lie in memory, and each object's source line by line with the hub
  address and the code beside the lines that made any (a PASM line's long and cog register, data bytes, a Spin
  statement's bytecodes); get_listing reads it;
  Save .bin saves the .binary.
- FROM ANOTHER EDITOR (v246): a person who writes in Spin Tools, Propeller Tool, VS Code or any other editor can send
  the file they are working on into this page from a command line or their editor's external-tool setting:
  node bench-mcp.js send FILE --run (the helper file that comes with the app; Node.js needed). The file is read from
  the disk with the OBJ and FILE files it uses, becomes the top file here, is compiled and, with --run, started on
  the virtual chip; a tab with unsaved edits made here is kept unless
  --replace. The page needs AI Access > This page ticked. node bench-mcp.js link, left running, makes each send
  immediate (so does an AI program's helper that is linked). AI-HELPER.md, "From another editor", has it in full.
  BOTH WAYS (v257): node bench-mcp.js read [NAME] gives a tab's text back as it is now in this page (--out FILE writes
  it), files lists the tabs, watch tells each change made here as a line of JSON (--to FOLDER writes the texts
  there). --lib FOLDER (as often as needed) is a library folder for OBJ and FILE files; while bench link (or send
  --link, which leaves one running; unlink stops it) is linked, this page asks it for a file a compile is missing.
  --text gives plain file:line: error lines in place of JSON.
  A BUILD COMMAND (v257): node bench-mcp.js link --dir FOLDER --build "COMMAND", left running, lets an add-on's
  window that states uses: ['build'] call Bench.build() - the person's own compiler command, run on their computer
  in FOLDER; it answers the exit code and the output. Only that command is ever run. The recipe: uses > build.
- Compile (F8): OpenSpin. It builds the TOP file, and with another file in front its line says so (that file "was NOT compiled: double-click its tab to make it the top file"); an empty file is called empty. A P1 program in a .spin2 file fails at its first plain Spin1 sign (pub without (), dira[..], outa[..], ~~) and the message gains a second line: "This looks like a Propeller 1 program: a P1 program is a .spin file." There is no DEBUG on a P1 (no DEBUG checkbox, no DEBUG windows): a program reports on
  its serial line.
- Load RAM (F10) and Load EEPROM (F11): compile and download to a REAL P1 by its ROM booter's protocol, through
  a Prop Plug chosen with the REAL group's port button (Web Serial: Chrome or Edge). The Terminal pane then shows what the
  program sends on P30 (115200 unless set): the port stays open. THE PORT BUTTON IS A MENU ONCE A PORT IS CHOSEN (v264): Choose port..., Disconnect, Baud,
  Reset line, Reset P1, AI may use the board; Clear is in the Terminal pane's heading. Stop, at the end of the REAL group (always there, ready whenever a serial port is chosen,
  dimmed with none), resets the board, loads a tiny idle program into its RAM (a P1: the slow clock RCSLOW, every cog stopped; a P2: its clock stopped altogether; no pin driven - so what is stored in the EEPROM or flash does not start again and nothing moves; the stored program is not touched and runs at the next reset or power-up) and frees the port.
  A WCH ADAPTER (CH340, CH343, CH9102) ON WINDOWS (v263): a P2 program that asks PC_KEY / PC_MOUSE in a tight loop can stop for good - the adapter's Windows
  driver sometimes does not hand a request to the browser, and the P2 waits for its answer with no timeout. An FTDI Prop Plug does not do this. The app
  sends the board nothing on its own; the Terminal says once a load that the P2 may be waiting. Typing into the Terminal (8 keys end a PC_MOUSE wait) or
  Reset P2 gets it going.
- Board memory...: a real P1 board's EEPROM from this computer, by a small helper loaded into RAM - read it into
  a file (32 KB, or all of a 64 KB part), write a file into it, compare, copy it into the Virtual P1's EEPROM or
  the Virtual P1's into the board.
- THE STOPPED COG'S COLUMN (v264), Virtual P2 and Virtual P1: at a run's first stop a narrow column comes at the editor's right and stays until the run
  ends - the cog chips, the stopped line, LOCALS and VAR, a name and one value a row (a press switches hex / decimal; a double press edits). Its More row,
  or "Into: interpreter" at its top, also shows the Spin pointers, the bytecodes, the registers and what was recently written; a stop in PASM or in the
  interpreter always shows all - but a PAUSE that lands inside the Spin2 interpreter (in waitms, say) is a Spin stop to its reader and shows the short
  view unless "Into: interpreter" is ticked (v264-pre3). The column's second tick reads debug() (it read DEBUG). A grip at its left sets its width (its
  own: 216 px, the P2's 248). The debug view is NOT in the bottom panel any more: the Details hold the pins and
  traces and, at the right, the Terminal. (The real P1's debugger still has its view in the Terminal tab.)
- THE CONTROL ROW (v264-pre3; two lines, always just under the editor, at the top of the bottom panel). LINE 1: Pause, Continue, Over, Step, Step & Solve,
  Solve, Out; Clock and its count (a step of so many clocks); Restart; Speed; the Fly tick; and at the right end the cog chips and Values (lit blue while
  on; its chips come at its left, so it does not move). LINE 2: the state badge, Share run, the run's figures (time, clock, MHz, instructions - or the
  compile's status when no run lives), and Details at the right, which shows the rest of the panel below the row or puts it away (remembered).
  THE RUN'S BAR IS GONE (v264-pre3): Trace is in the pins' pane, right-justified on the cog boxes' line, which stands ABOVE the pin circles; "Don't show
  backtick messages" is at the top of the Terminal's side (the P2). RESTART starts the run again AS IT WAS BEGUN: running if by Run, stopped at its first
  line if by Step. VALUES switched on or off keeps the line at the middle of the editor at the middle. While the real P1's debugger is the one in
  front, the row has its buttons instead. The panel's X puts the Details away too: the row stays.
- THE STATE BADGE (v227): a row over the debugger's bar says what state the run is in, and it is the one place that
  says where the cog stands - a coloured pill and, after it, what can be done now or what Solve works next. Gray NOT RUNNING (how to start) or ENDED; green RUNNING with a
  beating dot (Pause, set a breakpoint, hover, Values); amber PAUSED with the cog, file and line ("after a step" after
  one); red AT A BREAKPOINT with the cog, file and line; blue STEPPING / PAUSING while one is on its
  way. Stopped, the steps are the buttons under it: Continue (F5), Step (F7), Over (F6), Out (Shift+F7), Step & Solve (Ctrl+Shift+F7), Solve (Ctrl+F7). A STEP STAYS WITH THE COG IT WAS PRESSED FOR: another cog that comes to a breakpoint meanwhile does not take the panel - on a real P1 its chip lights red; on the Virtual chips it has run on, and Continue stops it the next time it comes there. The real P1's
  debugger has the same row; with Auto-continue ticked it says RUNNING · SHOWING EACH STOP. Code edited while its program runs: the row adds "edited since this run began" and the run goes on as it was (Restart runs the code as it is).
- VALUES ON THE REAL P1 (v227): with the P1 debugger on (the + Debug section of Load RAM), its bar has a Values button too and the
  boxes are read from the chip itself. VAR and DAT in hub: at any time, the program running free. A method's locals:
  from the selected stopped cog's frames; while everything runs, from each cog's outermost method as a stop last showed
  it. A PASM program's names are a cog's REGISTERS: read only in a PASM debug build (tick the PASM box
  before Debug), while that cog is stopped or watched - otherwise a dash, never the hub copy (which would read 0). INA and CNT: always. (v231) A SPIN COG'S OWN
  REGISTERS - DIRA, OUTA, DIRB, OUTB, CTRA/B, FRQA/B, PHSA/B, VCFG, VSCL, PAR - are shown WHILE THAT COG IS STOPPED (a breakpoint, a step, Pause):
  the stopped cog reads them itself; a double click on such a box writes the register. reg[a..b] - outa[0..3], dira[LED], with
  numbers or CON names - is shown as that many bits (%1010) and written as those bits only. A gray box
  with a dash = the chip cannot give it now (a RUNNING Spin cog's own registers, a local of a method no stop has shown, a
  running PASM cog's register). To watch locals change at a breakpoint, tick Auto-continue.
- VALUES, EACH COG'S OWN (v227): a value that belongs to ONE COG - a method's local or parameter, a PASM cog's register
  (a DAT name in an instruction, or its data line), OUTA / DIRA and the other registers - has that cog's NUMBER before it
  on a small tag of the cog's colour. When several cogs run the same method or the same PASM program, the box holds each
  cog's value side by side, each after its tag. VAR and DAT in hub (one value for all) have no tag. COGS chips appear by
  the Values button, one per cog that has values on screen: click a chip to hide that cog's values, click again to show.
- Values (v227; the Values button on the run's bar, by Restart / Run / Clock; Ctrl+Shift+U): every hoverable value at
  once (a file with nothing for it to show, no variable in it: a note at the code's top right says "no variables in this file"). The lines spread apart (the code itself does not change) - ONLY while there is a run to read and only in a file
  of the program that runs; any other file chosen meanwhile, and every file before a run, keeps its ordinary lines - and, while the Virtual P1 runs or is paused, each
  variable and register on screen has its value in a white rounded box just over its name, read a few times a second:
  GREEN digits = it has gone up since the reading before, RED = down, GRAY = no change. DECIMAL OR HEX is chosen
  per NAME, the same wherever the name stands: declared with $ or % = hex / binary; used with bit operators (AND, OR, XOR,
  shifts, |=, &) = hex; counted or compared (ADD, SUB, ++, a REPEAT's index) = decimal; used as an address (long[p], RDLONG's
  second operand) = hex at an address's width; compared with a "c" = that character; no clue = decimal, unless the value
  itself looks like a mask (one bit, a solid run, a big negative). A CLICK ON A BOX flips that name between decimal and hex
  ((v228) kept for that file between visits, as are the cogs' chips that are off; and YOU can work the mode for the person - the values action of live_p2, or of real_board while its debugger is on: on / off, what the boxes show, the chips, a flip). (v228) HOW A NAME IS SHOWN CAN BE SAID IN THE SOURCE: a tag in braces after the name - {dec} {sdec} {hex} {shex} {bin} {sbin} {chr} {str N} {zstr} {lstr} (also DEBUG's udec, uhex, ubin; any case). It is an inline comment, so no compiler sees it. AT THE DECLARATION (long total {hex} / word w {sdec} / byte msg[16] {zstr} / PRI show(p {zstr}) | i {dec}) it is the name's for the whole file - a local's for its method. AT A USE (flags {bin} := x) it APPLIES TO THAT OCCURRENCE ONLY: every other one is shown as the declaration says. In long a, b, c {hex} it is c's; after buf[i] it is buf's; on a DAT line of data it is the line's label's. {sdec}, {shex} and {sbin} are signed at the name's own size (a word holding $FFFD reads -3, -$0003, -%00000000_00000011); {bin} shows every bit of the name's size; THE STRING TAGS go by what the name is - on bytes (a byte array, a DAT byte line) the bytes are the string, on a long, a word, a local or a parameter the value is a pointer and the string is read where it points (at most 48 characters; on a real P1 that is read from the chip at each look). A tag wins over the rules and over a kept flip; a click on a tagged box goes round - as tagged, hex, decimal - for this visit only. (v228) SPIN2'S STRUCTURES AND POINTERS have values too. A STRUCTURE VARIABLE shows its members at its declaration (point pt: x 5, y -5; a structure inside it in brackets, an array as its length); in the code the LAST member of a chain carries the box - the x of pt.x, of sg.b.x, of pts[1].y - and an index that is not a plain number shows a dash. A TYPED POINTER (^BYTE, ^WORD, ^LONG, ^structure) shows WHAT IT POINTS AT, as the code reads it, and through it a structure's members (pp.x); IN BRACKETS - [bp] - it shows the ADDRESS it holds; at its declaration, the address, an arrow and what is there; a pointer that holds 0 shows null. The tags apply to what is pointed at (^byte p {zstr}: the string there), and a structure variable's declaration tag to its members. A hover gives the same with the hub address, and a breakpoint's condition can name a member or a pointer (pt.y == -3 and pp.x > 0). A name after @ shows its ADDRESS (@$0090), not what it holds; an array shows its length
  and first elements ([20] $FFFFFFFF, ...). (v231) AN ARRAY shows [N] and its FIRST FOUR elements; THE [N] IS A BUTTON: a click opens a small floating
  pane of ALL its elements - rows of four longs (eight words or bytes) with the row's first index, scrolled, in the base of the box,
  an element that changed lit a moment; drag it by its head, shut it with its x or a second click on [N]. WRITING: a click on an
  element in the pane, or a DOUBLE click on a single variable's box, puts a field there - type decimal, $hex or %binary, Enter writes
  it into the running or paused chip, Esc leaves it (hub variables: VAR, DAT, arrays' elements, a method's parameters, results and locals; not a cog's own register: the status line says so).
  The same on the Virtual P2, the Virtual P1 and a real P1 under its debugger. (v232) A BIT FIELD named after a name in a Spin line is shown as
  that many BITS (%1010), the first number the field's top bit: on a P1 a register's - outa[16..23], dira[LED]; in Spin2 a register's or any
  variable's - outa.[16..23], flags.[3..0], x.[BIT]; numbers or CON names. Paused, the colours stay until
  the next step or run - so after a Step, green and red are what that step raised and lowered. Every special register
  (OUTA, DIRA, INA, CNT, PAR, CTRA ...) is in 32-bit hex ($00FF0000), a pin register being the one of the cog that runs that line - and on a line that works
  on INA / OUTA / DIRA every other value is in 32-bit hex too (the mask in "mov dira, mask"). At a stop, a
  conditional PASM line (IF_Z ...) that the cog's flags will skip is dimmed and C / Z lamps sit over WC / WZ (lit = 1). A gray
  box with a dash is a local no cog is in the method of (inactive: nothing to read); a string over 16 characters is cut (the hover gives the whole). With no run
  there are no boxes and the lines are not spread; pressed then, Values says at the foot of the page that the values show when a program runs or is stopped. A local label (a P2's .name, a P1's :name) has its value where an
  instruction names it, and its own hover (value, hex, the cog's register, the hub copy). RES n shows all n registers. In DAT, a line of data (BYTE / WORD / LONG / RES ..., with
  a symbol or without) has a value over EACH DATA ELEMENT, not over the symbol - the registers of the cog that runs that
  DAT block, or hub RAM for a block no cog runs. A real P1 is read by it under the app's debugger; a real P2 is not.
- Virtual P1 (F9): compile and run on the simulator. A−, A+, Pipes, Plain text, Styles (its Line spacing slider: the editor's lines from 1.50 of the text size down to 1.20, where a drawing has the Propeller Tool's proportions; its Fly time slider: how long a flight in the debugger takes, 0.5 to 2 s).

DEBUG - ON A REAL P1 (v226; the toolbar's + Debug, the second section of Load RAM, with a .spin program): the program is loaded
into the P1's RAM (never the EEPROM) with a small debugger beside it, about 1.5 KB of the 32 KB, and THE REAL P1 IS LAID OUT AS THE VIRTUAL CHIPS ARE (v264): its buttons are the control row under the editor -
Continue / Pause, Step, Over, Out, Step & Solve, Solve, Restart, End debugging, Fly, Auto-continue, Pin map..., Memory..., the cogs and Values; the stopped cog's state is the column beside the code (the line, LOCALS and VAR; the Spin pointers under More); its pins are the Pins pane under the row, shown by the row's Pins button (the circles, the bits, Capture); the Terminal pane is at their right. Memory... (v259) is the Memory window fed from the board: hub RAM by address, read twice a second while the program runs or stands, then the ROM; or the registers of a PASM cog stopped at a breakpoint (a Spin cog's are the ROM interpreter's and are not read); changed values are highlighted and a click on one changes it in the chip. For a PASM cog stopped at a breakpoint the panel's list of the cog's own registers says CTRA, CTRB, FRQA, FRQB, VCFG and VSCL in words (v260: the counter's mode, its pins and its frequency; the video mode, its pins and its clocks). Restart (v259) loads the program again with the debugger and starts it from reset, compiled anew if the text changed, the breakpoints kept; Shift+click stops it at its first statement. It then
behaves as the Virtual P1's stepping does, on the silicon: click a line's number for a breakpoint (before or while it runs; (v228) right-click it to choose which cogs it stops - on the real chip a cog that is not meant still comes to the breakpoint, is held for the moment it takes to tell which cog it is, and is sent on, so a busy loop through it runs slowly; the same box sets the breakpoint's rule - "only when" a condition is true, such as k > 100 or idx == 3 and flag, and "every N pass" - which the app works out each time a cog comes to the line, from the chip's memory then: a pass that does not stop costs the same moment over the wire. In a Spin line the names are the method's locals and parameters, VAR and DAT names, INA and CNT; in a PASM line the program's own labels - that cog's registers - and OUTA, DIRA, INA, CNT ...); when a cog reaches one the line is marked in the editor and the panel shows the cogs, the line of code, the five Spin
pointers, the method's result, parameters and locals by name, and the object's VAR - the same panel as the Virtual chips'. The strip over the code is the call stack: click a
caller there and the panel shows its line, locals and VAR, and the pointers of that method's frame (v260-pre33). A VALUE CAN BE CHANGED
IN THE CHIP: double-click it in the panel (one click flips hex / decimal; a local, a parameter, the result, a VAR that is one value; for a PASM cog a named
register, OUTA, DIRA, the counter and video registers), type the new value - decimal, $hex or %binary - and press
Enter (Tab sets it and opens the next value, Esc leaves it; (v260-pre33) the Virtual P2's and the Virtual P1's panel take a double click on a local or a VAR the same way; a local array shows its elements on all three); it is written into the P1's memory, or that cog's register, at once. Step goes one Spin
statement (into a method it calls), Over runs calls whole, Solve goes one operation of the line's expressions at a time (Ctrl+F7: SOLVE,
below, on the silicon), Out runs to the caller (F7, F6, Shift+F7; F5 Continue /
Pause). Several Spin cogs can be stopped at once: click a cog's number in the bar to look at that one. The other
cogs run on while one is stopped. Hovering a name shows its value read from the chip - a VAR or DAT name while it
runs too, live; a local when a cog is stopped in its method, and also while everything runs: the cog that is in
that method is held for a moment (some tens of milliseconds) to find its frame, and if the method is the one the cog
was started with (a COGNEW'd method's own locals, or the first method's) it is read live after that without holding. Pause stops every Spin cog at the statement it comes to
next (a cog inside a long WAITCNT stops when that ends). A press on the NUMBER of a cog that is not paused pauses
that cog alone and shows it - a Spin cog at its next statement, a PASM cog at its watch - and leaves the others as
they are (v268): a cog that a Step has started is reached so, without Continue and Pause. Shift+click on Debug starts it stopped at the program's
first statement. Pins shows INA as the debugger's cog reads it (the 32 pins' real levels, whoever drives them; read
again ten times a second, a pin that changed lit) and captures samples of all 32 pins (taken in the debugger's own cog, exactly evenly spaced, 24 clocks apart at
the least): as many as the list beside Capture says - 200 unless changed, 10 up to what the P1's memory holds beside the
program; they are kept in that memory, four bytes each, set aside when Debug loads the program, so a number over what
the download has takes effect at the next Debug - 0.3 us to 10 ms apart (a rate too fast for the program's clock is greyed;
under 44 clocks a sample - 0.3 and 0.5 us at 80 MHz - the samples are kept in the debugger's cog: 140, 36 with PASM debugging), at once or from a
trigger: a circle over each pin (two rows of sixteen) is clicked through 0 (low: green), 1 (high: red) and x (any: hollow; hovering one says which it is), and the capture starts when the pins
with a 0 or 1 come to be so, all together, from not being so (one pin at 1: its rising edge); the samples are locked to
that edge, and a pattern that does not come in 2 s gives the pins as they were then - a small logic analyser. End debugging takes the breakpoints out and lets the program run on - the Terminal keeps what it showed; the
Stop button resets the P1.
How it works, for when it matters: the program is compiled as the child of a wrapper; every Spin cog (COGNEW of
a Spin method included) runs the ROM's Spin interpreter with 16 longs changed - a trap added for a bytecode Spin
never makes ($3C) - which a small loader builds in the cog from the ROM, so the program's timing is as it is from ROM except at a breakpoint, which is that bytecode
written over a statement's first byte. A PASM cog on P31 / P30 - the debugger's "kernel" - talks to the app.
WHAT THE PERSON SHOULD KNOW: (1) it uses one cog - always cog 7, so the program's own cogs get the same numbers as without the debugger (the 7 among the cog numbers in the bar is greyed; a program that starts or stops cog 7 itself, or needs all eight, cannot be debugged - (v232) and when a COGNEW of the program finds no cog free it is SAID: the status line, a red "a cog was not started" on the debugger's bar while the session lasts, cog_not_started in real_board's answers) - and about 1.5 KB (its kernel is sent in the stack's space and clears itself away; the Spin interpreter is built in each Spin cog from the ROM's, which makes a Spin cog take about 6 ms to start at 80 MHz, longer on a slow clock), so a program that needs all eight cogs or nearly
all of memory cannot be debugged this way (the status says if it does not fit); (2) PASM cogs run as ever and are
not stepped or stopped unless the PASM box beside Debug is ticked (below); (3) P30 / P31 are the debugger's: a program that prints with FullDuplexSerial,
Parallax Serial Terminal or an object of their shape (PUB start(rxpin, txpin, mode, baudrate) or StartRxTx, tx or
Char, rxcheck) on those pins has its text passed through the debugger - it shows in the Terminal as ever, and keys
typed there reach it - but serial code of any other kind on P30 is not seen, and if it holds P30 high the debugger
cannot be heard at all (the status says so); (4) a program with no clock settings (RCFAST) is loaded and debugged at
19,200 baud, which takes some seconds longer to load; RCSLOW is too slow; (5) a program that changes its clock with
CLKSET while running loses the debugger; (6) the P1's own registers of another cog (OUTA, DIRA, CTRA...) cannot be
read - INA and CNT can (a PASM cog stopped under the PASM box shows its own). The Virtual P1 has none of these
limits: use it first where it will do.
PASM ON A REAL P1 (the PASM box beside + Debug, remembered; off, the build is as above): the PASM programs
that the program's SPIN code starts (COGNEW / COGINIT of a DAT address) can be debugged too. Click the number of a
PASM line for a breakpoint; the cog that reaches it stops (the bar says "cog 1 (PASM)", its cog number lights), the line is
marked, and the panel shows where it is (label + offset), the flags C and Z, the program's named registers (its
labelled LONG and RES lines, read from that cog) and the cog's own PAR, OUTA, DIRA and, if set, counters and video
registers. Step runs ONE INSTRUCTION, Over runs a CALL and its subroutine as one, Continue lets it go; Out does
nothing for PASM. Hovering OUTA / DIRA / PAR... reads that cog's register. Hovering a name of the PASM program (a DAT
label) shows BOTH things the name is: first the register of each debugged cog running the program - its value when
that cog is stopped at a breakpoint (selected or not), or "the cog is running" when it is not, since a running cog's
registers cannot be read - and then the hub copy, the long in hub memory the cog was loaded from, which does not
change as the cog counts in its register.
WATCHING A PASM COG LIVE, two ways. (1) A WATCH MARK: Shift+click on the number of a PASM line (a blue ring; a plain
click is a breakpoint, and a line has one or the other). Set before Debug, each cog running that program is watched
at that line FROM ITS START - no breakpoint, no stop; one mark a program (a mark set on another line of the same DAT block moves the ring there). Set, moved or cleared
during a session: a cog that is already watched changes at once (it is asked in at its old watch, changed and sent
on), a running cog that is not yet watched gets it when it next stops. The Watch button (the debugger's bar; lit for
a PASM cog stopped at a breakpoint) does the same from a stop: it puts the mark on that line in place of the
breakpoint and lets the cog run. A watched cog runs on, looking each time it passes that line whether the app
wants its registers; when it does, the cog copies its program's named registers (6 at most) to hub memory in that one
pass. The panel then shows them live under "running, watched at line N" (read about three times a second, each
reading whole and of a single pass); hovering ANY name of the program, or OUTA / DIRA / CTRA / FRQA / PHSA / VCFG /
VSCL, reads that register live from the watched cog (the cog is asked for just that one as it next passes - not only
the registers in the panel's list); the Memory... window on a watched cog that runs shows ALL its registers live
(the cog reads each for the debugger as it passes its watch; dashes: PAR, CNT, INA, INB and a counting PHSA / PHSB are
not read while it runs; a value typed there is written the same way, but not at a breakpoint's or the watch's own place);
and - only for a watched cog - Pause stops it, at
that line; pressed again there (it reads Unwatch) the watch ends. It costs the cog about 30 clocks each pass, however
many registers are watched, so it runs at very nearly full speed; code timed to the clock at that line feels it. It
needs 9 free registers under the monitor (7, and 2 for each register watched) and cannot stand on an instruction the
program rewrites (a RET). A cog that no longer passes the line gives no new values: the panel says so. (2) The Auto-continue box (the bar; called Keep going before v227-pre31): THE COG WHOSE CHIP IS CHOSEN IS THE ONE WATCHED: each time it
stops at a breakpoint - Spin or PASM - it is shown in full, line and panel, and sent on by itself, a few times a second; the other cogs' stops are sent on without taking the panel and their chips flash; while the watched cog has not come to a breakpoint the state's row says "waiting for cog N"; a click on another chip watches that cog.
Everything is seen changing, but the cog is held some tens of milliseconds at each stop and runs far slower than
free. A stop that Step or Pause made stays; untick the box and the next breakpoint stop stays too. How: each such cog is
started by a small loader that reads its program in and puts a 15-register monitor in registers $1E1..$1EF; a breakpoint is a jump to
the monitor written over the instruction, and the app has the monitor run the program's instructions one at a time.
WHAT THE PERSON SHOULD KNOW ABOUT IT: it takes 0.5 KB more (about 2 KB with the debugger) and a FAST pin capture
(under 44 clocks a sample) is 33 samples long, not 137 - a capture at 44 clocks and more is the same in both; a PASM program needs its top 11 registers free (FIT 485) with nothing but RES in the 4 below them (its instructions and LONG data ending by $1E0) and one ORG, else
it runs undebugged and the status after loading says which and why; every debugged PASM cog is held for a few tens
of milliseconds as it starts (the app puts its breakpoints in); A RUNNING PASM COG CANNOT BE PAUSED OR REACHED
(unless it is watched: above) - a
breakpoint set or cleared while it runs goes in when it next stops at one, so set the first before pressing Debug;
a cog started by PASM code (not by Spin) is not debugged; no breakpoint can stand on an instruction the program
rewrites as it runs (MOVS / MOVD / MOVI to it) - a RET is the exception and works; a WAITCNT whose time went by while the cog was stopped does not hang it: stepped, it returns
at once, and after Continue the first WAITCNT the cog comes to is re-timed to "now" (the loop is in step again from
there, one period late or early); a SPIN cog's WAITCNT is not re-timed (waitcnt(clkfreq / n + cnt) needs none; one
kept in step from a variable would wait for the counter to come round, 53 s at 80 MHz); a PASM cog that the program
stops with COGSTOP while it is at a breakpoint is found gone within two seconds or so (the app asks each stopped PASM
cog every 2 s whether it is still there; the program's text pauses for a moment each time) and the status says so;
a cog stopped at a breakpoint is not keeping its timing (a video or serial driver falls out of step, as with any
debugger).
AN AI AT THE REAL BOARD (v226; the real_board tool - through AI Access's helper, or PropellerBench.tool('real_board', ...)
for an assistant driving the page from a browser): an assistant can work the person's real P1 itself, for projects
whose hardware no simulator has - I/O expanders, Ethernet and radio chips, sensors, displays wired to the pins.
THE PERSON DECIDES. Nothing touches the board until they say so. AI Access on the top bar has a tick, The real board,
that allows it or takes that back (v238; until v237 a button "AI board"); the Terminal bar's box "AI may use the
board" is the same switch. The first time an assistant asks, a
question appears AT THE TOP OF THE PAGE, naming the serial port, with two buttons, Allow and Not now. WITH NO PORT CHOSEN
the question is asked all the same, and the person's click on Allow (or their tick in AI Access) opens the browser's list
to pick the board's port - they need not look for the port's menu first; only their click can choose a port. THE YES
IS KEPT for that port (v230): the page opened again - a reload, another day - still has it, as long as the browser
remembers exactly one port of that kind (two adapters of one kind cannot be told apart: then it is asked again). The AI
board button, unticking the box, or choosing another port takes it back. Not now: the assistant is told, and is not to
ask again by itself.
WHAT THE ASSISTANT CAN DO THEN, all of it what the person's own buttons do: load a .spin program into RAM and run it
(plain, or with the debugger, with or without the PASM box's part, or stopped at its first statement); reset the P1;
read what the program prints in the Terminal and type to it; and with the debugger: set breakpoints by file and line,
Continue, Pause, Step / Over / Out for a chosen cog, read where a cog is with its call stack, locals and VAR (a PASM
cog: its place, flags and registers), WATCH a running PASM cog's registers live and pause it (watch), pause ONE cog
alone and leave the others as they are (pause with cog: N), read named
values while it runs, CHANGE a variable or a stopped PASM cog's
register by name (set), read hub memory, read the pins (INA), and
capture them with a rate and a trigger pattern - which is its logic analyser on the real SPI, shift-register or strobe
lines. It can wait for a stop, for a text the program prints, or for a time. What it captures shows in the Pins panel
as the person's own capture would. THE EEPROM (v256): load with to: "eeprom" writes it (not with the debugger). WHAT IT CANNOT DO:
choose or change the port; a P2 board's debugger (a real P2 is worked through DEBUG: load, text, wait, stop - v243).
HOW AN ASSISTANT SHOULD GO ABOUT IT: prove on the Virtual P1 what can be proved there (test_program), then the board
for what only the hardware can answer; give the program its own test prints; ask the person how their board is wired
before driving pins, since a pin driven on the silicon drives what is wired to it; when a chip does not answer,
capture its chip-select, clock and data pins with a trigger on the chip-select and read what the pins really did.
The calls and their arguments: REAL_BOARD ACTIONS in the assistant's instructions (PropellerBench.guide()).

IN THE EDITOR, COMPLETION (v226): typing "." after an object's name (a P1: also "#") opens a list under the caret of
that object's PUB methods and constants, read from the object's own file - a tab, or a file added with Add files... /
Choose folder... (if it is neither, the list says so). Beside the list: the chosen method's declaration and the
comment its author wrote with it. Arrows choose, Enter or Tab puts the name in (with "(" when it takes parameters),
Esc shuts it, typing narrows it. Ctrl+Space opens it by hand; on a plain word Ctrl+Space lists this file's own
methods, constants, variables, labels and objects that begin with it. Hovering obj.method shows the same declaration
and comment. In a Spin2 program "." after a STRUCTURE variable lists its members, and a member that is itself a
structure lists its own (seg.a.x).

## The Virtual P1 bar

WHERE THINGS ARE (v226): the bar under the editor shows Speed, Trace and the run's buttons Restart, Run / Pause,
Clock and its clocks box, and Values. CONTINUE, STEP, OVER, SOLVE AND OUT ARE OVER THE DEBUG VIEW - the panel at the right that
shows the selected cog when the run is paused (the keys F5, F7, F6, Ctrl+F7, Shift+F7 work always). THE TOOLS BUTTON IS IN
THE VIEW MENU; the "Into" box, interpreter, is there too, after Out and Fly (it is the Virtual P1's only: the debugger for a REAL P1
cannot step the interpreter); Run binary file... (a P1 image run on the Virtual
P1) is in the VIRTUAL frame's Board menu. THE TOOLS ARE A LIST DOWN THE LEFT SIDE OF THE PAGE, beside the code, while the Virtual P1 panel is open
(before v225 they were rows of buttons under the bar), in this order: Terminal; "on the pins" - Add-ons, Breadboard, Scope, Decode, Monitor,
Listen; "on the board" - Boot, Load EEPROM, EEPROM; "in the chip" - Pin map, Hub, Memory, then Counters, Video (the Video generator
window), Executor; "profiler" last. The View menu's Tools button shows or
hides the list; it is shown unless the person hid it, and comes back by itself when you open a tool with live_p2.
Tell a person "in the Tools list at the left, Scope...".
THE DOCK (v211): every window has a dock button in its title bar, left of its close box. Docked, a window sits
in a column at the right of the page, beside the code and the Virtual P1 panel, not over them; floating, it can
be dragged anywhere. The Scope and the Breadboard dock when first opened; the other windows float until the
person docks them; each kind's choice is remembered. If a person says a window covers their code, tell them
its dock button; if the column is too narrow for their screen, the same button floats it.
(v224) The column's WIDTH is the person's: drag the grip at its left edge (remembered; double-click the grip for
the width its windows need; it scrolls sideways when narrower). Its ORDER too: each docked window has up and down
arrows beside its dock button, and a window docked later returns to its place. A { scope } block opens the Scope the
first time a program is run with it; closed by the person, it stays closed on later runs until the block changes.
DETACHED WINDOWS (v260): the button with two squares moves a window into a browser window of its own, as tall as its
content; one the person makes smaller stays so. The white address line ("about:blank") on it is the browser's own, and no page can
take it off. On Windows, Propeller_Bench.bat (it comes with the app; keep it beside Propeller_Bench.html) starts the app
in a window without tabs or address line, and the windows detached from that one have none either.
A detached window has a ZOOM OF ITS OWN: the browser keeps one for the page and one for all detached windows, and the
page cannot set it. If the page is magnified and a detached window comes out small: Ctrl + in the detached window, once -
the browser remembers it for every detached window, and each is then fitted to its content at that zoom.
THE DEBUGGER'S PANEL has its width by the person too (v260): drag the divider at its left edge - on the Virtual chips the
pins and traces give way, on the real P1 the Terminal's text; remembered; a double-click gives the usual width back.

THE CALL PATH (v259): while a debugger has the program - either Virtual chip, or a real P1 - a strip over the code says who called the
method the cog is stopped in, from the cog's first method on the left to where it stands on the right, each with the line its call is made from:
cog 0 > go :14 > draw :20 > video.plot :21. It is read from the chip's own stack at each stop. CLICK A CALLER: its line is shown (in blue - the
stop's own line is yellow), and the names there, hovered or in the Values boxes, have the values of that call; the last name, or a step, comes
back. A method calling itself is one name with a count (fact x4): click it again and again to go back through its calls. When the path is longer
than the strip its middle is behind "...", which lists it. METHOD POINTERS, SEND AND RECV
show as any call; an object's method called through a pointer has the object's OBJ name; WHICH ONE of an array is told, dev[1].poll, also where the call says dev[i]. A cog running PASM has no such path: the strip names its label and line. The real P2
has no debugger here, so no strip.

THE APP MAP (v259; View, App map; off at first, remembered): a panel at the left of the code with every object of the program in order,
the top file first - the name its OBJ line gives it with its count (snd[2]), its file, and under it its methods (PUB and PRI). Click a method to go
to it, an object to open its file, the small triangle to fold an object's methods away; a file used a second time starts folded (at a stop the objects on the shown cog's call path open by themselves, and fold again when the debugging ends). Drag its right edge for the
width. It is read from the files' text, so it needs no compile and stays right while a program is half typed; a file in no tab and not in the chosen folder is
shown as not found. AT A STOP of a debugger (either Virtual chip, a real P1) the methods on the call path are tinted, the one shown has a yellow band (a
caller picked in the call path moves it), and each cog's number is on the method it is in - a PASM cog's on the object its code is in; click a number to
show that cog. On a real P1 only stopped cogs have a number. Clicking about in the map moves no cog: the line under the list says so.
The band slides from method to method as the stops go (with the Fly box ticked). The methods on the call path carry small numbers, 1 for the cog's first
method, in the order of the calls. Each cog's number is a chip in that cog's colour, as in Values and the Pin map. A thin bar marks the method the caret
is in. THE MOUSE OVER A METHOD shows its relations, read from the text: an arrow pointing left marks each method that calls it, an arrow pointing right each
method it calls, and the line under the list names them (work <- go -> leaf.beat) - or says "nothing calls it", or "the program starts here" for the top
file's first method. A call through a pointer kept in a variable is not seen there.
THE FILTER BOX over the list (v260) keeps only the methods and objects with the typed letters in their names, every fold open while it holds; Esc
clears it. THE CALLS BUTTON in the map's head opens a pane under the list (off at first, remembered): for the method shown at a stop - else the one the
caret is in - it lists what calls it (arrow left) and what it calls (arrow right); a click on one goes there, so a program can be walked call by call.
WITH PROFILE ON (v260, a Virtual chip): at the right of each method its row has the times it was ENTERED (a call or a cog started on it; a
recursion call by call; "0" = not entered since the profile began) and its share of the clocks (its own lines: what it calls is counted
there); an object's row has its file's totals, also folded. All cogs together, every object of one file together. Reset starts them again.

SOLVE (Ctrl+F7; v259), before Out: AN EXPRESSION WORKED THROUGH ONE OPERATION AT A TIME, on both Virtual chips and on a real P1. Each press runs
the chip to just before the next operation of the line's expressions and shows the WORKING LINE under the line in the editor (the lines
below move down to make room, and back afterwards): the line again, each part already worked out standing as its value on a tile as wide as the
text it came from, a bracket reaching up to that text; variables that have been read show their values; the operation to come is boxed, its operands as numbers (also in
the status line: next: 7 + 12). With all of it worked out the value is green, and the next press goes on to the next line. A line with
no operations is one step. The order is the chip's own, so it shows how precedence really went. It is the running program, not
a copy: a side effect (i++) happens once, the other cogs keep time. A variable changed on the way - y++, --y,
buf[i]++, y~, (z := a * 2) - is an operation too, and behind the line stands what it is now, read from the chip: <- y is now 4.
A method called is ONE operation, run whole.
STEP & SOLVE (Ctrl+Shift+F7), the button beside it, does both: it goes INTO the method that is boxed (the page flies or glides there as with
Step), works its lines the same way, and after its last is back in the line that called it, half worked as it was left, the result in the
call's place. Out does the rest of the method at once and lands in that line too. Addresses are in hex, comparisons and logic TRUE / FALSE, floating-point operations as
decimals. It is for Spin: in a PASM cog Solve is a Step. ON A REAL P1 it is the Solve button of
the P1 debugger's bar, and the cog waits on the silicon in the middle of its line; a real P2 has no Solve. AN AI has it too: live_p2
and real_board { action: step, kind: solve } - count: 0 works the whole line and gives every stage.

- Restart, Run / pause (F5), Clock and Values on the bar; Continue, Step (F7), Over (F6), Out (Shift+F7), Step & Solve (Ctrl+Shift+F7), Solve (Ctrl+F7, below) over the debug
  view while paused: by Spin statement through the ROM's interpreter (into methods and other objects' files), or by
  PASM instruction in a PASM cog; the "Into" box, interpreter, steps the interpreter's own PASM (the Virtual P1 only). Clock: run exactly N system clocks. Breakpoints on Spin and DAT
  lines (click a line number). (v228) A RIGHT-CLICK on a line's number chooses WHICH COGS its breakpoint stops - eight chips, Any cog, Remove; the dot then carries the cogs' numbers (one cog: in that cog's colour) and the other cogs run through the line. (v228) UNDER THE CHIPS, THE BREAKPOINT'S RULE: "only when" - a condition, such as k > 100, idx == 3 and flag, buf[2] <> $FF, (acc & $80) or total => 1000: the names are those a hover reads at that line for the cog that comes to it (a local or parameter of the line's method, a VAR, a DAT name, a register; an array's element by a number or a name in [ ]), compared as Spin compares longs - and "every N pass": of the passes that count (for the chosen cogs, the condition true) only each Nth stops. Enter sets it; the dot then carries a ?. A stop there says its condition and which pass it is in the state badge ("when total > 100 · pass 3, every 3"); a condition with a name that cannot be read stops the cog and the status line says so. (v228) A TAB'S BREAKPOINTS - with their cogs and rules - AND ITS WATCH MARKS ARE KEPT in the browser with the tab's text: they are there again when the page is opened again.
- While stopped: the panel shows the selected cog - a Spin cog's line, pointers (PBASE, VBASE, DBASE, PCURR,
  DCURR) and stack frame with names; a PASM cog disassembled with the source's labels. Hovering a name in the
  source shows its value: locals, parameters, RESULT, VAR and DAT names, and the registers (OUTA, DIRA, INA, CNT,
  CTRx, FRQx, PHSx, VCFG, VSCL, PAR, CLKFREQ, CLKMODE). A CALLER'S locals too (v218): a name of a method further
  up the cog's stack is read from that method's frame and said to be "caller" or "N calls up". name[index]
  gives that element when the index can be worked out (a number, a constant, a variable with a value now) and says
  so when it is outside the array; an array hovered without an index lists its first eight elements.
- THE EDITOR READS A .spin FILE AS THE P1'S LANGUAGE (v218): its own reserved words are coloured (COGNEW, WAITCNT,
  CNT, CTRA ..., XTAL1, PLL16X, :local labels, WR / NR, RES) and Spin2's are ordinary names there (a .spin2 tab is
  read as Spin2: the file's name decides). Hovering a word that is not running gives the P1's own text from the P1
  Knowledge Base - a command's syntax, a register's cog address ($1F4 for OUTA), an instruction's flags, clocks and
  encoding - and a CON constant's value worked out with Spin's operators and precedence (|< >| ^^ || >< ~> ** //
  #> <# => =<, FLOAT / ROUND / TRUNC); obj#NAME gives the child object's constant when its file is open or in the
  build's folder. A failed compile is also checked for a declared name that is a reserved word in Spin (a local
  called cnt, a DAT label called waitvid): the hint is proved by compiling with it renamed, as for a P2.
- Terminal: a serial terminal on P31 (RX) / P30 (TX), as a Prop Plug gives a real board - what is typed goes
  into P31 as a real 8N1 waveform at the baud chosen and shows on the trace; Clear empties it.
- EEPROM...: the board's 32 KB EEPROM (24LC256 on P28 SCL / P29 SDA: what Load EEPROM writes and the P1 boots
  from) - A WINDOW, as the P2's Flash is (v269): its title bar with the address field and its arrows, the part's
  state (ready, being read or written and where, BUSY in its write cycle), its last transfers (READ / WRITE, the
  address, the bytes; a run of transfers that follow one another is one row), its memory in rows of sixteen bytes
  from the address (8 rows as it opens; drag the corner for more; the bar at the right is the whole part), and
  Erase (all $FF, after a question), Load image..., Save image... It shows the kept EEPROM with no run too.
  Load EEPROM, above it in the list, writes the program into
  it and boots through the ROM's booter; Boot powers on again from it. It is kept in the browser between visits
  (v219), as a real board keeps it: a program that stores settings finds them again after a reload.
- Breadboard... and Scope...: below. Decode...: adds decoder rows to the trace - serial (a pin, baud), SPI or
  I2C - showing the bytes under the waveforms.
- The pin strip and trace: 32 pins, wrapped into more rows where the panel is narrow (click an undriven pin to set its level); the rolling trace has a row per
  active pin - a pin toggled by a counter faster than can be drawn shows as a busy stretch - and voltage rows for
  breadboard pins. Speed and trace length are in the bar. The clock follows the program's CLKSET (RCFAST 12 MHz,
  RCSLOW 20 kHz, crystal and PLL), with the 75 us stall of a real chip at each write.
- Profile (v248; in the Tools list, "profiler"; Reset starts the count again): beside each source line its share,
  the time (the clocks at the clock frequency), the clocks and the hits (the times the line was come to); a line
  with a block under it (REPEAT, IF, CASE), a method's line and an assembly label at the left edge also have the
  total of their block. A Spin line has the clocks the ROM's interpreter spends on its bytecodes, and a hit each
  time its first bytecode is taken; a DAT line the clocks of its instruction in the cog loaded from there, a hit
  each run. Waiting is counted where it is done (the hub's slot, WAITCNT, WAITPEQ, WAITPNE, WAITVID), all cogs
  together. As the Virtual P2's.
- An analog source on a pin (v250): right-click a pin's circle, as on the P2 - a steady voltage, sine, square,
  triangle, sawtooth, sweep or noise (not a recording). A P1 pin is a logic input (it reads high above about 1.65 V),
  so the source is a signal generator on that pin's node through 50 ohms, solved with the breadboard: a pin that
  drives against it wins, and the Scope shows the node. test_program's analog and live_p2 set_analog do the same.
- NOT HERE for a P1: the P2's windows (Smart pin, Streamer, Converter, FIFO, Events, CORDIC).
- Listen... (v242): plays any pin or breadboard node as a speaker would make of its voltage - a pin's digital output
  averaged (a counter in DUTY mode, PWM), a node after a filter; it lists what has moved, the busiest first, and plays
  the last 0.5, 2 or 10 s (12 s are kept).
- Monitor...: a VGA monitor or a TV on the pins (v219) - "The monitors" at the end of this page.
- Load binary file... and Knowledge Base (Ctrl+Shift+K; F1 = the word at the cursor): "More of this app" at the end.

## By keyboard alone, and what a press does (v261)

- A RIGHT CLICK NEVER GIVES THE BROWSER'S MENU, anywhere on the app (Firefox alone still shows its own on Shift +
  right click): a box that is typed into has the app's own Cut, Copy, Paste, Select all (the Menu key or
  Shift+F10 there too; an entry that cannot be done is dimmed and its hover says why), a link Open and Copy its
  address, chosen text Copy, a Terminal's pane Copy (the selected output) and Paste (sent to the board; the Menu key or Shift+F10 there too).
- A NUMBER TYPED ANYWHERE - a value's box over the code, an array's pane, a name's menu, a Breadboard part's value,
  an add-on's number setting - may be written $FF, 0xFF, 255, %1111_1111, 0b1111_1111 or in quaternary %%3333,
  with spaces or underscores. One that cannot be read is NOT written: its box says why and what was typed stays
  in it.
- A VALUE - its box over the code or its row in the debugger's panel, on the Virtual P2, the Virtual P1 and a
  real P1 alike: one click flips hex / decimal, a double click opens its field (in the panel by keyboard: Space
  flips, Enter or F2 opens), a right click gives its menu - Change its value..., Show in Memory, Copy its
  address and, on a Virtual chip, Stop when written, Log when written, Which writes... (the write-watch, v263). Its field reads one character too ("A"). A value that cannot be set flips too and says why. Resting on a box names the variable, the whole
  value of the cog pointed at, and these three. Boxes too long for their line (many cogs, a narrow page) are
  reached with the code's sideways bar.
- A WINDOW OF MEMORY IS DRAGGED TALLER FOR MORE ROWS (v269): the Memory window opens with 16 rows; drag its lower
  right corner down and it has as many rows as it is dragged to (4 to 64), kept for the next time. A page - the
  wheel, the arrows beside the address, the keys - is then what the window shows, and a jump from a name keeps the
  view while the value is between line 4 and four lines above the last. The same on the Virtual P2, the Virtual P1
  and a real P1 (there a taller window reads more of the chip at each look). A screen too short for the rows gives
  as many as it holds. An AI sets it with arrange (window "Memory", h in pixels). The memory in a P2's Flash,
  PSRAM and HyperRAM windows and in a P1's EEPROM window (8 rows as they open) is dragged the same way; the SD
  card's window is a whole sector, always.
- A NAME IN THE PANEL GOES TO THE MEMORY WINDOW (v268), on the three chips alike: a variable's or a pointer's to the
  hub's bytes; in a PASM cog a register's - a DAT label that is in the cog, or one of the cog's own (PAR, OUTA,
  PTRA...) - to THAT COG'S REGISTERS (the row's menu goes there too). What was gone to is marked by a wave of
  brightness until the next press (in the hub its name at the right too; among a cog's registers the long alone)
  and written IN THE COLOUR THE SYMBOL HAS IN THE CODE, all of it - a byte, a word, a long, the whole of an array -
  and the view moves only as far as it must: nothing if the value is on lines 4 to 12, else to line 4 or 12.
  EVERY NAMED VARIABLE IS WRITTEN IN ITS SYMBOL'S COLOUR, marked or not - its bytes, with a tint of that colour, and
  its name at the right: a method's parameters, result and locals, the object's VAR, and the open file's DAT
  variables. In a cog's registers each named register has its symbol's colour and its name in its hover. A label of
  several longs (buf res 8) is one row of the panel with its count and values. A register's name in the code has the
  same door in its menu.
- THE CODE: a right click gives its own menu - Cut, Copy, Paste, Select all (with nothing selected, Cut and Copy
  take the cursor's line); in a run, on a variable's name, the value's entries stand over them. The Menu
  key or Shift+F10 opens it at the cursor; the arrows, Enter and Esc work it. If the browser does not let the
  page read the clipboard, Paste says so: Ctrl+V always pastes.
- An array's pane: Enter or F2 in its table opens an element (Tab writes it and opens the next, Shift+Tab the one
  before), the wheel moves a page (Shift: one row), its hex button shows every element in hex or in decimal and
  the box over the name with it, a new pane opens clear of the open ones and a press brings one to the front.
- A press on a line's number is always its breakpoint; Ctrl+B does the same for the cursor's line. A right click:
  its cogs and its rule, where the space bar works a cog's chip. Shift+click on a line of PASM: a watch mark. Resting there says what the line has.
- THE APP'S SHORTCUTS WORK WHEREVER THE KEYBOARD IS, not only in the code: Ctrl+S, Ctrl+O, Ctrl+N, Ctrl+F, Ctrl+H,
  Ctrl+, and Ctrl+PageDown (the next tab). Ctrl+M takes the keyboard to the File menu; Ctrl+M again or Esc gives
  it back to the code. With two debuggers alive - the Virtual chip's and a real P1's - the debug keys (F5 to F7) act on the one whose tab was last chosen
  in the bottom panel (a small dot on that tab; the other session goes on); when a key cannot act, the status line says why.
- The menus (File, Edit, View, the Board menus): Down on a menu's button opens it, the arrows go along its rows,
  Right and Left go to the next menu, Enter chooses, Esc shuts it. With one open, the pointer over another opens it.
- The Find bar: Tab goes through every field and button and Esc shuts it from any of them; Ctrl+H goes straight to
  "Replace with" when there is something to find.
- The tabs: the tab in front is one stop of Tab; Left / Right bring the next file forward, Enter goes to the text,
  Shift+F10 gives the tab's menu. A right click anywhere on a tab, its close mark too, gives its menu. The
  control row's four buttons - Pins, Terminal, Messages, Listing - take Left / Right / Home / End; Enter or Space
  shows that pane under the row or puts it away.
- The app's own boxes (a question, Comment, Reset): Tab stays in the box, Enter presses the button that has the
  keyboard, Esc leaves; Reset opens on Cancel; their buttons are the app's own. A save that cannot be written
  says why and offers Save As.
- Styles (Ctrl+,) takes the keyboard: Tab goes through it, Enter opens a kind's row, Esc shuts it. On a small
  screen it scrolls, Save and its neighbours staying in sight; Revert, Defaults and Import ask first when a
  change is unsaved.
- The Messages list: a message that goes to a line is a stop of Tab and answers Enter; Up / Down go along them.
- THE DEBUGGER'S PANEL: a row is pressed anywhere along it - a pointer's row opens Memory there, a value's row is
  the value (its name: Memory). Tab stops once at each group - the cogs' chips, the pointers, each table - and the arrow keys move inside a group; Enter or Space
  presses a chip. F5, F6 and F7 work while a value's field is open (they leave it, nothing written). The app map:
  press anywhere along a row; by keyboard Up / Down and Home / End walk it, Left goes to the object and folds
  it, Right shows its methods. The call path's "..." list shuts on Esc. A double click on a divider (the bottom
  panel's, the app map's, the debugger panel's) gives its usual size back; the bottom panel's height is remembered. Its head stays one row: a long status is cut with dots and is whole in its hover.
- THE CHIP WINDOWS: a field that takes a number - a cog, a pin, a Memory address, Decode's and Monitors' pins -
  reads $FF, 0xFF, 255 and %1111_1111 (a bare number in an ADDRESS field is hex); what cannot be read stays in the
  field, its edge red, the reason in its hover. The Memory window's address: Enter or Tab goes there, Esc or a
  press elsewhere leaves it and nothing moves. The mouse wheel and the up / down keys step a cog's or a pin's
  field. Esc shuts Decode, Listen, Monitors, a pin's analog source and the Scope's trace list. Monitor... opens
  ONE box and a second press shuts it. A row's value flips hex / decimal on a click; a double click (or Enter)
  opens a row that is a cog's register (PTRA, PTRB and the other named registers of a P2 cog; OUTA, DIRA,
  FRQA / B, PHSA / B of a P1's) and on the Virtual chips the value typed is written to the cog. Memory's cells
  keep their single press. The "?" in the title bar of a window with a strip, and of a memory window, folds
  away its paragraph on how to read it.
- The Breadboard window: the arrows walk the parts, Enter opens the selected one's properties (as a double click or
  a right click does), Space works its switch or button, Up / Down turn its knob (Shift: 1%), Delete removes it;
  Ctrl+Z / Ctrl+Y take back and redo what was done there; Esc drops a knob being dragged, shuts a menu, leaves the
  properties writing nothing. Docked, it is no wider than its column: a wide circuit scrolls inside it and the
  rows' names stay at the left. Its picture is dark in every theme, as the Scope's screen. The "?" in its bar folds
  the paragraph under the picture. Which sub-circuits stand open is kept over a reload.
- An add-on's window: Esc in a setting's or a node name's box puts back what the program says. In the code window
  Tab indents; Esc, then Tab, leaves the box.
- EVERY WINDOW OPENS WHERE IT WAS LEFT: the Breadboard, the Add-ons window, the code window, each add-on's
  window, and a chip window that was dragged - that one also after the page is loaded again. No window is lost
  when the page is made smaller: a floating one is moved in whole. A window that is called up (Memory from a
  pointer of the panel) does not land on what called it.

## Buttons inside the windows (v215)

- The Scope: Stop / Run, Single (one capture at the next trigger), Force (capture now), Stack 4 (all four channels
  on, one above the other, 2 V/div each), Reset, Source (put or show the { scope } block in the program).
- The Breadboard: Add part, Examples, Delete, Make sub..., From drawing..., Source (under "More"
  what the bar has no room for: the last three first, then Examples and Delete), and "live" or "off" in its bar; a click selects a part, a double click or a right
  click opens its box - its values, then Apply, Delete part, Close. A part added from Add part is selected: Delete takes it out again, Enter opens its box.
- Every window: detach, dock and close at the right end of its title bar, each 22 x 20, side by side.

## Your hands on THEIR Virtual P1 (live_p2, v201)

On their visible run you can: start, restart, run, pause, stop; step (into / over / out / back by Spin statement or
PASM instruction, or N clocks), debugger (where each cog is), breakpoints; open the Scope, Breadboard, Terminal,
Decode, Monitor or EEPROM window; type into the Terminal (P31); part (a knob, button, switch or light sensor of their
breadboard), input (a pin from outside); scope_set and scope (what it captured); breadboard (their node
voltages and LED currents); decoder and decoded; eeprom_read; debug_output (the terminal's text). Use them:
look at their run before explaining it, and open the window you tell them to look at. A real board is never
touched by live_p2: the real P1 is the real_board tool's, with the person's leave (AN AI AT THE REAL BOARD, above).

## When to suggest what

- "Why is my pin doing that?" - the trace; the Scope for a repeating waveform or a filtered node.
- A wrong value - Step and hover; a serial, SPI or I2C device - Decode....
- A circuit - the { breadboard } block; signals worth seeing - a { scope } block as well.
- Talking to the program - Terminal (P31 / P30). Keeping it after power-off - Load EEPROM; a real board's
  EEPROM - Board memory....

## The { breadboard } block

    { breadboard
      r    P0 sine0 10k        ' an RC filter on P0: the node "sine0" is the filtered voltage
      c    sine0 GND 100n
      r    P16 a 220           ' an LED with its series resistor
      led  a GND red
      button P9 3V3            ' a button to 3.3 V with a pull-down
      r    P9 GND 10k
    }

One part per line: [NAME:] KIND nodes... values... [key=value...]. Nodes are pins (P0..P31), GND, 3V3 or any other
name (a node of the circuit). Notes after '. Values take SI suffixes (220, 4k7, 10k, 1M, 100n, 2.2u, 1m, 50%).
- r A B 10k. c A B 100n [v0=volts] [esr=]. l A B 1m [r=0.5] [isat=].
- pot A W B 10k [pos] (W the wiper) or pot W 10k [pos] (ends on 3V3 and GND).
- led A K [red|orange|yellow|green|blue|white|ir]. d A K (a diode; d A K 1n4001).
- npn C B E / pnp C B E [hfe=150] (a 2N3904 / 2N3906), or a named part: npn C B E BC547B.
- nmos D G S / pmos D G S [part] (v239): a MOSFET - drain, gate, source; a 2N7000 / BS250 unless a part is named (AO3400A, AO3401A, IRLZ44N, BS170 are the app's own). Its body diode is in it. From a 3.3 V pin use a logic-level part (an AO3400A is 21 milliohms at 3.3 V; a 2N7000 2.7 ohms, and it limits at 0.35 A).
- part NAME KIND key=value ...: a part of the program's own, from its data sheet's figures (KIND d, npn, pnp, nmos, pmos; v258 also c, l, r, led, ldr, asw with their own settings - part ELKO100 c 100u esr=0.1, written where the value goes) - e.g. part AO3400A nmos vth=1.05 rds=0.018@10 rds=0.024@2.5 ciss=630p coss=75p crss=50p vsd=0.7@1. Not a thing on the board: a name the block's lines may use. An AI makes one from a part number (its tool part_check shows the fit).
- button A B [nc]. switch A B [on]. switch C U D [up|down] (two throws). ldr A B [light=50%]. photo C E [led=LED1] [ctr=100%] [light=50%].
- opamp IN+ IN- OUT [VCC VEE] [LM358]. comp IN+ IN- OUT [VCC VEE] [LM393] [oc]. vreg IN OUT [GND] [3.3V|LM7805] (v258).
- asw A B CTL [ohms] [high|low]: an analog switch, A and B joined while CTL is high (or low).
- gen A B KIND v amp f [r=50]: a signal generator (dc, sine, square, triangle, saw, sweep, noise; centre volts,
  amplitude, Hz), up to +-400 V. wire A B.
- SUB-CIRCUITS (v241): a circuit of the block's own with named nodes, written once and used as a part is.
      sub HALFBRIDGE in out vm          ' its name, then its nodes in order
        r    in g 100
        nmos out g GND AO3400A
        pmos out g vm AO3401A
      end
      U1: HALFBRIDGE P3 m1 vmot         ' a use: its nodes, in the sub's order
      U2: HALFBRIDGE P4 m2 vmot
  Each use is the sub's parts again under the use's name: U1.R1, U1.M1 ... (a use with no name is U1, U2 ...), its
  other nodes its own (U1.g - a scope channel or a reading names it so), its named nodes the ones the use's line
  gives. A pin, GND or 3V3 inside a sub is the board's. A sub may use another sub (not itself).
  VALUES (v241): after its nodes a sub may name values with what each is - sub DIV top mid r=10k c=100n - and its
  lines write one as $r (r top mid $r; also inside key=value, vf=$v, and on a use of another sub). A use gives its
  own after its nodes - U1: DIV a b r=4k7 - and the rest are the sub's. In the Breadboard window a use is ONE BOX (its name under it, a dot and the sub's node name on
  each row it joins); a click on the box opens it in place - its parts, its inner nodes' rows, a frame round them -
  and a click on the frame's header closes it. A button, switch, knob or light inside a use is on the closed box's
  face and is worked there. A right-click on a use's box (or its header) gives its name and the node each of the
  sub's nodes is on; selected so, Delete takes its line out. "Add part" lists the block's sub-circuits (a use of
  each on a free pin) and a new one to start from. Make sub... turns the selected parts (Shift-click selects
  several) into one sub-circuit, used once where they stood: their pins become its nodes (io1, io2 ...), the nodes
  only they share stay inside. A part of a use is changed in the sub's own lines (it has no properties or Delete
  in the window: its line is shared by every use). Readings (live_p2 breadboard, test_program) list every part of
  every use, open or not.
  A SUB-CIRCUIT MAY ALSO BE A FILE (an add-on that is a circuit: the add-on guide's first part) - used as
  { addon HALFBRIDGE U1 in=P8 out=m1 vm=3V3 }, it joins the breadboard as a sub-circuit named U1; a right-click on
  its box gives that block's nodes and values as a form. "Make add-on" in a use's form (a sub of the block) puts the
  sub into the person's add-ons and has the program use it from there: its lines leave the block, each use becomes
  an { addon } block. A closed box shows its LEDs lit on its face.
  FROM DRAWING... (v255): the Breadboard window's From drawing... makes the block from the SCHEMATIC DRAWN IN THE
  FILE'S COMMENTS with the diagram characters (guides/diagram-characters.md, its part "A schematic that is the
  circuit"). The drawing is read - the parts, the wires, the names at the wires' ends (P8, GND, 3.3V, 12V, a node's
  name), each part's designator and value - and SHOWN IN WORDS first: every part with the node on each of its ends,
  every node, what does not join. On a yes it is written as the block's lines: the block's parts are replaced, its
  part and sub lines stay; with no block yet, one is written under the drawing. One Undo takes it back. A box with
  a name in it becomes a use of the block's sub-circuit of that name. An AI reads a drawing the same way with the
  tool read_drawing (nothing is changed by it).
  THE DRAWING IS THE CIRCUIT (v256): a schematic whose comment opens with a name - { schematic led_driver - is run
  from directly when the block names it: { breadboard from led_driver ... }. It is read at EACH RUN: its parts and
  wires, with the block's own lines (sources with settings, part and sub definitions) joined by node name. Any
  number of schematics may be in a file; the block names one, the rest are pictures. Its parts show in the
  Breadboard window (buttons, switches and knobs work) and are changed in the drawing, not in the window; what the
  window adds goes in the block. A name that is not there, two of one name, and what does not join are said at Run.
  THE LIVE SCHEMATIC (v256): while the virtual chip runs, that schematic is shown in the editor AS THE RUN HAS IT - each
  wire in its level's colour (blue at ground to red at the top voltage) with its volts in small figures over it, an
  LED lit in its colour, a button or a switch drawn as it stands (the bar on its contacts or off them) - and a CLICK ON
  A DRAWN BUTTON OR SWITCH works it (a button while it is held, a switch at each click). It is an overlay: nothing of
  the text changes, and an edit or the run's end shows the drawing as typed. View, Live schematic turns
  it off. A person watching a run sees the circuit work in the program's own header.
  (v257) A DRAWN POT (the upright resistor with an arrow into its side) is turned in the drawing: a click on its right
  half turns it up a step (5%), on its left half down, a drag turns it; where it stands is written under it. THE MOUSE
  OVER A WIRE says its node and volts in a small plate (also where its figures had no room), over a part its volts and
  current, and over anything that shows the hand (a switch, a button, a pot, a generator's figures, a sub-circuit's box) what a click or a drag does there. View, Live currents writes each part's current beside it - under the wire that leaves it, or
  beside the upright wire over or under it - where there is room; it is off at first.
  A SUB-CIRCUIT DRAWN AS A SCHEMATIC (v257): the block's ONE line  sub INVERTER in out from inverter_cell  (no end)
  makes the schematic of that name the INSIDE of the sub-circuit: its parts and wires; its nodes are that drawing's
  wire ends with those names beside them (spelled alike); GND, 3.3V and a pin drawn in it are the board's, every
  other node each use's own. It is used as any sub-circuit: a box with its name in a schematic, or a line in the
  block. Live, the sub's drawing shows the inside of ONE use - it says which after its opening line ("inside U2") -
  and in the drawing that uses it that use's box glows; the person clicks another box to look inside that one.
  ITS VALUES (v257): the line may give values after the nodes -  sub LED_DRV in r=1k from led_cell  - and in the sub's
  drawing a resistor, capacitor, inductor or pot whose value is written as the name r has what each use gives: a box
  that uses it says r=220 inside it, under the name (a line of the block: U1: LED_DRV P0 r=220). Live, the sub's
  drawing writes the chosen use's value after the name (r=220), and its opening line says them.
  A BOX NAMED FOR A KIND OF PART IS THAT PART (v257): a box in a schematic with gen, ldr, pot, asw, button, switch,
  led, d, npn, pnp, nmos, pmos, opamp, comp, vreg in it (or a part known by name) is that breadboard part, its pins
  by the kind's own names just inside the walls (gen: out; pot: a w b; led, d: a k; npn, pnp: c b e; nmos, pmos:
  d g s; asw: a b ctl; opamp, comp: in+ in- out, vcc vee; vreg: in out gnd; r, c, l, ldr, button, switch: two wires,
  no names), the other words in the box its values. The op-amp, comparator and regulator are v258's.
  CHECK (v257): the Diagram window's Check button reads the schematic the cursor is in, with no run, and lists in the
  window the breadboard lines it was understood as and what does not join, each with its line (a click goes there).
A P1 pin is a plain digital pad: driven, it is 3.3 V or 0 V behind 45 ohms; not driven, it is open; it reads its
node against 1.65 V; each pin has 5 pF and clamp diodes to 3V3 and GND. There are no analog pin modes: a duty-mode
counter (CTRA %00110) or PWM into an RC is the DAC, an RC and a counter the ADC (see techniques/).
The Breadboard window draws the circuit with live voltages, LED glow, knobs, buttons and switches, and edits it
(click a part, Delete, right-click for its properties; Add part) - always by rewriting the block.
ANOTHER SUPPLY is a generator: gen v5 GND dc 5 makes a 5 V rail "v5". Examples: six programs ("More of this app").

## The { scope } block

    { scope
      ch1      sine0   500mV/div  pos -3        ' a pin (16 or P16) or a breadboard node's name; volts per division; where its 0 V sits, in divisions from the centre line (not given: -3)
      ch2      sine1   500mV/div  pos -1
      ch3      P0      2V/div     pos 1
      time     200us/div
      trigger  ch1 rising 1.65V  pre 50  auto   ' the channel; rising / falling / either; the level; the percent of the screen before the trigger; auto / normal / single
    }

Up to four channels (ch1 .. ch4); one the block does not name is off. Volts/div 10 mV .. 200 V, time/div 10 ns ..
1 s (ten divisions across): they go to the nearest step. When the program is run the Scope takes the block's
settings and its window opens; what is changed in the window is written back into the block. Choose time/div so
two or three periods of the signal fill the screen (period / 4 a division, about), volts/div and pos so the
channels sit one above another without overlapping (the screen is 8 divisions high; a 0 .. 3.3 V signal at
1V/div is 3.3 divisions: pos -4, -0.5 puts two of them one above the other; four channels: 2V/div at pos 2, 0,
-2, -4), and trigger on the cleanest channel at the middle of its swing.
A pin shows its drive (0 / 3.3 V) edge for edge; a breadboard node its voltage - behind a part on a pin that
toggles faster than the circuit steps, as it really swings. So to SEE a filtered waveform, put the scope on the
node after the filter (a name such as "sine0"), not on the pin.

## What the assistant's test_program does with them

It runs with the breadboard block of the program it tests (parts settings by "parts"), and its summary gives
each node's voltage at the end and each LED's average current. Its Virtual P1 has the EEPROM and the terminal's line (serial_in types on P31). It does not use the scope block (that is for the
person's window): to check a waveform yourself, read pin edges (inspect_run 'pins') or run to several moments
(continue_run) and read the node voltages.

(v203) boot: 'eeprom' writes the program into the EEPROM and powers the chip on, so the ROM's booter loads and
starts it as after Load EEPROM (the clocks count from power-on: the booter takes its time first - the summary
says so); without it the program runs as after Load RAM. inspect_run what 'eeprom' (addr, len) reads the EEPROM
as the run left it - a program that saves settings can be checked. inspect_run what 'value' (name or names; line
for a parameter or local) reads a VAR, a DAT label or a register BY NAME, as hovering it in the editor does.
live_p2 'picture' gives what the person's open Scope, Breadboard or Monitor window shows as a coarse grid of colours.

## The chip's own windows: Counters, Video generator, Hub, Memory (v219)

Tools, "in the chip"; live_p2 open 'counters' / 'video' / 'hub' / 'memory'. Each
shows the Virtual P1's state now - live while it runs, exact at a stop - and docks or floats like any window.
Counters...: a cog's CTRA and CTRB (pick the cog in the title bar) - the mode in words, what is added to PHS and
when (every clock, while A is high, at each rising edge of A, a LOGIC condition), PHS and its bit 31, for a PLL
mode the NCO, the PLL (x 16; flagged outside 64 .. 128 MHz and at the chip's 227 MHz ceiling) and the tap's
frequency, for NCO the pin's frequency, for DUTY the duty and the filtered voltage, and the pins with their
levels - "not an output" where this cog's DIRA bit is 0, the usual reason a counter's pin shows nothing.
Executor... (v242): what a cog is doing. A PASM cog: its PC with the DAT line, THE INSTRUCTION IN HAND (hex and
as text, with the program's own names) and whether it runs (its IF_ condition against C and Z, or cancelled after a
jump), WHICH OF ITS FOUR CLOCKS it is in (read S, read D, read the next instruction, write the result) or the wait it
is held in (WAITCNT with the clocks to go, WAITPEQ / WAITPNE with INA and the mask, WAITVID, a hub instruction's
turn), S and D as the ALU has them, THE RESULT it makes of them (where it is written, the C and Z it sets), C and Z,
and the nine longs around the PC (data longs shown as the program declares them); under them A STRIP OF THE LAST
CLOCKS - each instruction a block, its four clocks, its waits, the PC; point at a clock for what it wrote. A SPIN cog has all that for the interpreter's PASM and, above it, THE INTERPRETER: the bytecode in
hand by name, PCURR, DCURR (and the bytes left to $8000), DBASE, VBASE, PBASE, the statement it is in, THE CALLS
innermost first - each method by name with its file and line, its DBASE, and its RESULT, parameters and locals by
name and value - and what the method has pushed on the stack. Use it for "where is this Spin cog and how did it get
there", a stack that grows, a cog stuck in a wait. live_p2 open executor opens it for a P1 too.
Video generator...: VCFG and VSCL in words, PLLA (CTRA must be in a PLL mode) and the pixel and frame rates, the
colours and the pixels of the frame in hand as swatches, whether the cog is waiting in WAITVID, the eight pins.
Hub...: the eight cogs - Spin or PASM, the PC, the Spin line or DAT line each is at, what it waits for (WAITCNT
with the clocks to go, WAITPEQ / WAITPNE with mask and state, its hub turn), PAR, which use counters or video -
whose hub turn it is, the 8 locks, the CLK register in words, CNT. Memory...: 128 longs of a cog's RAM (registers
$1F0..$1FF as the cog reads them; a Spin cog's PBASE .. DCURR named) or of hub memory (RAM, and the ROM from
$8000), from an address typed in hex; values changed since the last update highlighted, the PC and a Spin cog's
pointers marked.
THE STRIPS (v219): under Counters, Video generator and Hub, the last 64 .. 2,048 clocks (the title bar's "the last
N clocks"), a column a clock, now at the right; pointing at a clock gives its numbers under the strip. ((v260-pre38) THE "?" in the title bar of every window with a strip - the P2's Hub, CORDIC, FIFO, Events and Executor too - folds away the paragraph on how to read the drawing and the footnote's sentence; it is kept, window by window, and what is pointed at is still told.) Exact at a
stop - Clock 1 moves it on one column - and made again a few times a second while running. Counters: per counter
its pins as they read, "+FRQ" lit in the clocks FRQ was added to PHS (every clock for PLL / NCO / DUTY, only when
the pins say so for a detector or LOGIC mode - the way to SEE why a detector counts or does not), and PHS as a
height, bright while bit 31 is 1. Video generator: "WAITVID" orange while the cog waits there (it must arrive
before the frame in hand ends: the orange before each white tick is its margin - none means it came late and the
picture breaks), the frames by turns light and dark, the colour byte, the group's eight pins. Hub: whose turn
(two clocks a cog, round in 16), each cog solid while running with a white top while a hub instruction waits for
its turn, faint in WAITCNT / WAITPEQ / WAITPNE, orange in WAITVID, and the locks. Memory has no strip.
The Counters window also draws each output's waveform: an NCO's square wave with its period and a mark where it
is now, a PLL's period, a DUTY output's next 50 clocks.
A COUNTER'S PLL TAKES TIME TO LOCK (v219), here as on the chip: switched on (CTR written to a PLL mode) or its FRQ
changed, the oscillator slews to 16 x the NCO, overshoots and rings - about 24 us until it is in step, the model
fitted to a P8X32A's own record. Until then the Counters window says "settling" beside the PLL, a pin driven from
it and the video generator's frames run at the oscillator's rate of the moment (the first frames after switching
on are long: over 60 clocks where 40 are due), and a monitor's first lines are off. A program that needs the exact
rate at once should wait 100 us after starting the PLL - as real drivers do before the first WAITVID matters.

## LED strings and motors: add-ons, not in the app (v240)

The app has no LED strings and no motor of its own (v239), and since v240 it carries no description of them either:
each is an ADD-ON - leds.addon.txt (a string of addressable LEDs, drawn as it is laid out) and motor.addon.txt (a
brushless motor with its three-phase driver and an AS5600) - a file in the Add-ons folder of the app's download, added
with Tools, Add-ons…, "Add from a file…" (several files can be chosen at once), and put on a program's pins with an { addon leds NAME ... } / { addon motor
NAME ... } block ("Add to program" writes one). OR LET THE PROGRAM BRING IT (v250): at Run, an add-on a block names that
you do not have yet is loaded by itself - see "Add-ons", below. WHAT AN ADD-ON TAKES AND SHOWS IS IN THE ADD-ON: its own notes (for an
AI: addon { action: "use", name }; for a person: View / edit code, at the top), and its window. See "Add-ons", below.

## The Pin map (v233)

Tools, "in the chip", Pin map... (both chips); on the real P1 the debugger bar's Pin map...; live_p2 and real_board
action pin_map give it as data (and open it for the person). Every pin at once, in rows of eight: its level (the
small 0 / 1 - green when high), the cogs whose DIR bit is set on it as chips in the cogs' colours (a pin's left edge
takes its one driver's colour), and on the P2 its smart pin mode (NCO FREQ, ASYNC TX ...). Hover a pin for who drives
it and with what. Below: each running cog - Spin or PASM, where it is, the pins it drives - and the notes:
- TWO COGS ON ONE PIN (a note; an orange cell and a warning once they disagree): the pin is the OR of their outputs, so a cog that wants it low loses. On both
  chips this is how the pins work (no short, no damage) - and almost always a mistake: a pin set as an output in a
  cog that does not mean to drive it (DIRA set in main and again in a COGNEW'd method, say).
- OUT HIGH, DIR LOW: the cog drives nothing there (a grey note; not said for a P2 smart pin, whose OUT means
  something else).
- A P1 COUNTER OR VIDEO GENERATOR SET TO DRIVE A PIN ITS COG'S DIRA LEAVES LOW (orange): nothing comes out - the
  counter runs in a cog whose DIRA has not set the pin (a different cog's DIRA does not help).
On the real P1 only what can be read is shown: INA as it is now, a stopped Spin cog's DIRA / OUTA / CTRA / CTRB, a
stopped or watched PASM cog's; a cog seen running but not stopped is listed with its pins unknown, and cog 7 is the
debugger's kernel, which drives P30 (its serial line). A pin that is high though every cog read drives it 0 gets a
note: a cog not read yet, or something outside, holds it high. Pause (or a breakpoint) to read more of the cogs.

## The monitors: VGA and TV pictures from the pins (v219)

Tools, "signals", Monitor...; live_p2 open 'monitor', and 'picture' to see what one shows. A monitor makes its
picture from the PINS as a display wired to them would, each edge at its own time inside the clock - so it shows
what the program really sends, sync timing included, not what the video generator was asked for.
- FOUND BY ITSELF: while the program runs, a cog whose video generator is on (VCFG's VMode) with its pins made
  outputs gets a monitor of its own. VGA mode: on the cog's pin group as the Demo Board wires P16..P23 - V sync
  on the group's pin 0, H sync on 1, blue on 2 3, green on 4 5, red on 6 7 (the colour byte %RRGGBBHV). Composite
  modes: on the three baseband pins (the group's pins 0..2 in VMode %10, 4..6 in %11 - the Demo Board's
  P12..P14 through 1.1 k, 560 and 270 ohm).
- A TV SIGNAL THE PROGRAM MAKES ITSELF (v224): VGA mode on exactly FOUR pins of a group (one nibble) may be a
  4-bit DAC - 2.2 k, 1.1 k, 560 and 270 ohm, lowest bit first - carrying composite video whose samples, colour
  included, are the colour bytes the program sends: level 0 sync, 4 black, 14 white, the burst 2 4 6 4 at four
  samples a subcarrier cycle. One cog, or several taking turns on the same pins (their outputs are ORed; the idle
  ones send 0). Nothing in VCFG says "television", so it is told from the SIGNAL, as a set would: when the
  lowest level comes in pulses 3 to 6.5 us long, a line apart, twelve times running, a TV monitor opens ("found by
  itself from the signal", naming every cog on those pins) - about a frame after the signal starts. Otherwise,
  after 40 ms, it is a VGA monitor as before. NTSC or PAL is told from the burst's own frequency, not from a
  PLL. tests/p1/p1dac.spin (NTSC) and p1dacpal.spin (PAL) are examples: 160 x 96 in 16 colours from two cogs.
- BY HAND, for another wiring: Monitor..., "Add a monitor" - VGA (V, H, and the two pins of each colour, low bit
  first), TV on three pins or TV on four pins (lowest bit first, and the standard: auto, NTSC, PAL, PAL-M,
  NTSC-4.43) - then Add.
  Each has its own window; a setup is kept between visits; its close box removes it. A monitor set up by hand
  takes the place of the found one on the same pins.
- VGA: a sync is the state of its pin that lasts less, so either polarity works; lines run from one H sync to the
  next and frames from one V sync to the next, blanking included (640 x 480 shows as 800 x 525), a column for each
  clock of PLLA. Colours are the two bits of each: 0, 85, 170, 255. The first picture comes after three V syncs.
- TV: level 0 of the three pins is sync, 2 black, 7 white. It decodes as a TV does: sync pulses by their length
  (4.7 us a line; a pulse over 10 us is the vertical sync), the colour burst on the back porch for the hue's
  reference, brightness as the average over a subcarrier cycle, colour demodulated against the burst and scaled by
  the burst's size. So a hue is right only if the program sends a burst (colour byte: hue in bits 7..4, bit 3
  colour on, level in bits 2..0; the burst is usually $8A) and PLLA is 16 x the subcarrier (57.27 MHz NTSC,
  70.94 MHz PAL); no burst gives a grey picture. NTSC or PAL is told from PLLA; PAL's swinging burst and V switch
  are followed. Columns are a quarter of a subcarrier cycle (910 a line NTSC, 1135 PAL); a frame that is not
  interlaced has each line twice.
- In the window: Crop (only the picture: the lit part for VGA, the standard's active picture for TV), 1 .. 4 x
  zoom, detach and dock. Its title says which pins; its info line the frame number, size and the time.
- IF NO PICTURE COMES: "waiting for V sync" means no vertical sync was seen - look at the sync pins on the trace
  and at Video generator... (is the cog waiting in WAITVID? is CTRA in a PLL mode? are the pins outputs: DIRA and
  VPins?). A picture that tears or shifts: the cog reached a WAITVID late - the frame before it ran out.
- A simulated frame takes about a second of real time (the Virtual P1 runs slower than the chip).

## More of this app (v219)

- AI notes (n), a link at the foot of the AI Access panel (v238; until v237 in the Assistant pane's title bar): shown once an assistant has left a note about THIS APP
  (note_problem: what misled it, failed or was missing). It opens the notes as assistant-notes.md, for the person
  to save or send to the app's makers. Nothing is sent anywhere by itself.
- HOW AN AI GETS IN (v235, v238): an AI PROGRAM on the person's computer - Claude Desktop, a coding tool, any that
  speaks MCP - has the Propeller Bench helper installed (Propeller_Bench.mcpb, or bench-mcp.js run by Node). The
  helper compiles and runs programs by itself; with AI Access > This page ticked the page connects to it, on this
  computer only, and that AI then works on what the person sees: the editor, the visible simulator and its windows,
  changes marked in the editor. The AI Access button says AI Access (off), AI: waiting… (ticked, no helper found yet -
  an AI program starts its helper when it starts or first uses it; with two Bench pages ticked the AI works in the one that connected last) or AI connected (its hint names whose helper). Off until ticked, and
  remembered. The real board keeps its own leave (AI Access > The real board) whatever is connected.
- Comment, at the right end of the bar (v242): the person writes a short message to the maker of Propeller Bench (a
  problem, an idea), sent with the version, the chip and their browser, and their program if they tick it.
- (v263) For a P2 program the Knowledge Base also has a guide to building a bytecode engine on XBYTE, guides/xbyte-engine-design.md, and its thirteen
  programs, guides/xbyte-engine-programs.md. They are about the P2 alone.
- Knowledge Base (Ctrl+Shift+K; F1 = the word at the cursor), at the right of the bar beside AI Access: the person's own window
  on the P1 and P2 Knowledge Bases - search every page as they type, read a page with its words marked and its
  links, Back, or browse the sections. The pages are the ones kb_search and kb_read give you: tell them where
  to read what you cite ("Knowledge Base, search waitvid").
- Load binary file... (in both Board menus) and Run binary file... (VIRTUAL's Board menu, for the Virtual P1): a P1 image - a .binary or .eeprom file from the Propeller Tool,
  OpenSpin or BST, known by its header - in place of the editor's program (v219): Virtual P1 runs it, Load RAM /
  Load EEPROM send it to a real P1 or write it into the virtual EEPROM, as it is. No source lines: stepping is by
  instruction. Its chip in the toolbar says "P1"; the chip's x, or Compile, goes back to the editor's program.
- The Breadboard's Examples menu has six P1 programs to start from: a button and an LED; a duty-mode DAC through
  an RC; a pot's threshold and RC time in PASM; a transistor switching two LEDs from 5 V with PWM from a counter
  (PHSA := -n in NCO mode with FRQA = 1 is a pulse n clocks long); a boost converter - an inductor, a 2N3904, a
  diode, a counter at 50 kHz and a divider back to a pin that reads high above 1.65 V; a sample-and-hold with an
  analog switch.
`,
};

// (v196) THE RULE: every control of the page is in the assistant's guide for each chip it shows for
// (guides/propeller-bench.md above), by its label - or is named here as not worth telling. The suite checks it
// (tests/app-guide-checks.js): a new button fails the suite until the assistant has been told about it.
window.APP_GUIDE_SKIP = [ 'tb-binclear', 'find-case', 'find-word', 'find-close', 'replace-one', 'replace-all', 'bp-stop', 'bp-close', 'cmd:findPrev', 'cmd:findNext', 'text:Messages', 'vp2-prof-reset', 'vp2-termclear', 'term-clear',
  'prefix:vp2-fl-', 'prefix:vp2-ee-', 'prefix:mem-sd-'];      // (prefix: the buttons inside the Flash, EEPROM and Board memory panels - the panels themselves are described)

// (v233-pre21) the sections for both chips - the LED strings, the virtual plant, the Pin map - were written into the P1
// guide alone, while the P2 guide's list points "below" to them: the P2 guide now carries them too
// (v240: the LED and motor sections are one short pointer - their text went into the add-ons' own files, about.use)
(() => {
  const g1 = window.P1KB_EXTRA['guides/propeller-bench.md'], a = g1.indexOf('## LED strings and motors: add-ons'), b = g1.indexOf('## The monitors:');
  if (a >= 0 && b > a && !window.P2KB_EXTRA['guides/propeller-bench.md'].includes('## LED strings and motors: add-ons'))
    window.P2KB_EXTRA['guides/propeller-bench.md'] += '\n\n' + g1.slice(a, b).trim() + '\n';
})();

// (v239-pre5) ADD-ONS: the same section in both chips' app guides (the Tools bar's Add-ons… button shows for both)
if (typeof window !== 'undefined' && window.P2KB_EXTRA && window.P1KB_EXTRA) {
  const AO = `## Add-ons: parts and devices an AI writes on request (v239)
Tools bar, ON THE PINS: **Add-ons…** opens the Add-ons window - "On the board": the add-ons this program's last Run put
on its pins (each with a Configure button - View during a run: its window, which in setup has A ROW OF ITS PINS above its own page, a list of the chip's pins for each and a box for a node's name, written into the block as NAME=Pn - and Remove), and "Your add-ons": the ones this person has (kept in the browser), each with
Add to program (puts an { addon NAME } block for it into the program), View / edit code (its code in a window: the
person can change it there - Check and keep gives it the check an AI's put gets, and the one before stays for Put back; its
"Go to…" list jumps to the code's labelled parts - PINS, SETTINGS, SIMULATOR INTERFACE, WINDOW: SETUP FACE ...),
Export… (writes it out as a file, NAME.addon.txt: to keep, move or give to someone), Put back (the one before, after
it was replaced), Remove; and "Add from a file…" (takes NAME.addon.txt, and the older NAME.addon.js).
FOR ONE CHIP ONLY (v250): an add-on may say it is for the P1 or for the P2 alone (about.chip in its file). One that
works with the editor is then left out of a file tab's right-click menu when the file is the other chip's - a .spin
file is the P1's, a .spin2 file the P2's. The Add-ons window still lists every add-on you have.
LOADED BY ITSELF (v250): when you run a program whose { addon NAME ... } block names an add-on that is not among yours, the
app looks for the file NAME.addon.txt - first where it looks for the program's objects (the files you added with Add
files…, the folder you chose with Choose folder…, beside the top file), then inside a zip called Add-ons.zip there, then
in a folder called Add-ons there. The first one found that is a sound add-on of that name becomes one of your add-ons,
as "Add from a file…" would make it, and the status line of the run says where it came from ("add-on loaded for it:
leds (Add-ons.zip: Add-ons/leds.addon.txt)"). An add-on you already have is never replaced by a file on the disk. An
add-on that works with the editor is not loaded this way: add that one yourself. The app can only look where you have
let it: with no files added and no folder chosen there is nowhere to look, and the add-on stays missing. Remove, for an add-on ON THE
BOARD, takes its { addon } block out of the program.
AN ADD-ON is a part that is not built into the app - a shift register, a keypad, a display, a sensor - as a model the
simulator (the Virtual P2, or the Virtual P1) runs on the program's pins, with a window of its own (its own page: lamps, keys, sliders - whatever its
maker drew). THE AI MAKES THEM: the addon tool (addon { action: "guide" } is the whole recipe; kb_read guides/addons.md
is the same text). EACH ADD-ON BRINGS ITS OWN NOTES ON ITS USE (v240; its about.use - its block with an example, its
settings, what its view reports): an AI reads them with addon { action: "use", name } before it writes a program for
the add-on, and the app describes no add-on itself. A program puts an add-on on its pins with a block of its own, a comment to the compiler -
one word is the app's (addon), then the add-on's name, then what is the add-on's:
  { addon 74HC595                          ' the add-on (a second one of the same takes a name of its own: { addon 74HC595 U2 )
    SER=P8 SRCLK=P9 RCLK=P10 OE=P11        ' its pins: PIN=Pn
    Q0..Q7=P16..P23  start=$3C             ' a run of pins: both its ends; key=value that is not a pin is a setting
  }
NODES (v239-pre15): a pin of an add-on that carries volts - a motor driver's 24 V outputs - is not put on a chip pin
but on a breadboard node, by its name: OUT1..OUT8=m1..m8 (or the short OUT1..OUT8=m1, as Q0..Q7=P16 for chip pins). The { breadboard } block's parts (the loads) are on those
nodes, the breadboard solves them with the add-on as a source, and the Scope shows a node by its name (ch1 m1).
AN ADD-ON THAT WORKS WITH THE EDITOR (v249): an add-on may have an EDITOR PART - instead of working with the
simulator it works with the editor, the project's files and the clipboard (a table maker, a code generator). It reads
the open tabs and asks for a file to be made (a new tab; the person is asked to save it - unless the add-on says the file is to be the
top file and is not to be asked about, as a compiler's output does), a file to be changed (ONE
edit in the editor: Ctrl+Z takes it back) or the clipboard to be filled; the app does it, the add-on never touches the
editor itself. The Add-ons window is also in the top bar's EDIT MENU (Add-ons…), so it needs no virtual chip's panel. EVERY ADD-ON WITH A FACE HAS Open THERE (v249): its window - for a part that is not in the program, a look at it as it starts out, with Add to program in the window. In the Add-ons window such an add-on says "works with the editor" and has Open (its window on the file
in front - NO { addon } BLOCK NEEDED; with a block its settings are kept in the program); THE RIGHT-CLICK MENU OF
EVERY FILE TAB has one entry for it ("table_maker…"), which opens the same window on that tab's file. What it does is
chosen in its window, with its buttons (an add-on with no window has its commands as the entries instead). A press does it at once. When an add-on's window asks by itself (no press)
to make or change a file, the person is asked first: Allow, Always allow NAME, No ("may change files without asking"
with Ask again, in the Add-ons window, takes Always back). An AI: addon { action: "run", name, do, args } answers what a
command would do, apply: true does it in the editor; the recipe's THE EDITOR PART is how one is written. The release's
The release's Add-ons folder has table_maker: a lookup table from a formula (y = sin(2*pi*x) ...), byte / word / long, signed or not,
plotted in its window - Make an object (NAME_table.spin2 with at(i) and ptr, added to OBJ, an example call copied),
Insert into DAT (between marker lines, made anew in place the next time) or Copy.
The Add-ons folder also has (v250) Compile_Spin_to_PASM (P1, .spin tabs only) and Compile_Spin2_to_PASM (P2, .spin2 tabs only):
each compiles the whole Spin program of the tab into fast PASM with no interpreter and opens NAME_PASM.spin / .spin2 as
the new top file, ready to run (no save window); its window shows what it made of each method. And hex_convert: 0xFF
numbers to $FF and back, from the selection or the clipboard, to the file or the clipboard. Each add-on's own notes
say the rest.
FOR THE WRITER OF ONE (v250): the editor part is also given the project's files that are in NO TAB - what the open
files name as OBJ / #include and the app can find (project.unopened names them; a change to one opens it in a tab
first). Its tools know a comment and a string from code: code, sections, methods, objects, rename, block (lines
between marker lines, replaced the next time), dataLines, beside addObj. And an add-on's window may ASK THE PERSON'S
AI for what its maker did not foresee - Bench.ask(text, data): the question waits in the app (the status line says
so) until an AI connected to the Bench answers it (addon asks / wait / answer; bench_state shows addon_asks).
AN ADD-ON THAT WORKS THE BENCH (v256): an add-on may state what of the app its window uses - uses: ['run',
'terminal', 'results'] - of run, board, debug, terminal, scope, breadboard, files, editor, messages, results, profile.
The Add-ons window shows it after "uses" (hover: what each is). Its window then starts, pauses, steps and stops the
program, loads the real board (RAM, flash, EEPROM - not asked about), sets breakpoints and reads where a stop is and
values by name, reads and types in the Terminal, sets the Scope and reads its capture as samples, reads the
breadboard and works its knobs, lists, reads and writes files of the chosen folder (that folder only; never over
source), puts notes beside the editor's lines (the text is not changed), reads the profiler, reports what passed and
failed (addon results lists them), and sends messages to other add-ons. It gets nothing else of the app. Such an
add-on with nothing on the pins needs no { addon } block: Open in the Add-ons window.
STATUS AND NOTES (v242): an add-on declares its INTERNAL STATE by name (status: a bus's phase, a register pointer, which
outputs are on, a fault) and the simulator follows it - every change is logged with its time - and the add-on NOTES
what it ignored or refused, and why. Its window shows them (a plain window in its table; under a window of its own, a
line "status ..." and the newest note). An AI reads them in a test run's result, asks for the status at any time and
the log between two (inspect_run what addon), and checks them (expect { addon, status, is }, { addon, notes: 0 }) - so
it knows the device took what the program sent long before a pin would say so. Not required of an add-on, but every
new one has it; the five with code that come with the app do.
ANY PIN ON A CHIP PIN OR A NODE (v242): the block chooses, pin by pin. A logic pin may be on a breadboard node by its
name instead of a chip pin - SER=d1, OE=GND, VCC-style ties to 3V3 - so a divider, an RC, a level shifter, a transistor
or ANOTHER ADD-ON can stand between it and the chip (two add-ons naming the same node are wired to each other). On a
node an input is 1 above 1.85 V and 0 below 1.45 V (between: what it was), an output is 0 / 3.3 V behind 25 ohm
(open-drain: lets go for 1), a pull-up is 10 k to 3.3 V. And a pin that carries volts may be put straight on a chip pin
- OUT=P8 - as a wire to it: the chip reads what is there (an ADC pin its volts). The add-on's code is the same either way.
A line of the block that is not KEY=VALUE is the add-on's own text (it gets those lines as it wrote them).
At Run each add-on on the board opens its window; a click in it reaches the model in the simulator. An add-on whose
code fails is taken off its pins and its window says why. Add-ons are code: they run fenced off inside the simulator
(no network, no files, no serial port), and "Add from a file…" asks first for one that works with the editor (one a
program's block loads by itself is only ever a part on the pins, from a place you gave the app). BOTH CHIPS (v239-pre14): the same add-on runs under a
.spin2 program on the Virtual P2 and a .spin program on the Virtual P1 (its pins P0..P31).`;
  window.P2KB_EXTRA['guides/propeller-bench.md'] += '\n\n' + AO + '\n';
  window.P1KB_EXTRA['guides/propeller-bench.md'] += '\n\n' + AO + '\n';
  // (v253, Chip 16 Dec 2026: "We need to put these into the Propeller Bench knowledge base so that AI's will be able to use
  // them without having to start from scratch each time.") THE DIAGRAM CHARACTERS: every recipe, each checked by him. The
  // text is made by a grid script (the examples must keep their columns): change a drawing there, not by hand.
  const DG = `# Diagram characters: schematics, wires and boxes, flow charts and waveforms in a comment

The Parallax font has characters for drawing in a comment: schematic parts, wires and boxes, and waveforms. The
Propeller Tool has them too, so a drawing made with them shows the same there. Propeller Bench draws them upright, in
one colour, cell to cell, in any comment style (they never lean), so the pieces join from character to character and
from line to line. THE PARTS ARE MADE OF ONE, TWO OR THREE CHARACTERS IN A FIXED ORDER: use the recipes below as they
are. A part made of the wrong pieces does not line up. Chip Gracey, who drew the font, checked every recipe here
(16 Dec 2026).

THE RULE: whenever a drawing goes into a comment - a schematic, a waveform, a flow chart, a box, a table - asked for or
not, it is drawn with these characters, not with - | + text.

## How to write them
- A character here is named by its number in the font's chart (decimal) and by its code in a file ($F000 + the
  number for the schematic and waveform characters; the wires, boxes and short arrows have ordinary Unicode codes).
- THROUGH A TOOL (propose_edits, bench_edit, bench_open, a file you write): put the character itself in the text. In
  JSON that is \\uf0bc for $F0BC. You may not see these characters in what a tool shows you back (a private-use
  character often prints as nothing or a blank): they are there. Count columns by characters, not by what you see.
- EVERY CHARACTER IS ONE CELL. Lay a drawing out on a grid first (one row a line, one column a character), put the
  parts in, then the labels in the cells that are left. Keep labels off the cells of a wire.
- A WIRE RUNS THROUGH THE MIDDLE OF ITS CELL: a sideways wire at mid height, an upright wire at mid width. Every part
  below takes and gives its wires there, so a part goes straight into a run of wire with nothing between.
- In a .spin2 or .spin file put a drawing in a comment: between {{ and }} or { and }, or after ' on each line.

## Wires and boxes
  sideways wire  $2500 ─      upright wire  $2502 │
  corners        $250C ┌  $2510 ┐  $2514   $2518 ┘
  tees           $251C ├  $2524 ┤  $252C ┬  $2534 ┴     crossing, NOT joined  $253C ┼
  JOINED (a dot) $2523 ┣  $252B ┫  $2533 ┳  $253B ┻     crossing, joined      $254B ╋
IN A SCHEMATIC, WIRES THAT ARE CONNECTED MEET IN A DOTTED CHARACTER; the plain tees and the plain crossing are for
boxes and tables, and for wires that pass without touching. A box or a table:

    ┌──────┬──────┐
    │ name │ size │
    ├──────┼──────┤
    │ duty │ byte │
    ──────┴──────┘

A THICK BOX, for a chip (THESE EIGHT CHARACTERS ARE THIS EDITOR'S, not the Parallax font's: the Propeller Tool shows
blanks for them). Round corners 4 5 6 7 ($F004..$F007: top left, top right, bottom left, bottom right), the top's
bar 16 ($F010) and the bottom's 17 ($F011), the left wall 18 ($F012) and the right wall 19 ($F013). A wire ends
against a wall, in the cell beside it, with the pin's name just inside:

          
                    
      P0 ─CE     SIO─ P2
      P1 ─CLK PSRAM 
          

## Schematic parts
SIDEWAYS, in a wire that runs left to right (name, chart numbers, codes, the characters in order):
  resistor               189 190          $F0BD $F0BE              
  capacitor              171              $F0AB                    
  inductor               183 184          $F0B7 $F0B8              
  diode                  166 167          $F0A6 $F0A7                 the point is to the right; to turn it, draw the wire the other way round
  LED                    166 168          $F0A6 $F0A8                 the same left half as the diode
UPRIGHT, in a wire that runs top to bottom:
  resistor               188              $F0BC                    
  capacitor              172 173 174      $F0AC $F0AD $F0AE           ALWAYS all three: the wire goes through the middle one
  inductor               182              $F0B6                    
  diode                  156 157 158      $F09C $F09D $F09E           ALL THREE, side by side as the upright capacitor: the wire goes through the middle one.
  LED                    156 157 159      $F09C $F09D $F09F           THE ANODE IS ON TOP. The LED's first two are the diode's; its third has the light's rays.
                                                                   156 157 158 159 are this editor's characters (the Propeller Tool shows blanks for them)
  LDR                    164 188          $F0A4 $F0BC                 a light-dependent resistor: the upright resistor with the light falling in from its left (164,
                                                                   this editor's). Its light while it runs is set with the mouse; 40% beside it is where it starts
  potentiometer          188 186          $F0BC $F0BA                 THE UPRIGHT RESISTOR WITH AN OUTPUT ARROW INTO ITS SIDE: the arrow is the wiper, and its wire leaves to
  potentiometer          187 188          $F0BB $F0BC                 the right (188 186) or to the left (187 188). SIDEWAYS: the resistor 189 190 with the tall arrow 160
                                                                   under one of its two characters (or 162 over one): that arrow is the wiper, its wire goes on from it
  push button, open      18 27            $F012 $F01B                 TWO CHARACTERS side by side: THE SECOND (27) takes the wire from above and the wire from below - its
                                                                   two contacts, apart; the first is a solid bar beside them: apart from them (18), or on them (19). A
  push button, closed    19 27            $F013 $F01B                 button is held down by the mouse, WHATEVER IT IS CALLED: a switch that stays as it is put is the
                                                                   toggle, next. 18, 19 and 14 are this editor's characters (the Propeller Tool shows a blank there)
  toggle switch, up      $2500 2 27       $2500 $F002 $F01B        ─   THREE CHARACTERS: A WIRE, ITS ARM, THEN 27. The wire from the left is its COMMON;
  toggle switch, down    $2500 3 27       $2500 $F003 $F01B        ─   27 takes its UPPER throw from above and its LOWER throw from below. The arm is
                                                                   drawn where it starts (2 up, 3 down; this editor's characters). One throw left open: a switch of one throw
  switch, drawn open     $2500 18 27      $2500 $F012 $F01B        ─   THREE CHARACTERS: A WIRE, THEN THE BUTTON - a switch worked by that wire (an analog
  switch, drawn closed   $2500 14 27      $2500 $F00E $F01B        ─   switch). 14 is 19's bar with the wire's end in its left half, so the wire reaches it
                                                                   (the earlier switch, the tee 148 then 27, is still read: a wire into its side, or none)
  ground                 24               $F018                       under the end of an upright wire
  supply                 23               $F017                       on top of an upright wire, with its voltage written above
TRANSISTORS: two characters side by side. The gate or base wire comes in from the left into the first; THE SECOND
CHARACTER TAKES A WIRE FROM ABOVE AND A WIRE FROM BELOW (drain and source, collector and emitter), so an upright wire
stands in its column in the line above and in the line below.
  N-channel FET          25 20            $F019 $F014                 THE ARROW IS ON THE SOURCE: below, pointing out; the drain is on top
  P-channel FET          26 21            $F01A $F015                 the arrow is on the source: above, pointing in; the drain is below
  N-channel FET, plain   25 27            $F019 $F01B                 the same parts with the plain right piece, as the Propeller Tool has them: read the same
  P-channel FET, plain   26 27            $F01A $F01B                 way. 20 and 21 are this editor's characters: the Propeller Tool shows a blank for them
  NPN transistor         28 30            $F01C $F01E                 the emitter (the arrow) is below
  PNP transistor         28 31            $F01C $F01F                 the emitter (the arrow) is above
  phototransistor        29 30            $F01D $F01E                 no base wire. ITS LIGHT: the LED named beside it (Q1 LED1 - its current x 100%), or
                                                                   with none, a level of light set with the mouse while it runs (40% beside it is where it starts)
THE ENDS OF A WIRE:
  input                  169              $F0A9                       at the LEFT end of a wire
  input                  170              $F0AA                       at the RIGHT end of a wire
  output                 186              $F0BA                       an arrow at the LEFT end
  output                 187              $F0BB                       an arrow at the RIGHT end
  tall arrow up          160              $F0A0                       in line with an upright wire: on top of one
  tall arrow down        162              $F0A2                       in line with an upright wire: under one
  stopped end            175              $F0AF                       a wire that starts at a bar (the left end of a span)
  stopped end            180              $F0B4                       a wire that ends at a bar (the right end of a span)
The short arrows $2190 ←  $2192 →  $2191 ↑  $2193 ↓ and the triangles $25C0 ◀  $25B6 ▶ do NOT join a wire: they are
for pointing at things in text. NOT PARTS: 166 + 169 is no buffer (the pieces do not line up); 173 alone is no
capacitor. There is no part for a battery, a transformer or a logic gate: draw a box with its
name in it. Ω $03A9, µ $00B5, ° $00B0 and ± $00B1 are ordinary letters for the labels (they lean with the comment).
A SIGNAL GENERATOR (or a bench supply) IS A BOX: gen in it, its designator, its pin out just inside the wall where its
wire leaves (gnd too, or its other end is ground), and its settings as its line has them - the waveform (dc, sine,
square, triangle, saw), the centre, the amplitude written ± (or +-) and the frequency, each with its unit:

      ┌─────────────────────┐
      │ GEN1 gen        out ├─── SIG
      │ sine 1.65V ±1V 1kHz │
      └─────────────────────┘

While it runs it is a control: a drag up or down on a figure changes it (the frequency by octaves), a click on the
waveform's name steps it through the seven - its right half on, its left half back (v258-pre21; stepping into sweep or noise
fills 100kHz to 1MHz over 100us or 0.1 V rms when the box has none); a double-click opens its form, which the run takes at once. gen dc 5V is a supply of 5 V between out and gnd (0.1 ohm unless r= is written). (v258-pre9) In the Diagram window the Gen button opens a menu of the seven waveforms (dc sine square triangle saw sweep noise; sine is in hand at first): a pick drops that waveform's box, 13 cells inside like the other boxes - GEN1 and out on the first line, gen and the waveform on the second, then its figures (100kHz for the repeating ones; a sweep 100kHz to 1MHz over 100us). A double-click on a drawn part (resistor, capacitor, inductor, pot, LDR, LED, diode), on its name or value, or on an op-amp's, comparator's or regulator's box opens its form (name; value, position, colour, type, part number or voltage; v258-pre21: also a toggle's arm, a push button drawn open or closed, a transistor's part number and a sub-circuit box's key=value words); Apply writes each changed word where it is, a longer one into blank cells beside it (a label in its way is moved over when the cells beyond it are blank), a missing one under the name or on a blank line of the box (v258-pre12). While the Diagram window is open, the part or box under the mouse throbs and glows (v258-pre11). With Select, a press on a box (its wall, a word in it, or inside it) takes the whole box, and a drag moves it with the wires to its pins, those to one side staggered so they stay apart (v258-pre10). A double-click on a Gen box opens its form (name, waveform and the figures that waveform uses; output and reference come from the wiring); Apply writes the box again, growing or shrinking it downward, as one Undo.

## Op-amps, comparators and regulators
EACH IS A BOX OF WIRE CHARACTERS (the Diagram window drops them ready-made: Op-amp, Comp, Comp OC, Vreg). THE RULES:
the inside is 13 cells wide (an odd width: it has a middle column); a word on the left starts ONE SPACE from the left
wall, a word on the right ends ONE SPACE from the right wall; a pin is a wire into the wall - a tee in it (┤ on the
left, ├ on the right, ┬ in the bottom) - with its name just inside; a word that goes down the middle (gnd) is centred,
its wire on the middle column. THE KIND - opamp, comp, comp oc, vreg - and a part number (LM358) name it; U1 is its
designator. THE SUPPLIES are the pins vcc and vee, centred at the top and the bottom; left out, they are 3.3 V and
ground. The part numbers the breadboard knows: op-amps LM358 (it cannot swing within 1.5 V of its upper supply),
MCP6002 (rail to rail); comparators LM393 (open collector: give it a pull-up), MCP6541 (push-pull); regulators
LM1117-3.3, AMS1117-3.3, MCP1700-3.3, LM7805. With none, an ordinary rail-to-rail op-amp (1 MHz, 1 V/us), comparator
or regulator (drop 0.3 V, 0.5 A). A part line of the block makes another (part NAME opamp gain=100dB gbw=1M sr=1V/us
vos=1m hi=0.02 lo=0.02 rout=10 ilim=20m iq=0.1m; comp the same with oc ron=; vreg v=3.3 drop= ilim= iq= rout=).

     ┌─────────────┐     ┌─────────────┐
    ─┤ in+     out ├─   ─┤ in+     out ├─
    ─┤ in-   LM358 │    ─┤ in-         │
     │ opamp    U1 │     │ comp     U2 │
     └─────────────┘     └─────────────┘
    
    
     ┌─────────────┐     ┌─────────────┐
    ─┤ in+     out ├─   ─┤ in      out ├─
    ─┤ in-   LM393 │     │ vreg   3.3V │
     │ comp oc  U3 │     │     gnd     │
     └─────────────┘     └──────┬──────┘
                                │

## A schematic, whole
THE LABELS (a designator such as R1, and a value): the aim is that each is read at a glance, close to its part, and
never in the cells of a wire. WHERE THEY GO IS YOUR CALL, CASE BY CASE:
- AN UPRIGHT PART: the designator on its left and the value on its right, on the part's own line - or, when a wire or
  a neighbour is close on one side, both on the other side, one over the other (the pull-up below).
- A SIDEWAYS PART: the designator on the line above it and the value on the line below - or, when one of those lines
  is taken, both on the other, side by side.
- Keep one way through a drawing where the room allows, so that it reads evenly. A space between a label and its part.

                L1         C1       D1
        12V ───────┳────────┳───────────┳─────────────┳──────────────┳───── OUT 0..50 V
              470µH   │   1µF   │ 1N4148      │             │              │
                      │      L2  470µH   C2  22nF    R1  24k    RLOAD  50k
                      │         │             │             │              │
       GATE ──┳───── Q1                                ┣─ VSENSE     
               │      │ BSS123                           R2  1k5
            R4  100k ┣─ ISENSE                            │
               │   R3  3.3Ω                                
                     │
                      

Small ones - an LED on a pin; a pull-up with a push button to ground, the resistor's labels one over the other on the left,
clear of the wire that leaves on the right; a toggle switch that gives a pin 3.3 V or ground:

           220Ω             3.3V                     3.3V
    P16 ──────┐                                 
                   │      R1 │                        │
                        10k               P5 ───── SW2
                             ┣─── P4                 │
                        SW1                         
                             

A potentiometer between the rails, its wiper to a pin (its designator and value on its left: the wiper leaves on the right):

             3.3V
              
              │
       POT1   ──── P0
         10k  │
              

## A schematic that is the circuit: how a drawing is read
A schematic drawn with these characters can be READ BACK AS A CIRCUIT. The Breadboard window's From drawing... makes the
program's { breadboard } block from it, and the tool read_drawing reads it back to you in words: every part with the
node on each of its ends, every node with all that is on it, and WHAT DOES NOT JOIN. You do not see these characters
in a tool's result, so AFTER DRAWING A SCHEMATIC CALL read_drawing AND MEND WHAT IT LISTS. Drawn to these rules, the
drawing is the circuit:
TO RUN A PROGRAM FROM ITS DRAWING (v256): give the schematic a name by opening its comment with it, and name it in
the program's block:
    { schematic led_driver            ... the drawing, on the lines after this one ...   }
    { breadboard from led_driver      ... what a drawing cannot say ...   }
That schematic is then READ AT EACH RUN: its parts and wires are the circuit, with the block's own lines - a source
with settings (gen), part and sub definitions, a part the font has no symbol for - joined to it by node name. A file
may hold any number of schematics; the block names ONE, and the others (and every comment that does not open
{ schematic NAME) are pictures. A part is in the drawing or in the block, not both; a supply the block gives a source
for is the block's. No such name, two schematics of one name, and what does not join are said at Run and in the
Breadboard window. read_drawing { name } reads one schematic alone. With no "from", the block is the whole circuit.
A SUB-CIRCUIT CAN BE DRAWN TOO (v257): draw its inside as a schematic with a name of its own, a word at each wire
end that is one of its nodes (in, out ...), and give the block ONE line, with no end:
    sub INVERTER in out from inverter_cell
Then a box with INVERTER in it (in the main schematic, or in another sub's) is a use of it. GND, 3.3V and a pin
drawn inside are the board's; every other node is each use's own. The node words are spelled as the line has them.
A SUB-CIRCUIT'S VALUES (v257): the line may give values after the nodes, each with what it is unless a use says:
    sub LED_DRV in r=1k from led_cell
In that sub's drawing a resistor, capacitor, inductor or pot whose value is written as the NAME r (not a number) has
the value each use gives it; and a box that uses the sub gives its own by a word with = in it, inside the box, under
the name: r=220 in one box, r=2k2 in another - one drawing, two uses that differ.
WHILE IT RUNS THE PERSON SEES THAT SCHEMATIC LIVE: wires in their level's colour with their volts, LEDs lit, a button
or switch as it stands, worked by a click, a pot turned by a click on its right or left half or by a drag (an overlay:
the text is not changed). The mouse over a wire says its node and volts, over a part its volts and current; View,
Live currents writes each part's current beside it. So draw it to be read at a glance, with room beside the wires.
How a drawing is read:
- WIRES join where their characters reach each other, cell to cell. A dotted character joins all its arms; a plain
  crossing does not join; a plain tee is read as joined (use the dotted one). A wire must reach a part IN LINE with
  the part's end: one column or one line off, it joins nothing.
- A NODE'S NAME is the word at a wire's end: beside an input or output end, or beside the bare end of a wire (one
  space between at most); over a supply symbol; over or under a tall arrow. P0..P63 is a pin. GND and 3V3 (or 3.3V)
  are the rails: the ground symbol is GND, a supply symbol with nothing over it is 3V3. A voltage - 12V, 5V - makes
  a supply of that many volts. Any other word is a node of the circuit, and THE SAME WORD IN TWO PLACES IS ONE NODE
  (so a wire need not cross the whole drawing). A node with no name is given one (n1, n2 ...).
  A word that stands where a part's label does (its value, a designator with its number) is the part's: a bare wire end beside it
  is not named by it. A word that is no name (+7, 0..5) is said so; a wire that joins no part and has no name too.
- A PART'S LABELS are the words nearest it: a designator that begins as its kind does (R1, RLOAD; C2; L1; D1; LED1;
  Q1 for any transistor; SW1, BTN1) and a value: 10k, 4k7, 220Ω; 100nF, 1µF, 22pF; 470µH; an LED's colour (red,
  green ...); a diode's or transistor's part number, when the breadboard knows it (1N4148, 1N5817, 2N7000, AO3400A
  ... or a part line of the program's block). A NAME HAS NO MEANING: SW1 is a name, what it is comes from the
  characters. A MODEL'S NAME, AS IN SPICE (v258): a part line of the block - part ELKO100 c 100u esr=0.1, part
  LDR_GL55 ldr dark=1M bright=1k, for c, l, led, ldr, asw and r too - may stand where the value goes (C3 ELKO100).
  Within three cells of the part: above or
  below a sideways part; beside an upright one or a transistor, on its line or the line above or below. A resistor,
  capacitor or inductor with no value is left out of the circuit, and said.
- A POTENTIOMETER (188 186, or 187 188): its upper end is a, its lower end b, the arrow its wiper w - the block's
  pot a w b 10k. Its labels: a designator (POT1, VR1, RV1) and its value; a word such as 40% beside it is where it
  stands at the start, counted from the lower end (50% if none). The sideways one is counted from its left end.
- THE TRANSISTORS' ENDS: the N-FET's drain is on top and its source below; the P-FET's source is on top and its
  drain below - the arrow of the right piece (20, 21) is on the source; the NPN's emitter is below, the
  PNP's above. The earlier switch (148 27) with a wire into its left side is an analog switch (closed while high);
  with nothing on its side it is a switch. A push button drawn open (18 27) is a normally open button; drawn closed
  (19 27), a normally closed one - whatever it is called. A SWITCH WORKED BY A WIRE is three characters - a wire, then
  the button: drawn open (a wire, 18 27) it is closed while that wire is high; drawn closed (a wire, 14 27) it is OPEN
  while that wire is high. With no wire before it the same two characters are a button (14 27: normally closed).
  A TOGGLE (a wire, 2 or 3, 27): the block's switch COMMON UP DOWN up|down - a click while it runs throws it. With one
  throw left open it is a switch of one throw. THE PHOTOTRANSISTOR's light: the LED named beside it (photo C E led=LED1:
  its collector's current is the LED's, times ctr=, 100% unless written), else a level set with the mouse; the LDR's too.
- A BOX WITH A NAME IN IT is a part the font has no symbol for. Each wire that meets its wall (a tee in the wall,
  or the wire's end against it) is a pin, named by the word just inside the wall there. It becomes a use of the
  sub-circuit of that name in the program's block (sub NAME ... end, its nodes named as the box's pins are).
  A thick box is read the same way (a wire's end against its wall is a pin). A word with = in it (r=4k7) is a
  value the box gives what it is.
- A BOX NAMED FOR A KIND OF PART THE BREADBOARD HAS IS THAT PART (v257): gen, ldr, pot, asw, button, switch, led,
  d, npn, pnp, nmos, pmos (r, c, l too, when the letter is all the box says) - or a part known by name (AO3400A,
  BC547B, a part line of the block). ITS PINS ARE NAMED AS ITS LINE HAS THEM, just inside the walls: gen: out (and
  gnd - ground if not drawn); pot: a w b; led, d: a k; npn, pnp: c b e; nmos, pmos: d g s; asw: a b ctl; photo: c e; opamp, comp: in+ in- out (vcc vee); vreg: in out gnd. A part
  that is the same both ways round (r, c, l, ldr, button, switch) needs two wires and no names. THE OTHER WORDS IN
  THE BOX ARE ITS VALUES, as its line would have them: a box with gen, square 1.65 1.65 2 and a pin out is
  gen out GND square 1.65 1.65 2. A word such as GEN1 or Q3 in it is its designator.
  ITS SETTINGS MAY CARRY THEIR UNITS: 1.65V, 1kHz, and an amplitude ±1V or +-1V.
  AN OP-AMP, A COMPARATOR AND A REGULATOR ARE BOXES (v258): opamp, comp (comp oc: open collector) and vreg - see
  "Op-amps, comparators and regulators" above for how they are drawn.
- NOT IN THE CIRCUIT: a flow chart, a table and a waveform are passed over: only the lines of a comment that hold a
  part, a ground or a supply are read.

## Waveforms (timing diagrams)
A line is in one of FOUR STATES in each cell: LOW (the bottom line), HIGH (the top line), BUS (both lines: some
value) or FLOAT (the middle line: not driven). There is a character for every change from one state to another. Pick
each character by the state on its left and the state on its right; two neighbours must agree on the state between them.

  from \\ to     low          high         bus          float
  low          129 $F081   130 $F082   131 $F083   132 $F084   
  high         133 $F085   134 $F086   135 $F087   136 $F088   
  bus          137 $F089   138 $F08A   139 $F08B   140 $F08C   
  float        141 $F08D   142 $F08E   143 $F08F   the sideways wire $2500 ─
  128 $F080   the crossing: a bus changes from one value to the next (bus on both sides)

One cell is one step of time on every row, so the rows are cut to the same columns. Nothing can be written inside a
bus: bit numbers and values go on the line under it. A span is marked with the two stopped ends and a label.

    CS    
    CLK   
    DATA  ──────────
                7   6   5   4   3   2   1   0
    SDA   ──────────
                ────── released

## Flow charts
Boxes of the wire and corner characters with the text in them. THE FLOW GOES DOWN: a tee ($252C) in the bottom edge of
a box, the tall arrow down (162) under it, landing on a tee ($2534) in the top edge of the next box (an upright wire
between them when the gap is more than one line). A BRANCH leaves through a tee in the side wall ($251C on the right)
with its label in the run of wire. GOING BACK UP: a corner, a column of upright wire, the tall arrow up (160) at its
top. WHERE A LOOP COMES BACK INTO THE FLOW: a joined character ($2523) in the upright wire, and the output arrow (186)
pointing into it. A DECISION is a box with a question in it and its exits labelled: the font has no slanted lines,
so there is no diamond.

        ┌────────────────────┐
        │       Start        │
        ─────────┬──────────┘
                   
        ┌──────────┴─────────┐
        │   Set up the pin   │
        ─────────┬──────────┘
                   ┣───────────────────┐
                                       
        ┌──────────┴─────────┐          │
        │    Do one step     │          │
        ─────────┬──────────┘         │
                                       │
        ┌──────────┴─────────┐          │
        │     Last step?     ├── No ────┘
        ─────────┬──────────┘
                    Yes
        ┌──────────┴─────────┐
        │        Done        │
        ────────────────────┘

`;
  window.P2KB_EXTRA['guides/diagram-characters.md'] = DG; window.P1KB_EXTRA['guides/diagram-characters.md'] = DG;
  const DGP = '## Drawings in a comment: schematics, timing diagrams, flow charts, boxes\nThe Parallax font\'s diagram characters (the Propeller Tool\'s too) draw schematic parts, wires and boxes and waveforms in a\ncomment; the editor shows them upright in any comment style. The parts are made of one to three characters in a fixed\norder: kb_read guides/diagram-characters.md has every recipe and whole examples. An AI that puts a drawing in a comment,\nasked for or not, uses these characters and not - | + text.\nFOR THE PERSON (v253): Edit, **Diagram…** opens the window Diagram characters - the characters by what they make, and tools that\ndraw with them in a comment of the file in front (in code they do nothing, and the window says so). The Symbols button at the right end of its Tools row drops a box of the\n23 label characters (± × ÷ ≈ √ ∞ Δ Σ µ π Ω, the superscripts -1 1 2 3, four arrows, two triangles, the block and the bullet): pick one and the box\nshuts with the symbol in hand as a part is - a click in a comment puts it over that cell, a click anywhere else in the file inserts it\nthere (a symbol is ordinary text, so it may go into a string too); Esc puts it down. Its tools: Select\n(drag a rectangle, then drag inside it: its cells move; Delete or Backspace erases what is in it (the cells are blanked, a wire beside them loses the arm that led there);\nCtrl+C copies it and Ctrl+X cuts it to the clipboard as plain text; Ctrl+V puts a block of text in at the cell the mouse is over, over what is\nthere, and the block is then the rectangle, to be dragged into place; a press on a part takes the whole part, all its characters, as the\nrectangle (but a press on a thick box wall or corner starts a rectangle, as on an empty cell) - with its labels: the words just above and below it, and a word beside it one space away (and the words above and below that one) - and dragging it at once moves it; and the wires that join the rectangle stay joined to it whichever way\nit goes - drawn out behind it, bent where it moves across them, shortened where it moves toward them; two parts whose terminals touch - resistors in series, stacked FETs - get a wire between them\nwhen one is moved away from the other; moved PAST the wire it joins, the end or corner of a wire turns to meet it from the other side, an end arrow turns and takes its word\nacross with it, and any other part keeps its direction and its wire goes round to the terminal it was on; a move that would land on a wire or a part shows\nthe rectangle red and is not made), Wire (click, move\nand click: the wire follows the mouse from the last point clicked, each stretch with one bend at most, and a click sets the\nnext point; the same point clicked twice ends the wire, a click on another wire joins it and ends, Esc ends it at its last point;\na press dragged and let go draws one stretch; a double-click on a crossing or a tee, with no wire\nlaid, puts its connection point on or takes it off; the whole wire is one Undo; corners, tees and joined dots are chosen from what meets there; straight across a wire is a plain\ncrossing; a wire stops at a part or a letter), Table (as Wire, with the plain tees and crossing: a table\'s dividers), Box (drag a\nrectangle), Thick box (v256-pre7: drag a rectangle - a box with thick walls and round corners, for a chip; its eight characters are this editor\'s, and the Propeller Tool shows blanks for them). Beside Symbols, Check (v257) is not a tool but a reading:\none press reads the schematic the cursor is in as a circuit - the one named by { schematic NAME, or the drawing the cursor is in, or the only one - and a pane opens in the\nwindow with the breadboard lines it was understood as and, under To look at, what does not join or was not read as meant, each with its line and column: a click on one goes\nthere. No run is needed; its x shuts the pane. (v258) Its parts are in rows by what they do: Passive (Resistor, Capacitor and Inductor, each sideways and upright, Supply, Ground),\nActive in two lines (Diode and LED, each sideways and upright - the upright ones three characters side by side, anode on top -, Photo, NPN, PNP; then N-FET,\nP-FET, Sw open, Sw closed, and Op-amp, Comp, Comp OC and Vreg - each drops its box, 13 cells inside, its pins wires into its walls, its kind and part number in it\n(LM358, LM393; the next free U number)), Controls - what a click or a drag works while it runs (Pot twice: the upright resistor with an output arrow into its side as its wiper, on the\nleft or on the right; LDR, the light falling into the upright resistor from its left; Open and Closed, the push buttons; Toggle, a toggle switch - a wire, its arm, two\ncontacts: a click with it in hand on one already drawn turns its arm over; Gen, which drops a signal generator\'s box: GEN1 gen out and its settings, sine 1.65V \u00B11V 1kHz),\nEnds and Waveform (all 16) - click one, then click in the comment: its characters go in in their order, the one that sits in the\nwire under the mouse (Gen\'s box with its top left there; a drag moves it); a part of Passive, Active or Controls that is dragged stays where it was put and a wire is drawn out of it\nto the mouse, with one bend (a sideways part to the left or right; an upright one up or down - the supply only down, the ground\nonly up; a transistor or the switch up or down from its channel, its gate or base straight to the left - the phototransistor has none); a transistor or the switch dragged to the RIGHT is put where the drag ends, with its gate or base\nwire run back to where the press was, and the supply dragged up or the ground dragged down is put at the end of an upright wire\nfrom the press; a waveform piece dragged to the side is followed (to\nthe right) or led up to (to the left) by the steady line of the state on that side of it - a rise dragged right goes on high, dragged left it\nis reached from low; a wire\'s end (Ends) dragged along its line draws its wire with it - dragged the way its wire leaves it, it\nstays and the wire runs out to the mouse; dragged the other way it goes with the mouse and the wire runs back, so an arrow to the\nright dragged right is a wire with the arrow at its end; the tall arrows the same, up and down. Everything writes over cells and nothing\nshifts the text - but a drag that goes past the top or the bottom of its { } comment puts blank lines into the comment to make room\n(after the line it opens on, before the line it closes on; up to 60); a drag (a whole wire) is one Undo. The tool in hand is outlined; click it again or press Esc to type again.';
  window.P2KB_EXTRA['guides/propeller-bench.md'] += '\n\n' + DGP + '\n';
  window.P1KB_EXTRA['guides/propeller-bench.md'] += '\n\n' + DGP + '\n';
}
