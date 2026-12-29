# Propeller Bench inside another program (window.PropellerBench)

For an editor or IDE that shows the Bench's page in a browser window of its own (Macca, Spin Tools IDE, 19 Dec 2026)
and works it with JavaScript. Everything is on `window.PropellerBench`. The page fires `propellerbench-ready` on
`window` when the object is there; a host that comes later just uses it.

## Give it your sources
    PropellerBench.open('main.spin2', text, { top: true, replace: true });   // one file into a tab (top: the top file)
    await PropellerBench.send([{ name, b64 }, ...], { top: 'main.spin2', run: true, replace: true });   // a whole program
`replace: true` puts your text over a tab the person edited in the Bench; without it that is refused, with the reason.

## Be asked for a file the compiler is missing (your library paths)
    PropellerBench.missingFile = async (name, forFile) => {
      // name: as the source names it ("jm_serial", "jm_serial.spin2", "data/table.bin"); forFile: the program's top file
      return textOrUint8ArrayOrNull;
    };
It is asked LAST - after the open tabs, the files added to the page and the folder the person chose - once for each
file still missing, at every compile. Text is taken as the file's text; a Uint8Array / ArrayBuffer as its bytes; null
(or a throw) leaves it missing. Set it at any time; `null` takes it away.

## Read the sources back, and hear of changes
    PropellerBench.files()            // [{ name, top, shown, unsaved }] - the tabs
    PropellerBench.read('main.spin2') // { name, text, top, shown, unsaved } - as it is now (no name: the tab in front)
    const off = PropellerBench.on('change', ({ file, text, top, unsaved }) => { ... });   // a tab's text changed in the Bench
    PropellerBench.on('show', ({ file, top }) => { ... });                                 // another tab came to the front
`change` comes a quarter second after the last key, with the whole text. A text you yourself just put there with
`open` / `send` is not told back to you. `off()` stops a listener.

## Everything else
    await PropellerBench.tool('compile', {})                    // { ok, errors, missing, bytes }
    await PropellerBench.tool('live_p2', { action: 'start' })   // run it on the Virtual chip; 'stop', 'pause', 'step' ...
    PropellerBench.tools()                                      // every tool, with its description and arguments
    PropellerBench.version, PropellerBench.chip                 // 'v256', 'p1' | 'p2'

## Not in a window of yours: the helper's command line
An editor that starts the Bench in the person's own browser reaches the same things through `node bench-mcp.js`
(v257): `send FILE --run --link --lib FOLDER` (your library paths; the page then asks the link for files it is missing),
`read [NAME]`, `files`, `watch [--to FOLDER]`, `--text` for plain lines. AI-HELPER.md, "From another editor".
