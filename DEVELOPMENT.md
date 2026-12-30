# Developing Propeller Bench

What you need to know to change the app, check your change and make a release. The reasons behind
individual decisions are in the comments beside the code; the look and behaviour of the interface are
governed by [docs/STYLE-GUIDE.md](docs/STYLE-GUIDE.md).

## The shape of it

The app is one page. `index.html` is the frame and `src/` holds everything in it; `tools/build-web.js`
puts them, the fonts and `vendor/` together into a single self-contained HTML file. There is no server
and no framework.

| | |
|---|---|
| `src/editor.js`, `src/app.js`, `src/style.css` | The editor, the page's wiring, the look |
| `src/compile.js`, `vendor/` | Compiling: PNut-TS (Propeller 2) and OpenSpin (Propeller 1) |
| `src/p2sim.js`, `src/vp2.js` | The Virtual P2 and its view |
| `src/p1sim.js`, `src/p1sim-worker.js` | The Virtual P1 |
| `src/p1debug.js`, `src/p1debug-ui.js`, `tools/p1dbg-kernel.spin` | The debugger for a real Propeller 1 |
| `src/syswin.js`, `src/p1win.js` | The chip-state windows (Memory, Hub, Counters and the rest) |
| `src/download.js` | Loading real boards over Web Serial |
| `src/kb-extra.js`, `src/kbwin.js`, `docs/kb-pages/` | The in-app guides and the Knowledge Base window |
| `src/assistant.js`, `src/bench-core.js`, `tools/bench-mcp.js` | The AI helper and what it tells an AI |
| `src/addons*.js`, `docs/ADDON-RECIPE.md` | Add-ons |

## Build

Node.js 20 or later.

```
npm install
npm run build:web      # dist/p2-bench.html (readable) and dist/p2-bench.min.html (packed)
npm i --no-save @anthropic-ai/mcpb   # once: the packer for the helper's .mcpb
npm run build:helper   # dist/Propeller_Bench.mcpb and dist/bench-mcp.js
```

Never build while a test run is going in this tree: the tests read `dist/`. `sh tools/suite.sh` runs them
from a copy of the tree instead, so you can go on working and building while they run.

## Check

```
npx playwright install chromium
sh tools/suite.sh                          # everything, from a copy of the tree: about an hour
node tests/fast.js                         # the same, in this tree
node tests/fast.js --only "smoke,editor"   # the units named
node tests/fast.js --only zzz              # prints the list of units
```

- On GitHub the whole suite runs at every push and pull request, in six shares side by side
  (`.github/workflows/checks.yml`; `node tests/fast.js --shard 2/6` runs one share anywhere).
- Each unit is `tests/<name>-checks.js`, registered in `tests/run.js`. A change comes with a check that
  would have caught the fault it mends.
- A unit that fails beside others is run again alone. One that passes alone was load or chance; say so
  rather than calling the run green.
- `tests/timings.json` is rewritten by every run; do not commit it with a change.
- The real-debugger units run the real P1's debugger against a simulated board (`tests/lib/p1chip.js`),
  so they need no hardware.

## Rules the app is held to

1. **The three debugging views alike.** The app debugs a program in three places: the Virtual P2, the
   Virtual P1 and a real Propeller 1. A feature or a fix given to one is given to all of them, wherever
   the same thing occurs. (A real Propeller 2 is loaded and its DEBUG output shown; it has no
   source-level debugger here.)
2. **A real board is sent nothing its program did not ask for.** No recovery bytes, no workarounds on the
   wire. What the app asks of a chip by itself takes no turn from anything else on the link.
3. **Nothing flickers and nothing jumps.** A window that redraws changes its interior only and keeps its
   size. Check it in every frame, not at the end.
4. **Nothing to remember.** An edit can be left by clicking elsewhere; a click target spans the outline
   around it; one press toggles hex and decimal, a double press edits.
5. **Things that come in multiples are checked in multiples**: several cogs, several windows at once.
6. **Short text beside a value; the hover says the rest.**
7. **A look change is shown as a picture first.**

## Release

A release makes itself on GitHub once the whole suite has passed on a commit that says it is one.

1. Set the version in `index.html` (near the top) to `vNNN`, add the release's entry at the head of
   `BENCH_NEWS` in `src/assistant.js`, and raise `HELPER_VERSION` in `tools/bench-mcp.js` if the helper changed.
2. Write the release page's words as `docs/release-notes/vNNN.md` (the earlier ones show the shape).
3. Commit with the first line exactly `Propeller Bench vNNN` and push to `main`.

The `checks` workflow then runs the suite in six shares. When all have passed, its `release` job asks
`tools/release-what.js` whether the commit is a release: the version is `vNNN` and not a test build's
`vNNN-preK`, the commit's first line names the same version, the tag is not there yet, and the notes file is.
If so it makes the tag and the release page - the notes file as its words, and `Propeller_Bench.html`
(`dist/p2-bench.min.html`), `Propeller_Bench.mcpb` and `bench-mcp.js` from the build the checks ran on - and
starts the `pages` workflow on the tag, which puts the app on the web. Any other push releases nothing.

A new push to `main` cancels a run in progress, so nothing else is pushed until a release's run has ended.
A release commit without its notes file turns the run red and releases nothing.
