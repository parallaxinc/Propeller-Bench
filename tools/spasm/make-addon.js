// makes Compile_Spin_to_PASM.addon.txt (his name for it, 14 Dec 2026, to go with the P2 one's Compile_Spin2_to_PASM): the compiler (parse.js, gen.js) as an add-on that works with the editor
// node tools/spasm/make-addon.js [out]
const fs = require('fs'), path = require('path');
const rd = f => fs.readFileSync(path.join(__dirname, f), 'utf8').replace(/[^\x00-\x7F]/g, '-');
const out = process.argv[2] || path.join(__dirname, 'Compile_Spin_to_PASM.addon.txt');
const text = `// P1 SPIN TO PASM COMPILER - compiles the P1 Spin program in front into PASM: every cog gets its own program, no interpreter runs.
// An add-on that works with the editor: no pins, nothing the simulator calls. The compiled program opens in a new tab.
// (Made by tools/spasm/make-addon.js from tools/spasm/parse.js and gen.js: change those, not this file.)

// == BEHAVIOUR: the compiler (the Spin reader, then the code generator) ==
var SPASM = (function () {
  var mods = {};
  (function () { var module = { exports: {} };
${rd('parse.js')}
    mods.parse = module.exports; })();
  (function () { var module = { exports: {} }, require = function () { return mods.parse; };
${rd('gen.js')}
    mods.gen = module.exports; })();
  return mods.gen;
})();

addon({
  // == WHAT IT IS ==
  about: { name: 'Compile_Spin_to_PASM', chip: 'p1', describes: 'Compiles a P1 Spin program into fast PASM (no interpreter): the result opens in a new tab',
    from: 'The Spin language of the Propeller 1 as the Propeller Tool and OpenSpin compile it; checked against the chip\\'s own interpreter in the simulator.',
    use: \`AN EDITOR ADD-ON: it has no pins and no model. Open it (Edit menu, Add-ons, Open - or a file tab's right-click menu, Compile_Spin_to_PASM...).
ITS COMMANDS: compile - THE FILE IN FRONT (the tab that is shown, or the one that was right-clicked: a .spin program, with
the objects it names; it need not be the top file) becomes NAME_PASM.spin in a new tab, which is
made the TOP FILE, with no save window: PASM in a DAT section with a one-line Spin boot, so it compiles and runs like any P1 program (Virtual P1 or a real P1).
check - the same work, but only its report (nothing is opened). The view of both: { ok, file, cogs: [{ root, longs (of the
cog's 496), hub (longs of code run from the hub), kernel, methods: [{ name, where: "cog" | "hub" | "inlined", longs }] }],
size (the program's bytes), fit: { over (longs too big for the 32 KB: 0 when it fits), form (0 the standard form, 1 to 3 a
smaller one), was (longs over in the standard form), made: [what was done to make it smaller] }, error, line }.
HOW IT COMPILES: every cog that is started (the first PUB, and each COGNEW / COGINIT of a method) gets its own program made
from the methods it can reach. Parameters, locals and temporaries are cog registers. The methods that run most go in the
cog; what does not fit lives in the hub and is run from there by a small kernel. The VAR and DAT layout is Spin's; PASM
already in DAT is untouched. Each Spin line is the comment above the instructions it became.
EVERYTHING RUNS MUCH FASTER, so a loop used as a delay is too short: use WAITCNT for a delay.
WHEN THE PROGRAM DOES NOT FIT IN THE 32 KB (PASM takes more room than bytecode) smaller forms are tried in turn, and the
report says which was needed: 1 - cog 0's own program goes last in the file, where the program's stack and free memory may
lie over it once cog 0 is loaded; 2 - a file used for several objects has its methods once for all of them (slower: they
reach their VARs through a register); 3 - no loop is loaded into the cog (slower loops, more methods in the cog).
THE PREPROCESSOR has the rules of the P2 compiler (Compile_Spin2_to_PASM), PNut-TS's: #define NAME [value], #undef, #ifdef,
#ifndef, #elseifdef, #elseifndef, #else, #endif, #include "file.spin", #error (stops), #warn (its text is in the view's
messages), #pragma exportdef NAME. A file's defines are its own: only an exported name reaches an included file or an
object. (OpenSpin, which makes the bytecode in the Bench, has other rules: its defines are the whole program's.)
For an AI: addon { action: "run", name: "Compile_Spin_to_PASM", do: "check" } answers the report without changing anything;
do: "compile", apply: true opens the compiled file in a tab.\` },
  // == EDITOR ==
  editor: {
    commands: [{ name: 'compile', says: 'Compile the Spin file in front to PASM, into a new tab' }, { name: 'check', says: 'Compile and show the report only (opens nothing)' }],
    run(command, args, project, tools) {
      // (his word, 14 Dec 2026: "The compiler needs to work on whatever file is selected, not necessarily the top file." The
      //  file in front is compiled as a program; project.chip goes by the top file, so the file's own ending is asked)
      var top = project.file || project.top, text = project.files[top];
      if (!/\\.spin$/i.test(top || '') || typeof text !== 'string') return { view: { ok: false, error: 'This compiles a P1 program: bring a .spin file to the front' }, say: 'Spin to PASM: the file in front is not a P1 (.spin) program' };
      // (the compiled file is in front once it is made: it is not compiled again into NAME_PASM_PASM)
      if (/_PASM\\.spin$/.test(top)) return { view: { ok: false, compiled: true, file: top, error: top + ' is a compiled file already. To compile again, bring the Spin program to the front.' }, say: 'Spin to PASM: ' + top + ' is a compiled file already' };
      var r;
      try { r = SPASM.compile(text, top, { files: project.files }); }
      catch (e) { var msg = String(e && e.message || e); return { view: { ok: false, file: top, error: msg, line: e && e.line || 0 }, say: 'Spin to PASM: ' + msg }; }
      var name = top.replace(/\\.spin$/i, '') + '_PASM.spin';
      var fit = r.fit || {}, view = { ok: true, file: name, size: r.size, fit: { over: fit.over || 0, form: fit.dense || 0, was: fit.first ? fit.first.over : 0, made: fit.made || [] }, messages: (r.messages || []).map(function (m) { return { kind: m.kind, file: m.file, line: m.line, text: m.text }; }), cogs: r.report.map(function (c) { return { root: c.root, longs: c.longs, hub: c.hub || 0, kernel: !!c.kernel, methods: c.methods }; }) };
      var say = 'Spin to PASM: ' + r.report.map(function (c) { return 'cog ' + c.root + ' ' + c.longs + ' of 496 longs' + (c.kernel ? ' + ' + c.hub + ' in the hub' : ''); }).join('; ');
      if (fit.dense) say += '; it did not fit in the standard form' + (fit.first ? ' (' + fit.first.over + ' longs over)' : '') + (fit.over ? ' and is STILL ' + fit.over + ' LONGS TOO BIG' : ': made smaller, now it fits');
      if (view.messages.length) say += '; ' + view.messages.map(function (m) { return '#' + m.kind + ' ' + m.text; }).join('; ');
      if (command === 'check') return { view: view, say: say };
      // (top: the made file becomes the top file; quiet: no save window for it - the app's words, 14 Dec 2026)
      return { open: [{ name: name, text: r.text, top: true, quiet: true }], view: view, say: say };
    }
  },
  // == WINDOW ==
  window: \`<style>
  /* A FORM: Bench.look('form') below - it follows the app's light or dark theme, so the colours are the app's variables; the button is the app's main one.
     Nothing here changes size: the line under the button is one line (the whole of it under the pointer), the report is nine lines and scrolls. */
  body{padding:12px;width:400px;box-sizing:border-box}
  #go{width:100%}
  .m{font:11px var(--mono);color:var(--dim);height:15px;margin:10px 0 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .m.bad{color:var(--bad)} .m.ok{color:var(--ok)}
  #rep{font:11px/14px var(--mono);color:var(--fg);height:140px;overflow-x:hidden;overflow-y:auto;background:var(--field);border:1px solid var(--field-edge);border-radius:4px;padding:6px;box-sizing:border-box;white-space:pre-wrap;overflow-wrap:anywhere}
  #rep b{color:var(--head);font-weight:600} #rep i{font-style:normal;color:var(--dim)} #rep u{text-decoration:none;color:var(--bad)}
</style>
<button id="go" class="main" title="Compile the Spin file in front to PASM: the result opens in a new tab as the top file">Compile to PASM</button>
<div class="m" id="msg">The file in front (a P1 .spin program) is compiled; nothing of yours is changed.</div>
<div id="rep"></div>
<script>
  // == WINDOW: SETUP FACE ==
  var $ = function (id) { return document.getElementById(id); }, sized = false, busy = false;
  function esc(s) { return String(s).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); }
  function show(r, opened) {
    var m = $('msg'), v = (r && r.view) || {};
    // (what is wrong is said twice: cut to the one line under the button, and whole in the report's box)
    function bad(t) { m.textContent = m.title = t; m.className = 'm bad'; $('rep').innerHTML = '<u>' + esc(t) + '</u>'; }
    if (!r || r.error) { bad((r && r.error) || 'no answer'); return; }
    if (!v.ok) { bad((v.line ? 'Line ' + v.line + ': ' : '') + String(v.error || '').replace(/^line \\\\d+: /, '')); return; }
    m.title = ''; m.textContent = opened ? v.file + ' is in a new tab and is the top file now: run it.' : 'It compiles. Press the button for ' + v.file + '.'; m.className = 'm ok';
    var f = v.fit || {}, head = '<i>' + (v.size || 0) + ' bytes of the 32768' + (f.form ? '' : ', in the standard form') + '</i>\\\\n';
    if (f.form) head += '<b>It did not fit in the standard form</b>' + (f.was ? ' (' + f.was + ' longs over)' : '') + '. Made smaller:\\\\n' + f.made.map(function (t) { return '  - ' + esc(t); }).join('\\\\n') + '\\\\n' + (f.over ? '<b>STILL ' + f.over + ' LONGS TOO BIG</b>' : 'Now it fits.') + '\\\\n';
    (v.messages || []).forEach(function (q) { head += '<b>#' + esc(q.kind) + '</b> ' + esc(q.text) + '  <i>(' + esc(q.file) + ', line ' + q.line + ')</i>\\\\n'; });
    $('rep').innerHTML = head + v.cogs.map(function (c) {
      return '<b>cog ' + esc(c.root) + '</b>  ' + c.longs + ' of 496 longs' + (c.kernel ? ', ' + c.hub + ' longs in the hub' : '') + '\\\\n' +
        c.methods.map(function (f) { return '  ' + esc(f.name) + '  <i>' + (f.where === 'inlined' ? 'inside its caller' : 'in the ' + f.where + ', ' + f.longs + ' longs') + '</i>'; }).join('\\\\n');
    }).join('\\\\n');
  }
  var made = '';
  // (the check compiles the whole program, and an update comes with every report of a running simulator: so it is
  //  done when this window opens, when the top file or the tab in front becomes another, and when the window is clicked into)
  var lastKey = null;
  // (the file just made comes to the front: what was said of it stays, it is not checked as a program to compile)
  function check() { if (!busy) Bench.run('check', {}).then(function (r) { var v = (r && r.view) || {}; if (made && v.compiled && v.file === made) return; show(r, !!made && v.file === made); }); }
  Bench.on(function (d) { if (!sized) { sized = true; Bench.look('form'); Bench.fit(400); } var p = (d && d.project) || {}, key = String(p.top) + '|' + String(p.file); if (key === lastKey) return; lastKey = key; check(); });
  window.addEventListener('focus', check);
  $('go').addEventListener('click', function () { busy = true; Bench.run('compile', {}).then(function (r) { busy = false; made = r && r.view && r.view.ok ? r.view.file : ''; show(r, true); }); });
<\\/script>\`,
});
`;
fs.writeFileSync(out, text); console.log(out, text.length, 'characters');
