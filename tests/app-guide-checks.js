// v196, THE RULE: the assistant is told about every control of the page. Each button of index.html must be named,
// by its label, in the app guide of each chip it shows for (src/kb-extra.js: guides/propeller-bench.md in
// P2KB_EXTRA and in P1KB_EXTRA) - or be listed in APP_GUIDE_SKIP there as not worth telling. A new button fails
// this until the guide (or the list) has it. No browser. Called from run.js; also alone: node tests/app-guide-checks.js
const fs = require('fs'), path = require('path');
module.exports = async function appGuideChecks(ctx, DIST, check) {
  const root = path.join(__dirname, '..'), html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const w = {}; new Function('window', fs.readFileSync(path.join(root, 'src', 'kb-extra.js'), 'utf8'))(w);
  const guide = { p2: w.P2KB_EXTRA['guides/propeller-bench.md'].toLowerCase(), p1: w.P1KB_EXTRA['guides/propeller-bench.md'].toLowerCase() }, skip = w.APP_GUIDE_SKIP;
  // what the page calls a control for the P1 where app.js chipUi() renames it
  const P1NAME = { 'cmd:loadFlash': 'Load EEPROM', 'vp2-loadflash': 'Load EEPROM', 'cmd:simToggle': 'Run' };
  const clean = t => t.replace(/&amp;/g, '&').replace(/&[#\w]+;/g, ' ').replace(/[…]|\.\.\./g, '').replace(/^[^A-Za-z0-9]+/, '').trim();
  const missing = [], seen = [];
  for (const m of html.matchAll(/<button([^>]*)>([^<]*)/g)) {
    const at = m[1], g = k => (new RegExp('\\b' + k + '="([^"]*)"').exec(at) || [])[1] || '', text = clean(m[2]);
    const key = g('id') || (g('data-cmd') ? 'cmd:' + g('data-cmd') : 'text:' + text);
    if (!/[A-Za-z]{2}/.test(text) || /^A$/.test(text)) continue;                         // (a symbol: a close box, an arrow, A- / A+)
    if (skip.includes(key) || skip.some(s => s.startsWith('prefix:') && key.startsWith(s.slice(7)))) continue;
    const cls = g('class'), chips = /\bp2-only\b/.test(cls) ? ['p2'] : /\bp1-only\b/.test(cls) ? ['p1'] : ['p2', 'p1'];
    for (const c of chips) {
      const name = c === 'p1' ? clean(g('data-p1-text')) || P1NAME[key] || text : text;
      seen.push(c + ':' + name);
      if (!guide[c].includes(name.toLowerCase())) missing.push(c.toUpperCase() + ' guide lacks "' + name + '" (' + key + ')');
    }
  }
  check('the assistant\'s app guides name every control of the page: each button, by its label, in guides/propeller-bench.md for each chip it shows for (' + seen.length + ' names) - or it is listed as not worth telling (APP_GUIDE_SKIP)', seen.length > 90 && !missing.length, missing);
  // (v215) the buttons the windows build in script (a template's <button ...>Label): the instruments' own controls.
  // Each label must be in a P2 guide page (any of the app's own pages: the windows have theirs), and for the windows a
  // P1 has (the Scope, the Breadboard) in the P1 guide - or be listed in APP_GUIDE_SKIP as text:Label
  { const all2 = Object.values(w.P2KB_EXTRA).join('\n').toLowerCase(), P1WIN = ['scope.js', 'breadboard.js'], miss = []; let n = 0;
    for (const f of ['scope.js', 'breadboard.js', 'vp2.js', 'pinstate.js', 'xfrwin.js', 'cscwin.js', 'syswin.js', 'debugwin.js', 'decoders.js']) {
      const src = fs.readFileSync(path.join(root, 'src', f), 'utf8');
      for (const m of src.matchAll(/<button([^>]*)>([^<`]*)/g)) {
        const text = clean(m[2].replace(/\$\{[^}]*\}/g, '')).replace(/[^A-Za-z0-9)]+$/, '');
        if (!/[A-Za-z]{2}/.test(text) || /[?{}]/.test(m[2]) || skip.includes('text:' + text)) continue;
        n++; if (!all2.includes(text.toLowerCase())) miss.push('no P2 guide page has "' + text + '" (' + f + ')');
        if (P1WIN.includes(f) && !guide.p1.includes(text.toLowerCase())) miss.push('P1 guide lacks "' + text + '" (' + f + ')');
      } }
    check('the guides name the windows\' own buttons too: every button a window builds in script from a template (' + n + ' labels in the Scope, the Breadboard, the Monitors, the chip\'s windows, the SD card window) is in a P2 guide page, and the Scope\'s and the Breadboard\'s in the P1 guide', n > 25 && !miss.length, miss); }
  // (v198) the P2's pitfalls and compiler-errors pages are still what the compiler and the simulator give
  { const make = require('../tools/gen-p2-guides.js'), r = await make(), have = fs.readFileSync(path.join(root, 'src', 'kb-gen.js'), 'utf8');
    check('the P2 pitfalls and compiler-errors pages (src/kb-gen.js) are what PNut-TS and the simulator give now: ' + r.errs + ' mistakes compiled to their ' + r.msgs + ' messages, every cure compiles, ' + r.runs + ' silent ones run and measured (node tools/gen-p2-guides.js makes them again)', have === r.js && r.errs >= 40 && r.runs >= 12, { same: have === r.js }); }
  // (v198) the P2 Knowledge Base's pack keeps the lines of code that begin with # (tools/gen-kb.js dropped them all)
  { const zlib = require('zlib'), kb = JSON.parse(zlib.gunzipSync(Buffer.from(fs.readFileSync(path.join(root, 'vendor', 'p2kb.b64'), 'utf8'), 'base64')).toString('utf8'));
    const en = kb['language/spin2/constructs/blocks.yaml'] || '', pre = Object.keys(kb).filter(k => /preprocessor\//.test(k)).map(k => kb[k]).join('\n');
    check('the P2 Knowledge Base pack (vendor/p2kb.b64) keeps code lines that begin with # - a Spin2 enumeration ("#0, IDLE, RUNNING, ERROR") and the preprocessor pages\' #DEFINE / #IFDEF lines - and has the OBEX index and the tools page',
      /\n\s+#0, IDLE, RUNNING, ERROR/.test(en) && /\n\s+#define /i.test(pre) && /\n\s+#ifdef /i.test(pre) && Object.keys(kb).filter(k => k.startsWith('community/obex/')).length > 100 && !!kb['tools/pnut-ts-compiler.yaml'], { docs: Object.keys(kb).length }); }
  // (v199) the silicon findings sent for the Knowledge Base are in the assistant's local knowledge
  { const r = require('../tools/gen-findings.js')(), have = fs.readFileSync(path.join(root, 'src', 'kb-findings.js'), 'utf8'), w2 = { P2KB_EXTRA: {} }; new Function('window', have)(w2);
    const wx = w2.P2KB_FINDINGS.find(f => f.id === 'waitxmt_after_plain_xinit'), pg = Object.keys(w2.P2KB_EXTRA);
    check('the silicon findings (docs/p2kb-findings-2026-11.yaml: the file sent for the P2 Knowledge Base, ' + r.n + ' findings) are in the assistant\'s knowledge - src/kb-findings.js is made from the file as it is now, four pages by area hold them all, and each that names a Knowledge Base page is attached to it (WAITXMT\'s to language/pasm2/waitxmt.yaml)',
      have === r.js && r.n >= 68 && pg.length === 4 && pg.every(k => /^guides\/silicon-findings-/.test(k)) && wx && wx.paths.includes('language/pasm2/waitxmt.yaml') && /XMT fires when a buffered command/.test(wx.effect)
      && r.F.every(f => Object.values(w2.P2KB_EXTRA).some(t => t.includes(f.effect))), { n: r.n, pg, same: have === r.js }); }
  const stale = skip.filter(s => !s.startsWith('prefix:') && !s.startsWith('text:') && !(s.startsWith('cmd:') ? html.includes('data-cmd="' + s.slice(4) + '"') : html.includes('id="' + s + '"')));
  check('the list of controls left out of the guides names only controls that exist', !stale.length, stale);
};
if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 4000))); };
  await module.exports(null, null, check); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
