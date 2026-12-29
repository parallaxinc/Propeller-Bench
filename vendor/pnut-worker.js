// Background compiler thread: runs PNut-TS so a long compile never freezes the editor.
// In the built single-file page the compiler is bundled into this same script;
// in development it is loaded from the file next to this one.
self.onmessage = async e => {
  const { id, sources, top, options } = e.data;
  try {
    if (!self.PNutTS) importScripts('pnut-ts.browser.js');
    const t = performance.now();
    const r = await self.PNutTS.compile(sources, top, options || {});
    r.ms = Math.round(performance.now() - t);
    self.postMessage({ id, result: r });
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message || err) });
  }
};
