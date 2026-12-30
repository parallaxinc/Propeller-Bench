// ─────────────────────────────────────────────────────────────
//  THE FAST TEST RUN (v235; Chip, 5 Dec 2026: "This last release took soooooo long" - "We need to make it smarter so
//  that it doesn't take so long"). The same checks as tests/run.js and tests/silicon.js, run SMARTER:
//   1. IN PARTS, SEVERAL AT ONCE. run.js's own sections and its 78 modules are units; they are dealt into as many
//      parts as there are processors (by the seconds each took last time: tests/timings.json) and the parts run side
//      by side, each in its own browser.
//   2. ONLY WHAT A CHANGE NEEDS (--changed): the files that differ from the last release are looked up in a map -
//      which units name what that file defines - and only those run. The simulators, the compilers, the loader, the
//      page's frame: everything. A test file: that test. The handoff or the version line: the smoke check.
//      (18 Dec 2026, v255-pre8; Chip: "Are you saying these new features we just added are going to take 32 minutes to test each
//      time?" - "Do the first two on the list": the smarter picker.) --changed IS NOW THE NARROW RUN. A change to one of the big files
//      (a simulator, the page's own frame and its main scripts) used to mean EVERY unit - and nearly every change touches one of
//      them. Now each such file has ITS RING: the units that work that file (RINGS, by the units' names), the units that name
//      what it defines, and a small CORE that every change gets. index.html: the frame's units and the units that name an id,
//      a command or a class on the changed lines. silicon.js and tq.js are NOT in the narrow run: when a file they answer for
//      has changed the run SAYS they are owed. --wide is the old rule (everything for those files, silicon with them): use it
//      before a release's whole suite is not needed - THE WHOLE SUITE (no argument) IS STILL WHAT A RELEASE RUNS.
//   3. A FAILURE IS TRIED AGAIN, ALONE: a unit that failed is run three times more by itself, with nothing beside it,
//      and reported "failed 1 of 4" (it was the load) or "failed 4 of 4" (it is real). No whole run for one check.
//   4. ONLY WHAT FAILED (--failed): the units that failed in the last run, again.
//
//   node tests/fast.js                 everything (run.js's sections and modules, silicon.js), in parts
//   node tests/fast.js --changed [REF] what the changes since REF need (default: the last release tag, v234 ...): the narrow run
//   node tests/fast.js --changed [REF] --wide    the same, with everything for a big file (the rule until v255-pre7)
//   node tests/fast.js --failed        what failed last time (tests/last-run.json)
//   node tests/fast.js --only a,b,c    these units (a module's file name without .js; a section's name; silicon; tq; smoke)
//   --plan       say what would run and how long, and run nothing        --jobs N    parts side by side (default: the processors, at most 4)
//   --tq         with tests/tq.js (8 min; the Virtual P2's timing against the P2)   --no-retry   no second tries
//   --no-build   do not build the pages first (npm run build:web)
//   --shard i/n  the i-th of n shares of the units (for n machines side by side)
//  Exit code 1 when a unit failed every time; a unit that failed only beside others is reported and does not fail the run.
//  tests/run.js is still the whole thing in one go, as before: node tests/run.js.
// ─────────────────────────────────────────────────────────────
const fs = require('fs'), path = require('path'), os = require('os'), { spawn, spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), T = __dirname;
const argv = process.argv.slice(2);
const flag = n => { const i = argv.indexOf('--' + n); if (i < 0) return false; argv.splice(i, 1); return true; };
const val = n => { const i = argv.indexOf('--' + n); if (i < 0) return undefined; const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv.splice(i, 2)[1] : (argv.splice(i, 1), ''); return v; };
const PLAN = flag('plan'), NO_RETRY = flag('no-retry'), NO_BUILD = flag('no-build'), WITH_TQ = flag('tq'), FAILED = flag('failed'), WIDE = flag('wide');
const JOBS = Math.max(1, +(val('jobs') || 0) || Math.min(4, os.cpus().length));
const ONLY = val('only'), CHANGED = val('changed');
const SHARD = val('shard');      // (v267) --shard i/n: the i-th of n shares of what would run - for n machines side by side (.github/workflows/checks.yml); the shares are deal()'s, so sections that lean on their neighbours stay together
const git = (...a) => { const r = spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' }); return r.status === 0 ? r.stdout : ''; };
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

// ── the units ────────────────────────────────────────────────────────────
const RUN = fs.readFileSync(path.join(T, 'run.js'), 'utf8'), RL = RUN.split('\n');
const MODULES = [...RUN.matchAll(/unit\('\.\/([a-z0-9-]+)\.js'\)/g)].map(m => m[1]).filter((x, i, a) => a.indexOf(x) === i);
// run.js's sections: [{ name, from, to }] by line (1-based), 'editor' being the first eight together
const SECTIONS = (() => {
  const out = []; let harnessEnd = 0;
  RL.forEach((l, i) => { const m = /^  if \(sec\('([^']+)'/.exec(l); if (m) { if (!out.length) harnessEnd = i; out.push({ name: m[1], from: i + 1, to: RL.length }); if (out.length > 1) out[out.length - 2].to = i; } });
  const firstUnit = RL.findIndex(l => /THE MODULES: each a unit/.test(l)); if (out.length && firstUnit > 0) out[0].to = firstUnit;
  return Object.assign(out, { harnessEnd });
})();
const EXTRA = { smoke: { cmd: ['tests/smoke.js'], s: 15 }, silicon: { cmd: ['tests/silicon.js'], s: 1200 }, tq: { cmd: ['tests/tq.js'], s: 480 } };
const kindOf = u => EXTRA[u] ? 'program' : MODULES.includes(u) ? 'module' : SECTIONS.some(s => s.name === u) ? 'section' : null;
const ALL = () => ['smoke', ...SECTIONS.map(s => s.name), ...MODULES, 'silicon', ...(WITH_TQ ? ['tq'] : [])];
const timings = readJson(path.join(T, 'timings.json'), { units: [] });
const secondsOf = u => { const t = timings.units.find(x => x.name === u); return t ? t.s : EXTRA[u] ? EXTRA[u].s : 40; };
// sections that lean on the one before them (found by running each alone: tests/sections.json, made by --probe-sections)
// (with no such file every section but the first is taken to lean: they then run in one part, in their order)
const ALONE = (() => { const j = readJson(path.join(T, 'sections.json'), null); if (j) return j; const o = {}; SECTIONS.forEach((s, i) => { o[s.name] = i === 0; }); return o; })();

// ── what a change needs ──────────────────────────────────────────────────
// EVERYTHING: the simulators and what they are built of, the compilers, the loader, the page's frame, the build
// silicon.js and tq.js load no page: they are needed for the Virtual P2 itself, the P2's compiler and the benches only
const FOR_SILICON = [/^src\/(p2sim|p2ops|bbparts)\.js$/, /^vendor\/pnut-ts/, /^tools\/bench-jobs\.js$/, /^tools\/pnut-web\//, /^bench\//, /^tests\/(silicon|tq)(\.js|\/)/];
const EVERYTHING = [/^src\/(p2sim|p2ops|p2sim-worker|p1sim|p1sim-worker|p1rom|bbparts|vp2|app|compile|download|project|buffer|editor|lexer|dock|syswin|settings)\.js$/, /^vendor\//, /^tools\/(build-web|gen-demo|lzma-decode)\.js$/, /^tools\/(pnut-web|openspin-web)\//, /^package\.json$/, /^main\.js$/, /^preload\.js$/, /^tests\/(simrun|fake-p2)\.js$/, /^tests\/(sim|lib|fixtures)\//];
// THE NARROW RUN (v255-pre8): what every change gets, and each big file's ring - the units whose names say they work that file
const CORE = /^(smoke|editor|simulator|p1 simulator|source debugger|tabs|frontdoor-checks|topbar-checks|app-guide-checks|help-checks)$/;
const RINGS = [
  [/^src\/(p2sim|p2ops|p2sim-worker|bbparts)\.js$/, /^(simulator|source debugger|smart pin|scope|monitor|profiler|serial|debug-section|psram|flash|sd|usbkbd|hyper|boot|values|rdview|bitfield|structptr|arrpane|addon|fast-serial|term|pc-input|listen|lpin|rnd|blank-stop|solve-|fly-name|sharerun|iofx|baud|board|system|mempoke|memtool|memfile|pinmap|bpc|analog|decoders|hdmi|vga|hdtv|ntsc|interlace|composite|colour|framed|drawing|bb-|bjt|fet|asw|inductor|solver|hv|sub-|schematic|assistant|bench-api|runstate|step3|start|shape)/],
  [/^src\/(p1sim|p1sim-worker|p1rom)\.js$/, /^(p1 simulator|p1-(?!realdebug|pasmdebug|capture|sreg|watchpool|cogfail)|shape|listen-p1|hv|asw|fet|bjt|inductor|solver|addon|blank-stop|solve-|fly-name|assistant-p1|assistant-board|pinmap|arrpane|bitfield|board|system|values|bpc|runstate|sharerun|iofx|spasm)/],
  [/^src\/vp2\.js$/, /^(appmap|callpath|source debugger|simulator|p1 simulator|values|blank-stop|solve-|fly-name|runstate|statusbar|topbar|start|remember|profiler|p1-profile|p1-virtual|p1-windows|p1-debug-checks|sharerun|term|pst|popout|dock|addon-(fit|editor|tools|load|window)|board|bpc|listen|scope|monitor|arrpane|valtags)/],
  [/^src\/project\.js$/, /^(appmap|callpath|tabs|editor|fly-name|blank-stop|solve-|disk-change|remember|place|folder|reopen|complete|p1-editor|fold|minimap|outside|bench-api|card-name|pan|diagram|addon-load|addon-editor)/],
  [/^src\/compile\.js$/, /^(folder|place|p1-compile|p1-load|lint|complete|kb-|start|bench-api|outside|helper|spasm|addon-load|statusbar|profiler|p1-profile|blank-stop|solve-|fly-name|reopen|assistant)/],
  [/^src\/(editor|buffer|lexer)\.js$/, /^(editor|p1-editor|tabs|diagram|drawing|style|theme|minimap|fold|complete|lint|pan|figures|valtags|values|place|card-name|statusbar|fly-name|blank-stop|solve-|bpc|remember|addon-editor)/],
  [/^src\/(app|settings|dock)\.js$/, /^(aibar|dock|popout|place|folder|remember|theme|style|statusbar|start|kb-window|minimap|pan|bench-api|term|pst|disk-change)/],
  [/^src\/syswin\.js$/, /^(smart pin window|system|p1-windows|popout|dock|pinmap|memtool)/], [/^src\/download\.js$/, /^(p1-load|flash|boot|sd|start|board-p2|assistant-board|board-ai)/],
  [/^index\.html$/, /^(aibar|dock|popout|statusbar|theme|style|start|tabs|kb-window|figures|minimap|folder|place|bench-api|outside)/],
  [/^fonts\//, /^(editor|diagram|drawing|schematic|style|theme)/],
  [/^(demos\/usb|tests\/usbkbd)\//, /^usbkbd/],
  [/^(demos\/hyper|tests\/hyper)\//, /^hyper/],      // (v258-pre5: the HyperRAM board's demo, the unit's host and rogloh's driver)      // (v258-pre3: the USB keyboard's demo and the unit's own host program)
  [/^tests\/fixtures\/schematic\//, /^(schematic|live-schematic|diagram-tool|helper)/], [/^demos\/circuits\//, /^(schematic|live-schematic)/],      // (v257-pre14: the demos are the fixtures with a header; no unit reads them)
  [/^tools\/(parallax-glyphs\.py|subset-font\.sh|kb-diagram\/)/, /^(diagram|schematic|kb-)/], [/^src\/style\.css$/, /^(diagram|style|theme|popout|dock|statusbar|topbar|aibar)/],      // (v256-pre11) the editor's font: a diagram character added or redrawn
];
const OWES_SILICON = f => FOR_SILICON.some(r => r.test(f));
// by name: [a file, the units whose names say they are about it]
const BY_NAME = [
  [/^src\/(assistant|bench-core|ailink)\.js$/, /^(assistant|bench-api|outside|app-guide|helper|values-ai|frontdoor|board-ai|pinmap)/],
  [/^src\/(kb-.*|kbwin|docs.*|hover|complete|keywords.*|lint)\.js$/, /^(kb-|app-guide|assistant-p1|assistant-tool|complete|lint|helper|figures)/],
  [/^src\/(breadboard|bb-examples|p1circuit)\.js$/, /^(bb-|bjt|inductor|solver|hv|p1-odds|scope-block|breadboard)/],
  [/^src\/(p1debug.*|p1dbg-image|p1disasm|board-ai|pinstate)\.js$/, /^(p1-|board-ai|pinmap|values|assistant-board|runstate|bpcog|bpcond|rdview)/],
  [/^src\/(p1win|p1mon)\.js$/, /^(p1-|hv|step3)/],
  [/^src\/(values|bpcond|debugview|debugwin|runstate)\.js$/, /^(values|arrpane|valtags|structptr|bitfield|rdview|bpcog|bpcond|runstate|remember|source debugger)/],
  [/^(src\/solve(view)?|tools\/(pnut-web|openspin-web)\/.*)/, /^(solve-|blank-stop|p1-spin|source debugger)/],
  [/^src\/(scope|decoders)\.js$/, /^(scope|decoders|listen|analog input)/], [/^src\/(cscwin)\.js$/, /^(ntsc|colour|interlace|composite|monitor)/],
  [/^src\/(memtool|memhelpers|xfrwin|fatfs)\.js$/, /^(mem|sd|flash|psram|boot)/], [/^src\/(theme|figures)\.js$/, /^(theme|style|figures|statusbar|minimap|place)/],
  [/^tools\/(bench-headless|bench-mcp|build-helper)\.js$/, /^helper/], [/^docs\/p2kb-findings/, /^app-guide/], [/^tools\/(gen-findings|gen-kb|gen-p2-guides|update-kb)/, /^(app-guide|kb-)/],
  [/^tools\/(gen-p1dbg|p1dbg-|p1debug)/, /^(p1-realdebug|p1-pasmdebug|p1-capture|p1-sreg|p1-watchpool|p1-livemem|p1-cogfail|board-ai|pinmap)/],
];
const NOTHING = [/\.md$/, /^HANDOFF/, /^docs\/(?!p2kb-findings)/, /^tests\/(fast|smoke)\.js$/, /^tests\/(timings|last-run|sections|space-audit)\.json$/, /^tests\/space-audit\//, /^\.gitignore$/, /^assets\//, /^samples\//, /^tools\/(start-.*\.bat|.*\.py|vc\.sh|subset-font\.sh)$/, /^tests\/fuzz\//];
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const unitText = u => { if (MODULES.includes(u)) { try { return fs.readFileSync(path.join(T, u + '.js'), 'utf8'); } catch { return ''; } } const s = SECTIONS.find(x => x.name === u); return s ? RL.slice(s.from - 1, s.to).join('\n') : ''; };
// what a source file defines that a test would name: its window.spin2xxx, its top-level classes and makers
function definesOf(file) {
  let t = ''; try { t = fs.readFileSync(path.join(ROOT, file), 'utf8'); } catch { return []; }
  const ids = new Set(); for (const m of t.matchAll(/window\.(spin2\w+|P[12]\w+|PropellerBench)\s*=/g)) ids.add(m[1]); for (const m of t.matchAll(/^(?:const|class|function) ([A-Z]\w{3,})\b/gm)) ids.add(m[1]);
  for (const m of t.matchAll(/^function (setup\w+)/gm)) ids.add(m[1]);
  return [...ids];
}
function needs(files, base) {
  const why = new Map(), add = (u, w) => { if (!why.has(u)) why.set(u, w); };
  let everything = null, ringed = false, owed = null;
  for (const f of files) {
    if (NOTHING.some(r => r.test(f))) continue;
    { const ring = !WIDE && RINGS.find(r => r[0].test(f));      // (v255-pre8) a big file in the narrow run: its ring, what names it, the core
      const verOnly = f === 'index.html' && (() => { const d = git('diff', '-U0', base, '--', 'index.html').split('\n').filter(l => /^[+-][^+-]/.test(l)); return d.length && d.every(l => /class="brand-ver"/.test(l)); })();
      if (verOnly) continue;
      if (ring) {
        const us = [...MODULES, ...SECTIONS.map(x => x.name)]; ringed = true; if (OWES_SILICON(f)) owed = owed || f;
        for (const u of us) { if (CORE.test(u)) add(u, 'the core'); if (ring[1].test(u)) add(u, f + ' (its ring)'); }
        // what names something the file defines - only a name few units use (spin2vp2 is in nearly all of them: that says nothing)
        if (f === 'index.html') { const ids = new Set(); for (const l of git('diff', '-U0', base, '--', 'index.html').split('\n').filter(l => /^[+-][^+-]/.test(l))) for (const m of l.matchAll(/(?:id|data-cmd|data-act|data-view|class)="([^"]+)"/g)) for (const w of m[1].split(/\s+/)) if (w.length > 3) ids.add(w);
          for (const id of ids) { const hit = us.filter(u => unitText(u).includes(id)); if (hit.length && hit.length <= 8) hit.forEach(u => add(u, f + ' (it names ' + id + ')')); } }
        else { const b1 = path.basename(f); for (const id of [b1, ...definesOf(f)]) { const re = new RegExp('\\b' + esc(id) + '\\b'), hit = us.filter(u => re.test(unitText(u))); if (hit.length && hit.length <= 8) hit.forEach(u => add(u, f + ' (it names ' + id + ')')); } }
        continue; } }
    if (EVERYTHING.some(r => r.test(f))) { everything = everything || f; continue; }
    if (f === 'index.html') { everything = everything || f; continue; }     // (--wide: anything but the version line of the page's frame is everything)
    let m;
    if ((m = /^tests\/([a-z0-9-]+)\.js$/.exec(f)) && MODULES.includes(m[1])) { add(m[1], f); continue; }
    if (f === 'tests/run.js') {      // by the lines that changed: their sections; the harness in front of them: every section
      const hunks = [...git('diff', '-U0', base, '--', 'tests/run.js').matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)].map(h => [+h[1], +h[1] + Math.max(0, (h[2] === undefined ? 1 : +h[2]) - 1)]);
      for (const [a, b] of hunks) { if (a <= SECTIONS.harnessEnd) { for (const s of SECTIONS) add(s.name, f + ' (its harness)'); break; } for (const s of SECTIONS) if (a <= s.to && b >= s.from) add(s.name, f + ':' + a); }
      continue;
    }
    if (/^tests\/silicon(\.js|\/)/.test(f) || /^bench\//.test(f) || f === 'tools/bench-jobs.js') { add('silicon', f); continue; }
    if (/^tests\/tq(\.js|\/)/.test(f)) { add('tq', f); continue; }
    if (/^tests\/[a-z0-9-]+\//.test(f)) { const d = f.split('/')[1]; const us = [...MODULES, ...SECTIONS.map(s => s.name)].filter(u => new RegExp("['\"/]" + esc(d) + "['\"/]").test(unitText(u))); if (us.length) { us.forEach(u => add(u, f)); continue; } everything = everything || f; continue; }
    if (/^src\//.test(f) || /^tools\//.test(f)) {
      let n = 0; const base1 = path.basename(f);
      for (const [fr, ur] of BY_NAME) if (fr.test(f)) for (const u of [...MODULES, ...SECTIONS.map(s => s.name)]) if (ur.test(u)) { add(u, f + ' (by name)'); n++; }
      const ids = /^src\//.test(f) ? definesOf(f) : [], re = ids.length ? new RegExp('\\b(' + ids.map(esc).join('|') + ')\\b') : null;
      for (const u of [...MODULES, ...SECTIONS.map(s => s.name)]) { const t = unitText(u); if (t.includes(base1) || re && re.test(t)) { add(u, f + ' (it names ' + (t.includes(base1) ? base1 : re.exec(t)[1]) + ')'); n++; } }
      if (/^src\//.test(f)) add('space-audit', f + ' (a change of the page: the space audit)');
      if (!n && /^src\/.*\.js$/.test(f)) everything = everything || f;      // (nothing names it: not known, so everything)
      if (f === 'src/style.css') { for (const u of MODULES) if (/^(theme|style|statusbar|place|dock|minimap|space-audit|figures)/.test(u)) add(u, f); }
      continue;
    }
    everything = everything || f;       // a file of no known kind
  }
  if (everything) { const sil = files.some(f => FOR_SILICON.some(r => r.test(f))), us = ALL().filter(u => sil || !['silicon', 'tq'].includes(u)).concat(sil && !WITH_TQ ? ['tq'] : []);
    return { units: us, why: new Map(us.map(u => [u, everything + ' (everything' + (sil ? '' : ' of the page') + ')'])), everything: everything + (sil ? '' : ' (the page: silicon.js and tq.js are not touched by these files)') }; }
  add('smoke', 'always');
  return { units: ALL().filter(u => why.has(u)).concat(why.has('tq') && !WITH_TQ ? ['tq'] : []), why, narrow: ringed, owed };
}

// ── running ──────────────────────────────────────────────────────────────
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-fast-'));
let runN = 0;
// one process for a set of units of run.js (sections and modules), or one of the other programs -> { units: [...report], code, log }
function runPart(units, label) {
  const id = ++runN, log = path.join(OUT, `part${id}.log`), rep = path.join(OUT, `part${id}.json`);
  const prog = units.length === 1 && EXTRA[units[0]];
  const secs = units.filter(u => kindOf(u) === 'section'), mods = units.filter(u => kindOf(u) === 'module');
  const env = { ...process.env, RUN_REPORT: rep };
  if (!prog) { if (secs.length) env.RUN_SECTIONS = secs.join(','); else env.RUN_NO_SECTIONS = '1'; if (mods.length) env.RUN_MODULES = mods.join(','); else env.RUN_NO_MODULES = '1'; }
  const t0 = Date.now();
  return new Promise(res => {
    const out = fs.openSync(log, 'w');
    const p = spawn(process.execPath, prog ? prog.cmd : ['tests/run.js'], { cwd: ROOT, env, stdio: ['ignore', out, out] });
    p.on('close', code => {
      fs.closeSync(out); const s = +((Date.now() - t0) / 1000).toFixed(1), text = fs.readFileSync(log, 'utf8');
      let r = readJson(rep, null), us;
      if (prog) { const m = /(\d+) passed, (\d+) failed/.exec(text) || /(\d+) of (\d+)\s*$/.exec(text.trim()); const failed = code ? Math.max(1, m && /passed/.test(m[0]) ? +m[2] : m ? +m[2] - +m[1] : 1) : 0;
        us = [{ name: units[0], kind: 'program', s, checks: m ? (/passed/.test(m[0]) ? +m[1] + +m[2] : +m[2]) : 0, failed, fails: text.split('\n').filter(l => /^\s*(✗|FAIL)/.test(l)).map(l => l.trim().slice(0, 160)).slice(0, 20) }]; }
      else if (r) { us = r.units.filter(u => u.name !== '(start)');
        // "no errors in the page" belongs to the run, not to a unit: counted with the last unit by run.js
        for (const u of units) if (!us.some(x => x.name === u)) us.push({ name: u, kind: kindOf(u), s: 0, checks: 0, failed: 1, fails: ['(the unit did not report: the part ended with code ' + code + ')'] }); }
      else us = units.map(u => ({ name: u, kind: kindOf(u), s: 0, checks: 0, failed: 1, fails: ['(the part ended with code ' + code + ' and no report: ' + text.trim().split('\n').slice(-3).join(' / ').slice(0, 300) + ')'] }));
      res({ label, units: us, code, log, s });
    });
  });
}
// deal the units into n parts of about the same seconds; a section that leans on its neighbours stays with them, in order
function deal(units, n) {
  const groups = []; const order = ALL();
  const us = units.slice().sort((a, b) => order.indexOf(a) - order.indexOf(b));
  for (const u of us) { if (EXTRA[u]) { groups.push({ units: [u], s: secondsOf(u), solo: true }); continue; }
    const leans = kindOf(u) === 'section' && ALONE[u] === false, last = groups[groups.length - 1];
    if (leans && last && !last.solo && kindOf(last.units[last.units.length - 1]) === 'section') { last.units.push(u); last.s += secondsOf(u); } else groups.push({ units: [u], s: secondsOf(u) }); }
  const parts = Array.from({ length: n }, () => ({ units: [], s: 0, solo: [] }));
  for (const g of groups.sort((a, b) => b.s - a.s)) { const p = parts.reduce((a, b) => a.s <= b.s ? a : b); if (g.solo) p.solo.push(g.units[0]); else p.units.push(...g.units); p.s += g.s; }
  for (const p of parts) p.units.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return parts.filter(p => p.units.length || p.solo.length);
}
const fmt = s => s >= 90 ? (s / 60).toFixed(1) + ' min' : Math.round(s) + ' s';

(async () => {
  // --probe-sections: which of run.js's sections pass when run ALONE (none of the others before them)? -> tests/sections.json.
  // A section that does not leans on the ones before it: fast.js keeps it with them. Run it again when run.js's sections change.
  if (flag('probe-sections')) {
    const out = {}, queue = SECTIONS.map(s => s.name);
    await Promise.all(Array.from({ length: JOBS }, async () => { while (queue.length) { const n = queue.shift(), r = await runPart([n], 'probe'), u = r.units.find(x => x.name === n); out[n] = !!u && !u.failed && u.checks > 0; console.log(`  ${n.padEnd(22)} ${out[n] ? 'passes alone' : 'LEANS on the ones before it' + (u && u.fails.length ? ': ' + u.fails[0].slice(0, 110) : '')} (${fmt(r.s)}, ${u ? u.checks : 0} checks)`); } }));
    const sorted = {}; for (const s of SECTIONS) sorted[s.name] = out[s.name]; sorted[SECTIONS[0].name] = true;
    fs.writeFileSync(path.join(T, 'sections.json'), JSON.stringify(sorted, null, 1)); console.log('wrote tests/sections.json'); process.exit(0);
  }
  // which units
  let units, why = null, note = '', owedNote = '';
  if (ONLY) { units = ONLY.split(',').map(s => s.trim()).filter(Boolean); const bad = units.filter(u => !kindOf(u)); if (bad.length) { console.log('not units: ' + bad.join(', ') + '\nunits: ' + ALL().concat('tq').join(', ')); process.exit(2); } note = 'the units named'; }
  else if (FAILED) { const last = readJson(path.join(T, 'last-run.json'), null); if (!last) { console.log('no tests/last-run.json: nothing has run yet'); process.exit(2); } units = last.results.filter(r => r.failedTimes > 0).map(r => r.name); note = 'what failed in the run of ' + last.at; if (!units.length) { console.log('nothing failed in the last run (' + last.at + ')'); process.exit(0); } }
  else if (CHANGED !== undefined) {
    const base = CHANGED || git('describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*').trim() || 'HEAD';
    const files = [...new Set([...git('diff', '--name-only', base).split('\n'), ...git('ls-files', '--others', '--exclude-standard').split('\n')].filter(Boolean))];
    const n = needs(files, base); units = n.units; why = n.why; note = files.length + ' file' + (files.length === 1 ? '' : 's') + ' changed since ' + base + (n.everything ? ' - ' + n.everything + ' is one of those that need EVERYTHING' : n.narrow ? ' - THE NARROW RUN: each big file\'s ring, what names it, the core; --wide for everything' : '');
    if (n.owed && !n.everything && !units.includes('silicon')) owedNote = '  OWED BEFORE A RELEASE (not in the narrow run): silicon and tq - ' + n.owed + ' changed (node tests/fast.js --only silicon,tq , or the whole suite)';
  } else { units = ALL(); note = 'everything'; }
  if (SHARD) { const m = /^(\d+)\/(\d+)$/.exec(SHARD), i = m ? +m[1] : 0, n = m ? +m[2] : 0; if (!m || i < 1 || i > n) { console.log('--shard i/n: i from 1 to n'); process.exit(2); }
    const sh = deal(units, n)[i - 1]; units = sh ? [...sh.solo, ...sh.units] : []; note += ', share ' + i + ' of ' + n; if (!units.length) { console.log('share ' + i + ' of ' + n + ': nothing to run'); process.exit(0); } }
  const total = units.reduce((a, u) => a + secondsOf(u), 0), parts = deal(units, JOBS), wall = Math.max(0, ...parts.map(p => p.s));
  console.log(`Propeller Bench - the fast run: ${units.length} of ${ALL().length} units (${note})`);
  console.log(`  about ${fmt(total)} of checks, in ${parts.length} part${parts.length === 1 ? '' : 's'} side by side: about ${fmt(wall)}` + (timings.at ? '' : '   (no tests/timings.json yet: the times are guesses)'));
  if (owedNote) console.log(owedNote);
  if (PLAN || why) for (const u of units) console.log(`    ${u.padEnd(30)} ${fmt(secondsOf(u)).padStart(8)}${why ? '   ' + (why.get(u) || '') : ''}`);
  if (PLAN) { parts.forEach((p, i) => console.log(`  part ${i + 1} (${fmt(p.s)}): ${[...p.solo, ...p.units].join(', ')}`)); process.exit(0); }
  if (!NO_BUILD) { const b = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build:web'], { cwd: ROOT, encoding: 'utf8', shell: process.platform === 'win32' }); if (b.status !== 0) { console.log('the build failed:\n' + (b.stdout || '') + (b.stderr || '')); process.exit(2); } }

  // the parts, side by side
  const t0 = Date.now(), results = new Map();
  const take = r => { for (const u of r.units) { const x = results.get(u.name) || { name: u.name, kind: u.kind, s: 0, checks: 0, tries: 0, failedTimes: 0, fails: [] }; x.tries++; x.s = Math.max(x.s, u.s); x.checks = Math.max(x.checks, u.checks); if (u.failed) { x.failedTimes++; for (const f of u.fails) if (!x.fails.includes(f)) x.fails.push(f); } results.set(u.name, x); } };
  await Promise.all(parts.map(async (p, i) => {
    for (const u of p.solo) { const r = await runPart([u], 'part ' + (i + 1)); take(r); console.log(`  part ${i + 1}: ${u} ${r.units[0].failed ? 'FAILED' : 'ok'} (${fmt(r.s)})`); }
    if (p.units.length) { const r = await runPart(p.units, 'part ' + (i + 1)); take(r); const bad = r.units.filter(u => u.failed); console.log(`  part ${i + 1}: ${r.units.length} units, ${bad.length ? bad.length + ' FAILED (' + bad.map(u => u.name).join(', ') + ')' : 'all ok'} (${fmt(r.s)})`); }
  }));
  // what failed: three times more, alone, nothing beside it
  const failed = () => [...results.values()].filter(r => r.failedTimes > 0);
  if (!NO_RETRY && failed().length) {
    console.log(`  ${failed().length} unit${failed().length === 1 ? '' : 's'} failed: each again, alone (three times; a unit of more than 90 s once)`);
    for (const f of failed()) for (let k = 0, n = f.s > 90 ? 1 : 3; k < n; k++) {      // (a long unit once more, a short one three times)
      // a section that leans on the ones before it is run with them
      let us = [f.name]; if (f.kind === 'section' && ALONE[f.name] === false) { const i = SECTIONS.findIndex(s => s.name === f.name); let j = i; while (j > 0 && ALONE[SECTIONS[j].name] === false) j--; us = SECTIONS.slice(j, i + 1).map(s => s.name); }
      const r = await runPart(us, 'again'); const mine = r.units.find(u => u.name === f.name) || { name: f.name, kind: f.kind, s: 0, checks: 0, failed: 1, fails: ['(no report)'] };
      take({ units: [mine] }); console.log(`    ${f.name}: ${mine.failed ? 'FAILED' : 'ok'} alone (${fmt(r.s)})`);
    }
  }
  const all = [...results.values()], real = all.filter(r => r.failedTimes === r.tries && r.failedTimes > 0), flaky = all.filter(r => r.failedTimes > 0 && r.failedTimes < r.tries);
  const checks = all.reduce((a, r) => a + r.checks, 0), wallS = (Date.now() - t0) / 1000;
  console.log(`\n${all.length} units, ${checks} checks in ${fmt(wallS)} (one after the other they are about ${fmt(all.reduce((a, r) => a + r.s, 0))})`);
  for (const r of flaky) console.log(`  FAILED ${r.failedTimes} OF ${r.tries} (passes alone - the load, or chance): ${r.name}\n      ${r.fails.slice(0, 4).join('\n      ')}`);
  for (const r of real) console.log(`  FAILED ${r.failedTimes} OF ${r.tries}: ${r.name}\n      ${r.fails.slice(0, 6).join('\n      ')}`);
  if (!real.length && !flaky.length) console.log('  all passed');
  fs.writeFileSync(path.join(T, 'last-run.json'), JSON.stringify({ at: new Date().toISOString(), note, seconds: +wallS.toFixed(1), units: all.length, checks, results: all, logs: OUT }, null, 1));
  // a whole run's times are the next run's plan
  { const old = readJson(path.join(T, 'timings.json'), { units: [] }), m = new Map(old.units.map(u => [u.name, u])); for (const r of all) if (r.s > 0 && r.failedTimes < r.tries) m.set(r.name, { name: r.name, kind: r.kind, s: r.s, checks: r.checks });
    fs.writeFileSync(path.join(T, 'timings.json'), JSON.stringify({ at: new Date().toISOString(), by: 'tests/fast.js', units: [...m.values()] }, null, 1)); }
  console.log(`(the parts' own output: ${OUT}; tests/last-run.json has the units)`);
  process.exit(real.length ? 1 : 0);
})();
