# Propeller Bench for any AI

Propeller Bench can be used by an AI program that is not in the page: Claude Desktop, Claude Code, Cursor, VS Code's
agent, or any other program that speaks MCP (the Model Context Protocol), and by anything that can run a command.
There is one tool catalog and several doors to it. (Until v237 the Bench also had an Assistant pane of its own, on a
separate API key. Since v238 it has none: the AI is your own AI program, on your own plan.)

| Door | For | What it needs |
|---|---|---|
| **The helper** (`Propeller_Bench.mcpb` or `bench-mcp.js`) | AI programs on your computer that speak MCP | Claude Desktop: nothing more. Others: Node 20 or later |
| **AI Access** (a button on the Bench's top bar) | letting that AI work on what you see in the page | the helper, and the Bench page open |
| **The command line** (`node bench-mcp.js help`) | an AI with a shell and no MCP; scripts | Node 20 or later |
| **window.PropellerBench** (in the page) | an AI that drives a browser | the Bench page |
| **WebMCP** (in the page) | an agent inside Chrome | Chrome with the experiment switched on |

## What the helper does

With no page open, the AI can:

- compile a `.spin2` file (Propeller 2, PNut-TS) or a `.spin` file (Propeller 1, OpenSpin), with the files it names
  as objects taken from the same folder;
- run it on the clock-exact simulator for a number of clocks, and have things checked ("P16 toggles at 1 kHz", "it
  prints Ready");
- read the run: pins with clock times, serial and DEBUG output, registers, hub memory, variables by name; decode
  UART, SPI and I2C;
- say where the time goes: a profile of the run by source line (clocks, time, hits), on either chip;
- put a circuit on the pins (the breadboard) and use add-ons - parts and devices such as LED strings, a motor or a
  driver chip - and write a new add-on on request, from a part's data sheet (an add-on a program names is loaded by
  itself at Run when its NAME.addon.txt is in your folder, in Add-ons.zip there or in its Add-ons folder);
- write and run add-ons that work with the editor instead of the chip (a lookup-table maker, a code generator): it
  reads the files and answers what the add-on would make or change;
- search and read the P2 and P1 Knowledge Bases, this app's guides and the silicon findings.

With the Bench page open and **AI Access > This page** ticked, the same AI also works on what you see: the program in
your editor, the visible Virtual P2 / P1 and its windows (Scope, Terminal, breadboard), and - only when you also tick
**AI Access > The real board** - a real P1 or P2 on the serial port (a P2 through its DEBUG output: it reads what the program prints, and can put
numbered stops in the program that it switches on and off while the program runs, to look at and change memory there;
your DEBUG windows keep working). It can also do in your editor what an add-on that works with the editor
asks for - a made file in a new tab, a change to a file as one edit you can undo. What the AI changes in a file goes into your editor at
once, its lines marked amber, and a bar above the code gives you **Keep** and **Undo**. What it draws opens as a
window of its own.

Everything runs on your computer. The helper listens on 127.0.0.1 only, takes a connection only from a page that is a
file or served from this computer (never from a web site), and the page connects only while its tick is on.

## Installing

**Claude Desktop** (its menus as of December 2026; Anthropic has moved them before):

1. In Claude, click your name (bottom left), then **Settings**.
2. **Desktop app** - the last item in the list on the left.
3. Beside **Extensions**, click **Manage**.
4. **Advanced settings**, then **Install Extension…**
5. Choose `Propeller_Bench.mcpb` and click **Install**. Claude warns first that the extension will have access to
   everything on your computer: it says that of every extension installed from a file, not because it found anything
   in this one. The helper compiles and simulates, works in the folder you give it, and listens only on 127.0.0.1 for
   a Bench page on your own computer. If the file came from the Propeller Bench release, install it.
6. Close Claude and open it again. If your AI still has the old tools (after an update of the helper), close and
   open it once more: the helper that was running is not replaced until Claude has really restarted.

On Windows a double-click on the .mcpb does NOT install it (the file type is not known to Windows), dropping it on a
chat only attaches it to the chat, and no script can hand it to the Microsoft Store version of Claude (tried, 7 Dec
2026: "Access is denied") - the steps above are the way. In Claude's older layout the path was Settings > Extensions >
Advanced settings.
It asks for a working folder: where your Propeller programs are - SET IT, or
file names without a full path are looked for where the app happened to start. Claude Desktop runs the helper with its own Node.

**Claude Code.** `claude mcp add propeller-bench -- node C:\path\to\bench-mcp.js --dir C:\path\to\your\programs`

**Any other MCP program.** Have it start this command, on stdio: `node /path/to/bench-mcp.js --dir /path/to/your/programs`.
Most take it as JSON of this shape:

```json
{ "mcpServers": { "propeller-bench": { "command": "node", "args": ["C:\\path\\to\\bench-mcp.js", "--dir", "C:\\path\\to\\your\\programs"] } } }
```

`bench-mcp.js` is one file with everything in it (the compilers, the simulators, both Knowledge Bases).

## AI Access

1. Start the AI program (it starts the helper).
2. Open `Propeller_Bench.html` in a browser on the same computer, click **AI Access** on the top bar and tick
   **This page**. The button says *AI: waiting…* until it finds a helper, then *AI connected*, and is amber all the
   while, so you always see that an AI may be working in the page.
3. Ask the AI, in any chat, to work on your program: "make P56 blink at 2 Hz", "why is this loop slow", "plot the DAC
   on P8". Its changes appear in your editor, marked, with Keep and Undo.
4. Untick it to disconnect. The setting is remembered.

Several AI programs can run at once: each starts its own helper, each helper takes one of five ports (47810 to 47814),
and the page connects to all it finds. *AI: waiting…* means no helper is running yet: ask your AI something. With two Bench pages open and ticked, the AI
works in the one that connected last - untick This page in the one you do not mean.

The copy of the Bench inside claude.ai cannot connect (that page is sandboxed); use the local file.

## The command line

```
node bench-mcp.js compile FILE [--debug]
node bench-mcp.js run FILE [--clocks N] [--expect '[{"pin":8,"freq":500}]'] [--pins 8,9]
node bench-mcp.js do '[{"tool":"test_program","args":{"file":"x.spin2"}},{"tool":"inspect_run","args":{"what":"pins","pins":[8]}}]'
node bench-mcp.js kb QUERY [--chip p1|p2]        node bench-mcp.js kb read PATH
node bench-mcp.js guide [start|language|tools]   node bench-mcp.js tools
```

Results are JSON on stdout. The exit code is 1 when a compile fails or an expectation is not met.

## From another editor

If you write your programs in another editor (Spin Tools IDE, Propeller Tool, VS Code ...) you can keep doing so and
use Propeller Bench to run and debug them. One command puts the file you are working on into the Bench page that is
open in your browser, compiles it there and starts it on the virtual chip:

```
node bench-mcp.js send FILE --run [--debug] [--lib FOLDER] [--link] [--text] [--from "My editor"]
```

- The file is read from the disk as your editor saved it, with every OBJ and FILE file it uses from its folder. A
  .spin2 file is a Propeller 2 program, a .spin file a Propeller 1 program.
- The Bench page must be open in a browser on the same computer with AI Access (the brain on its top bar) > This page
  ticked. You tick it once; the page remembers.
- A send is immediate while something is already linked to the page: an AI program's helper, or `node bench-mcp.js link`
  left running in a terminal. Otherwise it takes about 4 seconds, the time the page takes to find the sender.
- Leave out --run to compile only. --debug compiles a P2 program with DEBUG. A tab with edits made in the Bench and
  not saved is not written over unless you add --replace.
- The answer is JSON on stdout: the compiler's messages with file and line, and whether the program started. The exit
  code is 1 when it did not compile or no page answered.

### Both ways (v257, helper 19)

```
node bench-mcp.js link --lib C:/Propeller/Library     leave this running: everything below is then immediate
node bench-mcp.js send FILE --run --link --lib FOLDER  or let the first send leave one running behind it
node bench-mcp.js read [NAME] [--out FILE]             the tab's text as it is now in the Bench (no NAME: the tab in front)
node bench-mcp.js files                                the Bench's tabs: name, top, shown, unsaved
node bench-mcp.js watch [--to FOLDER]                  each change made in the Bench, as it is made, until stopped
node bench-mcp.js unlink                               stop the link
```

- **Library folders.** `--lib FOLDER`, given once for each folder (or the BENCH_LIB variable, folders separated as in
  PATH), is where OBJ and FILE files are looked for when they are not in the program's own folder - at a send, and
  afterwards: while a link is running, the Bench page ASKS IT for any file a compile there is missing (an OBJ the
  person added in the Bench), and it answers from the folder of the last program sent and the library folders.
- **The source back.** `read` prints the text itself (`--json` for `{ name, text, top, shown, unsaved }`; `--out FILE`
  writes it). `watch` prints one line of JSON for each change, a quarter second after the last key:
  `{"event":"change","file":"main.spin2","top":true,"unsaved":true,"text":"..."}`, and `{"event":"show","file":...}`
  when another tab comes to the front. With `--to FOLDER` each changed text is written there under its name and the
  line has `written` in place of `text`. A text you sent yourself is not told back to you.
- **Plain output.** `--text` on compile, run, send and files gives lines a person (or an editor's error parser) can
  read - `main.spin2:12: error: Expected ...`, `compiled: 6300 bytes (P2)`, `did not compile` - in place of JSON.
- **A build command for the Bench** (helper 20). `node bench-mcp.js link --dir FOLDER --build "COMMAND"` gives the
  Bench one command it may ask to be run on this computer: your compiler's command line or a .bat file (Catalina,
  FlexProp, make ...). An add-on's window that states `uses: ['build']` calls `Bench.build()` and gets the exit code
  and the output; it can then load the new .bin and restart the chip - one Rebuild button. The command is run by the
  system's shell in FOLDER. The page and the add-on cannot give a command of their own or add to yours.
  `--build-timeout SECONDS` (600) stops a build that hangs.
- **The wait.** With nothing linked, the first command takes up to 4 seconds: the page looks for a helper every 4
  seconds. A link left running takes that away. An editor that shows the Bench's page in a browser window of its own
  needs none of this: HOST-API.md (window.PropellerBench) does it all in the page, with no helper.

Set it up as an external tool or a run configuration of your editor: the program is node, the arguments are the path
of bench-mcp.js, send, your editor's placeholder for the current file, and --run. Node.js 18 or newer is needed.

## For whoever builds it

- `src/bench-core.js` - the tool catalog and every tool that needs no window (class `BenchCore`). The page's
  `AssistantPanel` (src/assistant.js - no pane any more: the page's side of the tools) extends it; the helper uses the same file. There is one copy of the tools.
- `tools/bench-headless.js` - the Bench without a page: the page's own files in a Node sandbox, a folder in place of
  the editor, the simulators on threads.
- `tools/bench-mcp.js` - the MCP server (both the 2025 protocol with its handshake and 2026-07-28 without) and the
  command line.
- `src/ailink.js` - the page's AI Access, and the WebMCP registration.
- `node tools/build-helper.js` - makes `dist/bench-mcp.js` and `dist/Propeller_Bench.mcpb`
  (needs `npm i --no-save esbuild ws @modelcontextprotocol/server @anthropic-ai/mcpb`).
- `node tests/helper-checks.js` - its checks: the helper in both protocol eras, the command line, AI Access in a
  browser (a change through the helper: marked in the editor, undone), WebMCP in Chrome with the flag. `BENCH_HELPER=dist/bench-mcp.js` runs them against the built file.

## Seeing the page (v267-pre5)

`look` tells an AI what the person sees. With no arguments it returns the page's map - every open window with its
name, place and size, which is in front, how much of one another covers, where the keyboard is - and its faults: a
field or menu that is open but under a window, a title bar out of reach, a sideways scroll, a control cut off, words
cut short, a small press target. These are worked out from the browser's own answers and cost little.
`look { text: "Memory" }` gives one window's words.

`look { picture: true }` (optionally `window: "Memory"`) returns the real pixels as an image. It works only after the
person ticks **The AI may see this tab** in AI Access; the browser then asks them which tab to show, once a visit.
Unticking it, or the browser's own Stop sharing, ends it. A picture costs an AI far more than the map: ask for one
window, and only when the look itself is the question.

`live_p2 { action: "write_watch", name: "total" }` sets the write-watch from the AI's side (stop, or `stop: false` to
log; `cogs`, `value`, `mask`, `every`); `live_p2 { action: "writes" }` returns what was caught: the cog, file and line,
the value written and what it was. Both Virtual chips.

## Working the page (v267)

`press` lets an AI do on the page what a person does with the mouse and the keyboard. It finds a control by the words
it shows - `press { name: "Run" }` - and works it with a mouse's events at its place, so the app answers as it does
to a hand. A menu is two presses: `press { name: "View" }`, then `press { name: "Minimap", in: "menu" }`.
`press { list: true, in: "Scope" }` names what can be pressed there, each with its kind and state.

- `how: "double"`, `"right"` (the app's own menu for that thing), `"hover"` (the control's hint, in words), `"hold"`
  with `ms` (down, that long, up) or without (held until `press { release: true }`).
- `part: "BTN1"` is a part of the circuit: the push button in the Breadboard window, or in the live drawing of the
  file shown. `press { part: "BTN1", how: "hold", ms: 500 }` presses it for half a second.
- `at: { x, y }` is a place of the page (`look` gives places); `to` / `by` drag from there; `wheel` turns the wheel.
- `type` fills a field (`enter: true` ends it), `choose` sets a list, `key` sends a key (`"Escape"`, `"F5"`, `"Ctrl+B"`).

It is refused as a hand is: a dimmed control answers with why, a control under a window says what covers it. Three
things an AI may not press: the person's own leaves (AI Access and its ticks, the board's Allow), the app's Reset,
and the Comment's Send. The REAL group and the board's Terminal are pressed only while **The real board** is ticked.
What the browser gives only to a person's own press - a file picker, the list of serial ports, the tab's picture - does
not open; the answer says so (`needs_person`) and the AI asks.

