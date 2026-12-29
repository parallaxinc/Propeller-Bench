# Propeller Bench

A complete development environment for the Parallax Propeller 1 and Propeller 2 in a single HTML file.
Open it in a browser and you have an editor, both compilers, a simulator of each chip, a debugger,
a loader for real boards and a searchable knowledge base. Nothing is installed, and it runs offline.

## Try it

It runs straight from the web: **https://developer.parallax.com/Propeller-Bench/**

## Get it

Download `Propeller_Bench.html` from the [Releases](../../releases) page and open it in Chrome or Edge.
That one file is the whole app.

- **Real boards** need a browser with Web Serial: Chrome, Edge or another Chromium browser on a desktop.
- **The simulators and compilers** work in any current browser.
- **Saving** back to the file you opened works in Chrome and Edge; other browsers download a copy.

## What is in it

| | |
|---|---|
| **Editor** | Spin, Spin2, PASM and PASM2 with the Parallax font, schematic characters, an app map of objects and methods, and multi-file projects |
| **Compilers** | PNut-TS for the Propeller 2 and OpenSpin for the Propeller 1, both built in |
| **Virtual P2 and Virtual P1** | Clock-level simulators: run, pause, single-step, breakpoints, pins and traces, a terminal, DEBUG displays, a scope and logic analyser, memory and chip-state windows |
| **Simulated hardware** | A breadboard with parts, analog circuits, HDMI / VGA / composite monitors, flash, SD card, PSRAM, HyperRAM, USB keyboard |
| **Real boards** | Load a P1 or P2 to RAM or to EEPROM / flash, a serial terminal, and a source-level debugger on a real Propeller 1 |
| **Knowledge base** | The P2 and P1 references and guides, searchable in the app |
| **Add-ons** | Small programs that add windows and tools, written against the app's own API |
| **AI helper** | Lets an AI program on your computer compile, simulate, inspect and (with your leave) drive the page and a real board |

## Using an AI with it

The helper is an MCP server. `Propeller_Bench.mcpb` installs into Claude Desktop; `bench-mcp.js` runs
under Node 20 or later for any other program that speaks MCP, and also works from the command line.
See [docs/AI-HELPER.md](docs/AI-HELPER.md).

## Build it from source

You need Node.js 20 or later.

```
npm install
npm run build:web      # dist/p2-bench.html (readable) and dist/p2-bench.min.html (packed)
npm i --no-save @anthropic-ai/mcpb   # once: the packer for the helper's .mcpb
npm run build:helper   # dist/Propeller_Bench.mcpb and dist/bench-mcp.js
```

`dist/p2-bench.min.html` is what the releases ship as `Propeller_Bench.html`.

## Tests

```
npx playwright install chromium
npm run test:fast      # the whole suite, in parts side by side (about an hour)
node tests/fast.js --only "smoke,editor"
```

The suite drives the built page in a headless browser: about 210 units holding some 3,200 checks.
`tests/p1rtl` compares the Virtual P1 with Parallax's Propeller 1 Verilog under Verilator.

## Where things are

| | |
|---|---|
| `index.html`, `src/` | The app |
| `vendor/` | The bundled compilers and knowledge bases |
| `tools/` | The build scripts, the helper, the generators |
| `tests/` | The checks |
| `docs/` | The AI helper, the add-on recipe and design, the app's style guide, design notes |
| `DEVELOPMENT.md` | How to build, check and release, and the rules the app is held to |
| `demos/`, `samples/`, `bench/` | Example and benchmark programs |

## Licence

MIT, copyright Parallax, Inc. See [LICENSE](LICENSE). Parts from other projects keep their own terms:
see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
