# Third-party notices

Propeller Bench is under the MIT licence (see LICENSE). It includes or is built from the following,
each under its own terms.

| Part | Where | Licence |
|---|---|---|
| PNut-TS, the Spin2 compiler (Iron Sheep Productions, LLC and Parallax Inc.) | `vendor/pnut-ts.browser.js`, `vendor/pnut-worker.js` | MIT: `vendor/PNut-TS-LICENSE.txt` |
| OpenSpin, the Spin compiler (Parallax Inc. and contributors) | `vendor/openspin.browser.js` | MIT: `vendor/OpenSpin-LICENSE.txt` |
| Keyword lists from the P2 VS Code language-server extension | `src/keywords.js` | MIT |
| JetBrains Mono, the code font (with the Parallax font's diagram characters added) | `fonts/JetBrainsMono-*.woff2` | SIL Open Font License: `fonts/OFL.txt` |
| Inter, the interface font (The Inter Project Authors) | `fonts/Inter-Bench.woff2`, a subset made by `tools/subset-ui-font.sh` | SIL Open Font License: `fonts/OFL-Inter.txt` |
| DejaVu Sans, for the interface's symbols Inter has not | `fonts/BenchSym-DejaVu.woff2`, a subset renamed "Bench Symbols" | Bitstream Vera licence, DejaVu's changes public domain: `fonts/LICENSE-DejaVu.txt` |
| Noto Sans Math, Noto Sans Symbols, Noto Sans Symbols 2, for five more symbols | `fonts/BenchSym-Noto*.woff2`, subsets | SIL Open Font License: `fonts/OFL-Noto.txt` |
| Propeller 1 Design, the P8X32A's Verilog (Parallax Inc.) | `tests/p1rtl/rtl/`, used by the tests only | GPL v3: `tests/p1rtl/rtl/gpl.txt` |
| HyperRAM / HyperFlash driver (Roger Loh) | `tests/hyper/rogloh/`, used by the tests only | MIT, in the files |
| Propeller library objects used as test inputs | `tools/spasm/t/` | MIT, in the files |

## Parts made from the Propeller 1 Design

The Virtual P1 was written from Parallax's Propeller 1 Design, and the app carries the Propeller 1's ROM:

- `src/p1sim.js`, the Propeller 1 simulator
- `src/p1rom.js`, the ROM image (the font, the tables, the booter and the Spin interpreter)
- `src/p1dbg-image.js`, the debugger's interpreter, made from the ROM's

Parallax published the Propeller 1 Design under GPL v3. Parallax, Inc., its copyright holder, releases
these three files under the MIT licence in this project. The design's Verilog itself, in
`tests/p1rtl/rtl/`, is included unchanged under GPL v3 and is used by the tests only.

## The knowledge bases

`vendor/p2kb.b64` and `vendor/p1kb.b64` are packed from the P2 Knowledge Base
(github.com/ironsheep/P2-Knowledge-Base) by `tools/gen-kb.js`.