`arrange` places the windows: `arrange { window: "Scope", x: 700, y: 90 }` moves one by its title bar (its place is
kept, as when you drag it); `w`, `h` size a window that has a size of its own; `front: true`; `dock: true / false`;
`close: true`. `arrange { tidy: true }` puts every floating window on the page side by side, none over another while
there is room. With no arguments it lists the windows and the room the page has.

On a real P1, `real_board { action: "memory", space: "cog", cog: 1 }` now also reads a WATCHED cog while it runs: the
cog reads each register for the debugger as it passes its watch, so nothing stops. `null` marks a register that is not
read while it runs (PAR, CNT, INA, INB, a counting PHSA / PHSB). `value` writes one the same way.

On a real P1, `real_board { action: "pause", cog: 1 }` pauses THAT COG ALONE (v268): a Spin cog stops at its next
statement, a PASM cog at its watch, and the other cogs are left as they are - running, or stopped where they stand.
`pause` without a cog pauses them all, as before. A cog that cannot stop (not started, PASM with no watch) is said so.

## Any character, whatever your AI program drops

Some AI programs drop the Parallax font's diagram characters (the part symbols of a schematic, U+F000 and up) on the way into a tool call, and do not show them in a result. Two ways round it, from helper 88:

- `codes: true` in any call: a character may be written by its code as `\u{F017}` in any text sent, and the result writes those characters the same way. Nothing is changed without it.
- `bench_open { path }`: a file on the computer goes into the editor, read by the helper; nothing of it passes through the AI.
