# Propeller Bench: what it can do, and how to get at it

*As of v269 (1 January 2027). Propeller Bench is one HTML file that runs in a browser: an editor, both Propeller compilers, clock-exact simulators of the Propeller 2 and Propeller 1, a loader for real boards, and a door for your own AI program. Nothing to install for the basics.*

---

## Contents

1. [Getting started](#1-getting-started)
2. [The editor and your files](#2-the-editor-and-your-files)
3. [Compiling and running on the virtual chip](#3-compiling-and-running-on-the-virtual-chip)
4. [Instruments: seeing what the pins do](#4-instruments-seeing-what-the-pins-do)
5. [Stopping, stepping and looking inside](#5-stopping-stepping-and-looking-inside)
6. [Windows on the chip's insides](#6-windows-on-the-chips-insides)
7. [The virtual board: flash, SD card, PSRAM, EEPROM](#7-the-virtual-board-flash-sd-card-psram-eeprom)
8. [The breadboard and sub-circuits](#8-the-breadboard-and-sub-circuits)
9. [Add-ons](#9-add-ons)
10. [Spin to PASM compilers](#10-spin-to-pasm-compilers)
11. [A real board](#11-a-real-board)
12. [The Propeller 1](#12-the-propeller-1)
13. [Working with an AI](#13-working-with-an-ai)
14. [The Knowledge Base](#14-the-knowledge-base)
15. [Look and feel](#15-look-and-feel)
16. [Comment: telling the maker](#16-comment-telling-the-maker)
17. [Keyboard shortcuts](#17-keyboard-shortcuts)
18. [Blocks you can write in a program](#18-blocks-you-can-write-in-a-program)

---

## 1. Getting started

| What | How |
|---|---|
| Open the app | Open `Propeller_Bench.html` in Chrome or Edge (other browsers work, but cannot reach a real board or save files back in place). |
| As a window of its own (Windows) | Double-click `Propeller_Bench.bat`, kept beside `Propeller_Bench.html`: the app opens in Chrome (or Edge) without tabs or an address bar. Windows you detach then have no white address line either. |
| The built-in guide | The green **?** at the right of the top bar, or **F1** when the cursor is on no word, or **Shift+F1** anywhere. Each step has a **Show me** button that rings the real control. |
| Try a program at once | Getting Started, topic 1, **Put them in the editor**, or **File > Starter programs**: `blink.spin2` (P2) and `blink.spin` (P1). Then **Run** (F9). File > Starter programs leaves a program of your own as the top file: double-click `blink.spin2`'s tab to run the starter. |
| Which chip | The TOP file decides (double-click a tab to make it the top file): a `.spin2` file is the Propeller 2, a `.spin` file the Propeller 1. A new file is the top file at once; so is a program you open, unless the top file uses it as an object. While a program runs on the Virtual chip, the VIRTUAL side stays that chip's whatever becomes the top file; it turns when the run stops. The chip shows under the name Propeller Bench. |

---

## 2. The editor and your files

| What | How |
|---|---|
| New, open, save | **File** menu: New (.spin2 or .spin), Open, Starter programs, Save, Save As, Save All. **Ctrl+S** saves. Dropping files on the page opens them too. If another program (an outside editor) changes a file that is open in a tab, the app notices when its window comes to the front again and asks whether to reload it. |
| Save in place | Chrome and Edge write a file back where it was opened. Other browsers save to Downloads. |
| The program and its objects | Files open as tabs; the one marked **TOP** is the program. Objects are found among the open tabs, or through **Add files…** / **Choose folder…** in the **File** menu (the folder's item then names the folder). In Chrome and Edge the folder is remembered: on your next visit the first Compile that needs it has the browser ask you to allow it again (or nothing is asked, if you allowed it on every visit). |
| Tabs | They wrap onto more rows; drag a tab to move it. Right-click a tab for its menu (including the editor add-ons for that chip). |
| Find | **Ctrl+F**, **F3** for the next. |
| App map | **View > App map**: a panel at the left of the code with every object of the program in order, its file and its methods. Click one to go there. It is read from the text, so it works before a program compiles. Stopped in a debugger (both virtual chips and a real P1), it shows the call path and the method each cog is in; click a cog's number to switch to that cog. The calls are numbered in their order. Hold the mouse over a method to see what calls it and what it calls. Type in the **Filter** box to list only names with those letters. The **Calls** button opens a pane that lists a method's callers and what it calls; click one to go there. With **Profile** on, on a Virtual chip, each method's row also has the times it was entered and its share of the clocks, and each object's row its file's totals: methods never entered say 0. |
| Minimap | The strip at the editor's right edge is the whole file in small: click to go there, drag to scroll. |
| Pan | Drag the editor with the **right mouse button**: the text moves with the pointer, up, down and sideways. Handy in a wide drawing. A right-click without a drag is a right-click as before. |
| Diagrams | Schematics and timing diagrams drawn with the Propeller Tool's special characters show as drawn (upright, in one colour, set in **View > Styles > Diagrams**). **View > Styles > Line spacing** sets the editor's lines from 1.50 of the text size (roomy) down to 1.20 (tight), where a drawing has the same proportions as in the Propeller Tool; drawings join from line to line at every setting. |
| Diagram colours | At the end of the **View > Styles** list, **Diagrams in comments** gives wires, components, waveforms, and boxes and tables each one colour of their own, with a glow if wanted. |
| Drawing diagrams | **Edit > Diagram…** opens the Diagram characters window: tools that draw in a comment with those characters. **Wire**: click, move, click to set a corner; the same spot twice or another wire ends it; double-click a crossing to join it. **Table** and **Box**. The parts (resistors, capacitors, transistors, supply, ground, arrows, waveform pieces): click to place, drag to draw a wire out of one or to put it at the end of a wire. **Select**: drag a rectangle or press on a part or a box, drag to move it with its wires (wires to one side are staggered so they never join; a move that cannot be made says why); Delete erases; Ctrl+C, Ctrl+X, Ctrl+V copy, cut and paste. A drag past the end of a { } comment adds lines to it. **Symbols** (the right end of the Tools row): a box of 23 label characters such as Ω, µ, ±, √ and the superscripts; pick one and click where it goes, in a comment or anywhere else in the file. **Check** (beside Symbols): reads the schematic the cursor is in as a circuit, without running anything, and lists in the window the breadboard lines it was understood as and what does not join; click a line of that list to go to its place. The parts are in rows: **Passive**, **Active** (two lines) and **Controls** - what a click or a drag works while it runs: **Pot** twice (the upright resistor with an arrow into its side as the wiper, on the left or on the right), **LDR**, the push buttons **Open** and **Closed**, **Toggle** (a toggle switch; click one already drawn to turn its arm over) and **Gen** (a menu of the seven waveforms - dc, sine, square, triangle, saw, sweep, noise - each dropping a signal generator's box with its settings). The diode and the LED come sideways and upright. The second line of **Active** drops the boxes of an **Op-amp**, a **Comp**arator, an open-collector **Comp OC** and a voltage regulator, **Vreg** - each a breadboard part with its data-sheet figures (LM358, MCP6002, LM393, MCP6541, LM1117-3.3, AMS1117-3.3, MCP1700-3.3, LM7805). While the window is open, the part or box under the mouse glows. |
| Part forms | **Double-click** a part, its name or its value to change it in a small form: a resistor's, capacitor's or inductor's value, a pot's value and position, an LDR's light, an LED's colour, a diode's type, a transistor's part number (the breadboard's list), whether a push button is drawn open or closed and which way a toggle's arm is thrown; on a box, an op-amp's, comparator's or regulator's part number and voltage, a signal generator's waveform and figures, a sub-circuit use's values (`r=220`). Apply writes the words where they are (a label in the way is moved over when there is room); one Undo takes it back. |
| Insert / Overstrike | The **Ins** key (or a click on the word in the status bar). In Overstrike what you type takes the place of what is there and nothing on the line moves. |
| Save the binary | **Save .bin** in the panel below the editor. |
| From another editor | `node bench-mcp.js send FILE --run` puts the file you are editing elsewhere (Spin Tools, Propeller Tool, VS Code…) into the open Bench page, compiles it and starts it. Needs **AI Access > This page** ticked once. Details in `AI-HELPER.md`, "From another editor". |
| A build command | `node bench-mcp.js link --dir FOLDER --build "COMMAND"` gives the Bench your own compiler command; an add-on's window asks for it with `Bench.build()` and gets the exit code and output (a one-button Rebuild, reload and restart). Only the command you gave is run. |
| The source back, library folders | `node bench-mcp.js read`, `files` and `watch` give the other editor the text as it is now in the Bench; `--lib FOLDER` names library folders, and a link left running (`link`, or `send --link`) is asked by the page for files a compile is missing; `--text` gives plain error lines. |
| Reset the app's settings | **File > Reset Propeller Bench** (your files stay). |

---

## 3. Compiling and running on the virtual chip

| What | How |
|---|---|
| Check a program | **Compile** (the orange button) or **F8**. Errors list below the editor; a click goes to the line. |
| Run it | **Run** in the green **VIRTUAL** group, or **F9**. **Step** beside it (F7) starts it stopped at its first line. The badge under the app's name says which chip: orange P2, blue P1. A panel opens with the 64 (P2) or 32 (P1) pins lit as they are driven, each with its trace. |
| DEBUG (P2) | Tick **DEBUG** on the top bar: `debug()` lines print, and DEBUG displays (Scope, Plot, Term, Bitmap…) open as windows. |
| Stop | **Stop**, which takes the place of Run and Step while a program is loaded. A click on the word **VIRTUAL** puts that side's panels away and brings them back. |
| Run a raw image | **VIRTUAL > Board > Run binary file…** |
| Speed | **Speed** on the bar under the editor slows the chip so fast things can be watched. **Restart** starts it again; **Clock** runs exactly N system clocks. |
| Virtual and real at once | Both groups can run at the same time, with the same program or different ones. |

---

## 4. Instruments: seeing what the pins do

The **Tools** list down the left side while a program runs (hide or show it with **View > Tools**). The order: Terminal; *on the pins*; *on the board*; *inside the chip*; profiler and next-run settings.

| Tool | What it does |
|---|---|
| **Terminal** | What the program sends on its serial pin; takes what you type. On the P2, *Show serial data from other pins* also lists async serial bytes sent on pins other than the DEBUG pin. It notices a baud mismatch: when the program's receiver (P63) or transmitter (P62) runs at another rate than the Terminal, or the chip's clock is not what the program expects, the message line says so, with **Match it** or **Crystal…**. |
| **Add-ons…** | The add-ons on the board and those you have (section 9). |
| **Breadboard…** | A circuit on the pins (section 8). |
| **Scope…** | An oscilloscope: pins or circuit nodes as channels, 4 to start, **+ Trace** up to 16; trigger; drag to pan; drag the corner to resize. |
| **Decode…** | Reads UART serial, SPI and I2C from the pins. |
| **Monitor…** | A screen for a program that makes video (VGA, HDMI, NTSC/PAL). |
| **Listen…** | Plays a pin, a DAC or a circuit node through your speakers; also records it. |
| **Profile** | Beside each source line: its share of the time, the time, the clocks, and the hits. Blocks, methods and labels also get their totals. Both chips. |

The chip windows that draw a strip of clocks also have a **?** in the title bar: it folds away the paragraph on how to read the drawing (kept for each window). Every window has two small buttons in its title bar: **dock** (it sits in a column beside the code; drag the column's edge to widen it, arrows to reorder) and **detach** (two squares: it moves into a browser window of its own, for a second monitor; the white address line on it is the browser's own, and is gone when the app is started with `Propeller_Bench.bat`). The bottom panel can be detached too, leaving the whole page to the editor. The debugger's panel can be made wider or narrower: drag the divider at its left edge (a double-click gives its usual width back).

---

## 5. Stopping, stepping and looking inside

| What | How |
|---|---|
| Pause / continue | **F5**, or the Run/Pause button. |
| Breakpoint | Click a line's number in the editor. |
| Step into | **F7** (one statement, into a method). |
| Step over | **F6**. To skip the calls on a line, use Over. |
| See who called | The **call path**, a strip over the code while a debugger is on (both virtual chips and a real P1): every method from the cog's first to the one it is stopped in, with the line of each call, and which one of an array of objects it is. Click a caller to see its line and that call's values. |
| Real P1: memory and restart | In the P1 debugger's bar, **Memory…** opens the Memory window on the real chip: hub RAM by address, read while the program runs or is stopped, then the ROM; or the registers of a PASM cog stopped at a breakpoint. Changed values are highlighted, and a click on a value changes it in the chip. **Restart** loads the program again with the debugger and starts it from reset; the breakpoints stay. |
| Solve an expression | (**Step & Solve**, **Ctrl+Shift+F7**, also goes into the methods the line calls.) **Solve** (**Ctrl+F7**), on both virtual chips and on a real P1 under its debugger: each press runs the program to just before the next operation of the line. A working line opens under the source line (the lines below move down for it) and shows each part already worked out as its value, with a bracket up to the text it came from, and boxes the operation to come with its operands as numbers. The last press goes on to the next line. A method called is one operation; Step goes into it. A variable the line changes on the way (`i++`) is told behind it: ← i is now 3. |
| Step out | **Shift+F7**. |
| One clock | **Shift+F6**. |
| Step into the interpreter | The *Into* boxes after Out and Fly: *interpreter* (the Spin interpreter's own PASM) and, on the P2, *DEBUG* (the DEBUG interrupt). |
| The fly | **Fly** (ticked at first): a step into another file flies between the two pages; a step to a far line in the same file glides there and lands a third of the way down. The method's name shows the way: between files and within a file alike it lifts off the text at the call, grows as it crosses the middle of the view, and lands on the declaration, with a trail behind it. **View > Styles > Fly time** sets how long a flight takes (0.5 to 2 seconds). Untick for a plain jump. On both virtual chips and the real P1 the call or return shown is exactly what the chip did (its own call stack is read at each stop), and a return through several levels stops briefly at each level on the way. |
| A variable's value | Hover its name in the program. |
| All values | **Values**: every variable by name; a click on a value flips hex / decimal, a double click changes it; click an array's **[N]** for the rest of it (click an element to write it; **Tab** writes it and goes to the next; **hex** in its title bar shows the elements in hex). A method's parameters, results and locals can be changed too, there or by a double click on the value in the debugger's panel (all three chips). A right click on a name in the program: change its value, show it in the Memory window, or copy its address. The Memory window names the stopped method's variables and the object's VAR among its bytes, and DBASE / VBASE / PBASE in a Spin cog's panel open it there. |
| The stopped cog | The panel at the right: code rows (with what a queued SKIP will skip), registers, recently changed values, DEBUG section. |
| Edit memory | **Memory…** (Tools, inside the chip): a cog's registers, its LUT, or hub RAM byte by byte. Press a value and type hex over it; it is written into the chip, running or paused. Drag the window's lower right corner for more rows (4 to 64); the Flash, PSRAM and HyperRAM windows' memory the same. |

---

## 6. Windows on the chip's insides

In the Tools list under *inside the chip*, replayed clock by clock:

- **P2:** Pin map, Hub (with the random generator), Memory, CORDIC, FIFO, Streamer, Colorspace, Smart pin, Events, **Executor** (each instruction at work, its condition spelled out as C/Z).
- **P1:** Pin map, Hub, Memory, Counters, Video, Executor (with the ALU result and a strip of the last clocks).
- **Pin map** also flags what looks wrong: two cogs driving one pin, OUT high with DIR low.

---

## 7. The virtual board: flash, SD card, PSRAM, EEPROM

| What | How |
|---|---|
| What is fitted (P2) | **VIRTUAL > Board > Chips…**: 0 to 8 PSRAM chips from P57 down (four reach P40, eight P24), the boot flash on P58..P61, a 32 GB microSD card, a USB keyboard on a pin pair you choose, Parallax's HyperRAM / HyperFlash add-on board on P0, P16, P32 or P48, or one or two HyperRAM / HyperFlash chips on pins you choose (one shared bus or two). Set before a run. The SD card speaks SPI and its own SD bus: one data line in the socket, or four on a six-line breakout you place in Chips (DAT0..DAT3, CMD, CLK from a base pin). Its window lists every command, the response and the card's state, and notes a host's mistakes. |
| Boot (P2) | **VIRTUAL > Board > Boot from…**, and **Boot** in the Tools list. A program that resets the chip with HUBSET reboots the Virtual P2 as the real chip does: the boot ROM runs again and loads from the flash or SD card if one holds a program. |
| Flash | **Load flash** and **Flash…** in the Tools list: the commands as sent, timing notes, its memory; Load image / Save image / Save whole chip / Erase chip. Kept between runs and page reloads. |
| SD card | **SD card…**: its files as FAT32. Add files or a folder, save a file, load or save a disk image, format. Kept between runs. |
| PSRAM | **PSRAM…**: state, commands, timing and its memory. |
| HyperRAM / HyperFlash (P2) | **HyperRAM…**: the add-on board's two chips on one HyperBus - 16 MB of HyperRAM (IS66WVH16M8BLL) and 32 MB of HyperFlash (IS26KL256S) - on the 16 pins chosen in Chips…, or one or two chips of either kind on pins you set one by one (each chip its DQ0..7, CK, RWDS, CS#, RESET#; the same DQ pins share a bus). Each chip's registers and state, the transfers as sent (what, address, bytes, latency, CK rate), timing and protocol notes, either chip's memory; Erase chip / Load image / Save image for a flash, which is kept between runs and page reloads. Tried with rogloh's hyperdrv / hypermemory driver. |
| USB keyboard (P2) | **USB…** (the window "USB keyboard"): a low-speed HID keyboard on the pins chosen in Chips… (D- on the even pin, D+ on the next). A program's USB host finds it, sets it up and reads its keys. Click the box and type; the Num / Caps / Scroll lamps, what the host asked, Unplug / Plug in. |
| EEPROM (P1) | **Boot**, **Load EEPROM**, **EEPROM…** in the Tools list. EEPROM… opens a window (v269): the 24LC256 and its bus, its last transfers, its memory in rows of sixteen bytes (drag the corner for more), Erase, Load image… and Save image…. |

---

## 8. The breadboard and sub-circuits

| What | How |
|---|---|
| Open it | **Breadboard…** in the Tools list (both chips). |
| Where the circuit lives | A `{ breadboard }` block in your program, one part to a line, so it is saved with the program. The window edits it. |
| Start from an example | The window's **Examples** list. |
| From a drawn schematic | **From drawing…** reads the schematic drawn in the file's comments with the diagram characters (**Edit > Diagram…**): the parts, the wires, the names at the wires' ends (P8, GND, 3.3V, 12V), each part's label and value. It shows the circuit in words first - each part with the node on each end, what does not join - then writes the `{ breadboard }` block from it. A box with a name in it becomes a use of the block's sub-circuit of that name. |
| The schematic is the circuit | Give a schematic a name by opening its comment with it, `{ schematic led_driver`, and name it in the block: `{ breadboard from led_driver }`. That drawing is then read at every Run; the block keeps only what a drawing cannot say (sources with settings, part and sub definitions). A file can hold several schematics; the block names one. |
| Live schematic | While the virtual chip runs, that schematic is shown as the run has it: each wire in the colour of its level with its volts over it, LEDs lit, buttons and switches as they stand. Click a drawn button or switch to work it. Turn a drawn pot by clicking its right half (up) or left half (down), or by dragging; its position is written under it. A drawn LDR, or a phototransistor with no LED named beside it, takes its light the same way. Click a drawn toggle switch to throw it. A signal generator's box is a control too: drag a figure up or down (the frequency goes by octaves), click the right half of the waveform's name to step it on through the seven, the left half to step back; a changed figure shows bright over the typed one. A double-click opens its form, and what the form writes is taken by the run at once. Hold the mouse over a wire for its node and volts, over a part for its volts and current. **View > Live currents** writes each part's current beside it. Nothing in the text changes. **View > Live schematic** turns it off. |
| A sub-circuit drawn as a schematic | Draw the inside of a sub-circuit as its own named schematic, with a word at each wire end that is one of its nodes, and write one line in the block: `sub INVERTER in out from inverter_cell`. Use it as a box with its name. While running, its drawing shows the inside of the use whose box glows; click another box to look inside that one. Each use can have its own values: `sub LED_DRV in r=1k from led_cell`, a part in the sub's drawing labelled `r`, and `r=220` written inside a box that uses it. |
| A box named for a part | A box in a schematic with `gen`, `ldr`, `pot`, `asw`, `button`, `switch`, `led`, `d`, `npn`, `pnp`, `nmos` or `pmos` in it (or a part known by name) is that breadboard part. Its pins are named just inside the walls (gen: `out`; pot: `a w b`; led, d: `a k`; transistors: `c b e` or `d g s`; asw: `a b ctl`), and the other words in the box are its values, such as `square 1.65 1.65 2`. A box with `opamp`, `comp` or `vreg` in it is an op-amp (pins `in+ in- out`, supplies `VCC VEE` if drawn), a comparator (`oc` for open collector) or a regulator (`in out`), with a part number from the list above. |
| Controls | A push button, a switch, a pot… work with the mouse while the program runs. |
| Measure | Any circuit node can be a Scope channel or a Listen source, like a pin. |
| Sub-circuits | Write a repeated group once (`sub NAME nodes … end`) and use it like a part; it shows as a box that opens when clicked. Values can be handed to each use. A sub-circuit can also be an add-on file. |
| Analog sources | On a P1 pin as on a P2 pin: right-click the pin. |

---

## 9. Add-ons

Add-ons are parts and tools that are not built into the app: one text file each (`NAME.addon.txt`), readable and editable in its own window. The same file works on both chips unless it says otherwise.

| What | How |
|---|---|
| The Add-ons window | **Add-ons…** at the top of the Tools list, or **Edit > Add-ons…**. |
| Add one | **Add from a file**, choose a `NAME.addon.txt`. The release's **Add-ons** folder has the ones below, each with a demo program. |
| Automatic loading | A program that names an add-on you don't have yet gets it at Run when its file is among your added files or in your chosen folder (there, inside an `Add-ons.zip`, or in an `Add-ons` sub-folder). |
| Look first | **Open** shows its window before you use it. |
| Put it on the board | **Add to program** writes an `{ addon NAME }` block saying what its pins connect to. **Remove** takes an instance off. |
| At Run | Its window opens: a **setup** face before the run, a **live** face during it. Many show their internal state, so you (or an AI) can see that the part is in the state it should be. |
| Read or change its code | **View code** in its window (sections labelled: setup, runtime, simulator interface…). **Export…** saves it. |
| An editor add-on | Works on your files instead of the chip: **Open**, or its entry in a file tab's right-click menu, or **Edit > Add-ons…**. It asks before it changes a file (with an option not to ask again). |
| A memory add-on | Reads and writes the running program's variables - by name, or any location if it says so - on a Virtual chip or on the real P1 through its debugger while the program runs. The Add-ons window shows which reach each one has ("reads and writes the program's variables" / "reads and writes any memory"). The `memory` add-on is one: a watch list, a dump, click a value to change it. |
| An add-on that works the Bench | An add-on's window can use the app itself, through a fixed set of calls it states (`uses: [...]`, shown in the Add-ons window): run control of the Virtual chip, a load into the real board (RAM, flash, EEPROM), breakpoints and the call stack, values by name, the Terminal, Scope captures as samples, the breadboard's volts and knobs, files in the chosen folder, notes beside the editor's lines, the profiler's numbers, pass / fail results, messages to other add-ons. It can also watch a file of the folder and run a binary when it changes (a build hook for your own compiler). Test rigs, tuning panels, loggers. |
| The app's look | Every add-on's window is given the app's own buttons, fields, drop-downs, sliders, check boxes, font, dark scheme and scroll bar, so an add-on brings no look of its own. An add-on that is a form (memory, table_maker, hex_convert, the two compilers) follows the app's light or dark theme; one that shows a thing (LEDs, a motor's traces, a keypad) stays dark like an instrument's face. A window is as tall as what it shows. The recipe tells an AI how (`Bench.fit`, `Bench.look`). |
| By hand and by keyboard (v261) | One gesture means one thing everywhere: on a value - over the code, in the debugger's panel, in a chip window - a click flips hex / decimal, a double click opens it for change, a right click gives its menu (Change its value, Show in Memory, Copy its address); a Memory window's cells take the box at one press. A name in the debugger's panel goes to the Memory window - a variable's to the hub's bytes, a PASM cog's register's (a DAT label in the cog; PAR, OUTA, PTRA...) to that cog's registers - where the value - all of it, a byte, a word, a long or an array - is marked by a wave of brightness and written in the colour the symbol has in the code until the next press, and the view moves only as far as it must (v268). Every named variable there is written in its symbol's colour always - its bytes, tinted, and its name - the open file's DAT variables included, and a PASM cog's named registers likewise; a label of several longs is one row of the panel on all three chips, and the P1's Registers table is the same thirteen rows on the Virtual and the real chip. In the real P1's debugger a press on the number of a cog that is not paused pauses that cog alone and shows it (v268). The browser's own menu never comes up: the code and every box that is typed into have the app's Cut / Copy / Paste / Select all. Every shortcut works wherever the keyboard is; Ctrl+B is the breakpoint of the cursor's line, Ctrl+M the menus by keyboard; the menus, the tabs, the boxes, the debugger's panel, the app map and the Breadboard work by keyboard alone. A number may be typed $FF, 0xFF, 255, %1111_1111 or %%3333 anywhere, and one that cannot be read is not written and says why. What is pressed is 20 px or more and the whole of what is outlined. A window writes itself only when what it shows has changed, opens where it was left, and is never lost when the page is made smaller. A new file is the TOP file; Compile says which file it built. Getting Started opens docked beside the app on a first visit. |
| The Bench inside another program | An editor or IDE that shows the Bench's page in its own browser window works it through `window.PropellerBench`: gives it sources (`open`, `send`), is asked for files the compiler is missing (`missingFile` - your library paths), reads a tab back (`read`, `files`) and hears of changes made in the Bench (`on('change')`). HOST-API.md has it on one page. |
| A big add-on | An add-on may name files that go with it (`parts: ['x.js', 'x.wasm']`): drop them on the page once and the page keeps them for it. Its window can run WebAssembly, keep its own settings between visits, and get an answer from its model (`Bench.act`). Its model can read and write the Virtual chip's memory. |
| Write a new one | Ask your AI (section 13): "make an add-on for this part" plus the part number or data sheet. |

**In the release's Add-ons folder:** `memory` (watch and change the running program's memory), `leds` (LED strings), `motor` (brushless motor and driver), `encoder` (rotary encoder), `keypad4x4`, `74HC595`, `HALFBRIDGE`, `NCV7724B` (eight-channel driver), `table_maker` (a lookup table from a formula: as an object, into DAT, or to the clipboard), `hex_convert` (`0xFF` ↔ `$FF`), and the two compilers in section 10.

---

## 10. Spin to PASM compilers

Two editor add-ons that compile a whole Spin program into PASM that runs with no interpreter.

| What | How |
|---|---|
| P1 | `Compile_Spin_to_PASM`: shows only in a `.spin` tab's menu. |
| P2 | `Compile_Spin2_to_PASM`: shows only in a `.spin2` tab's menu. |
| Use | Add the add-on once (section 9). Right-click the program's tab and choose it; the compiled program opens as `NAME_PASM.spin` / `.spin2`, the new top file, ready to **Run** (no save window). Its window shows what it did with each method. |
| How much faster | Loops, calls and array work: about 37x to 77x on the P1 and 9x to 29x on the P2; maths-heavy code 2x to 6x; whole programs measured from about 4x to 42x. |
| P1 hub mode | Code larger than a cog runs from hub RAM through a small LMM kernel, with hot loops loaded into the cog: almost as fast as all-in-cog. |

---

## 11. A real board

Needs Chrome or Edge and a USB serial port (Prop Plug, P2 Edge, etc.).

| What | How |
|---|---|
| Connect | The port button in the blue **REAL** group; choose the port (the browser asks once). |
| Load RAM | **Load RAM** or **F10**: compile, download, run until reset. **Stop**, at the end of the REAL group (ready whenever a serial port is chosen), resets the board, loads a tiny idle program into its RAM (a P1: the slow clock RCSLOW, every cog stopped; a P2: its clock stopped altogether; no pin driven - so what is stored in the EEPROM or flash does not start again and nothing moves; the stored program is not touched and runs at the next reset or power-up) and frees the port. |
| Load Flash / EEPROM | **REAL > Board > Load Flash** or **F11** (P2 flash; P1 EEPROM). |
| Board memory | **REAL > Board > Board memory…**: read the P2's flash or the P1's EEPROM into a file, write a file into it, compare it with a file, copy it to and from the virtual chip. |
| A binary instead of the program | **REAL > Board > Load binary file…**: Load RAM, Load Flash and the virtual chip use that image until its ✕ or Compile is clicked. |
| Output | What the board sends shows in the Terminal below the editor. After a load the port stays open on both chips, so it shows at once; **Disconnect** in the port button's menu (the REAL group) frees the port. On the P2 with **DEBUG** ticked, DEBUG messages and displays appear too. P1 text follows the Parallax Serial Terminal's codes (clear, home, position, tab). |
| Debugging a real P2 | Tick **DEBUG** and use the P2's own debugger: breakpoints with `debug()`, single-stepping with argument-less `debug`. |
| Debugging a real P1 | **Debug** in the REAL group loads the program with the app's own small debugger (one cog): breakpoints, stepping, variables, pins, and PASM cogs too. Shift+click stops at the first statement. |
| Wrong baud | When what the board sends comes out garbled (or with framing errors), the message line says the rates probably differ and offers the rate your program's source uses (**Use … baud**). |
| While it loads | While a board is being loaded or programmed, green lines move around the message line (ripples on a light theme): the real board is being written to. Not for the Terminal's own traffic. |
| Put the real side away | Click the word **REAL**. |

---

## 12. The Propeller 1

| What | How |
|---|---|
| Switch to it | **File > New .spin (P1)**, or open a `.spin` file. The badge under the app's name reads **P1** and the tools are the P1's. |
| What it has | Terminal, Scope, Listen, Decode, breadboard, add-ons, profiler, Values, memory editing, stepping through Spin and PASM the same way as the P2. |
| Breadboard on the P1 | The same parts, drawings and live schematic as the P2. The Scope traces a breadboard pin's voltage as it is, and an LED's label shows its current as it is (its glow follows a 30 ms average). |
| Real P1 | Load RAM, Load EEPROM, the on-chip debugger (section 11). |
| Knowledge Base | F1 on an instruction looks it up in the P1's pages when the file it stands in is a `.spin`. |

---

## 13. Working with an AI

Your own AI program (Claude Desktop, Claude Code, Cursor, VS Code's agent, or any MCP program) can write, run and debug in the Bench with you. Full instructions are in `AI-HELPER.md`.

| What | How |
|---|---|
| Install the helper (once) | Claude Desktop: your name > **Settings** > **Desktop app** > **Extensions: Manage** > **Advanced settings** > **Install Extension…** > `Propeller_Bench.mcpb`; then restart Claude. Claude warns that the extension gets access to everything on your computer: that is its standard notice for any extension installed from a file, not a finding about this one. Set its working folder to your programs. Other MCP programs: `node bench-mcp.js --dir YOUR_FOLDER`. |
| Let it into the page | Click **AI Access** (the brain on the top bar) and tick **This page**. Grey: off; dull rose: waiting; pink: connected; pulsing white-hot: working. |
| Its changes | Go into your editor at once, marked amber, with **Keep** and **Undo** above the code. |
| The real board | Only when you also tick **AI Access > The real board**. On a real P2 it works through DEBUG: it reads what the program prints, answers `PC_KEY` requests, and can set numbered stops it switches on and off while running, to read and change memory there. Your DEBUG windows keep working. |
| It sees the page | In words at any time: which windows are open, where, which is in front, what is covered, and what is wrong to the eye. The real picture only when you tick **AI Access > The AI may see this tab**. |
| It works the page | It can press what you can - buttons, menus, ticks, tabs, fields, a push button of the circuit held down - and move, size, dock, close or tidy the windows. Not its to press: your own leaves in AI Access, **Reset**, and the Comment's **Send**; the REAL side only while you let it use the board. A file picker and the list of serial ports open only for your own press. |
| With no page open | It can still compile, run on the simulator, check results ("P16 toggles at 1 kHz"), read pins, serial, DEBUG, registers and memory, decode UART/SPI/I2C, profile, use the breadboard and add-ons, and search both Knowledge Bases. |
| Several chips (AI only so far) | It can test systems of several P1s and P2s wired together, with a `NAME.system.txt` organizer file. |
| Command line | `node bench-mcp.js compile FILE`, `run FILE --clocks N --expect …`, `kb QUERY`, `tools`, `send FILE --run`. |
| Other doors | `window.PropellerBench` in the page (for an AI driving a browser) and WebMCP (Chrome experiment). |
| What to ask | "make P0 blink at 2 Hz and show me on the Scope", "why does this hang?", "why is this loop slow?", "make an add-on for the NCV7724B". |
| Turn it off | Untick **This page**. Everything runs on your computer; the helper listens on 127.0.0.1 only. |

---

## 14. The Knowledge Base

| What | How |
|---|---|
| Open it | The gold book on the top bar, or **Ctrl+Shift+K**. Type a word. |
| From the code | Put the cursor on a word and press **F1**. |
| What is in it | Every instruction, Spin/Spin2 command, register and smart pin mode of both chips, plus the app's own guides, and a guide to building a bytecode engine on XBYTE, with thirteen programs that run in the simulator. A connected AI reads the same pages. |

---

## 15. Look and feel

| What | How |
|---|---|
| Text size, theme | **View** menu. |
| Editor colours and font | **View > Styles**. |
| Interlopers | **View > Styles**, last row: snakes, looters and hippos that wander over the code after a pause (None by default). |
| Docking and detaching | Every window: dock button or detach button in its title bar (section 4). |
| Parallax | The logo at the top left opens parallax.com's Propeller page. |

---

## 16. Comment: telling the maker

The face in the blue speech bubble on the top bar sends a short message to the maker of Propeller Bench, with the app's version and, if you tick it, your program. Leave a name or an e-mail address for an answer.

### Share run: a run anyone can replay

When something goes wrong on the virtual chip (P2 or P1), **Share run** saves the run as one `.benchrun` file that replays exactly what you saw.

| What | How |
|---|---|
| Save | **Share run**, at the right end of the line above the virtual chip's bar (running or paused). Also offered as *Something wrong? Share this run* in the message line when the Bench notices trouble, and in the Comment box. |
| What goes in | A panel lists it before saving: the program's files, the run's settings (crystal, boot mode, PSRAM, flash, SD card, breadboard and add-ons), the flash's and the card's used parts or the P1's EEPROM, and every input at its clock (Terminal keys, buttons, pots, pins, Values writes, add-on controls). A tick leaves out what you typed. |
| Post it | Saving also puts a forum post on the clipboard: paste it, add a sentence, attach the file. (The Comment form can't take files.) |
| Replay | Drop the file on the Bench, or **File > Open**. It replays at full speed and pauses where it was saved; **REPLAY** shows in the message line with the details on hover. Its settings are for that run only; **Keep its settings** makes them yours, **✕** puts the notice away. From there Step, Scope and Values work as usual. |
| For an AI | `test_program` with `run_file` replays one in private (`"@open"`: the run you opened), for inspect_run, decode and continue_run. |

---

## 17. Keyboard shortcuts

| Key | Does |
|---|---|
| F8 | Compile |
| F9 | Run on the virtual chip |
| F5 | Pause / continue |
| F7 | Step into |
| F6 | Step over |
| Ctrl+F7 | Solve: the line's next operation |
| Ctrl+Shift+F7 | Step & Solve: the same, and into the methods the line calls |
| Shift+F7 | Step out |
| Shift+F6 | One clock |
| F10 | Load RAM on the real board |
| F11 | Load Flash / EEPROM on the real board |
| F1 | Knowledge Base page for the word under the cursor; Getting Started elsewhere |
| Shift+F1 | Getting Started |
| Ctrl+Shift+K | Knowledge Base |
| Ctrl+S | Save |
| Ctrl+F, F3 | Find, find next |
| Ctrl+B | Set or take off the breakpoint of the cursor's line |
| Ctrl+M | The keyboard to the File menu (the arrows along the menus); Esc back to the code |

---

## 18. Blocks you can write in a program

These live in block comments, so they are saved with the program and ignored by other tools.

| Block | What it does |
|---|---|
| `{ breadboard … }` | The circuit on the pins, one part to a line; `sub NAME nodes … end` for a sub-circuit. |
| `{ scope … }` | The Scope's channels and setup, its size and whether it floats; opens the Scope at the first Run. |
| `{ addon NAME … }` | An add-on on the board and what its pins or nodes connect to (`OUT1..OUT8=m1..m8` style). |
