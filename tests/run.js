// ─────────────────────────────────────────────────────────────────────────────
//  Automatic checks for the browser build (dist/p2-bench.html).
//  Run:  node tests/run.js        (needs Playwright with Chromium: npm i -D playwright)
//  Exits with 1 if anything fails.
// ─────────────────────────────────────────────────────────────────────────────
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');
const DIST = 'file://' + path.join(root, 'dist', process.env.SPIN2_DIST || 'p2-bench.html');   // SPIN2_DIST=p2-bench.min.html tests the packed copy
const fixture = name => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');

let failed = 0, passed = 0;
// The stall watch: every section name printed and every check is progress; RUN_STALL seconds (150) without any
// means a step is waiting on something that will never come (an evaluate whose promise never settles has no timeout
// of its own). It says where - the section, the last check that finished, what each open page shows - and exits 3,
// rather than sitting there for good. The longest quiet stretch of a good run is printed at the end, to judge the limit by.
const STALL = (+process.env.RUN_STALL || 150) * 1000;
const stall = { section: '(start)', last: '(none)', t: Date.now(), longest: 0, where: '', ctx: null, timer: null };
function progress(what) {
  const now = Date.now();
  if (now - stall.t > stall.longest) { stall.longest = now - stall.t; stall.where = `${stall.section}: after "${stall.last.slice(0, 70)}"`; }
  stall.t = now; if (what) stall.last = what;
  clearTimeout(stall.timer); stall.timer = setTimeout(stalled, STALL);
}
async function stalled() {
  console.log(`\nSTALLED: nothing for ${STALL / 1000} s in section "${stall.section}"\n  last check finished: ${stall.last}\n  ${passed} passed, ${failed} failed so far`);
  const quick = (p, ms = 3000) => Promise.race([p, new Promise(r => setTimeout(() => r('(no answer)'), ms))]).catch(e => '(error: ' + String(e).slice(0, 80) + ')');
  for (const pg of stall.ctx ? stall.ctx.pages() : []) for (const f of pg.frames()) {
    const s = await quick(f.evaluate(() => ({ ask: [...document.querySelectorAll('.ui-ask button')].map(b => b.textContent).join('|') || null,
      tab: window.spin2project ? spin2project.active.name : null, tabs: window.spin2project ? spin2project.docs.length : null,
      sim: window.spin2vp2 ? !!spin2vp2.running : null, busy: window.spin2build ? !!spin2build.busy : null, focus: document.hasFocus(), vis: document.visibilityState })));
    console.log('  page', f.url().slice(-40), JSON.stringify(s));
  }
  process.exit(3);
}
{ const log = console.log; console.log = (...a) => { if (a.length === 1 && /^[a-z][\w ,'()+/-]*$/i.test(String(a[0]))) { progress(); stall.section = String(a[0]); stall.last = '(none in this section yet)'; } log(...a); }; }
function check(label, ok, detail) {
  progress(label);
  if (ok) { passed++; return; }
  failed++; if (unitNow) unitNow.fails.push(label.slice(0, 160));
  console.log(`  ✗ ${label}${detail !== undefined ? '\n      ' + JSON.stringify(detail) : ''}`);
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// ── (v235) WHAT TOOK HOW LONG, AND RUNNING A PART (tests/fast.js is the user of both) ──────────────────────────────
// Every section of this file and every checks module it calls is a UNIT: its seconds, its checks and its failures are
// written to tests/timings.json at the end of a WHOLE run (and to RUN_REPORT, a file, at the end of any run).
//   RUN_NO_MODULES=1        this file's own sections only, none of the modules (tests/mods.js runs those, in parts)
//   RUN_MODULES=a,b,c       only these modules of the list (their file names without .js), with the sections
const UNITS = [], RUN_NO_MODULES = !!process.env.RUN_NO_MODULES, RUN_MODULES = process.env.RUN_MODULES ? new Set(process.env.RUN_MODULES.split(',')) : null;
let unitNow = null;
const unitOpen = (name, kind) => { unitClose(); unitNow = { name, kind, t: Date.now(), passed: passed, failed: failed, fails: [] }; };
const unitClose = () => { if (!unitNow) return; const u = unitNow; unitNow = null; UNITS.push({ name: u.name, kind: u.kind, s: +((Date.now() - u.t) / 1000).toFixed(1), checks: passed + failed - u.passed - u.failed, failed: failed - u.failed, fails: u.fails }); };
//   RUN_NO_SECTIONS=1       none of this file's own sections (with RUN_MODULES: those modules alone)
//   RUN_SECTIONS=a,b        only these sections ('editor' is the first eight together: editing .. download)
const RUN_NO_SECTIONS = !!process.env.RUN_NO_SECTIONS, RUN_SECTIONS = process.env.RUN_SECTIONS ? new Set(process.env.RUN_SECTIONS.split(',')) : null;
const secOn = name => !RUN_NO_SECTIONS && (!RUN_SECTIONS || RUN_SECTIONS.has(name));
const sec = (name, group) => { if (!secOn(name)) return false; unitOpen(name, 'section'); if (!group) console.log(name); return true; };
const unit = file => async (...a) => {
  const name = file.replace(/^\.\//, '').replace(/\.js$/, '');
  if (RUN_NO_MODULES || RUN_MODULES && !RUN_MODULES.has(name)) return;
  const back = unitNow ? { name: unitNow.name, kind: unitNow.kind } : null;
  // (a module that THROWS - a wait that timed out, a page that went away - is one failed check and the run goes on:
  // before v235 it ended the whole run there, with every unit behind it not run)
  // A BROWSER CONTEXT OF ITS OWN for each module (v235): its localStorage is its own, so a module starts from the same
  // state whatever ran before it - in a whole run, in a part of one, or alone. (They shared one context before, and
  // one module's remembered window sizes were another's start: found when the modules were first run in two parts.)
  let ctxOwn = null; const ctxWas = stall.ctx;
  if (a[0] && a[0] === ctxWas && typeof makeCtx === 'function') { ctxOwn = await makeCtx(); a[0] = ctxOwn; stall.ctx = ctxOwn; }
  unitOpen(name, 'module');
  try { await require(file)(...a); }
  catch (e) { check(name + ': the module ran to its end', false, String((e && e.stack) || e).split('\n').slice(0, 6).join(' | ').slice(0, 700)); }
  finally { unitClose(); if (ctxOwn) { stall.ctx = ctxWas; await ctxOwn.close().catch(() => {}); } if (back) unitOpen(back.name, back.kind); }
};
let makeCtx = null;
function unitReport(whole) {
  unitClose();
  const merged = []; for (const u of UNITS) { const base = u.name, m = merged.find(x => x.name === base && x.kind === u.kind); if (m) { m.s = +(m.s + u.s).toFixed(1); m.checks += u.checks; m.failed += u.failed; m.fails.push(...u.fails); } else merged.push({ ...u, name: base }); }
  const out = { at: new Date().toISOString(), whole, passed, failed, units: merged };
  try { if (process.env.RUN_REPORT) fs.writeFileSync(process.env.RUN_REPORT, JSON.stringify(out, null, 1)); if (whole) fs.writeFileSync(path.join(__dirname, 'timings.json'), JSON.stringify(out, null, 1)); } catch (e) {}
}
// the Colour converter window's test program: NTSC-like matrix and carrier, SETCMOD = %<m>, DAC pins P16..P19 on cog
// 0's channels, the streamer feeding red / green / blue-ish / sync / blank words, 16 clocks a sample
const CSC_PROG = m => `CON _clkfreq = 200_000_000\nDAT org\n wrpin ##P_DAC_75R_2V | P_TT_01, #16 addpins 3\n dirh #16 addpins 3\n setcy ##$26_4B_0F_3C\n setci ##$2E_EB_E7_28\n setcq ##$10_D7_18_80\n setcfrq ##76_870_144\n setcmod #%${m}\n setxfrq ##$0800_0000\n` +
  `.l xcont ##X_IMM_1X32_4DAC8 | X_DACS_3_2_1_0 | 8, ##$FF00_0000\n xcont ##X_IMM_1X32_4DAC8 | X_DACS_3_2_1_0 | 8, ##$00FF_0000\n xcont ##X_IMM_1X32_4DAC8 | X_DACS_3_2_1_0 | 8, ##$4040_FF00\n xcont ##X_IMM_1X32_4DAC8 | X_DACS_3_2_1_0 | 4, ##$0000_0002\n xcont ##X_IMM_1X32_4DAC8 | X_DACS_3_2_1_0 | 4, ##$0000_0001\n jmp #.l\n`;

// pipes as 1-based line numbers: { open, end, kids, drop }
const PIPES = {
  'repeat-while.spin2': [
    { open: 5, end: 7, kids: [6], drop: false },          // if type → enter_element, quit
    { open: 3, end: 9, kids: [4, 5, 8], drop: true },     // repeat … while --size: runs down into the WHILE
    { open: 11, end: 13, kids: [12], drop: true },        // repeat … until
    { open: 17, end: 19, kids: [18], drop: true },        // nested repeat … while inside an IF
    { open: 16, end: 20, kids: [17], drop: false },       // the IF's pipe skips the WHILE and ends at quit
  ],
  'case-inline.spin2': [
    { open: 8, end: 9, kids: [], drop: false },                   // "$00 : enter_element(…)" → quit, from under $00
    { open: 19, end: 20, kids: [], drop: false },
    { open: 21, end: 23, kids: [22], drop: false },
    { open: 24, end: 26, kids: [25], drop: false },
    { open: 18, end: 24, kids: [19, 21], drop: false },
    { open: 27, end: 28, kids: [], drop: false },
    { open: 29, end: 30, kids: [], drop: false },
    { open: 15, end: 29, kids: [16, 17, 18, 27], drop: false },   // "$22 : repeat" body hangs from the REPEAT
    { open: 32, end: 33, kids: [], drop: false },                 // "'" : repeat until …" → next statement
    { open: 7, end: 35, kids: [8, 11, 13, 15, 32], drop: false }, // CASE: a tee per match, ends at OTHER
    { open: 3, end: 7, kids: [4, 5], drop: false },
  ],
  'case-other-if.spin2': [
    { open: 5, end: 6, kids: [], drop: false },
    { open: 10, end: 11, kids: [], drop: false },
    { open: 8, end: 10, kids: [9], drop: false },
    { open: 13, end: 14, kids: [], drop: false },
    { open: 20, end: 21, kids: [], drop: false },
    { open: 22, end: 23, kids: [], drop: false },
    { open: 18, end: 22, kids: [19, 20], drop: false },
    { open: 24, end: 25, kids: [], drop: false },
    { open: 29, end: 31, kids: [30], drop: false },
    { open: 27, end: 33, kids: [28, 29, 32], drop: true },        // repeat … while --size
    { open: 16, end: 27, kids: [17, 18, 24], drop: false },       // "other : if …" body hangs from the IF
    { open: 35, end: 36, kids: [], drop: false },
    { open: 16, end: 35, kids: [], drop: false },                 // OTHER's own pipe, from under "other" to the ELSE
    { open: 4, end: 16, kids: [5, 8, 13], drop: false },
    { open: 3, end: 4, kids: [], drop: false },
  ],
};

(async () => {
  // PW_CHANNEL=msedge / chrome: use an installed, signed browser (Windows Application Control can block
  // Playwright's own downloaded Chromium).
  const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
  // PW_OPFS_CHANNEL=chrome: the units that use the browser's private file system get an installed browser of their own. On GitHub's
  // machines Playwright's Chromium dies (SIGTRAP) at navigator.storage.getDirectory(); the installed Chrome does not, but is too slow there
  // for the rest of the suite.
  const opfsUnit = async (run) => { const ch = process.env.PW_OPFS_CHANNEL; if (!ch || ch === process.env.PW_CHANNEL) return run(ctx, DIST, check);
    const b = await chromium.launch({ channel: ch }); try { const c = await b.newContext({ viewport: { width: 1200, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true });
      await c.addInitScript(() => { window.__noDock = true; try { sessionStorage.setItem('spin2.dbgmore', '1'); } catch {} }); await run(c, DIST, check); } finally { await b.close().catch(() => {}); } };
  makeCtx = async () => { const c = await browser.newContext({ viewport: { width: 1200, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true }); await c.addInitScript(() => { window.__noDock = true; try { sessionStorage.setItem('spin2.dbgmore', '1'); } catch {} }); return c; };      // (v264: the suite's checks of the debug view were written for the WHOLE view - More is on for them; tests/dbgcol-checks.js checks the short view and the column)
  const ctx = await makeCtx();   // (v211: these checks place and drag FLOATING windows; the dock's own checks turn the automatic docking back on)
  stall.ctx = ctx;
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') pageErrors.push(m.text()); });
  const open = async () => { await page.goto(DIST); await page.waitForFunction(() => window.editor && window.styleSettings); };
  await open();
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const text = () => ev(() => editor.text);
  const setText = t => ev(t => { editor.setText(t); editor.focus(); }, t);
  const pipesOf = () => ev(() => editor._computeScopes().map(s => ({ open: s.open + 1, end: s.end + 1, kids: s.kids.map(k => k + 1), drop: s.drop })));

  // ── editing ──
  if (sec('editor', true)) {        // (v235) the first eight sections are one group: they share their declarations
  console.log('editing');
  await ev(() => spin2commands.new()); await ev(() => editor.focus());
  await page.keyboard.type('PUB go()'); await page.keyboard.press('Enter');
  await page.keyboard.type('repeat'); await page.keyboard.press('Enter');
  await page.keyboard.type('pinhigh(56)');
  check('auto-indent after PUB and REPEAT', (await text()) === 'PUB go()\n  repeat\n    pinhigh(56)', await text());
  for (let i = 0; i < 8; i++) await page.keyboard.press('Control+z');
  check('undo back to empty', (await text()) === '', await text());
  for (let i = 0; i < 8; i++) await page.keyboard.press('Control+y');
  check('redo everything', (await text()) === 'PUB go()\n  repeat\n    pinhigh(56)', await text());
  await setText('alpha beta\ngamma delta\nepsilon');
  await page.keyboard.press('Control+End'); await page.keyboard.press('Shift+ArrowUp'); await page.keyboard.press('Shift+Home');
  check('shift-select a line', (await ev(() => editor.selectionText)) === 'gamma delta\nepsilon');
  await page.keyboard.press('Tab');
  check('tab indents selected lines', (await text()) === 'alpha beta\n  gamma delta\n  epsilon', await text());
  await page.keyboard.press('Shift+Tab');
  check('shift-tab outdents them', (await text()) === 'alpha beta\ngamma delta\nepsilon', await text());
  const codec = await ev(() => {
    const out = {};
    for (const [enc, bom, eol] of [['utf-8', false, '\n'], ['utf-8', true, '\r\n'], ['utf-16le', true, '\r\n'], ['windows-1252', false, '\n']]) {
      const src = 'PUB x()\n  y := "café ±"';
      const d = Codec.decode(Codec.encode(src, { encoding: enc, bom, eol }));
      out[enc + (bom ? '+bom' : '')] = d.text === src && d.encoding === enc && d.eol === eol;
    }
    return out;
  });
  check('files keep their encoding and line endings', Object.values(codec).every(Boolean), codec);

  // ── find / replace ──
  console.log('find / replace');
  await setText('count := 1\nCount++\nrecount := count');
  await ev(() => { editor.setSelection({ line: 0, ch: 0 }); });
  check('find all (any case)', (await ev(() => editor.findAll('count').length)) === 4);
  await ev(() => editor.setFindCase(true));
  check('find all (match case)', (await ev(() => editor.findAll('count').length)) === 3);
  const n = await ev(() => editor.replaceAll('count', 'tally'));
  check('replace all', n === 3 && (await text()) === 'tally := 1\nCount++\nretally := tally', await text());
  await ev(() => editor.undo());
  check('one undo restores replace all', (await text()) === 'count := 1\nCount++\nrecount := count', await text());
  await ev(() => { editor.setFindCase(false); editor.setSelection({ line: 0, ch: 0 }); editor.findNext('count'); editor.replaceNext('count', 'n'); });
  check('replace one, then move on', (await text()).startsWith('n := 1\nCount++'), await text());
  await ev(() => editor.setFindCase(false));
  await setText('t := 1\nrepeat t\n  count += t_x + t\nst := t');
  await ev(() => editor.setFindWord(true));
  const words = await ev(() => editor.findAll('t').map(h => h.line + ':' + h.ch).join(' '));
  check('find whole words', words === '0:0 1:7 2:17 3:6', words);
  await ev(() => { editor.setSelection({ line: 3, ch: 7 }); editor.findNext('t', true); });
  check('find whole words backwards', (await ev(() => editor.sel.head.line + ':' + editor.sel.anchor.ch)) === '3:6');
  const wn = await ev(() => editor.replaceAll('t', 'k'));
  check('replace all whole words', wn === 4 && (await text()) === 'k := 1\nrepeat k\n  count += t_x + k\nst := k', await text());
  await ev(() => editor.setFindWord(false));
  // the Find bar's count follows edits made while it is open
  await ev(() => { editor.setText('aa bb aa'); spin2commands.find(); const i = document.getElementById('find-input'); i.value = 'aa'; i.dispatchEvent(new Event('input')); });
  const c1 = await ev(() => document.getElementById('find-count').textContent);
  await ev(() => { editor.setSelection({ line: 0, ch: 8 }); editor.insertText(' aa'); });
  await page.waitForTimeout(100);
  const c2 = await ev(() => document.getElementById('find-count').textContent);
  await ev(() => editor.undo()); await page.waitForTimeout(100);
  const c3 = await ev(() => document.getElementById('find-count').textContent);
  check('find: the count updates as the text changes while the bar is open', c1 === '2 found' && c2 === '3 found' && c3 === '2 found', [c1, c2, c3]);
  await ev(() => spin2commands.closeFind());

  // ── lexer ──
  console.log('lexer');
  const kinds = await ev(src => {
    editor.setText(src);
    const want = {};
    editor.buf.lines.forEach((l, i) => editor.lex[i].tokens.forEach(t => { want[l.slice(t.s, t.e) + '@' + (i + 1)] = editor.kindOf(t); }));
    return want;
  }, [
    'CON  STRUCT point(x, y)',
    'VAR  long a, b',
    '     ^point p_pt',
    'PUB  go(^BYTE s) | n',
    '  p_pt.x := n',
    'DAT',
    'tbl   fvar  1, 200',
    '      orgh',
    'PRI  put(symbol, size) | color',
    '  color := size',
  ].join('\n'));
  const expectKinds = {
    'point@1': 'structDecl', 'x@1': 'structMember', 'a@2': 'varDecl_long', 'b@2': 'varDecl_long',
    'point@3': 'structType', 'p_pt@3': 'ptr_var_struct', 's@4': 'ptr_local_byte', 'n@4': 'localDecl_long',
    'p_pt@5': 'ptr_var_struct', 'x@5': 'structMember', 'tbl@7': 'datDecl_byte', 'fvar@7': 'storage_fvar', 'orgh@8': 'pasmDirective',
    'size@9': 'paramDecl_long', 'color@9': 'localDecl_long', 'size@10': 'paramRef_long',   // DEBUG display words are free as names
  };
  for (const [k, v] of Object.entries(expectKinds)) check(`"${k.split('@')[0]}" on line ${k.split('@')[1]} is ${v}`, kinds[k] === v, kinds[k]);

  // ── pipes ──
  console.log('pipes');
  for (const [file, want] of Object.entries(PIPES)) {
    await setText(fixture(file));
    const got = await pipesOf();
    check(`pipes in ${file}`, same(got, want), got);
  }
  await setText(fixture('case-inline.spin2'));
  const spaces = await pipesOf();
  await setText(fixture('case-inline-tabs.spin2'));
  check('tab-indented copy gives the same pipes', same(await pipesOf(), spaces));
  await ev(() => spin2commands.loadDemo());
  const demo = await pipesOf();
  check('demo: IF with a "..." condition ends at pinhigh', demo.some(s => s.open === 49 && s.end === 51 && !s.kids.length));
  check('demo: CASE ends at OTHER', demo.some(s => s.open === 54 && s.end === 61 && same(s.kids, [55, 57])));

  // ── Styles panel ──
  console.log('styles panel');
  await ev(() => localStorage.clear());
  await open();
  await ev(() => styleSettings.toggle(true));
  check('panel opens', !(await ev(() => document.getElementById('stylepanel').hidden)));
  await ev(() => { const G = styleSettings.current.groups; G.k_flow.colors = ['#123456', '#abcdef']; G.k_flow.glow.on = false; styleSettings._changed('k_flow'); });
  check('a change shows at once', same(await ev(() => editor.theme.styles.flow.fill), ['#123456', '#abcdef']));
  await ev(() => styleSettings.save());
  const stored = await ev(() => JSON.parse(localStorage.getItem('p2-bench.styles.v1')));
  check('save stores only what changed', same(Object.keys(stored.groups), ['k_flow']), stored);
  await open();
  check('saved look comes back after reload', same(await ev(() => editor.theme.styles.flow.fill), ['#123456', '#abcdef']));
  await ev(() => { styleSettings.copyLook('k_flow'); styleSettings.pasteLook('p_dir'); });
  check('copy / paste a look', same(await ev(() => editor.theme.styles.storage.fill), ['#123456', '#abcdef']));
  await ev(() => styleSettings.revert());
  check('revert drops the unsaved paste', !same(await ev(() => editor.theme.styles.storage.fill), ['#123456', '#abcdef']));
  await ev(() => { styleSettings.current.groups.pv_byte.badge = true; styleSettings._changed('pv_byte'); });
  check('pointer groups are separate', (await ev(() => !!editor.theme.styles.ptr_var_byte.badge && !editor.theme.styles.varRef_byte.badge)));
  await ev(() => { styleSettings.current.bands.pri = ['#220022', '#330033']; styleSettings._changed('sec_pri'); });
  check('section shades change', same(await ev(() => editor.theme.blockBands.pri), ['#220022', '#330033']));
  const diff = await ev(() => styleSettings._diff());
  await ev(() => { styleSettings.resetAll(); styleSettings.save(); });
  check('defaults restore the built-in look', !same(await ev(() => editor.theme.styles.flow.fill), ['#123456', '#abcdef']));
  await ev(d => { styleSettings._load(d); styleSettings.applyAll(); }, diff);
  check('import brings a look back', same(await ev(() => editor.theme.styles.flow.fill), ['#123456', '#abcdef']) &&
    same(await ev(() => editor.theme.blockBands.pri), ['#220022', '#330033']));
  await ev(() => { styleSettings.resetAll(); styleSettings.save(); localStorage.clear(); });

  // ── plain view ──
  console.log('plain view');
  await ev(() => editor.togglePlain(true));
  check('plain view: every word plain white', await ev(() => editor.style('flow').fill === '#ffffff' && !editor.style('flow').fringe));
  await ev(() => editor.togglePlain(false));
  check('colour view comes back', await ev(() => editor.style('flow').fill !== '#ffffff'));

  // ── compiling (PNut-TS on a background thread) ──
  console.log('compile');
  const build = async () => { await ev(() => spin2build.compile()); return ev(() => ({ ok: spin2build.last.ok, bytes: spin2build.last.binary ? spin2build.last.binary.length : 0, missing: spin2build.last.missing, rows: spin2build.last.rows, diags: editor.diagnostics, status: document.getElementById('bp-status').textContent, worker: !!spin2compiler.worker })); };
  await setText('CON _clkfreq = 200_000_000\n\nPUB main() | i\n  repeat\n    repeat i from 56 to 63\n      pintoggle(i)\n      waitms(100)\n');
  let r = await build();
  check('compile: a small program builds', r.ok && r.bytes > 1000, r);
  check('compile: on a background thread', r.worker);
  check('compile: no marks after a clean build', !r.diags.length);
  await ev(() => { document.getElementById('bp-debug').checked = true; });
  const dbg = await build();
  check('compile: DEBUG makes a bigger image', dbg.ok && dbg.bytes > r.bytes, [r.bytes, dbg.bytes]);
  await ev(() => { document.getElementById('bp-debug').checked = false; });
  await setText('PUB main()\n  x := 3\n');
  r = await build();
  check('compile: an error is reported and marked on its line', !r.ok && r.diags.length === 1 && r.diags[0].line === 1 && r.status.includes('1 error'), r);
  await ev(() => { const p = { line: 0, ch: 0 }; editor.buf.replace(p, p, '\n', { anchor: p, head: p }); });
  check('compile: the mark follows its line when lines are added above', (await ev(() => editor.diagnostics[0].line)) === 2);
  await ev(() => { const p = { line: 2, ch: 2 }; editor.buf.replace(p, p, 'z', { anchor: p, head: p }); });
  check('compile: editing the marked line clears its mark', (await ev(() => editor.diagnostics.length)) === 0);
  await setText('OBJ\n  m : "mathlib"\n\nPUB main() | r\n  r := m.twice(21)\n');
  r = await build();
  check('compile: names the OBJ files it needs', !r.ok && r.missing.join() === 'mathlib.spin2', r.missing);
  await ev(() => spin2build.addFile('MathLib.spin2', new TextEncoder().encode('PUB twice(x) : y\n  y := x * 2\n')));
  r = await build();
  check('compile: builds once the OBJ file is added (any case)', r.ok, r.rows);
  check('compile: dependency scan reads OBJ, FILE and #include', await ev(() => spin2Dependencies('OBJ a : "x"\n  b[2] : "lib/y.spin2" \' "no"\n{ c : "z" }\nDAT f file "font.bin"\n#include "inc"\n').join() === 'x.spin2,lib/y.spin2,font.bin,inc.spin2'));
  await ev(() => spin2commands.loadDemo());
  r = await build();
  check('compile: the demo needs only its two OBJ files', r.missing.join() === 'jm_serial.spin2,jm_math.spin2', r.missing);
  await ev(() => { spin2build.addFile('jm_serial.spin2', new TextEncoder().encode('PUB start(b)\nPUB str(p)\n')); spin2build.addFile('jm_math.spin2', new TextEncoder().encode('PUB null()\n')); });
  r = await build();
  check('compile: the demo builds', r.ok, r.rows);
  await ev(() => spin2build.reset());

  // ── downloading to a pretend P2 (tests/fake-p2.js stands in for Web Serial and the chip) ──
  console.log('download');
  {
    const page2 = await ctx.newPage();
    page2.on('pageerror', e => pageErrors.push('download page: ' + e.message));
    await page2.addInitScript({ path: require('path').join(__dirname, 'fake-p2.js') });
    await page2.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} });   // (a fresh editor, not the tabs the first page left)
    await page2.goto(DIST); await page2.waitForFunction(() => window.editor && window.spin2download);
    const ev2 = (fn, arg) => page2.evaluate(fn, arg);
    const prog = 'CON _clkfreq = 200_000_000\n\nPUB main() | i\n  repeat\n    pintoggle(56)\n    waitms(100)\n';
    await ev2(p => editor.setText(p), prog);
    await ev2(() => spin2download.loadRam());
    await page2.waitForTimeout(100);
    let d = await ev2(() => ({ status: document.getElementById('bp-status').textContent, ram: __fakeP2.ram && Array.from(__fakeP2.ram), bin: Array.from(spin2build.last.binary), term: document.getElementById('term-out').textContent, view: spin2build.view, opens: __fakeP2.opens }));
    const sum = b => { let s = 0; for (let o = 0; o < b.length; o += 4) s = (s + (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24)) >>> 0; return s; };
    check('download: RAM load succeeds', /loaded into RAM/.test(d.status), d.status);
    check('download: the P2 received the program plus a checksum long summing to "Prop"', d.ram && d.ram.length === ((d.bin.length + 3) & ~3) + 4 && d.bin.every((v, i) => d.ram[i] === v) && sum(d.ram) === 0x706F7250);
    check('download: at 2,000,000 baud', d.opens[0] === 2000000, d.opens);
    check('download: the terminal shows what the program prints', d.view === 'terminal' && d.term.includes('Hello from the P2'), d.term);
    // (v262-pre4; Chip, 25 Dec 22:39, rule 9: "all agreed") after Load RAM the P2's port STAYS OPEN AND LISTENING, as the P1's does - it was released unless DEBUG was ticked
    check('download: without DEBUG the port stays open and listening after the load, as the P1\'s does (the button reads Disconnect)', await ev2(() => spin2download.serial.isOpen && document.getElementById('term-disconnect').textContent === 'Disconnect'));
    await page2.evaluate(() => document.getElementById('term-disconnect').click()); await page2.waitForTimeout(50);
    const shut342 = await ev2(() => !spin2download.serial.isOpen && document.getElementById('term-disconnect').textContent === 'Connect');
    await page2.evaluate(() => document.getElementById('term-disconnect').click()); await page2.waitForTimeout(50);
    check('download: Disconnect lets the port go and Connect opens it again', shut342 && await ev2(() => spin2download.serial.isOpen && document.getElementById('term-disconnect').textContent === 'Disconnect'), shut342);
    await page2.click('#term-out'); await page2.keyboard.type('hi'); await page2.keyboard.press('Enter');
    check('download: typing in the terminal goes to the P2', (await ev2(() => __fakeP2.typed)) === 'hi\r');
    const compiles = await ev2(() => spin2build.last.stamp);
    await ev2(() => spin2download.loadFlash());
    d = await ev2(() => ({ status: document.getElementById('bp-status').textContent, flash: __fakeP2.flash && Array.from(__fakeP2.flash), bin: Array.from(spin2build.last.binary), loader: Array.from(spin2build.last.flashLoader), stamp: spin2build.last.stamp }));
    check('download: unchanged source is not compiled again', d.stamp === compiles);
    check('download: flash load sends the flash loader, then the program', /loaded into flash/.test(d.status) && d.flash && d.flash.length === d.loader.length + ((d.bin.length + 3) & ~3)
      && d.loader.slice(12).every((v, i) => d.flash[12 + i] === v) && d.bin.every((v, i) => d.flash[d.loader.length + i] === v), d.status);
    check('download: the flash image sums to zero (the loader checks it)', d.flash && sum(d.flash) === 0);
    check('download: the loader\'s DEBUG long is a NOP without DEBUG', d.flash && d.flash.slice(8, 12).every(v => v === 0));
    await ev2(() => { __fakeP2.mode = 'corrupt'; return spin2download.loadRam(); });
    check('download: a corrupted transfer is reported', /checksum error/.test(await ev2(() => document.getElementById('bp-status').textContent)));
    await ev2(() => { __fakeP2.mode = 'absent'; return spin2download.loadRam(); });
    check('download: no P2 on the port is reported', /No Propeller 2 answered/.test(await ev2(() => document.getElementById('bp-status').textContent)));
    await ev2(() => { __fakeP2.mode = 'ok'; document.getElementById('bp-debug').checked = true; });
    await ev2(() => spin2download.loadFlash());
    d = await ev2(() => ({ flash: Array.from(__fakeP2.flash), loader: Array.from(spin2build.last.flashLoader), debug: spin2build.last.debug }));
    const l8 = d.loader[8] | d.loader[9] << 8 | d.loader[10] << 16 | d.loader[11] << 24, f8 = d.flash[8] | d.flash[9] << 8 | d.flash[10] << 16 | d.flash[11] << 24;
    check('download: DEBUG flash load recompiles and points the loader at DEBUG pin 62', d.debug && (f8 >>> 0) === ((l8 | 62) >>> 0) && sum(d.flash) === 0);
    await page2.close();
    const page3 = await ctx.newPage();
    await page3.addInitScript(() => Object.defineProperty(navigator, 'serial', { value: undefined }));
    await page3.goto(DIST); await page3.waitForFunction(() => window.spin2download);
    await page3.evaluate(() => spin2download.loadRam());
    check('download: browsers without serial support get an explanation', /no serial-port support/.test(await page3.evaluate(() => document.getElementById('bp-status').textContent)));
    await page3.close();
  }
  }        // (the editor group)
  {        // (v235) THE MODULES: each a unit - see unit() - with or without this file's own sections
    // the serial port's faults (P2-Serial-Reliability.md, v137): stale streams, overruns, a stalled driver, ...
    await unit('./serial-faults.js')(ctx, DIST, check);
    await unit('./term-checks.js')(ctx, DIST, check);      // (v230) the Terminal's text in blocks: a frame's cost with 400,000 characters in it
    // the Virtual P2's DEBUG section and the step-into switches (v142)
    await unit('./debug-section.js')(ctx, DIST, check);
    await unit('./psram-checks.js')(ctx, DIST, check);
    await unit('./psram-drv-checks.js')(ctx, DIST, check);  // (v245) a user's report: _RET_ on a PUSH or POP moves the stack once; a clocked pad registers a smart pin's output too
    await unit('./flash-checks.js')(ctx, DIST, check);
    await unit('./sd-checks.js')(ctx, DIST, check);
    await unit('./usbkbd-checks.js')(ctx, DIST, check);     // (v258-pre3) a USB keyboard on a pin pair: enumeration, reports, the LEDs, the Board line
    await unit('./hyper-checks.js')(ctx, DIST, check);      // (v258-pre5) the HyperRAM / HyperFlash board on a pin group: both chips, rogloh's driver, the demo, the window
    await unit('./boot-checks.js')(ctx, DIST, check);
    await unit('./pc-input-checks.js')(ctx, DIST, check);
    await unit('./p1-compile-checks.js')(ctx, DIST, check);
    await unit('./p1-load-checks.js')(ctx, DIST, check);
    await unit('./stop-idle-checks.js')(ctx, DIST, check);   // (v267-pre7) the REAL side's Stop puts the chip to rest: the idle program into RAM (RCSLOW, every cog stopped), the port let go; both chips
    await unit('./p1-virtual-checks.js')(ctx, DIST, check);
    await unit('./p1-debug-checks.js')(ctx, DIST, check);
    await unit('./p1-spin-checks.js')(ctx, DIST, check);
    await unit('./asw-checks.js')(ctx, DIST, check);
    await unit('./bb-parts258-checks.js')(ctx, DIST, check);      // (v258-pre1: the toggle with two throws, the phototransistor, a model's name for any part, the dc generator's 0.1 ohm)
    await unit('./bb-amps-checks.js')(ctx, DIST, check);          // (v258-pre2: the op-amp, the comparators and the regulator against known figures)
    await unit('./bb-pwm-checks.js')(ctx, DIST, check);
    await unit('./p1-silicon-checks.js')(ctx, DIST, check);
    await unit('./bjt-checks.js')(ctx, DIST, check);
    await unit('./fet-checks.js')(ctx, DIST, check);   // (v239) MOSFETs and parts by number: the square law from a data sheet's figures, both chips' solvers, a program's own part lines
    await unit('./kb-corrections-checks.js')(ctx, DIST, check);   // (v241) the P2 Knowledge Base's pack carries tools/kb-corrections.js (after a branch: four clocks, not five)
    await unit('./shape-checks.js')(ctx, DIST, check);   // (v247) one shape: every field of the chips, cogs and smart pins from the constructor on - what keeps the simulators fast
    await unit('./sub-checks.js')(ctx, DIST, check);   // (v241) sub-circuits in the breadboard block: sub NAME nodes ... end, each use expanded into parts (U1.R1), both chips' solvers, the window
    await unit('./lpin-checks.js')(ctx, DIST, check);   // (v242) any pin of an add-on on a chip pin or a node: a logic pin on a breadboard node (levels from its volts, 25 ohm out), a volts pin on a chip pin, both chips
    await unit('./rnd-checks.js')(ctx, DIST, check);    // (v242-pre3) the Hub window's RND box: the generator's 64 bits and each cog's GETRND at the window's clock
    await unit('./memwheel-checks.js')(ctx, DIST, check);   // (v242-pre5) the Memory window answers the mouse wheel everywhere; the cog arrows together at the right of the cog box
    await unit('./mempoke-checks.js')(ctx, DIST, check);    // (v242-pre6) the Memory window writes memory (a cog's register, its LUT, the hub a byte at a time), both chips; each write seen to work
    await unit('./status-checks.js')(ctx, DIST, check);     // (v242-pre8) add-on status and notes: declared internal state followed by the simulator, read and checked by an AI, shown to the person; both chips
    await unit('./board-checks.js')(ctx, DIST, check);      // (v242-pre10) a board of several chips: P1s and P2s wired together, a shared bus with who sent each byte, contention, ten chips, the test_board tool
    await unit('./system-checks.js')(ctx, DIST, check);     // (v245-pre1) the system of chips, part 1: each chip's program compiled with _CHIP_ID, _CHIP_<NAME> and its chip line's symbols; both compilers take NAME=value from outside
    await unit('./listen-p2-checks.js')(ctx, DIST, check);  // (v242-pre25) Listen for the P2's digital pins: a PWM, an NCO in duty mode, a toggled pin, averaged
    await unit('./listen-p1-checks.js')(ctx, DIST, check);  // (v242-pre11) Listen for the P1: a pin's digital output averaged (duty mode, PWM); the P2's inside-the-chip order
    await unit('./p1-exec-checks.js')(ctx, DIST, check);    // (v242-pre20) the P1's Executor window: a PASM cog's instruction in hand, a Spin cog's interpreter and its calls
    await unit('./inductor-checks.js')(ctx, DIST, check);
    await unit('./solver-checks.js')(ctx, DIST, check);
    await unit('./memfile-checks.js')(ctx, DIST, check);
    await unit('./memtool-checks.js')(ctx, DIST, check);
    await unit('./scope-block-checks.js')(ctx, DIST, check);
    await unit('./sdcard-checks.js')(ctx, DIST, check);
    await unit('./hv-checks.js')(ctx, DIST, check);
    await unit('./step3-checks.js')(ctx, DIST, check);
    await unit('./assistant-p1-checks.js')(ctx, DIST, check);
    await unit('./app-guide-checks.js')(ctx, DIST, check);
    await unit('./assistant-board-checks.js')(ctx, DIST, check);
    await unit('./assistant-live-checks.js')(ctx, DIST, check);
    await unit('./bench-api-checks.js')(ctx, DIST, check);
    await unit('./assistant-boot-checks.js')(ctx, DIST, check);
    await unit('./hubset-reset-checks.js')(ctx, DIST, check);     // (v260-pre3) HUBSET's hard reset reboots the Virtual P2
    await unit('./appmap-profile-checks.js')(ctx, DIST, check);     // (v260-pre5) the profile's figures in the app map: entries and clocks per method
    await unit('./sd-native-checks.js')(ctx, DIST, check);     // (v260-pre6) the SD card on its own bus, the reference driver
    await unit('./names-memory-checks.js')(ctx, DIST, check);     // (v260-pre7) a name's menu, writable locals, the Memory window's names
    await unit('./frontdoor-checks.js')(ctx, DIST, check);
    await unit('./help-checks.js')(ctx, DIST, check);
    await unit('./popout-checks.js')(ctx, DIST, check);
    await unit('./scope-more-checks.js')(ctx, DIST, check);
    await unit('./pst-checks.js')(ctx, DIST, check);
    await unit('./addon-fit-checks.js')(ctx, DIST, check);
    await unit('./start-checks.js')(ctx, DIST, check);
    await unit('./board-p2-checks.js')(ctx, DIST, check);
    await unit('./board-mem-checks.js')(ctx, DIST, check);     // (v256-pre3) the AI writes the board's flash / EEPROM, asked each time
    await unit('./fast-serial-checks.js')(ctx, DIST, check);
    await unit('./scope-drag-checks.js')(ctx, DIST, check);
    await unit('./dock-checks.js')(ctx, DIST, check);
    await unit('./side-grip-checks.js')(ctx, DIST, check);     // (v260-pre17) the divider at the left of a debugger's panel
    await unit('./dbgcol-checks.js')(ctx, DIST, check);     // (v264) the stopped cog's column beside the code, and the short view of a Spin stop
    await unit('./panes-checks.js')(ctx, DIST, check);     // (v264-pre4) the four panes under the control row, their dividers and detach buttons; the one Pause / Continue button
    await unit('./p1-others-checks.js')(ctx, DIST, check);     // (v264-pre5) Show serial data from other pins, on the Virtual P1: a bit-banged pin is found by its bit time
    await unit('./toolscol-checks.js')(ctx, DIST, check);     // (v264-pre5) the Tools column comes when it is asked for: the switch goes by what is seen; no pane shown is no bar
    await unit('./mapshare-checks.js')(ctx, DIST, check);     // (v265-pre3) with the app map open, the stopped cog's state is the map's lower part: one side column
    await unit('./memstill-checks.js')(ctx, DIST, check);     // (v265-pre4) a Memory window stands still: the names' column at all times, the bytes standing through a move, the scroll bar
    await unit('./memrows-checks.js')(ctx, DIST, check);      // (v269-pre2) a window of memory is dragged taller for more rows: Memory on both chips, the Flash and PSRAM windows; kept; a short screen
    await unit('./eeprom-win-checks.js')(ctx, DIST, check);      // (v269-pre3) the P1 board's EEPROM is a window on the Flash window's pattern: the model's transfers, no run, a boot, its files, its rows
    await unit('./css-names-checks.js')(ctx, DIST, check);      // (v269-pre4) the app's named colours, sizes and corners (the audit's 42): the theme maker reads a name's role; a name is used in its role only
    await unit('./trail-density-checks.js')(ctx, DIST, check);      // (v269-pre5) the Fly trail's density: by the name's size, and by what the machine manages (spin2trail.q, kept)
    await unit('./narrow-row-checks.js')(ctx, DIST, check);      // (v269-pre8) the control row at 800 px (the audit's 50): one line of buttons for the Virtual chips, and from 940 px up as it was
    await unit('./real-bar-checks.js')(ctx, DIST, check);      // (v269-pre10) the real P1's stopped-cog column has no bar: More after its cog chips, nothing above them at a PASM stop; the Virtual P1's bar as it was
    await unit('./pasm-order-checks.js')(ctx, DIST, check);      // (v269-pre11) a PASM cog's stop is in one order on the three chips: the code, PASM (PC, flags), the DAT labels, the cog's own registers last
    await unit('./bb-held-checks.js')(ctx, DIST, check);  // (v267-pre11) a part held by hand stays so when an older report arrives from the run; both chips
    await unit('./dds-queue-checks.js')(ctx, DIST, check); // (v267-pre12) a streamer DDS command buffered behind one that never ends does not stop the run (the fault fixed in v267-pre9)
    await unit('./codes-checks.js')(ctx, DIST, check);    // (v267-pre10) any character into the editor: codes: true (a character written \\u{F017}, in and out), bench_open { path }
    await unit('./press-checks.js')(ctx, DIST, check);    // (v267-pre14) press and arrange: an AI works the page as a person does - controls by name, a part held, the windows placed
    await unit('./look-checks.js')(ctx, DIST, check);     // (v267-pre5) look: what the person sees, for an AI - the map, the faults, a window's words, the picture on their leave; the write-watch for an AI
    await unit('./fields-checks.js')(ctx, DIST, check);     // (v260-pre33) the fields a value is typed into: the panel's on the Virtual chips, the Memory address, the number fields
    await unit('./shortscreen-checks.js')(ctx, DIST, check);     // (v260-pre38) batch 4: the top bar at 1280, the panel's 45%, a strip window's "?"
    await unit('./addon-look-checks.js')(ctx, DIST, check);     // (v260-pre39) batch 5: the app's controls, font and theme in every add-on's page; Bench.fit, Bench.look; no empty band
    await unit('./lane-2-values-checks.js')(ctx, DIST, check);     // (v261-pre2) the comfort audit, stage 1: lane 2 - a value's box, its field, the name menu, an array's pane (rules A..M)
    await unit('./lane-2-gutter-checks.js')(ctx, DIST, check);     // (v261-pre2) the comfort audit, stage 1: lane 2 - the gutter and the breakpoint's menu
    await unit('./lane-2-panels-checks.js')(ctx, DIST, check);     // (v261-pre2) the comfort audit, stage 1: lane 2 - Styles and Find / Replace
    await unit('./lane-2-editor-checks.js')(ctx, DIST, check);     // (v261-pre2) the comfort audit, stage 1: lane 2 - the code, the completion list, the diagram tools
    await unit('./lane-2-real-p1-checks.js')(ctx, DIST, check);     // (v261-pre2) the comfort audit, stage 1: lane 2 - the same on the real P1 (the simulated board), seven cogs in one method
    await unit('./lane-5-breadboard-checks.js')(ctx, DIST, check);     // (v261-pre2) the comfort audit, stage 1: lane 5 - the Breadboard window
    await unit('./lane-5-addons-checks.js')(ctx, DIST, check);     // (v261-pre2) the comfort audit, stage 1: lane 5 - the Add-ons window, the code window, an add-on's window frame
    await unit('./lane-5-board-checks.js')(ctx, DIST, check);     // (v261-pre2) the comfort audit, stage 1: lane 5 - Chips... and Boot from...
    await unit('./lane-6-comfort-checks.js')(ctx, DIST, check);     // (v261-pre2) the comfort audit, stage 1: lane 6 - the menus, the tabs, the app's boxes, the messages, AI Access, Getting Started
    await unit('./lane-3-debugger-checks.js')(ctx, DIST, check);     // (v261-pre3) the comfort audit, stage 2: lane 3 - the debugger's panel, the run bars, the app map, the dividers, the call path, on the three chips
    { const c4 = await browser.newContext({ viewport: { width: 1920, height: 1080 } });      // (v261-pre3) a context of its own: the suite's has window.__noDock, under which no window's kept place is given back - and that is one of the things this unit holds
      try { await unit('./lane-4-comfort-checks.js')(c4, DIST, check); } finally { await c4.close().catch(() => {}); } }     // (v261-pre3) the comfort audit, stage 2: lane 4 - the chip windows and instruments: still, targets, a number's forms, the title bar, a kept place
    await unit('./lane-6-keys-checks.js')(ctx, DIST, check);     // (v261-pre3) the comfort audit, stage 2: lane 6 - the Ctrl shortcuts wherever the keyboard is, Ctrl+B, Ctrl+M, the Find bar by keyboard
    await unit('./lane-2-codemenu-checks.js')(ctx, DIST, check);     // (v261-pre4) the comfort audit, stage 3: lane 2 - the code's own right-click menu (Cut, Copy, Paste, Select all; in a run the name's entries over them)
    await unit('./lane-2-widebox-checks.js')(ctx, DIST, check);     // (v261-pre4) the comfort audit, stage 3: lane 2 - values that do not fit their line (eight cogs, two names on a line)
    await unit('./lane-2-textmenu-checks.js')(ctx, DIST, check);     // (v261-pre5) the comfort audit, stage 4: lane 2 - the menu a typing box has (Cut, Copy, Paste, Select all), the app's own
    await unit('./lane-2-newcomer-checks.js')(ctx, DIST, check);     // (v261-pre6) the comfort audit, stage 5: lane 2 - what the newcomer met in the editor and Values
    await unit('./lane-5-live-checks.js')(ctx, DIST, check);     // (v261-pre6) the comfort audit, stage 5: lane 5 - the Breadboard's live run
    await unit('./lane-6-newcomer-checks.js')(ctx, DIST, check);     // (v261-pre6) the comfort audit, stage 5: lane 6 - what the newcomer met in Getting Started, the tabs and the top bar
    await unit('./lane-8-guide-checks.js')(ctx, DIST, check);     // (v261-pre6) the comfort audit, stage 5: lane 8 - the guides' claims held against the page
    await unit('./lane-6-front-checks.js')(ctx, DIST, check);     // (v262-pre1) lane 6 - the debug keys follow the debugger in front; the REAL side's Stop always shown
    await unit('./lane-6-bar-checks.js')(ctx, DIST, check);       // (v262-pre2) lane 6 - the top bar holds still when Stop lights
    await unit('./lane-6-agreed-checks.js')(ctx, DIST, check);    // (v262-pre4) lane 6 - his words of 22:39: the port button's word, Edit's four, F1 for the file's chip, the P2's port stays open
    await unit('./stall-notice-checks.js')(ctx, DIST, check);     // (v263-pre4) a P2 on a WCH adapter that asked steadily and fell silent: one line, once a load, no byte
    await unit('./write-watch-checks.js')(ctx, DIST, check);      // (v263-pre5) the write-watch on both Virtual chips: stop or log at a write to hub, a cog register, the P2's LUT - which cog wrote; value and mask; several at once
    await unit('./lane-11-xbyte-guide-checks.js')(ctx, DIST, check);      // (v263-pre6) lane 11 - the XBYTE guide and its thirteen programs in the Knowledge Base: the pages are the files, each program runs, every figure given as measured is measured again
    await unit('./release-what-checks.js')(ctx, DIST, check);      // (v267+) a release makes itself on GitHub: what tools/release-what.js answers, and the job that asks it
    await unit('./never-wait-guide-checks.js')(ctx, DIST, check);      // (v264-pre6) lane 1 - the "never wait" guide and its two programs in the Knowledge Base: both run at 200 MHz with DEBUG on and end with the page's lines
    await unit('./kb-home-checks.js')(ctx, DIST, check);      // (v264-pre7) the Knowledge Base's opening page: Guides worth reading, as cards
    await unit('./p1-scope-reach-checks.js')(ctx, DIST, check);      // (v263-pre8) the Virtual P1's circuit record reaches back as far as the Scope looks: the duty-mode DAC example's Scope triggers and fills the screen
    await unit('./lint-checks.js')(ctx, DIST, check);
    await unit('./scope-pan-checks.js')(ctx, DIST, check);
    await unit('./style-fade-checks.js')(ctx, DIST, check);
    await unit('./style-glass-checks.js')(ctx, DIST, check);
    await unit('./figures-checks.js')(ctx, DIST, check);
    await unit('./p1-editor-checks.js')(ctx, DIST, check);
    await unit('./p1-windows-checks.js')(ctx, DIST, check);
    await unit('./p1-monitor-checks.js')(ctx, DIST, check);
    await unit('./p1-odds-checks.js')(ctx, DIST, check);
    await unit('./kb-window-checks.js')(ctx, DIST, check);
    await unit('./complete-checks.js')(ctx, DIST, check);      // (v226) completion after "obj."
    await unit('./p1-realdebug-checks.js')(ctx, DIST, check);      // (v226) the debugger for a real P1, against a simulated chip on the wire
    await unit('./p1-pasmdebug-checks.js')(ctx, DIST, check);      // (v226) its PASM side: the monitor in a PASM cog
    await unit('./board-ai-checks.js')(ctx, DIST, check);      // (v226) the real_board tool: an AI at the real P1, with the person's leave
    await unit('./p1-capture-checks.js')(ctx, DIST, check);      // (v230) the real-P1 capture's samples in hub memory: as many as a download is given
    await unit('./values-checks.js')(ctx, DIST, check);        // (v227) the Values mode: every name's value over it, the change flash, the bit strips, the flags on the code
    await unit('./runstate-checks.js')(ctx, DIST, check);      // (v227-pre25) the state badge over each debugger's bar
    await unit('./statusbar-checks.js')(ctx, DIST, check);     // (v227) dgately's stale "error: Cannot find ..." in the status bar; Add files' input is in the page
    await unit('./folder-input-checks.js')(ctx, DIST, check);   // (v246) Choose folder... through a file input where the browser has no directory picker
    await unit('./theme-checks.js')(ctx, DIST, check);         // (v227) View | Theme, High contrast, the built-in look a little brighter
    await unit('./bpcog-checks.js')(ctx, DIST, check);         // (v228) breakpoints per cog: the editor's mask and chooser, the Virtual P1 and P2
    await unit('./bpcond-checks.js')(ctx, DIST, check);        // (v228) a breakpoint's rule: a condition and a count - the expression, the editor and chooser, the Virtual P1 and P2, the AI
    await unit('./rdview-checks.js')(ctx, DIST, check);        // (v228) Kaio: a hub read's register seen at once on the Virtual P2; the Memory window on into the LUT
    await unit('./remember-checks.js')(ctx, DIST, check);      // (v228) kept between visits: a tab's breakpoints with cogs and rules, the Values flips (each file's own) and the chips that are off
    await unit('./values-ai-checks.js')(ctx, DIST, check);     // (v228) the assistant's hands on Values: live_p2's values action - on / off, the boxes, the chips, a flip
    await unit('./arrpane-checks.js')(ctx, DIST, check);       // (v231) an array's [N] and its pane, an element and a variable written, the pane's sizes - Virtual P1 and P2
    await unit('./p1-sreg-checks.js')(ctx, DIST, check);       // (v231) the real P1: a stopped Spin cog's own registers read and written, reg[a..b] as bits, the pane and writing through the debugger
    await unit('./p1-watchpool-checks.js')(ctx, DIST, check);  // (v232) the real P1: four cogs running one PASM program are all watched
    await unit('./p1-livemem-checks.js')(ctx, DIST, check);    // (v267-pre13) the real P1: a running watched cog's registers live in the Memory window, a value written there; the stray watch-mark note
    await unit('./fieldplace-checks.js')(ctx, DIST, check);    // (v267-pre14) an editing field over its value: an array pane's digits on the cell's; the breadboard's part fields at the part
    await unit('./p1-cogfail-checks.js')(ctx, DIST, check);    // (v232) the real P1: a COGNEW that finds no cog free (the debugger has cog 7) is said
    await opfsUnit(unit('./place-checks.js'));         // (v232) the file windows open where the last one was, kept between visits
    await opfsUnit(unit('./folder-keep-checks.js'));   // (v255-pre7) the compiler's folder is remembered: asked for again at a Compile on the next visit
    await unit('./pan-checks.js')(ctx, DIST, check);           // (v255-pre8) a drag with the right button pans the editor
    await unit('./tabicon-checks.js')(ctx, DIST, check);       // (v256-pre4) the tab's icon told to the browser again
    await unit('./live-schematic-checks.js')(ctx, DIST, check); // (v256-pre12) the block's schematic shown as the run has it: levels, volts, LEDs lit, buttons worked by a click
    await unit('./diagram-color-checks.js')(ctx, DIST, check); // (v256-pre11) wires, components, waveforms and boxes in comments: each its own colour (Styles)
    await unit('./bitfield-checks.js')(ctx, DIST, check);      // (v232) reg[a..b] / name.[a..b] as bits on the Virtual P1 and P2
    await unit('./pinmap-checks.js')(ctx, DIST, check);      // (v233) the Pin map: every pin, who drives it, what looks wrong - Virtual P1 / P2, the real P1, the AI's pin_map
    await unit('./minimap-checks.js')(ctx, DIST, check);     // (v233-pre11) the minimap at the editor's right edge
    await unit('./addon-checks.js')(ctx, DIST, check);       // (v239) add-ons that are code, the pin side: a 74HC595 and a one-shot against the interface; the leds and motor add-ons held to the numbers the built-in ones gave (tests/addons/frozen.json)
    await unit('./space-audit.js')(ctx, DIST, check);        // (v233-pre29) THE SPACE AUDIT: every window, popover and the page - cut-off buttons, stutter, wasted space
    await unit('./valtags-checks.js')(ctx, DIST, check);       // (v228) how a name is shown, said in the source: {hex} {sdec} {bin} {chr} {str N} {zstr} {lstr} after a name
    await unit('./structptr-checks.js')(ctx, DIST, check);     // (v228) Spin2 structures and typed pointers: the layout, members, what a pointer points at, [p] its address, tags, hovers, a condition
    await unit('./outside-checks.js')(ctx, DIST, check);      // (v224) what an assistant driving the page from outside found
    await opfsUnit(unit('./helper-checks.js'));       // (v235) the Bench for any AI: the helper (MCP, the command line), the Bench with no page, Connect to AI
    await unit('./topbar-checks.js')(ctx, DIST, check); // (v238) the top bar's frames VIRTUAL and REAL: a Board menu each, the port button, the captions as switches, the chip under the title, AI Access lit; no Assistant pane
    await unit('./aibar-checks.js')(ctx, DIST, check);  // (v239-pre2) the AI's change bar: a button for each place, Run it; bench_edit marked; the captions and whose window is whose
    await unit('./lut-share-checks.js')(ctx, DIST, check);   // (v259-pre6) the paired cog's LUT writes against the streamer
    await unit('./p1-solve-real-checks.js')(ctx, DIST, check);   // (v259-pre6) Solve on a real P1: the traps inside a statement, on the simulated board
    await unit('./p1-gen-moves-checks.js')(ctx, DIST, check);   // (v259-pre6) a generator on the Virtual P1 is seen moving
    await unit('./callpath-checks.js')(ctx, DIST, check);    // (v259-pre8) the call path: who called the method the cog is stopped in
    await unit('./appmap-checks.js')(ctx, DIST, check);     // (v259-pre15) the app map: objects, methods, a click, the call path and the cogs on it
    await unit('./fly-room-checks.js')(ctx, DIST, check);    // (v259-pre11) the flying name lands on the name with Solve's working line open
    await unit('./solve-checks.js')(ctx, DIST, check);       // (v259-pre4) Solve: a line's expressions one operation at a time, on both virtual chips
    await unit('./blank-stop-checks.js')(ctx, DIST, check);   // (v248-pre4) no stop on a line with no code; a step into another file flies
    await unit('./p1-profile-checks.js')(ctx, DIST, check);   // (v248) the profile for the Virtual P1: the box, a Spin line's and a DAT line's clocks and hits, the blocks, Reset, the AI's two ways
    await unit('./addon-editor-checks.js')(ctx, DIST, check);   // (v249-pre2) an add-on that works with the editor: its editor part, the table_maker add-on, the tab menu, a press and the asking without one
    await unit('./card-name-checks.js')(ctx, DIST, check);   // (v250-pre1) RossH's Catalyst: ls.bin on a built card is LS.BIN; what is typed after a boot from the card arrives right
    await unit('./p1-analog-checks.js')(ctx, DIST, check);   // (v250-pre4) an analog source on a P1 pin: a private run's analog, live_p2 set_analog, the right-click window
    await unit('./diagram-char-checks.js')(ctx, DIST, check);   // (v250-pre5) the diagram characters: upright and of one colour in a comment that leans and fades
    await unit('./diagram-tool-checks.js')(ctx, DIST, check);   // (v253-pre10) Edit > Diagram…: the Diagram characters window and its tools (wire, table, box, erase, select, parts), in comments only
    await unit('./fold-request-checks.js')(ctx, DIST, check);   // (v250-pre5) a run of the same PC_KEY request is one line with its count in the Terminal
    await unit('./addon-tools-checks.js')(ctx, DIST, check);   // (v250-pre6) add-on writers: the files in no tab, tools' helpers, Bench.ask and the addon tool's asks / wait / answer
    await unit('./addon-float-checks.js')(ctx, DIST, check);   // (v254) an add-on's input with float: true is told 0, 1 or null (floating): both chips; ctwardell's Charlieplexed LED matrix with nothing on the breadboard
    await unit('./disk-change-checks.js')(ctx, DIST, check);   // (v254) a file changed by another program is asked about when the window comes to the front (Reload: one undo step); Undo and Redo in the Edit menu
    await unit('./hex-convert-checks.js')(ctx, DIST, check);   // (v250-pre7) the hex_convert add-on: 0xFF -> $FF, from the highlighted text or the clipboard, into the file or onto the clipboard
    await unit('./addon-load-checks.js')(ctx, DIST, check);   // (v250-pre13) an add-on a block names is loaded by itself from the person's files
    await unit('./fly-name-checks.js')(ctx, DIST, check);   // (v255-pre5) the method's name flies at every call and return between files - a return through two levels, and after a Pause inside a child
    await unit('./addon-late-checks.js')(ctx, DIST, check);   // (v255-pre4; RossH) an add-on's schedule that begins in the past keeps its spacing on both virtual chips; act() is told the time
    await unit('./addon-window-api-checks.js')(ctx, DIST, check);   // (v255-pre4; RossH) an add-on window's Bench.act answers what act() returned; Bench.store / Bench.load; a read of 65,536 bytes
    await unit('./addon-use-checks.js')(ctx, DIST, check);   // (v256-pre8) an add-on's window uses the app: run control, the debugger, the Terminal, the Scope, files, notes, results, messages - what it states in uses
    await unit('./host-api-checks.js')(ctx, DIST, check);   // (v256-pre10; Macca) the Bench inside another program: missingFile, read, files, on('change') / on('show'), propellerbench-ready
    await unit('./addon-memory-checks.js')(ctx, DIST, check);   // (v255-pre2) an add-on's memory part: its window reads and writes the running program's variables and memory - Virtual P2, Virtual P1, the real P1 through its debugger
    await unit('./spasm-addon-checks.js')(ctx, DIST, check);   // (v250-pre18, pre19) the compilers' add-ons, Compile_Spin_to_PASM and Compile_Spin2_to_PASM: taken by the check, each for its chip, the made file the top file with no save window
    await unit('./sharerun-checks.js')(ctx, DIST, check);   // (v252) Share run: a run saved as a .benchrun and replayed exactly (P2, P1, booted from the flash)
    await unit('./iofx-checks.js')(ctx, DIST, check);   // (v252) real I/O under way: the effect around the status line during a real transfer (green lines; a pond on a light theme), not for the Terminal
    await unit('./baud-checks.js')(ctx, DIST, check);   // (v252) the Terminal notices a baud mismatch: P63's receiver, P62's transmitter, the clock (Virtual P2); garbled text (a real board, the Virtual P1)
    await unit('./schematic-checks.js')(ctx, DIST, check);   // (v255-pre1) a drawn schematic read back as a circuit: the reader, its words, the block's lines; Breadboard > From drawing…; the tool read_drawing
    await unit('./assistant-tool-limits-checks.js')(ctx, DIST, check);      // v220: every tool's description and schema within the host's limits
  }

  // ── the P1 simulator (src/p1sim.js) against the P1's RTL (tests/p1rtl/golden.json) ──
  await unit('./p1-sim-checks.js')(check);
  if (sec('p1 simulator')) require('./p1-sim-checks.js').fast(check);

  // ── P2 simulator: programs compiled by PNut-TS, run on src/p2sim.js, checked against JavaScript ──
  if (sec('simulator'))
  {
    const ops = await require('./sim/check-ops.js')(() => {});
    check(`simulator: ${ops.total} Spin2 interpreter results match`, ops.done && ops.bad === 0, ops);
    const cogs = await require('./sim/check-cogs.js')(() => {});
    check(`simulator: ${cogs.total} PASM / multi-cog / lock / timing results match`, cogs.done && cogs.bad === 0, cogs);
    check('simulator: PASM pin toggles land in the pin log', cogs.pin16 === '101', cogs.pin16);
    const dbg = await require('./sim/check-debug.js')();
    check('simulator: DEBUG runs through the real Spin2 debugger (11 lines exactly as PNut prints them)', dbg.ok, dbg.lines);
    const { compile, P2Sim } = require('./simrun.js');
    const runDbg = async (file, secs) => {
      const r = await compile(require('fs').readFileSync(require('path').join(__dirname, 'sim', file), 'latin1'), { debug: true });
      const p = new P2Sim(); let out = '';
      p.onSerial = (pin, b) => { if (pin === 62) out += String.fromCharCode(b); };
      p.load(r.binary); p.run(20e6 * 0.05);
      while (p.seconds() < secs) p.run(p.now + p.freq * 0.01);
      return out;
    };
    const inl = await runDbg('inline-debug.spin2', 0.06);
    check('simulator: DEBUG still works after an inline ORG block (the ORG loader steps PTRB by one long after ALTD)', /Cog0  after\r\nCog0  after/.test(inl), inl.slice(-120));
    {
      const au = await runDbg('audit.spin2', 0.02);
      const m = /audit f1 = \$(\w+), m = \$(\w+), dr = \$(\w+), xq = \$(\w+), ptrs = \$(\w+), r1 = \$(\w+), s1 = \$(\w+), s2 = \$(\w+), cg = \$(\w+), cgc = \$(\w+), lk = \$(\w+), sz = \$(\w+)/.exec(au.replace(/_/g, ''));
      const v = m ? m.slice(1).map(x => parseInt(x, 16) >>> 0) : [];
      check('simulator (v35 audit): SETS/SETD/MOVBYTS leave C/Z alone; MIXPIX follows SETPIX; SETQ widens DRVH', v[0] === 1 && v[1] === 0x20202020 && v[2] === 0xFF, au.slice(-200));
      check('simulator (v35 audit): XORO32 sets Q; ALTI %111_111 substitutes and increments both fields; _RET_ SKIPF skips in the caller', v[3] !== 0 && v[5] === 0x55 && ((v[4] >>> 9) & 0x1FF) + 1 === (v[4] & 0x1FF) && v[6] === 0 && v[7] === 2, v.map(x => x.toString(16)));
      check('simulator (v35 audit): COGINIT with no free cog writes $F, LOCKTRY needs an allocated lock, SCA Z is of the inputs, not the result (v104, from the Verilog: 1 x 1 gives 0 with Z clear)', v[8] === 0xF && v[9] === 1 && v[10] === 0 && v[11] === 0, v.map(x => x.toString(16)));
    }
    const luts = await runDbg('luts.spin2', 0.02);
    check('simulator: SETLUTS #1 lets the paired cog write this cog\'s LUT, and GETBRK WC bit 26 shows it', /shared x = \$1234_5678/.test(luts) && ((parseInt(((/luts y = \$([0-9A-F_]+)/.exec(luts) || [])[1] || '0').replace(/_/g, ''), 16) >>> 26) & 1) === 1, luts.slice(-160));
    {   // the colour-space converter: its pipeline only clocks while it is on (cog_csc.sv), and a cog stop clears it
      const r = await compile(fs.readFileSync(path.join(__dirname, 'sim', 'csc-held.spin2'), 'latin1'));
      const p = new P2Sim(); p.load(r.binary); p.run(20e6 * 0.03);
      const ev = (p.dacLog || []).filter(e => e.pin === 11), lv = ev.map(e => e.v), dt = ev.map((e, i) => i ? e.t - ev[i - 1].t : 0);
      // 0 (pin on), 255 (dac_in), 0 (converter on: pipeline held zero) then 63 five clocks on, 255 (off: dac_in at once),
      // 0 (dac_in), 63 (on again: the held $FF00_0000) then 0 five clocks on
      check('simulator: the colour-space converter turned on shows what its pipeline held (zero from reset, else the last word) for 5 clocks, and turned off gives the pins dac_in at once',
        JSON.stringify(lv.slice(1, 8)) === '[255,0,63,255,0,63,0]' && dt[3] === 5 && dt[7] === 5, [lv, dt]);
      check('simulator: a stopped cog\'s converter settings are cleared (cog_csc.sv: !ena)', !p.cogs[1].running && !p.cogs[1].cmod && !p.cogs[1].cy, p.cogs[1].cmod);
    }
    {   // a DAC pin's own ADC reads its node (bench60): P0 (990R at 1.65 V) alone ~8328; pulled by P2's 1k5 high / low
        // ~10632 / ~6006 as P2's ADC reads it; OUT low: no bits; the 600R/2V mode's full scale is 1.884 V (~9068)
      const r = await compile(fs.readFileSync(path.join(__dirname, 'sim', 'dac-own-adc.spin2'), 'latin1'));
      const p = new P2Sim(); p.setWires([[0, 2]]); p.load(r.binary); p.run(200e6 * 0.02);
      const v = Array.from(p.hub32.subarray(0x7000 >> 2, (0x7000 >> 2) + 7));
      check('simulator: a DAC pin\'s own ADC reads its node (pulled by a jumpered 1k5 drive), off with OUT low; 600R/2V full scale 1.884 V',
        v[6] === 1 && Math.abs(v[0] - 8328) < 30 && Math.abs(v[1] - 10632) < 30 && Math.abs(v[1] - v[2]) < 30 && Math.abs(v[3] - 6006) < 30 && v[4] === 0 && Math.abs(v[5] - 9068) < 30, v);
    }
    {   // ADC input %010 is FLOAT (Rev C: the B pin was disconnected): the ADC's midpoint, as a floating pin at 1x,
        // with the would-be B pin driven high (it read that pin's 3.3 V before: 13674)
      const r = await compile(fs.readFileSync(path.join(__dirname, 'sim', 'adc-float.spin2'), 'latin1'));
      const p = new P2Sim(); p.load(r.binary); p.run(20e6 * 0.05);
      const fl = p.hub32[0x7F000 >> 2], one = p.hub32[0x7F004 >> 2];
      check('simulator: ADC input %010 (P_ADC_FLOAT) reads the ADC\'s own midpoint whatever the B pin does', p.hub32[0x7F008 >> 2] === 1 && Math.abs(fl - one) <= 6 && fl > 7000 && fl < 9500, { fl, one });   // (each pin has its own noise)
    }
    {   // the ADC's modulator carries its integrator from clock to clock: P2 drives itself (1k5) to VIO / GND, flipped
        // by another cog every 12 clocks, and its SINC2 conversions read the average of the two densities, 16384 x
        // (0.8346 + 0.1805) / 2 = 8316 (the GND side 0.1805 with 1x's ~5 mV bow there, bench70; restarting the modulator's phase at each change read 8600..8934; P4, held high,
        // is the steady reference: 13661 +- 3, its 1k5 against the ADC input's ~540k to VIO / 2 (bench67): 4 mV off the rail)
      const r = await compile(fs.readFileSync(path.join(__dirname, 'sim', 'adc-integrator.spin2'), 'latin1'));
      const p = new P2Sim(); p.load(r.binary); p.run(20e6 * 0.05);
      const b = 0x7000 >> 2, v = Array.from(p.hub32.subarray(b + 2, b + 8)), ref = p.hub32[b + 8];
      check('simulator: the ADC modulator keeps its integrator across input changes (a pin flipped every 12 clocks reads the average density)', p.hub32[b + 9] === 1 && v.every(x => Math.abs(x - 8316) <= 5) && Math.abs(ref - 13661) <= 6, { v, ref });   // (within the ADC's noise)
    }
    {   // per-pin ADC spread (P2.setAdcSpread: bench55/56 on Chip's P2 Edge), and SINC / raw smart pins started by one DIRH
        // in step (their counters start at DIR, not WRPIN: bench57)
      const r = await compile(fs.readFileSync(path.join(__dirname, 'sim', 'adc-spread.spin2'), 'latin1'));
      const go = (mode, seed) => { const p = new P2Sim(); if (mode) p.setAdcSpread(mode, seed); p.load(r.binary); let n = 0; while (p.hub32[0x7108 / 4] !== 1 && n++ < 400) p.run(p.now + 1e6);
        return { p, v: Array.from(p.hub32.slice(0x7000 / 4, 0x7000 / 4 + 16)) }; };
      const off = go(null), chip = go('chip'), r1 = go('random', 1), r1b = go('random', 1), r2 = go('random', 2);
      const near = (a, b, d) => a.every((x, i) => Math.abs(x - b[i]) <= d);
      // P5, P28, P47, P2 at GIO / VIO / FLOAT as bench55 measured them (200 MHz)
      const want = [2360.5, 13435.5, 7916.5, 3286, 13903, 8585, 2258, 13120, 7748, 2941.5, 13674.5, 8299.5];
      const refs = v => [0, 1, 2].flatMap(i => [v[i * 4], v[i * 4 + 1], v[i * 4 + 2]]).concat([v[12], v[13], v[14]]);
      check('simulator: ADC pin spread "chip" reads each pin\'s GIO / VIO / FLOAT as measured on Chip\'s P2 Edge (P5, P28, P47, P2)', near(refs(chip.v), want, 15), refs(chip.v));
      check('simulator: ADC pin spread off: every pin alike (P2\'s values)', near(refs(off.v), [2939, 13673, 8306, 2939, 13673, 8306, 2939, 13673, 8306, 2939, 13673, 8306], 8), refs(off.v));
      const spreadOf = v => Math.max(v[0], v[4], v[8], v[12]) - Math.min(v[0], v[4], v[8], v[12]);
      check('simulator: ADC pin spread "random" is repeatable per seed, differs between seeds, and spreads the pins', JSON.stringify(r1.v) === JSON.stringify(r1b.v) && JSON.stringify(r1.v) !== JSON.stringify(r2.v) && spreadOf(r1.v) > 100 && spreadOf(r2.v) > 100, { r1: r1.v, r2: r2.v });
      {   // the same switch shifts each pin's input thresholds (bench62: P0..P3) and the 1 mA drive is ~1.08 mA (bench61)
        const q0 = new P2Sim(), qc = new P2Sim(), qr = new P2Sim(), qr2 = new P2Sim(), qr3 = new P2Sim();
        qc.setAdcSpread('chip'); qr.setAdcSpread('random', 3); qr2.setAdcSpread('random', 3); qr3.setAdcSpread('random', 4);
        const schm = { k: 1 }, vts = z => [0, 1, 2, 3].map(p => Math.round(z.pinVt(p) * 1000));
        const okOff = q0.pinPar === null && vts(q0).every(v => v === 1545);
        const okChip = JSON.stringify(vts(qc)) === JSON.stringify([1569, 1570, 1545, 1546]) && Math.round(qc.padThr(schm, 0, 0) * 1000) === 2072 && Math.round(qc.padThr(schm, 0, 1) * 1000) === 1126 && qc.pinVt(40) === 1.545;
        const okRnd = JSON.stringify(vts(qr)) === JSON.stringify(vts(qr2)) && JSON.stringify(vts(qr)) !== JSON.stringify(vts(qr3)) && new Set(vts(qr)).size > 1;
        check('simulator: the Pins setting shifts each pin\'s logic / Schmitt thresholds ("chip": P0..P3 as bench62 measured; "random": per seed; off: none)', okOff && okChip && okRnd, { off: vts(q0), chip: vts(qc), r3: vts(qr), r4: vts(qr3) });
        // P0 a 124R DAC at level 128 (1.656 V), P2 jumpered to it in ADC mode with the 1 mA drive high: ~1.08 mA x 110 ohms
        const qd = new P2Sim(); qd.setWires([[0, 2]]); qd.dacNow = new Float64Array(64).fill(-1); qd.dacNow[0] = 128;
        qd.smart[0].mode = 0x00140000 | 128 << 8 | 2 << 16; qd.smart[2].mode = 0x00118000 | 0x2000;   // P_DAC_124R_3V | level, P_ADC_1X | P_HIGH_1MA
        qd.cogs[0].running = true; qd.cogs[0].reg[0x1FA] = 4; qd.cogs[0].reg[0x1FC] = 4;               // (P2: DIR and OUT high)
        const mA = (qd.dacOwnV(0, 0) - 3.3 * 128 / 255) / 110 * 1000;
        check('simulator: the 1 mA drive is ~1.08 mA with headroom (bench61), into a 124R DAC through a jumper', Math.abs(mA - 1.08) < 0.01, mA);
        // bench67: P0 a logic pin on the 10 uA drive high, jumpered to P2 in 1x ADC mode (its input ~540k to VIO / 2):
        // against P2's own 150k low the node sits where 10.5 uA balances them; alone, the drive's 48k knee stops it ~0.13 V short
        const qu = (load) => { const q = new P2Sim(); q.setWires([[0, 2]]); q.smart[0].mode = 0x3000; q.smart[2].mode = 0x00118000 | load;
          q.cogs[0].running = true; q.cogs[0].reg[0x1FA] = load ? 5 : 1; q.cogs[0].reg[0x1FC] = 1; q.pinsDrive = [load ? 5 : 1, 0]; q.pinsOut = [1, 0]; return q.adcNode(2, 0); };
        const u150 = qu(0x300), u0 = qu(0);
        check('simulator: the 10 uA drive (~10.5 uA, 48k within ~0.5 V of its rail) against a 1x ADC input (~540k to VIO / 2) and a 150k load (bench67)',
          Math.abs(u150 - 1.507) < 0.005 && Math.abs(u0 - 3.165) < 0.005, { u150, u0 });
        // bench68: the ADC input's load to VIO / 2 in each gain (1x 540k, 3x 380k, 10x 46k, 30x 17.5k, 100x 5.6k): P0 a
        // 990R DAC at level 200 (2.588 V) jumpered to P2 in ADC mode; GIO / VIO / FLOAT have none
        const qg = sel => { const q = new P2Sim(); q.setWires([[0, 2]]); q.dacNow = new Float64Array(64).fill(-1); q.dacNow[0] = 200; q.dacFs[0] = 3.3;
          q.smart[0].mode = 0x00140000 | 200 << 8; q.smart[2].mode = 0x00100000 | sel << 15; return { v: q.adcNode(2, 0), rin: q.adcRin(2) }; };
        const vd = 3.3 * 200 / 255, rins = [3, 4, 5, 6, 7].map(qg), want68 = [540e3, 380e3, 46e3, 17.5e3, 5.6e3];
        check('simulator: an ADC pin\'s input loads its node to VIO / 2 by gain (bench68: 540k / 380k / 46k / 17.5k / 5.6k at 1x .. 100x), a 990R DAC through a jumper; GIO / VIO / FLOAT none',
          rins.every((x, i) => x.rin === want68[i] && Math.abs(x.v - (vd * x.rin + 1.65 * 990) / (x.rin + 990)) < 1e-6) && [0, 1, 2].every(s => qg(s).rin === 0) && Math.abs(rins[4].v - 2.447) < 0.002, rins);
        // NEXT F (v81): an ADC pin jumpered to a moving logic pin (jumpV), and a DAC pin's own node against a jumpered logic
        // pin (dacOwnV), take that pin's own strength (150k: 140k; 10 uA with its knee), not a fast 15 ohms
        const qf = drv => { const q = new P2Sim(); q.setWires([[0, 2]]); q.smart[0].mode = drv; q.smart[2].mode = 0x00118000;
          q.cogs[0].running = true; q.cogs[0].reg[0x1FA] = 1; q.cogs[0].reg[0x1FC] = 1; q.pinsDrive = [1, 0]; q.pinsOut = [1, 0]; return q.jumpV(2, { jt: -9, jv: 0 }, 0); };
        const j150 = qf(0x1800), j10 = qf(0x3000), jf = qf(0);
        const qo = new P2Sim(); qo.setWires([[0, 2]]); qo.smart[0].mode = 0x00140000; qo.smart[2].mode = 0x1800; qo.dacNow = new Float64Array(64).fill(-1); qo.dacNow[0] = 0;
        qo.cogs[0].running = true; qo.cogs[0].reg[0x1FA] = 4; qo.cogs[0].reg[0x1FC] = 4; qo.pinsDrive = [4, 0]; qo.pinsOut = [4, 0];
        const own = qo.dacOwnV(0, 0);
        check('simulator: a jumpered logic pin\'s own strength reaches an ADC pin\'s moving-node path (150k against the 1x input: ~2.96 V; 10 uA: ~3.16 V; fast: the rail) and a DAC pin\'s own node (990R at 0 V against 150k high: ~23 mV)',
          Math.abs(j150 - 2.961) < 0.005 && Math.abs(j10 - 3.165) < 0.01 && jf > 3.29 && Math.abs(own - 0.0232) < 0.0005, { j150, j10, jf, own });
        // H (v91, bench76): the pin comparator's reference held by a high-resistance DAC is kicked by the pin's own edge
        const qk = (dp, R) => { const q = new P2Sim(); q.setWires([[0, 2], [1, 3]]); if (dp >= 0) q.smart[dp].mode = 0x140000 | R << 16 | 128 << 8; return q.cmpKick(2, 20); };
        const kk = [qk(1, 0), qk(3, 0), qk(1, 1), qk(1, 2), qk(1, 3), qk(-1, 0)];
        check('simulator: the pin comparator against a DAC on the adjacent node is slower by the kick its own edge gives the reference (990R ~1.6 ns by 20 ns, on either pin of the node; 600R ~1.5; 124R / 75R under 0.4; no DAC: none)',
          Math.abs(kk[0] - 1.6) < 0.1 && kk[1] === kk[0] && Math.abs(kk[2] - 1.5) < 0.2 && kk[3] > 0.2 && kk[3] < 0.4 && kk[4] > 0.1 && kk[4] < kk[3] && kk[5] === 0, kk);
        // v92 (bench77): a pulse / transition pin's WYPIN is there from the first base period starting after t + 9 (B = 4,
        // DIRH at 100: the first period that can start a pulse begins at 114); a train re-armed in its last period goes on,
        // one re-armed after its end leaves a gap
        const qp = (m, ws) => { const q = new P2Sim(), sp = q.smart[40]; sp.mode = 0x40 | m << 1; sp.x = 0x00010004; q.pinsDir = [0, 0x100]; q.waveRun(40, true, 100);
          for (const [t, y] of ws) { sp.y = y; q.waveWriteY(40, t); } let s = ''; for (let t = 108; t < 150; t++) s += q.waveLevel(sp, t); return s; };
        const P = '1110', Z = n => '0'.repeat(n);
        const pw = [qp(4, [[104, 2]]), qp(4, [[105, 2]]), qp(4, [[104, 2], [112, 2]]), qp(4, [[104, 2], [113, 2]]), qp(5, [[104, 3]])];
        check('simulator: a pulse pin\'s WYPIN counts from the first base period starting more than 9 clocks on (bench77); a WYPIN in a train\'s last period carries it on, one after its end starts a new train after a gap; transitions the same',
          pw[0] === Z(6) + P + P + Z(28) && pw[1] === Z(10) + P + P + Z(24) && pw[2] === Z(6) + P + P + P + P + Z(20) && pw[3] === Z(6) + P + P + Z(4) + P + P + Z(16) && pw[4] === Z(6) + '1111' + '0000' + '1'.repeat(28), pw);
        // HDMI pins P8-P15: can they carry a streamer's bits into a receiver's 50-ohm termination? (hdmiPinsProblem)
        const hq = (m, drive = 0xFF00) => { const q = new P2Sim(); q.pinsDrive = [drive, 0]; for (let p = 8; p < 16; p++) q.smart[p].mode = m; return q.hdmiPinsProblem(8); };
        const DAC = (R, lv, tt) => 0x140000 | R << 16 | lv << 8 | tt << 6;
        const hc = { fast: hq(0), k1k5: hq(0b001001 << 8), bd124: hq(DAC(2, 0xF7, 2)), bd990: hq(DAC(0, 0xF7, 2)), close: hq(DAC(0, 0x87, 2)),
          k15: hq(0b010010 << 8), fixed: hq(DAC(2, 0xF7, 0)), dir: hq(0, 0x0F00), oth: hq(0b11 << 6) };
        check('simulator: HDMI pins: fast / 1k5 / BIT_DAC by OUT pass; DIR low, 15k, a fixed DAC level, close BIT_DAC levels and OTHER noise say why',
          !hc.fast && !hc.k1k5 && !hc.bd124 && !hc.bd990 && /too close/.test(hc.close) && /15k drive is too weak/.test(hc.k15) && /TT = %00 puts out a fixed level/.test(hc.fixed) &&
          hc.dir === 'P12, P13, P14, P15: not driven (DIR low)' && /^P8, P10, P12, P14: TT = %1x puts out OTHER/.test(hc.oth), hc);
      }
      const z2 = off.p.smart[2].snc.zh.map(e => e[0]), z4 = off.p.smart[4].snc.zh.map(e => e[0]);
      check('simulator: raw-bitstream pins set up at different times and started by one DIRH end their windows on the same clocks', z2.length > 3 && JSON.stringify(z2.slice(-3)) === JSON.stringify(z4.slice(-3)), { z2: z2.slice(-3), z4: z4.slice(-3) });
    }
    {   // the Smart pin window's replay (P2Sim.PinRtl: pin.sv and its six mode modules, ported bit for bit; tests/sim/rtl-cal.js)
      const cal = require('./sim/rtl-cal.js'), u = cal.unit();
      check('smart pin replay (PinRtl): async TX bits, quadrature counts, NCO carries, the repository and every mode\'s bit names follow the Verilog', Object.values(u).every(x => x.ok), u);
      const c = await cal.check(), same = [0, 2, 3, 4, 8, 12].every(p => c[p].rd === 300 && c[p].inn >= 290);
      check('smart pin replay beside the run: every RDPIN of an NCO, A-high counter, high-time, PWM, pulse and scope pin matches the simulator (300 each), and IN the program\'s INA', same, c);
      {   // v72: the window opened late on a waveform pin (warm start) is set from the simulator's waveform: exact
        const wm = await require('./sim/rtl-warm.js').check([1, 3, 4, 7, 16], 60), bad = Object.entries(wm).filter(([, o]) => o.ok !== o.n);
        check('smart pin window opened late on a pulse, transition, NCO or PWM pin: its registers equal a replay watched from the load, clock by clock (B = 1, 3, 4, 7, 16)', !bad.length, bad.map(([B, o]) => [B, o.ok, o.n, o.bad[0]]));
        const lags = [];
        for (const f of [20, 200]) {
          const rq = await compile(`CON _clkfreq = ${f}_000_000\nDAT org\n wrpin ##P_PULSE | P_OE, #8\n wxpin ##(3 << 16) | 7, #8\n dirh #8\n wypin ##100000, #8\n wrpin ##P_NCO_FREQ | P_OE, #0\n wxpin #3, #0\n wypin ##$0900_0000, #0\n dirh #0\n jmp #$\n`);
          for (const pin of [8, 0]) { const p = new P2Sim(); p.load(rq.binary); p.rtlWatch(pin); p.run(250000); p.rtlRun(250000); const o = [];
            for (let t = 250001; t <= 250400; t++) { p.run(t); p.rtlRun(t); o.push(p.rtl.s.out); }
            lags.push({ f, pin, fit: [3, 4, 5, 6, 7, 8].filter(k => o.every((v, i) => p.levelRaw(pin, 250001 + i + k) === v)), shown: p.rtlView().outLag }); }
        }
        {   // v74: OUT / pin voltage / IN rows (p.pinRows) and Timing real / ideal (p.setIdeal: no analog delays)
          const rr = await compile('CON _clkfreq = 200_000_000\nDAT org\n wrpin ##P_PULSE | P_OE, #8\n wxpin ##(3 << 16) | 7, #8\n dirh #8\n wypin ##100000, #8\n wrpin ##P_HIGH_15K | P_LOW_15K, #6\n.l drvh #5\n drvh #6\n waitx ##400\n drvl #5\n drvl #6\n waitx ##400\n jmp #.l\n');
          const rise = A => { for (let j = 1; j < A[0].length; j++) if (A[0][j] === 1 && A[1][j - 1] === 0) return j; return -1; };
          const fall = A => { for (let j = 1; j < A[0].length; j++) if (A[1][j] === 0 && A[0][j - 1] === 1) return j; return -1; };
          const res = {};
          for (const ideal of [false, true]) {
            const p = new P2Sim(); p.setIdeal(ideal); p.load(rr.binary); p.run(400000);
            const c0 = Math.floor(p.now) - 1700, sec = c => p.secBase + (c - p.clkBase) / p.freq, R = p.pinRows([5, 6, 8], sec(c0 - 0.5), sec(c0 + 1699.5), 1700);   // (a clock a column)
            const lagOf = (pin, f) => { const X = R.pins[pin], V = [X.v[0].map(v => v > 1.65 ? 1 : 0), X.v[1].map(v => v > 1.65 ? 1 : 0)]; return [f(V) - f(X.out), f(X.in) - f(V)]; };
            // (a pulse pin: each pin rise against the OUT rise before it; its IN is the smart pin's flag, not the pin)
            const smartLag = pin => { const X = R.pins[pin], hi = j => X.v[0][j] > 1.65, rs = [], ro = []; for (let j = 1; j < X.out[0].length; j++) { if (X.out[0][j] === 1 && X.out[1][j - 1] === 0) ro.push(j); if (hi(j) && !hi(j - 1)) rs.push(j); }
              return [...new Set(rs.filter(j => ro.some(o => o <= j)).map(j => j - Math.max(...ro.filter(o => o <= j))))]; };
            const mids = R.pins[6].v[0].filter(v => v > 0.3 && v < 3.0).length;
            res[ideal ? 'ideal' : 'real'] = { cog: lagOf(5, rise), smart: smartLag(8), lags: [R.pins[5].lag.outPin, R.pins[8].lag.outPin, R.pins[5].lag.pinIn], weak: { mids, outToIn: fall(R.pins[6].in) - fall(R.pins[6].out) } };
          }
          const { real: a, ideal: b } = res, eq = (x, y) => JSON.stringify(x) === JSON.stringify(y);
          check('pin rows: OUT -> pin -> IN take 4 / 3 clocks (a cog\'s OUT) and 3 / 3 (a smart output) at 200 MHz real, a clock less to the pin ideal (no pad delay), as the rows show', eq(a.cog, [4, 3]) && eq(a.smart, [3]) && eq(b.cog, [3, 3]) && eq(b.smart, [2]) && eq(a.lags, [4, 3, 3]) && eq(b.lags, [3, 2, 3]), res);
          check('Timing ideal: a 15k drive\'s edge is a step at the pin (real: its RC slope, IN later)', a.weak.mids >= 5 && b.weak.mids === 0 && b.weak.outToIn === 6 && a.weak.outToIn > 8, res);
          // v75: the Smart pin window's rows, both sides of pin.sv (by clocks): cog OUT -> pad OUT -> pin -> pad IN -> IN
          const sides = {};
          for (const ideal of [false, true]) {
            const p = new P2Sim(); p.setIdeal(ideal); p.load(rr.binary); p.run(400000);
            const c1 = Math.floor(p.now), R = p.pinRows([5, 8], c1 - 1700, c1, 1700, { clk: true, full: true }), V = X => [X.v[0].map(v => v > 1.65 ? 1 : 0), X.v[1].map(v => v > 1.65 ? 1 : 0)];
            const e = pin => { const X = R.pins[pin]; return [rise(X.out), rise(X.cout), rise(X.pout), rise(V(X)), rise(X.pin_), rise(X.in), Math.min(...X.dir[0]), Math.min(...X.oe[0])]; };
            sides[ideal ? 'ideal' : 'real'] = { cog: e(5), smart: e(8), lag5: R.pins[5].lag, lag8: R.pins[8].lag };
          }
          const d = a => a.slice(1, 6).map((x, i, A) => i ? x - A[i - 1] : 0).slice(1);   // (cout -> pout -> pin -> pad IN -> IN)
          const S = sides;
          check('Smart pin window rows: cog OUT -> pad OUT 3 clocks (pin.sv), -> pin 1 real / 0 ideal (the pad), pad IN with the pin, -> IN 3; a pulse pin\'s out_f -> pad OUT 2, OE from TT, its IN its flag',
            eq(d(S.real.cog), [3, 1, 0, 3]) && eq(d(S.ideal.cog), [3, 0, 0, 3]) && (S.real.smart[2] - S.real.smart[0] + 70) % 7 === 2 &&   /* (the pulse's period is 7 clocks: the span's first out_f rise may be the one after its first pad rise) */ S.real.smart[3] - S.real.smart[2] === 1 && S.ideal.smart[3] === S.ideal.smart[2] &&
            S.real.smart[1] === -1 && S.real.smart[5] === -1 && S.real.cog[6] === 1 && S.real.smart[7] === 1 && S.real.lag8.oeFixed && S.real.lag8.smartPad === 2 && S.real.lag5.cogPad === 3 && S.ideal.lag5.padPin === 0, S);
        }
        check('smart pin window: OUT reaches the pin (as the trace shows it) 5 clocks later at 20 MHz, 6 at 200 MHz (the pad\'s 5.6 ns), as the window says, pulse and NCO pins', lags.every(l => l.fit.length === 1 && l.fit[0] === l.shown && l.shown === (l.f === 20 ? 5 : 6)), lags);
      }
      // the worker: a pin watched from the load is replayed exactly; paused, the view is at the paused clock; another pin too
      const r = await compile('CON _clkfreq = 200_000_000\nDAT org\n wrpin ##P_ASYNC_TX | P_OE, #6\n wxpin ##(40 << 16) | 7, #6\n dirh #6\n.l testp #6 wc\n if_c wypin ch, #6\n if_c add ch, #1\n waitx #100\n jmp #.l\nch long $41\n');
      const msgs = [], vm = require('vm'), ctx = { console, P2Sim, P2_OPCODES: global.P2_OPCODES || require('../src/p2ops.js'), self: {}, postMessage(m) { msgs.push(m); }, importScripts() {}, setTimeout, clearTimeout, performance, TextEncoder, TextDecoder };
      ctx.globalThis = ctx; vm.createContext(ctx);
      vm.runInContext(require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'p2sim-worker.js'), 'utf8'), ctx);
      const send = d => ctx.onmessage({ data: d }), last = () => msgs.filter(m => m.type === 'pinState').pop(), wait = ms => new Promise(res => setTimeout(res, ms));
      send({ type: 'load', run: 1, image: r.binary, lineMap: null, breakpoints: [], pinWatch: 6 }); await wait(500);
      send({ type: 'pause' }); await wait(200);
      const a = last(), now = vm.runInContext('Math.floor(p2.now)', ctx);
      send({ type: 'pinState', pin: 7 }); await wait(200);
      const b = last(); send({ type: 'stop' });
      const f = v => v && { pin: v.view.pin, t: v.view.t, exact: v.view.exact, g: v.view.group, done: v.done, len: (v.view.fields.find(x => x.name === 'len') || {}).v, running: v.running };
      check('smart pin window (worker): watched from the load, an async TX pin is replayed exactly up to the paused clock (its word length 7 in sq[4:0]); another pin starts from the start too',
        a && a.view.exact && a.done && !a.running && a.view.t === now && f(a).g === 'ser' && f(a).len === 7 && b && b.view.pin === 7 && b.view.exact && b.view.t === now && b.view.group === 'off', { a: f(a), b: f(b), now });
      // several windows: a list of { pin, span }, one message per entry, every replay exact at the paused clock
      msgs.length = 0;
      send({ type: 'load', run: 2, image: r.binary, lineMap: null, breakpoints: [], pinWatch: [{ pin: 6, span: 64 }, { pin: 7, span: 16 }] }); await wait(500);
      send({ type: 'pause' }); await wait(200);
      const now2 = vm.runInContext('Math.floor(p2.now)', ctx), ps = msgs.filter(m => m.type === 'pinState' && !m.running);
      const m6 = ps.filter(m => m.view.pin === 6).pop(), m7 = ps.filter(m => m.view.pin === 7).pop();
      send({ type: 'pinState', watch: [{ pin: 7, span: 16 }] }); await wait(100);
      const left = vm.runInContext('p2.rtls.map(w => w.pin).join()', ctx); send({ type: 'stop' });
      const g = v => v && { pin: v.view.pin, t: v.view.t, exact: v.view.exact, span: v.span, cols: v.view.rows && v.view.rows.pins[v.view.pin].in[0].length };
      check('smart pin windows (worker): two pins watched from the load ({ pin, span } each) are both replayed exactly to the paused clock, each with its own span of rows; dropping one keeps the other\'s replay',
        m6 && m7 && m6.view.exact && m7.view.exact && m6.view.t === now2 && m7.view.t === now2 && g(m6).cols === 64 && g(m7).cols === 16 && m6.view.group === 'ser' && left === '7', { m6: g(m6), m7: g(m7), now2, left });
      // the Streamer window (worker): cog 0 watched from the load, RFBYTE 4-bit to P8..P11 + DACs on P16..P19 (dddd 1111),
      // replayed (cog_xfr.sv) exactly to the paused clock; its rows the span asked; the XZERO held while the buffer is full
      msgs.length = 0;
      const rx = await compile('CON _clkfreq = 200_000_000\nDAT org\n wrpin ##P_DAC_75R_2V | P_TT_01, #16 addpins 3\n dirh #16 addpins 3\n dirh #8 addpins 7\n mov pa, ##$1000\n mov pb, #0\n.f wrlong pb, pa\n add pb, ##$0403_0201\n add pa, #4\n cmp pa, ##$1100 wc\n if_c jmp #.f\n.l rdfast #0, ##$1000\n setxfrq ##$2000_0000\n xinit ##$A091_0000 | 40, #0\n xcont ##$AF91_0000 | 30, #0\n xzero ##$6F91_0000 | 16, ##$8421_C3A5\n waitxfi\n waitx #200\n jmp #.l\n');
      send({ type: 'load', run: 3, image: rx.binary, lineMap: null, breakpoints: [], xfrWatch: [{ cog: 0, span: 128 }] }); await wait(500);
      send({ type: 'pause' }); await wait(200);
      const now3 = vm.runInContext('Math.floor(p2.now)', ctx), xs = msgs.filter(m => m.type === 'xfrState' && !m.running).pop();
      const xv = xs && xs.view, held = xv && xv.cmds.some(c => c.kind === 2 && c.stall > 0);
      send({ type: 'xfrState', watch: [] }); const off = vm.runInContext('p2.cogs[0].xrec === null', ctx); send({ type: 'stop' });
      check('Streamer window (worker): a cog watched from the load is replayed register by register (cog_xfr.sv) exactly to the paused clock, its hub data kept, rows over the span asked, its DAC pins found; the XZERO stalled on the full buffer; unwatched, its data no longer kept',
        xv && xv.exact && xv.how === 'exact' && xv.t === now3 && xv.data && xv.rows.n === 128 && xv.rows.to === now3 && xv.dacPins.join() === '16,17,18,19' && /^m_(rfbyte_4p4d|imm_4p4d)$/.test(xv.modeName) && held && off,
        xv && { t: xv.t, now3, how: xv.how, data: xv.data, n: xv.rows.n, dac: xv.dacPins, mode: xv.modeName, held, off });
      // the Colour converter window (worker): cog 0 watched from the load, composite on DAC pins P16..P19, the streamer
      // feeding colours; replayed (cog_csc.sv) to the paused clock: the output register = cscComposite of the word 5
      // clocks back at the carrier phase 3 clocks back; its settings, pins and instructions
      msgs.length = 0;
      const rc = await compile(CSC_PROG('11_1_000_0'));
      send({ type: 'load', run: 4, image: rc.binary, lineMap: null, breakpoints: [], cscWatch: [{ cog: 0, span: 128 }] }); await wait(500);
      send({ type: 'pause' }); await wait(200);
      const now4 = vm.runInContext('Math.floor(p2.now)', ctx), cm = msgs.filter(m => m.type === 'cscState' && !m.running).pop(), cv = cm && cm.view;
      const orc = vm.runInContext('(() => { const P = p2.constructor, bad = []; for (let k = 0; k < 40; k++) { const v = p2.cscView(0, Math.floor(p2.now) - k, 64); const o = P.cscComposite(v.in5, v.cy, v.ci, v.cq, v.cmod, (v.phs + 3 * v.cfrq) >>> 0).fyc; if (o * 0x01010101 >>> 0 !== v.out || v.pipe.dac !== v.out) bad.push(k); } return bad.join(); })()', ctx);
      send({ type: 'cscState', watch: [] }); send({ type: 'stop' });
      check('Colour converter window (worker): a cog watched from the load has its converter replayed register by register (cog_csc.sv) to the paused clock: composite on all four channels = cscComposite of the word 5 clocks back at the carrier phase 3 clocks back; its settings, DAC pins, rows over the span asked',
        cv && cv.exact && cv.t === now4 && cv.mode === 3 && cv.cmod === 0x70 && cv.cy === 0x264B0F3C && cv.cfrq === 76870144 && cv.rows.n === 128 && cv.rows.to === now4 && cv.pins.map(x => x.p).join() === '16,17,18,19' && cv.xfr.name === 'm_imm_32p4d' && cv.cmds.length === 5 && orc === '',
        cv && { t: cv.t, now4, exact: cv.exact, mode: cv.mode, cmod: cv.cmod, n: cv.rows.n, pins: cv.pins, xfr: cv.xfr, cmds: cv.cmds.length, orc });
    }
    {   // v95 (bench79): RDFAST takes 10 .. 17 clocks by the hub phase, and for the 19 clocks the FIFO then fills on, a
        // RDLONG whose slot it takes waits 8 more (GETCT differences: instruction + 2)
      const q = await compile(`CON _clkfreq = 200_000_000\nDAT org\n mov q, #0\na1 rdlong x, d4000\n waitx q\n getct t0\n rdfast #0, d5000\n getct t1\n call #store\n incmod q, #7 wc\n if_nc jmp #a1\n mov ob, #32\nb1 mov pa, q\n shl pa, #2\n add pa, d5000\n rdfast #0, d4000\n waitx #0\n getct t0\n rdlong x, pa\n getct t1\n call #store\n incmod q, #7 wc\n if_nc jmp #b1\n wrlong ##$DEADBEEF, ##$3FFC\n jmp #$\nstore mov t, t1\n sub t, t0\n mov pb, q\n shl pb, #2\n add pb, d6000\n add pb, ob\n _ret_ wrlong t, pb\nd4000 long $4000\nd5000 long $5000\nd6000 long $6000\nq long 0\nx long 0\nt long 0\nt0 long 0\nt1 long 0\nob long 0\n`);
      const p = new P2Sim(); p.load(q.binary); const L = a => (p.hub[a] | (p.hub[a + 1] << 8) | (p.hub[a + 2] << 16) | (p.hub[a + 3] << 24)) >>> 0;
      while (p.now < 4e6 && L(0x3FFC) !== 0xDEADBEEF) p.run(p.now + 2000);
      const rf = [0, 1, 2, 3, 4, 5, 6, 7].map(i => L(0x6000 + 4 * i)).join(' '), rd = [0, 1, 2, 3, 4, 5, 6, 7].map(i => L(0x6020 + 4 * i)).join(' ');
      const rot = (s, w) => (w + ' ' + w).includes(s);
      check('simulator: RDFAST takes 10 .. 17 clocks by its start address\'s hub slot, and a RDLONG right after it waits for the FIFO\'s 19 reads where they take its slot (bench79: 15 .. 22 clocks instead of 9 .. 16)',
        rot(rf, '14 13 12 19 18 17 16 15') && rot(rd, '22 23 24 17 18 19 20 21'), { rf, rd });
    }
    {   // v94: a driver that streams its pixels from the FIFO (RFBYTE -> RGB8 here; Chip's NTSC drivers RFLONG -> LUT): the
        // Colour converter view asks for the FIFO data itself, and a view that begins inside a command still has that
        // command's data (the replay keeps its place in it) - before, dac_in and every output were zeros there
      const q = await compile(`CON _clkfreq = 200_000_000\nDAT org\n setcmod #%01_0_000_0\n setcy ##$80_00_00_00\n setci ##$00_80_00_00\n setcq ##$00_00_80_00\n rdfast #1, #0\n setxfrq ##$0800_0000\n xinit ##X_RFBYTE_RGB8 | X_DACS_3_2_1_0 | 64, #0\n.l xcont ##X_RFBYTE_RGB8 | X_DACS_3_2_1_0 | 64, #0\n jmp #.l\n`);
      const p = new P2Sim(); p.load(q.binary); while (!((p.cogs[0].cmod >>> 5) & 3) && p.now < 3e6) p.run(p.now + 1000);
      const T0 = Math.floor(p.now) + 3000; p.run(T0);
      const c = p.cogs[0], first = p.cscView(0, T0, 16), own = [], vw = [];
      for (let t = T0 + 1; t <= T0 + 3000; t++) { p.run(t); p.xFlush(p.now + p.pinLag()); own.push((c.xDac !== undefined && c.xDac !== null ? c.xDac : c.setdacs || 0) >>> 0); vw.push(p.cscView(0, t, 16).inNow); }
      const offs = [-4, -3, -2, -1, 0].filter(o => vw.every((x, i) => i < 1100 || x === own[i + o])), last = p.cscView(0, T0 + 3000, 16);
      check('Colour converter view of a driver streaming from the FIFO: dac_in is the simulator\'s word clock by clock in clock-by-clock views (it keeps the FIFO data itself, and a view begun inside a command keeps its place in it)',
        offs.length === 1 && new Set(own).size > 20 && first.data === false && last.data === true && last.mode === 1 && last.xfr.name === 'm_rfbyte_rgb8', { offs, distinct: new Set(own).size, data: [first.data, last.data], name: last.xfr.name, vw: vw.slice(1700, 1706), own: own.slice(1700, 1706) });
    }
    {   // v96: the same run however it is sliced. A streamer's samples used to go into the pin log at the next flush, with
        // the cogs' registers as they were by then: a pin another cog toggled moved at the streamer's sample clocks, by
        // where the run's slices ended, and a smart pin timing it measured something else each way
      const q = await compile(`CON _clkfreq = 200_000_000\nDAT org\n coginit #1, ##@c1\n dirh #8 addpins 1\n wrpin ##P_HIGH_TICKS | P_MINUS2_A, #2\n dirh #2\n setxfrq ##$0745_D174\n mov ptr, ##$4000\n.l xcont ##$5090_0000 | 16, ##$1B1B_1B1B\n rdpin v, #2\n wrlong v, ptr\n add ptr, #4\n cmp ptr, ##$8000 wc\n if_nc mov ptr, ##$4000\n jmp #.l\nv long 0\nptr long 0\nDAT org\nc1 drvnot #0\n waitx #7\n drvnot #0\n waitx #12\n jmp #c1\n`);
      const sha = b => require('crypto').createHash('sha1').update(Buffer.from(b)).digest('hex').slice(0, 12);
      const runS = (step, ins) => { const p = new P2Sim(); p.load(q.binary); while (p.now < 260000) p.run(Math.min(260000, p.now + step), ins); const e = []; let c0 = -1; for (const x of p.log) { const v = (x.d0 & 1) ? x.o0 & 1 : -1; if (v !== c0) { e.push(x.t); c0 = v; } } return { e, hub: sha(p.hub.subarray(0x4000, 0x8000)), read: [0, 1, 2, 3].map(i => p.hub[0x4000 + 4 * i]) }; };
      const one = runS(1, Infinity), big = runS(40000, 200000), odd = runS(977, 50), gaps = [...new Set(one.e.slice(20, 400).map((t, i, a) => i ? t - a[i - 1] : 0).slice(1))].sort((a, b) => a - b);
      check('simulator: a pin one cog toggles while another cog\'s streamer puts samples on pins keeps its own clocks (11 / 20 apart), and a smart pin timing it reads the same, however the run is sliced (a clock at a time, 40000-clock slices, odd ones)',
        same(gaps, [11, 20]) && one.e.length > 3000 && same(one.e, big.e) && same(one.e, odd.e) && one.hub === big.hub && one.hub === odd.hub, { gaps, n: [one.e.length, big.e.length, odd.e.length], hub: [one.hub, big.hub, odd.hub], read: one.read, d: one.e.findIndex((t, i) => t !== big.e[i]) });
    }
    {   // v96: waveform smart pins in the pin log (the trace) and in the rows (pinRows: the trace's rows, the Smart pin
        // window's, the scope) against each pin's level taken a clock at a time as the run goes. 20 MHz (the pad adds no
        // whole clock there: the log was a clock late), P_INVERT_OUTPUT (the log had it upside down), a pulse and a
        // transition pin re-armed by WYPIN every loop (only the last two trains of each flush were logged), an NCO with a
        // 3-clock base period (too fast by its base periods: only a tail was logged) whose Y changes, a PWM whose duty is
        // written every loop (its history held 32 .. 64 writes: older frames came out low)
      const q = await compile(`CON _clkfreq = 20_000_000\nDAT org\n wrpin ##P_NCO_FREQ | P_OE, #0\n wxpin #3, #0\n wypin ##$0400_0000, #0\n dirh #0\n wrpin ##P_PWM_SAWTOOTH | P_OE, #4\n wxpin ##(50 << 16) | 3, #4\n wypin #60, #4\n dirh #4\n wrpin ##P_PULSE | P_OE | P_INVERT_OUTPUT, #8\n wxpin ##(3 << 16) | 7, #8\n dirh #8\n wrpin ##P_TRANSITION | P_OE, #10\n wxpin #9, #10\n dirh #10\n waitx ##2000\n.l wypin #5, #8\n wypin #6, #10\n add n, #1\n wypin d, #4\n test n, #15 wz\n if_z wypin f, #0\n if_z add f, ##$0100_0000\n waitx #197\n jmp #.l\nn long 0\nf long $0500_0000\nd long 60\n`);
      const PINS = [0, 4, 8, 10], SPAN = 3000;
      const p0 = new P2Sim(); p0.load(q.binary); while (!p0.smart[10].mode) p0.run(p0.now + 100);
      const T0 = Math.floor(p0.now), T = T0 + 30000, truth = {};
      for (const k of PINS) truth[k] = new Int8Array(T + 1).fill(-2);
      while (p0.now < T) { p0.run(p0.now + 1); const t = Math.floor(p0.now) - 2; for (const k of PINS) { const v = p0.drivenLevel(k, t); truth[k][t] = v === null ? -1 : v; } }
      const res = {};
      for (const mode of ['tick', 'big']) {
        const p = new P2Sim(); p.dacTrace = true; p.load(q.binary);
        while (p.now < T) { p.run(Math.min(T, p.now + (mode === 'tick' ? 4000 : 1e6)), 200000); if (mode === 'tick') p.flushWaves(); }
        const R = p.pinRows(PINS, T - SPAN, T, SPAN, { clk: true, full: true }), K = P2Sim.RTL_OUT_PIN + p.padProp(), srt = p.log.slice().sort((a, b) => a.t - b.t);
        res[mode] = PINS.map(k => {
          const X = R.pins[k]; let rows = 0, log = 0, i = 0, cur = -1, hi = 0;
          for (let j = 0; j < SPAN - 12; j++) { const c = T - SPAN + j; if (c + K > T - 3) break; if (X.out[0][j] !== truth[k][c + K]) rows++; }
          for (let t = 0; t <= T - 3; t++) { while (i < srt.length && srt[i].t <= t) { const e = srt[i++]; cur = (e.d0 >>> k) & 1 ? (e.o0 >>> k) & 1 : -1; } if (t >= T0 + 20 && truth[k][t] !== -2) { if (cur !== truth[k][t]) log++; hi += truth[k][t] === 1; } }
          return [rows, log, hi];
        });
        res[mode].push(p.waveGaps ? p.waveGaps.length : 0);
      }
      check('pin log and pin rows of waveform smart pins = each pin\'s level clock by clock (20 MHz; an NCO, a PWM held high by a duty written every loop, an inverted pulse pin and a transition pin re-armed every loop), flushed every 4000 clocks or once at the end: no clock wrong, nothing left out',
        ['tick', 'big'].every(m => res[m].slice(0, 4).every(r => r[0] === 0 && r[1] === 0) && res[m][4] === 0) && res.tick[1][2] > 29000 && res.tick[2][2] > 5000 && res.tick[0][2] > 5000, res);
    }
    {   // v96, the worker: a Smart pin window opened after the run began is replayed from clock 0 all the same (the log
        // rebuilt for a waveform pin no longer counts as trimmed); the Scene's rows are there from the load's first clock
        // and go on (each copy of the simulator writes its own ring); a pause is at a whole clock; a cog with
        // no streamer instruction yet has the span's rows at the first view; a waveform too fast to log is marked busy
      const q = await compile('CON _clkfreq = 200_000_000\nDAT org\n wrpin ##P_NCO_FREQ | P_OE, #0\n wxpin #3, #0\n wypin ##$0400_0000, #0\n dirh #0\n wrpin ##P_ASYNC_TX | P_OE, #6\n wxpin ##(10 << 16) | 7, #6\n dirh #6\n wrpin ##P_PULSE | P_OE, #8\n wxpin ##(3 << 16) | 7, #8\n dirh #8\n wrpin ##P_NCO_FREQ | P_OE, #12\n wxpin #1, #12\n wypin ##$C000_0000, #12\n dirh #12\n.l testp #6 wc\n if_c wypin ch, #6\n if_c add ch, #1\n wypin #5, #8\n waitx #97\n jmp #.l\nch long $41\n');
      const msgs = [], vm = require('vm'), ctx = { console, P2Sim, P2_OPCODES: global.P2_OPCODES || require('../src/p2ops.js'), self: {}, postMessage(m) { msgs.push(m); }, importScripts() {}, setTimeout, clearTimeout, performance, TextEncoder, TextDecoder };
      ctx.globalThis = ctx; vm.createContext(ctx);
      vm.runInContext(require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'p2sim-worker.js'), 'utf8'), ctx);
      const send = d => ctx.onmessage({ data: d }), wait = ms => new Promise(r => setTimeout(r, ms)), X = s => vm.runInContext(s, ctx);
      const pinView = async pin => { for (let i = 0; i < 200; i++) { await wait(10); const m = msgs.filter(m => m.type === 'pinState' && m.view && m.view.pin === pin && !m.running).pop(); if (m && m.done) return m.view; } return null; };
      const nulls = v => v && v.hist ? v.hist.x.filter(x => x === null).length : -1;
      // (the reference: watched from the load, stepped by Clock to 250000 and to 251500)
      send({ type: 'load', run: 1, image: q.binary, lineMap: null, breakpoints: [], paused: true, pinWatch: [{ pin: 6, span: 64 }, { pin: 8, span: 64 }], xfrWatch: [{ cog: 0, span: 128 }] });
      send({ type: 'clock', n: 250000 }); const a6 = await pinView(6), a8 = await pinView(8), x0 = msgs.filter(m => m.type === 'xfrState').pop();
      msgs.length = 0; send({ type: 'clock', n: 2500 }); const b8 = await pinView(8); send({ type: 'stop' });
      // (opened at 250000, paused, nothing watched before)
      msgs.length = 0; send({ type: 'pinState', watch: [] }); send({ type: 'xfrState', watch: [] });
      send({ type: 'load', run: 2, image: q.binary, lineMap: null, breakpoints: [], paused: true, pinWatch: [] }); send({ type: 'clock', n: 250000 }); await wait(20);
      msgs.length = 0; send({ type: 'pinState', watch: [{ pin: 6, span: 64 }, { pin: 8, span: 64 }] }); const c6 = await pinView(6), c8 = await pinView(8);
      send({ type: 'stop' });
      // (watched from the load again: to 252000, and on by Clock to 252500: the same view as the reference there)
      msgs.length = 0; send({ type: 'load', run: 4, image: q.binary, lineMap: null, breakpoints: [], paused: true, pinWatch: [{ pin: 6, span: 64 }, { pin: 8, span: 64 }] });
      send({ type: 'clock', n: 252000 }); const d8 = await pinView(8), tb = X('Math.floor(p2.now)');
      msgs.length = 0; send({ type: 'clock', n: 252500 - tb }); const e8 = await pinView(8); send({ type: 'stop' });
      const reg = v => v && [v.t, v.exact, v.xq, v.yq, v.zq, v.sq, v.r, JSON.stringify(v.hist && [v.hist.x, v.hist.z, v.hist.s])];
      // (a run at its own pace: paused at a whole clock; a fast NCO on P12 marked busy, a slow one on P0 and a serial pin not)
      const q2 = await compile('CON _clkfreq = 200_000_000\nDAT org\n wrpin ##P_NCO_FREQ | P_OE, #0\n wxpin #3, #0\n wypin ##$0400_0000, #0\n dirh #0\n wrpin ##P_ASYNC_TX | P_OE, #6\n wxpin ##(10 << 16) | 7, #6\n dirh #6\n wrpin ##P_NCO_FREQ | P_OE, #12\n wxpin #1, #12\n wypin ##$C000_0000, #12\n dirh #12\n.l testp #6 wc\n if_c wypin #$55, #6\n waitx ##5000\n jmp #.l\n');
      msgs.length = 0; send({ type: 'pinState', watch: [] });
      // (until the run has passed 300000 clocks, however long this PC takes - it was a flat 500 ms, which a busy PC missed: v119's one failure)
      send({ type: 'load', run: 3, image: q2.binary, lineMap: null, breakpoints: [] }); for (let i = 0; i < 100 && !X('p2 && p2.now > 300000'); i++) await wait(100); send({ type: 'pause' }); await wait(100);
      const whole = X('Number.isInteger(p2.now) && p2.now > 300000'), bz = msgs.filter(m => m.type === 'state' && m.busyW).flatMap(m => m.busyW), b12 = bz.filter(z => (z.m0 >>> 12) & 1), b0 = bz.filter(z => z.m0 & 0x141);
      send({ type: 'stop' });
      check('worker: a Smart pin window opened after the run began is exact (from clock 0) and shows what one watching from the load does; the Scene\'s rows are whole after a paused load\'s first Clock, and on again they are the reference\'s',
        a6 && a8 && c6 && c8 && a6.exact && c6.exact && c8.exact && same(reg(a6), reg(c6)) && same(reg(a8), reg(c8)) && nulls(a8) === 0 && nulls(c8) === 0 && d8 && nulls(d8) === 0 && e8 && b8 && e8.t === 252500 && same(reg(b8), reg(e8)),
        { exact: [a6 && a6.exact, c6 && c6.exact, c8 && c8.exact], nulls: [nulls(a8), nulls(c8), nulls(d8), nulls(e8)], t: [a8 && a8.t, c8 && c8.t, d8 && d8.t, e8 && e8.t, tb], same: [same(reg(a6), reg(c6)), same(reg(a8), reg(c8)), same(reg(b8), reg(e8))], fields: b8 && e8 && reg(b8).map((x, i) => x === reg(e8)[i] ? 1 : 0).join('') });
      check('worker: a pause stops at a whole clock; a waveform with too many edges to log (an NCO toggling every clock or two) is reported as busy stretches for the trace, the slower smart outputs never; the Streamer view of a cog with no streamer instruction has the span\'s rows at once',
        whole && b12.length > 0 && b0.length === 0 && b12.every(z => z.to > z.from) && x0 && x0.view && x0.view.rows.n === 128, { whole, b12: b12.length, b0: b0.length, rows: x0 && x0.view && x0.view.rows.n });
    }
    {   // v97 (item 0, what the page is sent): 1. more pin changes between two reports than the simulator's log holds
        // (a pin toggling every 2 clocks through one Clock step of 1.5M clocks): the part not sent is a busy stretch
        // from the first change on - it was gone unmarked, the trace flat there; 2. a monitor's frames carry their V
        // sync's time and are the same frames whatever the run's slices (they had the time the slice ended);
        // 3. the assistant's run says what of the pins' history it no longer has
      const msgs = [], vm = require('vm'), ctx = { console, P2Sim, P2_OPCODES: global.P2_OPCODES || require('../src/p2ops.js'), self: {}, postMessage(m) { msgs.push(m); }, importScripts() {}, setTimeout, clearTimeout, performance, TextEncoder, TextDecoder };
      ctx.globalThis = ctx; vm.createContext(ctx);
      vm.runInContext(require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'p2sim-worker.js'), 'utf8'), ctx);
      const send = d => ctx.onmessage({ data: d });
      const fast = await compile('CON _clkfreq = 200_000_000\nDAT org\n dirh #0\n rep #1, #0\n outnot #0\n');
      send({ type: 'load', run: 1, image: fast.binary, lineMap: null, breakpoints: [], paused: true, pinWatch: [] });
      msgs.length = 0; send({ type: 'clock', n: 1500000 });
      const st = msgs.filter(m => m.type === 'state').pop(), bz = st && st.busy; send({ type: 'stop' });
      const lost = { n: st && st.changes.length, from: bz && bz.from, to: bz && bz.to, first: st && st.changes[0] && st.changes[0].s, m0: bz && bz.m0 };
      // v178: a slow pin beside the fast one (P5 toggling every 20000 clocks, P0 every 2): P5's changes are all kept, only P0 is busy
      const mix = await compile('CON _clkfreq = 200_000_000\nDAT org\n dirh #0\n dirh #5\n.l rep #1, ##10000\n outnot #0\n outnot #5\n jmp #.l\n');
      send({ type: 'load', run: 3, image: mix.binary, lineMap: null, breakpoints: [], paused: true, pinWatch: [] });
      msgs.length = 0; send({ type: 'clock', n: 1500000 });
      const sm = msgs.filter(m => m.type === 'state').pop(); send({ type: 'stop' });
      const p5 = []; { let prev = 0; for (const c of sm ? sm.changes : []) { const v = c.o0 >>> 5 & 1; if (v !== prev) { p5.push(c.s); prev = v; } } }
      const gaps = p5.slice(1).map((x, i) => Math.round((x - p5[i]) * 200e6));
      check('worker: a slow pin beside a fast one keeps every change in the trace (P5 toggling every 20000 clocks while P0 toggles every 2: all of P5\'s edges are sent, evenly spaced; only P0 is in the busy stretch) - it was all pins that toggled, their changes dropped',
        p5.length >= 55 && gaps.every(g => Math.abs(g - 20000) <= 12) && sm.busy && (sm.busy.m0 & 1) === 1 && !(sm.busy.m0 & 0x20) && sm.changes.length < 6200, { p5: p5.length, gaps: gaps.slice(0, 6), bad: gaps.filter(g => Math.abs(g - 20000) > 12).slice(0, 6), m0: sm && sm.busy && sm.busy.m0, n: sm && sm.changes.length });
      // (a small VGA signal on digital pins: H sync P3, V sync P4, a colour bit on P0; a monitor set up by hand)
      const vga = await compile('CON _clkfreq = 200_000_000\nDAT org\n dirh #0 addpins 4\n outh #3 addpins 1\n.f mov n, #20\n.ln outl #3\n waitx #20\n outh #3\n waitx #30\n outnot #0\n waitx #150\n djnz n, #.ln\n outl #4\n waitx #300\n outh #4\n jmp #.f\nn long 0\n');
      const frames = async pieces => {
        msgs.length = 0; send({ type: 'load', run: 2, image: vga.binary, lineMap: null, breakpoints: [], paused: true, pinWatch: [], monitor: { id: 'm', kind: 'vga', digital: true, r: 0, g: 1, b: 2, h: 3, v: 4 } });
        for (const n of pieces) send({ type: 'clock', n });
        const f = msgs.filter(m => m.type === 'monitor').map(m => [m.frames, m.w, m.h, m.seconds, require('crypto').createHash('sha1').update(Buffer.from(m.img.buffer)).digest('hex').slice(0, 8)].join(' '));
        send({ type: 'stop' }); return f;
      };
      const f1 = await frames([300000]), f2 = await frames([212345, 1, 7777, 40000, 39877]);   // (the program starts near clock 202000)
      // (the assistant's own run: the same toggling pin for 3M clocks, and an NCO too fast to log)
      const fast2 = await compile('CON _clkfreq = 200_000_000\nDAT org\n wrpin ##P_NCO_FREQ | P_OE, #12\n wxpin #1, #12\n wypin ##$C000_0000, #12\n dirh #12\n dirh #0\n rep #1, #0\n outnot #0\n');
      msgs.length = 0; send({ type: 'ai-run', id: 1, image: fast2.binary, clocks: 3000000, maxMs: 20000 }); send({ type: 'ai-query', id: 2, q: { what: 'pins', pins: [0], from: 0, max: 10 } });
      const ar = (msgs.find(m => m.type === 'ai' && m.id === 1) || {}).result || {}, aq = (msgs.find(m => m.type === 'ai' && m.id === 2) || {}).result || {};
      check('worker: pin changes beyond what the log holds between two reports are a busy stretch from the first one on (not lost unmarked); a monitor\'s frames are the same, with their V sync\'s time, whatever the slices; the assistant\'s run says where its pin history starts and which smart pin stretches it has no edges for',
        lost.n === 6000 && bz && lost.from < 1e-5 && Math.abs(lost.to - lost.first) < 1e-9 && (lost.m0 & 1) === 1
        && f1.length >= 4 && same(f1, f2)
        && ar.historyFrom > 1000000 && ar.notKept && ar.notKept.P12 && ar.notKept.P12.length >= 1 && aq.historyFrom === ar.historyFrom && !aq.notKept,
        { lost, f1: f1.slice(0, 3), f2: f2.slice(0, 3), n: [f1.length, f2.length], ai: [ar.historyFrom, ar.notKept && Object.keys(ar.notKept), aq.historyFrom, ar.error, aq.error] });
    }
    {   // v103 (Chip's item 4): bench/converter-modes.spin2, every SETCMOD way of the colour-space converter by turn
        // (P0 steps on, the line's number on P56..P63): off / VGA (identity, sync inverted, + p, signed Y Pb Pr) /
        // composite + S-video / composite, from SETDACS and from the streamer's colour bars, the PAL carrier, HDMI and
        // HDMI reversed. It builds, each line sets the converter as its comment says and the pins get the levels
      const srcC = require('fs').readFileSync(require('path').join(__dirname, '..', 'bench', 'converter-modes.spin2'), 'latin1').replace(/\r/g, '');
      const runC = async (m, after) => { const img = await compile(srcC.replace(/MODE     = 0 /, 'MODE     = ' + m + ' ')); const p = new P2Sim(); p.dacTrace = true; p.load(img.binary); let hd = 0, cs = 0; p.hdmiSink = () => { hd++; }; p.cscSink = () => { cs++; };
        p.run(450000); if (after) after(p);
        const c = p.cogs[0], lv = pin => [...new Set(p.dacLog.filter(e => e.pin === pin).map(e => Math.round(e.v)))];
        return { m, cmod: c.cmod || 0, hdmi: !!c.hdmi, rev: !!c.hdmiRev, x3: lv(19), x2: lv(18), x1: lv(17), x0: lv(16), hd, cs, leds: (p.pinsOut[1] >>> 24) & 255, halted: p.halted || null }; };
      const has = (a, ...v) => v.every(x => a.includes(x));
      const wantC = { 0: r => r.cmod === 0 && has(r.x3, 224) && has(r.x2, 144) && has(r.x1, 80) && has(r.x0, 32), 1: r => r.cmod === 0 && has(r.x3, 0, 255) && has(r.x2, 0, 255) && has(r.x1, 0, 255) && has(r.x0, 2, 1),
        2: r => r.cmod === 0b0100000 && has(r.x3, 0, 255) && has(r.x0, 0, 255) && !r.x0.includes(2), 3: r => r.cmod === 0b0100001, 4: r => r.cmod === 0b0101110 && has(r.x3, 2, 1) && has(r.x2, 2, 1) && has(r.x1, 2, 1),
        6: r => r.cmod === 0b0110000 && has(r.x3, 16) && has(r.x2, 128) && has(r.x1, 128) && r.x3.length > 5, 7: r => has(r.x3, 140) && has(r.x2, 128),
        8: r => r.cmod === 0b1010000 && r.cs > 5000 && has(r.x1, 128) && r.x3.length > 5, 9: r => r.cmod === 0b1110000 && r.cs > 5000 && r.x1.length > 5, 12: r => r.hdmi && !r.rev && r.hd > 5000, 13: r => r.hdmi && r.rev && r.hd > 5000 };
      // v108 (Chip: "the IQ modulator is overflowing ... pre-attenuate the data so it can generate sine waves"): the
      // composite lines' bars (the $A0 set) keep luma + chroma inside 0..255 at every carrier phase, the full-scale
      // set would not; Y Pb Pr's white is 235, not past 255
      const barSets = srcC.split('\n').filter(l => /^\s+long\s/.test(l) && (l.match(/\$\w{4}_\w{4}/g) || []).length === 8).map(l => l.match(/\$\w{4}_\w{4}/g).map(h => parseInt(h.slice(1).replace('_', ''), 16)));
      const NTm = [0x264B0F3C, 0x2EEBE728, 0x10D71880], s8c = v => v << 24 >> 24;
      const spanC = w => { const k = NTm[0], y = (k & 255) + (((w >>> 24) * (k >>> 24) + ((w >>> 16) & 255) * ((k >>> 16) & 255) + ((w >>> 8) & 255) * ((k >>> 8) & 255)) >> 7); let lo = y, hi = y;
        for (let j = 0; j < 256; j++) { const o = P2Sim.cscComposite(w >>> 0, NTm[0], NTm[1], NTm[2], 0x70, (j << 24) >>> 0), v = y + s8c((o.fyc - o.fys) & 255); if (v < lo) lo = v; if (v > hi) hi = v; } return [lo, hi]; };
      const spans = barSets.map(a => a.map(spanC)), fits = a => a.every(([lo, hi]) => lo >= 0 && hi <= 255);
      const gotC = []; for (const m of Object.keys(wantC)) gotC.push(await runC(+m));
      const stepC = await runC(2, p => { p.setInput(0, 1); p.run(470000); });
      check('bench/converter-modes.spin2: every SETCMOD way of the colour-space converter by turn - it builds, each line tried sets the converter as it says (off, VGA with the sync on X0 / inverted / the p byte added, signed Y Pb Pr, a SETDACS colour through the matrix, composite + S-video, composite, HDMI and HDMI reversed) and the DAC pins get those levels, the bars of the composite lines are attenuated so that luma + chroma never wraps the DAC byte, the number is on P56..P63, and a change on P0 goes on to the next line',
        gotC.every(r => !r.halted && r.leds === r.m && wantC[r.m](r)) && stepC.leds === 3 && stepC.cmod === 0b0100001
        && spans.length === 2 && !fits(spans[0]) && fits(spans[1]) && Math.max(...gotC.find(r => r.m === 6).x3) === 235, { spans, got: gotC.map(r => ({ ...r, x3: r.x3.slice(0, 6), x2: r.x2.slice(0, 6), x1: r.x1.slice(0, 6), x0: r.x0.slice(0, 6) })), stepC: { leds: stepC.leds, cmod: stepC.cmod } });
    }
    {   // v122 (Chip: "write the P2 HDMI audio driver and the simulator-side HDMI monitor with audio decoder"):
        // bench/hdmi-audio.spin2 builds a data island into every line's blanking (audio sample packets, the audio clock,
        // two InfoFrames) and the worker's HDMI monitor reads them back: every packet's check bits right, 48 kHz from
        // N / CTS and from the channel status, the samples the program's own tones; a damaged island is counted
      const srcA = require('fs').readFileSync(require('path').join(__dirname, '..', 'bench', 'hdmi-audio.spin2'), 'latin1');
      const rA = await compile(srcA);
      const msgs = [], vm = require('vm'), ctx = { console, P2Sim, P2_OPCODES: global.P2_OPCODES || require('../src/p2ops.js'), self: {}, postMessage(m) { msgs.push(m); }, importScripts() {}, setTimeout, clearTimeout, performance, TextEncoder, TextDecoder };
      ctx.globalThis = ctx; vm.createContext(ctx);
      vm.runInContext(require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'p2sim-worker.js'), 'utf8'), ctx);
      const X = s => vm.runInContext(s, ctx);
      ctx.onmessage({ data: { type: 'load', run: 1, image: rA.binary, lineMap: null, breakpoints: [], paused: true, pinWatch: [] } });
      X('var hdS = [], hdF = p2.hdmiSink; p2.hdmiSink = (t, c, d, r) => { hdS.push(t, d >>> 0); hdF(t, c, d, r); };');
      const endA = 13000000;                                // (three V syncs: the monitor's first frame)
      X(`while (p2.now < ${endA}) { p2.run(Math.min(${endA}, p2.now + 200000)); }`);
      const A = JSON.parse(X('JSON.stringify({ ...hds[1].au, nib: 0, dur: hds[1].dur, n8: hdS.length / 2, spacing: (() => { for (let i = 2; i < hdS.length; i += 2) if (hdS[i] - hdS[i - 2] !== 10) return i / 2; return 0; })() })'));
      const frameA = msgs.filter(m => m.type === 'monitor');                  // (a frame's message takes the samples decoded so far)
      A.L = [].concat(...frameA.map(m => [...m.audio.L]), A.L); A.R = [].concat(...frameA.map(m => [...m.audio.R]), A.R);
      const fl = Math.round(523.25 * 89478.485), fr = Math.round(261.63 * 89478.485), sn = (f, i) => Math.round(8000 * Math.sin(2 * Math.PI * ((f * i) % 2 ** 32) / 2 ** 32));
      let errA = A.L.length >= 2380 ? 0 : 99; for (let i = 0; i < Math.min(6000, A.L.length); i++) errA = Math.max(errA, Math.abs(A.L[i] * 32768 - sn(fl, i)), Math.abs(A.R[i] * 32768 - sn(fr, i)));
      const badA = Object.values(A.bad).reduce((x, y) => x + y, 0), linesA = Math.floor((endA - 427000) / 8000);
      check('bench/hdmi-audio.spin2 and the HDMI monitor: a data island in every line (guard bands, two packets), no check bits or parity wrong, the samples are the program\'s tones (C5 left, C4 right, amplitude 8000) at 192 per 125 lines, 48 kHz by N / CTS (6144 / 25000) and by the channel status (channel number 1 on the left: v125), 16 bits, the two InfoFrames (video code 1, 2 channels); H sync 96 characters, a sample every 10 clocks; the monitor\'s frame is 640 x 480',
        A.spacing === 0 && Math.abs(A.islands - linesA) <= 1 && A.pk.audio === A.islands && A.pk.acr >= 30 && A.pk.avi >= 2 && A.pk.aif >= 2 && A.pk.other === 0 && badA === 0 && Math.abs(A.total - A.islands * 192 / 125) <= 2 && A.cs[2] === 0x10
        && A.L.length === A.total && errA <= 1 && A.N === 6144 && A.CTS === 25000 && A.fsCs === 48000 && A.bits === 16 && A.pcm && A.vic === 1 && A.ch === 2 && same(A.dur[0], [960, 7040]) && frameA.length === 1 && frameA[0].w === 640 && frameA[0].h === 480 && !frameA[0].nosig,
        { ...A, L: A.L.length, R: A.R.length, errA, linesA, frames: frameA.map(m => [m.w, m.h, m.nosig]) });
      // v128: the driver begins every line with XZERO (the streamer's phase starts again: bench108), so every sample is
      // 10 clocks from the last; with XCONT in its place and a frequency a little high the monitor counts the
      // characters that are not (a real display glitched on the one every 4.3 s the true frequency gives)
      {
        const srcX = srcA.replace('xzero   m_c8, c_a', 'xcont   m_c8, c_a').replace('setxfrq ##$0CCCCCCC+1', 'setxfrq ##$0CCD0000');
        const rX = await compile(srcX), msgX = [], cx = { console, P2Sim, P2_OPCODES: ctx.P2_OPCODES, self: {}, postMessage(m) { msgX.push(m); }, importScripts() {}, setTimeout, clearTimeout, performance, TextEncoder, TextDecoder };
        cx.globalThis = cx; vm.createContext(cx);
        vm.runInContext(require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'p2sim-worker.js'), 'utf8'), cx);
        cx.onmessage({ data: { type: 'load', run: 1, image: rX.binary, lineMap: null, breakpoints: [], paused: true, pinWatch: [] } });
        vm.runInContext('while (p2.now < 13200000) { p2.run(Math.min(13200000, p2.now + 200000)); }', cx);
        const MX = JSON.parse(vm.runInContext('JSON.stringify({ mis: hds[1].mis, dt: hds[1].misDt })', cx)), fX = msgX.filter(m => m.type === 'monitor'), mis0 = X('hds[1].mis');
        check('HDMI monitor (v128): bench/hdmi-audio.spin2 begins each line with XZERO and every character is 10 clocks long; the same with XCONT there and SETXFRQ $0CCD0000 has a 9-clock character about every 1638 - the monitor counts them and its frame says so',
          srcX !== srcA && /xzero   m_c8, c_a/.test(srcA) && mis0 === 0 && !frameA[0].mistimed && MX.mis > 500 && MX.mis < 1000 && MX.dt === 9 && fX.length >= 1 && fX[0].mistimed && fX[0].mistimed.n > 300 && fX[0].mistimed.dt === 9, { mis0, MX, f: fX.map(m => m.mistimed) });
      }
      // the next frame comes at the next V sync with all of its sound, following the first frame's
      const runTo = T => X(`while (p2.now < ${T}) { p2.run(Math.min(${T}, p2.now + 200000)); }`);
      runTo(endA + 4600000);
      const frameB = msgs.filter(m => m.type === 'monitor' && m.audio), LB = [].concat(...frameB.map(m => [...m.audio.L])), RB = [].concat(...frameB.map(m => [...m.audio.R]));
      let errB = 0; for (let i = 0; i < Math.min(6000, LB.length); i++) errB = Math.max(errB, Math.abs(LB[i] * 32768 - sn(fl, i)), Math.abs(RB[i] * 32768 - sn(fr, i)));
      check('HDMI monitor: the next frame comes at the next V sync, 640 x 480, with a whole frame\'s sound (about 806 samples) following the first frame\'s without a gap',
        frameB.length === 2 && frameB[1].w === 640 && frameB[1].h === 480 && !frameB[1].nosig && frameB[1].audio.L.length >= 796 && frameB[1].audio.L.length <= 812 && errB <= 1 && LB.length === frameB[0].audio.L.length + frameB[1].audio.L.length,
        { frames: frameB.map(m => [m.w, m.h, m.audio.L.length, m.audio.at]), errB });
      // one line again with a red symbol of the first packet changed to another TERC4 symbol: that subpacket's check fails,
      // its sample is not taken; with a symbol that is no TERC4 symbol the island is given up
      const lineOf = k => X(`(() => { let i = 0; while (hdS[i + 1] !== hdS[1 + 1600 * ${k}]) i += 2; return JSON.stringify(hdS.slice(1600 * ${k}, 1600 * ${k} + 1600).filter((v, j) => j & 1)); })()`);
      const ln = JSON.parse(lineOf(40)), isl = ln.findIndex(d => (d & 2) && ((d >>> 12) & 0x3FF) === 0b0100110011 && (d >>> 22) === 0b0100110011);
      const feed = (arr) => X(`(() => { const a = hds[1].au, b = { ...a.bad }, n = a.total, c = p2.cogs[1]; let t = hr.clk[(hr.w - 1) & ${(1 << 18) - 1}]; for (const d of ${JSON.stringify(arr)}) hdPix(t += 10, c, d, 8); return JSON.stringify({ sub: a.bad.sub - b.sub, symbol: a.bad.symbol - b.symbol, header: a.bad.header - b.header, frame: a.bad.frame - b.frame, got: a.total - n }); })()`);
      const clean = JSON.parse(feed(ln));
      const hit = ln.slice(); hit[isl + 2 + 5] = ((hit[isl + 2 + 5] & 0x003FFFFF) | (((hit[isl + 2 + 5] >>> 22) === 0b1010011100 ? 0b1001100011 : 0b1010011100) << 22)) >>> 0;
      const dmg = JSON.parse(feed(hit));
      const junk = ln.slice(); junk[isl + 2 + 5] = ((junk[isl + 2 + 5] & 0x003FFFFF) | (0b1111100000 << 22)) >>> 0;
      const gone = JSON.parse(feed(junk));
      check('HDMI monitor: a line sent again decodes as before; with one TERC4 symbol of an audio packet changed, a subpacket check fails and its sample is left out; with a symbol that is not TERC4, the island is given up and counted',
        isl === 16 && clean.got >= 1 && clean.sub + clean.symbol + clean.header + clean.frame === 0 && dmg.sub === 1 && dmg.got === clean.got - 1 && dmg.header === 0 && gone.symbol === 1 && gone.got === 0, { isl, clean, dmg, gone });
    }
    {   // v111 (Chip: "a FIFO Window which shows what the FIFO is doing ... make those other windows, too"): p2.sysView, the
        // snapshot behind the system windows - the FIFO (an unaligned RDFAST with a block wrap, two bytes taken), the
        // events (cog 0's boot SE1 flag, a CT1 target ahead, a SETSE2), the hub (a lock held), the CORDIC (a command in
        // the pipeline), the executor
      const sv = 'CON _clkfreq = 200_000_000\nDAT org\n rdfast #1, ##$1001\n rfbyte a\n rfbyte a\n getct b\n addct1 b, ##100_000_000\n setse2 #%001_000000 | 5\n locknew L\n locktry L\n qmul ##1000, ##1000\n.l jmp #.l\na res 1\nb res 1\nL res 1\n';
      const svi = await compile(sv), q = new P2Sim(); q.load(svi.binary); q.run(260000);
      const F = q.sysView('fifo', 0), E = q.sysView('events', 0), Hb = q.sysView('hub'), C = q.sysView('cordic'), X = q.sysView('exec', 0);
      const flagsBefore = E.flags.join(), E2 = q.sysView('events', 0);    // (looking does not take a flag)
      check('v111: the system windows\' snapshot (p2.sysView) - the FIFO after RDFAST #1,$1001 and two RFBYTEs (pointer $1003, the 63-byte first pass of a block that wraps to $1000), cog 0\'s events (SE1 set from the boot ROM, CT1 not yet, SETSE2 on P5 rising), a held lock, a QMUL\'s result in the CORDIC\'s pair (v121: out long before, not "in the pipeline"), the executor at its JMP',
        F && F.set && !F.write && F.start === 0x1001 && F.ptr === 0x1003 && F.getptr === 0x1003 && F.used === 2 && F.blocks === 1 && F.region && F.region.start === 0x1001 && F.region.len === 63 && F.region.used === 2 && F.base.start === 0x1000 && F.bytes.length === 32 && F.bytes.some(b => b.a === 0x1003) && F.lastN === 1 && F.user === 'cog'
        && E.flags.length === 16 && E.flags[4] === true && E.flags[1] === false && !E.ct[0].passed && E.ct[1].passed && E.se[1] && E.se[1].cfg === 0x45 && E.se[0] === null && E2.flags.join() === flagsBefore
        && Hb.cogs.length === 8 && Hb.cogs[0].running && !Hb.cogs[1].running && Hb.locks.filter(l => l.owner === 0).length === 1 && Hb.locks.filter(l => l.alloc).length === 1 && Hb.freq === 200e6
        && C.cogs[0].pipe.length === 0 && C.cogs[0].qf === 0 && C.cogs[0].qx === 1000000 && C.cogs[0].gotX && C.len >= 55 && X.running && X.exec === 'cog' && X.stack.length === 8 && !X.rep && X.ir >>> 0 === q.cogs[0].reg[X.pc] >>> 0,
        { F: { ...F, bytes: F && F.bytes.length }, E, locks: Hb.locks.filter(l => l.alloc || l.owner >= 0), cor: C.cogs[0], X });
    }
    {   // v112 (bench93 .. bench96 on the P2): what those benches found, in one small program - the pipeline two ahead,
        // SKIPF's first skipped instruction costing 2 clocks, PTRx's 20-bit wrap, SETQ2 + RDBYTE leaving D, GETBRK WCZ's
        // interrupt bits, the FIFO's read-ahead holding old data, a counter running on over a WRPIN of its own mode
      const s12 = ['CON _clkfreq = 200_000_000', 'DAT org', ' mov ptra, ##$4000', ' mov x, #0', ' mov y, #0', ' mov z, #0',
        ' mov s1, n1', 's1 mov x, #1', ' mov s2, n2', ' nop', 's2 mov y, #1', ' mov s3, n3', ' nop', ' nop', 's3 mov z, #1',
        ' wrlong x, ptra++', ' wrlong y, ptra++', ' wrlong z, ptra++',
        ' getct t0', ' skipf #%1', ' add n, #1', ' add n, #1', ' add n, #1', ' getct t1', ' sub t1, t0', ' wrlong t1, ptra++',
        ' mov ptrb, ##$123F_FFFC', ' rdlong x, ptrb++', ' wrlong ptrb, ptra++',
        ' mov x, #$55', ' setq2 #0', ' rdbyte x, #0', ' wrlong x, ptra++',
        ' stalli', ' setint1 #5', ' setint3 #9', ' getbrk x wcz', ' wrlong x, ptra++', ' setint1 #0', ' setint3 #0', ' allowi',
        ' wrlong #7, ##$5000', ' rdfast #0, ##$5000', ' waitx #50', ' wrlong #9, ##$5000', ' rflong x', ' wrlong x, ptra++',
        ' drvl #41', ' wrpin ##%01110_0 | %0001 << 28, #40', ' wxpin #0, #40', ' wypin #0, #40', ' dirh #40', ' waitx #20',
        ' drvh #41', ' waitx #8', ' drvl #41', ' waitx #8', ' drvh #41', ' waitx #8', ' drvl #41', ' waitx #8',
        ' wrpin ##%01110_0 | %0001 << 28, #40', ' waitx #20', ' drvh #41', ' waitx #8', ' drvl #41', ' waitx #20', ' rdpin x, #40', ' wrlong x, ptra++',
        '.l jmp #.l', 'n1 mov x, #2', 'n2 mov y, #2', 'n3 mov z, #2', 'x res 1', 'y res 1', 'z res 1', 'n res 1', 't0 res 1', 't1 res 1', ''].join('\n');
      const i12 = await compile(s12), q = new P2Sim(); q.load(i12.binary); q.run(300000);
      const got12 = []; for (let k = 0; k < 9; k++) got12.push(q.rdL(0x4000 + 4 * k) >>> 0);
      check('v112 (bench93 .. bench96 on the P2): a write into the next instruction or the one after still runs the old one and three on the new, SKIPF #%1 costs the 2 clocks of the instruction it cancels, PTRB++ from $123F_FFFC is $1230_0000, SETQ2 + RDBYTE leaves D, GETBRK WCZ shows STALLI and the SETINT sources ($9_0502), a long rewritten after RDFAST read it still comes out of the FIFO old, a rise counter runs on over a WRPIN of its own mode (3 rises), and GETCT is the simulator\'s clock + 6',
        got12.join() === [1, 1, 2, 10, 0x12300000, 0x55, 0x90502, 7, 3].join() && P2Sim.CT_OFF === 6 && q.rdL(0x5000) === 9, { got: got12.map(v => '$' + v.toString(16)), ctOff: P2Sim.CT_OFF, halted: q.halted || null });
      // (Chip, 16 Nov: "make each of these instructions a different color, and match the color to each ball in the
      // pipeline") the CORDIC window is told which command each ball is, and whose result the pair holds; and a
      // program built without DEBUG finds the boot ROM at $FC000 (bench97)
      const iq = await compile('CON _clkfreq = 200_000_000\nDAT org\n qdiv a, #7\n getqx a\n qmul a, #3\n qrotate a, #5\n qexp a\n.l jmp #.l\na long 1000\n'), qq = new P2Sim(); qq.load(iq.binary); qq.run(260000);
      // (v121: the snapshot is the CORDIC at its clock - taken 12 clocks after the QEXP, with the three on their way;
      // at the run's end all are out and the pair holds the last one's, the QEXP's: it showed them in the pipeline
      // still, and the QDIV's result)
      const qm = new P2Sim(); qm.load(iq.binary); qm.run(qq.cogs[0].qlog[21] + 12);
      const cv = qm.sysView('cordic').cogs[0], cvEnd = qq.sysView('cordic').cogs[0];
      check('v112: the CORDIC window\'s snapshot says which command each one in the pipeline is (QMUL, QROTATE, QEXP after a QDIV whose result was taken: 0, 4, 7 and 1; once all are out none is in the pipeline and the pair holds the QEXP\'s, there), and a program without DEBUG has the boot ROM at $FC000 ($FF80_0800 first, the same long at $7C000)',
        cv.pipe.map(e => e.f).join() === '0,4,7' && cv.qf === 1 && !cv.gotX && cvEnd.pipe.length === 0 && cvEnd.qf === 7 && cvEnd.gotX && cvEnd.gotY && qq.rdL(0xFC000) === 0xFF800800 && qq.rdL(0x7C000) === 0xFF800800, { pipe: cv.pipe, qf: cv.qf, end: cvEnd, rom: qq.rdL(0xFC000) });
    }
    {   // v121 (Chip: the System windows clock by clock, as the Streamer and Smart pin windows): the CORDIC window's strip
        // is p2.sysSpan('cordic') - the commands and GETQX / GETQYs of a span of clocks from the simulator's log - and
        // P2Sim.sysAt(span, t) the CORDIC's state at one clock of it. Held to the simulator itself, stopped at every
        // clock of the span in turn: the commands on their way, whose result the pair holds, X / Y there or taken
      const sq = ['CON _clkfreq = 200_000_000', 'DAT org', ' qmul a, #3', ' qdiv a, #7', ' qrotate a, #5', ' getqx r', ' getqy r', ' getqx r', ' waitx #80', ' getqx r', ' getqx r',
        ' qsqrt a, #0', ' qlog a', ' waitx #30', ' qexp a', ' getqy r', ' qvector a, #9', ' qfrac a, #11', ' waitx #100', '.l jmp #.l', 'a long 1000', 'r res 1', ''].join('\n');
      const iq = await compile(sq), full = new P2Sim(); full.load(iq.binary); full.run(400000);
      const t0 = full.cogs[0].qlog[0] - 6, t1 = t0 + 520, q = new P2Sim(); q.load(iq.binary);
      // (the simulator's own state at clock t: its pipeline settles when the cog next looks, so what is out by t is
      // taken as out here - the commands still on their way, and the pair with the last one out)
      const own = t => { const c = q.cogs[0], done = c.cordic.filter(e => e.at <= t), last = done[done.length - 1];
        return { outs: c.cordic.filter(e => e.at > t).map(e => e.at).join(), f: last ? last.f : c.qf ?? -1, x: (last ? last.x : c.qx) >>> 0, y: (last ? last.y : c.qy) >>> 0, gotX: last ? true : !!c.gotX, gotY: last ? true : !!c.gotY }; };
      const want = []; for (let t = t0; t <= t1; t++) { q.run(t); want.push(own(t)); }
      const S = q.sysSpan('cordic', 0, t1, t1 - t0 + 1), bad = [];
      // (a GETQX / GETQY that waits: the simulator runs it whole at its first clock, the result it waits for taken in
      // then - through the wait the CORDIC is as it was the clock before, nothing comes out until the wait's end)
      // (and a command that waits for its hub slot is run whole at its first clock too, what is out by its slot taken
      // in and the pair marked: those clocks, 7 a command at most, are not compared - the slot's clock is)
      let cmp = 0;
      for (let t = t0; t <= t1; t++) { const a = P2Sim.sysAt(S, t).cogs[0], rd = S.cogs[0].reads.find(r => r.t0 <= t && r.at > t), w = want[(rd ? rd.t0 - 1 : t) - t0], p = a.pair;
        if (a.wait.length) continue;
        cmp++;
        const g = { outs: a.wait.concat(a.pipe).map(e => e.out).sort((m, n) => m - n).join(), f: p.f, x: p.x >>> 0, y: p.y >>> 0, gotX: p.gotX, gotY: p.gotY };
        if (JSON.stringify(g) !== JSON.stringify(w) && bad.length < 4) bad.push({ t: t - t0, g, w }); }
      // the same span from a run in one piece, and a shorter span of it: the same commands at the same clocks
      const S1 = full.sysSpan('cordic', 0, t1, t1 - t0 + 1), S2 = full.sysSpan('cordic', 0, t1 - 100, 200), a2 = P2Sim.sysAt(S2, t1 - 150), a1 = P2Sim.sysAt(S, t1 - 150);
      const c0 = S.cogs[0], rowsOk = c0.cmds.every((e, i) => c0.cmds.every((o, j) => i === j || o.row !== e.row || o.out <= e.t0 || e.out <= o.t0));
      check('v121: the CORDIC strip (p2.sysSpan / P2Sim.sysAt) - eight commands of every kind, GETQX / GETQYs that wait, that find their result there, and one that finds none on its way (QMT): at each clock of 521 (but those a command waits for its hub slot) the commands on their way, whose result the pair holds and X / Y there or taken are the simulator\'s own, stopped at that clock; each command 58 clocks from its hub slot; commands on their way together have rows of their own; a run in one piece and a shorter span give the same',
        !bad.length && cmp === 521 - c0.cmds.reduce((n, e) => n + e.in - e.t0, 0) && cmp >= 465 && c0.cmds.length === 8 && c0.cmds.map(e => e.f).join() === '0,1,4,3,6,7,5,2' && c0.cmds.every(e => e.out - e.in === 58 && e.in - e.t0 >= 0 && e.in - e.t0 < 8) && c0.reads.length === 6 && c0.reads.filter(r => r.mt).length === 1 && c0.reads.some(r => r.at > r.t0) && rowsOk && Math.max(...c0.cmds.map(e => e.row)) >= 2
        && JSON.stringify(S1) === JSON.stringify(S) && JSON.stringify(a2.cogs[0]) === JSON.stringify(a1.cogs[0]) && S.cogs[0].base.known && P2Sim.sysAt(S, t0 - 1) === null && q.sysSpan('nothing', 0) === null,
        { bad, cmp, cmds: c0.cmds, reads: c0.reads, rowsOk, same: JSON.stringify(S1) === JSON.stringify(S) });
    }
    {   // v121, the Hub window's strip: p2.sysSpan('hub') - the sys instructions with their sys slots, the cogs and locks
        // as they change - and P2Sim.sysAt, held to the simulator stopped at each clock (but the clocks a sys instruction
        // is under way: the simulator runs it whole at its first clock)
      const sh = ['CON _clkfreq = 200_000_000', 'DAT org', ' locknew L', ' locktry L wc', ' coginit #1, ##@c1', ' waitx #100', ' lockrel L', ' waitx ##700', ' cogid me', ' waitx #40', ' cogstop #1', ' lockret L', ' locktry L wc', '.l jmp #.l', 'L long 0', 'me long 0',
        'DAT org', 'c1 locktry #0 wc', ' if_nc jmp #c1', ' waitx #20', ' lockrel #0', ' waitx #30', ' locktry #0 wc', '.h jmp #.h', ''].join('\n');
      const ih = await compile(sh), full = new P2Sim(); full.load(ih.binary); full.run(400000);
      // (from the LOCKNEW on: the clock setup's HUBSETs come before it)
      let k0 = 0; while (full.sysLog[k0 + 3] !== 4) k0 += 6;
      const t0 = full.sysLog[k0] - 6, t1 = t0 + 1500, q = new P2Sim(); q.load(ih.binary);
      const want = []; for (let t = t0; t <= t1; t++) { q.run(t); want.push(JSON.stringify({ run: q.cogs.map(c => c.running ? 1 : 0), owner: Array.from(q.locks), alloc: Array.from(q.lockAlloc) })); }
      const S = q.sysSpan('hub', 0, t1, t1 - t0 + 1), bad = []; let cmp = 0;
      for (let t = t0; t <= t1; t++) {
        if (S.ops.some(o => o.t0 <= t && t < o.slot + (o.op === 2 ? 7 : o.op === 3 ? 2 : 1))) continue;
        const a = P2Sim.sysAt(S, t), g = JSON.stringify({ run: a.run, owner: a.owner, alloc: a.alloc }); cmp++;
        if (g !== want[t - t0] && bad.length < 3) bad.push({ t: t - t0, g, w: want[t - t0] });
      }
      const words = S.ops.map(o => `${o.cog}:${o.op}:${o.arg}:${o.res}`).join(' '), hv = q.sysView('hub'), hs = P2Sim.hubSlots(t1);
      const S1 = full.sysSpan('hub', 0, t1, t1 - t0 + 1);
      check('v121: the Hub strip (p2.sysSpan / P2Sim.sysAt) - LOCKNEW, LOCKTRY, COGINIT, LOCKREL, COGID, COGSTOP, LOCKRET and a LOCKTRY of a lock given back in cog 0, a LOCKTRY, LOCKREL and LOCKTRY in cog 1: every one at its cog\'s turn on the sys counter; who runs and who holds the lock at each clock are the simulator\'s own, stopped at that clock; cog 1 holds lock 0 when it is stopped and the lock comes free; the hub RAM slots are the snapshot\'s; a run in one piece gives the same',
        !bad.length && cmp > 1400 && words === '0:4:-1:0 0:6:0:1 0:2:1:1 0:7:0:0 1:6:0:1 1:7:0:0 1:6:0:1 0:1:-1:0 0:3:1:1 0:5:0:0 0:6:0:0' && S.ops.every(o => P2Sim.hubSlots(o.slot).sys === o.cog && o.slot - o.t0 >= 0 && o.slot - o.t0 < 8)
        && S.ev.filter(e => !e.lock).map(e => `${e.i}:${e.v}`).join(' ') === '1:1 1:0' && S.ev.filter(e => e.lock).map(e => `${e.v}${e.alloc}`).join(' ') === '-11 01 -11 11 -11 11 -11 -10'
        && hv.cogs.every((c, i) => c.slot === hs.ram[i]) && S.base.known && JSON.stringify(S1) === JSON.stringify(S),
        { bad, cmp, words, ev: S.ev, same: JSON.stringify(S1) === JSON.stringify(S) });
    }
    {   // v121, the Events window's strip: p2.sysSpan('events') - each flag as the stretches of clocks it was set, from
        // the log kept while the cog is watched (p2.sysWatch) - held to the snapshot's flags (a POLL at that clock)
        // with the simulator stopped at each clock; not the clock or two before a flag is taken, where the simulator
        // has run the instruction that takes it
      const se = ['CON _clkfreq = 200_000_000', 'DAT org', ' getct t', ' addct1 t, #60', ' dirh #5', ' setse2 #%001_000000 | 5', ' drvh #5', ' waitx #20', ' pollse2 wc', ' drvl #5', ' waitct1', ' addct1 t, #90', ' drvh #5',
        ' cogatn #1', ' waitx #30', ' pollatn wc', ' jct1 #.a', ' waitx #70', '.a jct1 #.b', ' nop', '.b jnse2 #.c', ' nop', '.c qmul t, #3', ' getqx t', ' getqx t', ' waitx #20', ' pollqmt wc', '.l jmp #.l', 't long 0', ''].join('\n');
      const ie = await compile(se), full = new P2Sim(); full.load(ie.binary); full.run(400000);
      const tq = full.cogs[0].qlog[0];                  // (the QMUL's clock: the program's events lie in the 420 clocks before it)
      const t0 = tq - 420, t1 = tq + 120, q = new P2Sim(); q.load(ie.binary); q.run(t0 - 1); q.sysWatch([{ kind: 'events', cog: 0 }]);
      const want = []; for (let t = t0; t <= t1; t++) { q.run(t); want.push(q.sysView('events', 0).peek.map(f => f ? 1 : 0).join('')); }
      const S = q.sysSpan('events', 0, t1, t1 - t0 + 1), bad = []; let cmp = 0;
      for (let t = t0; t <= t1; t++) {
        if (S.iv.some(e => e.b > t && e.b <= t + 2)) continue;
        const g = P2Sim.sysAt(S, t).flags.map(f => f ? 1 : 0).join(''); cmp++;
        if (g !== want[t - t0] && bad.length < 4) bad.push({ t: t - t0, g, w: want[t - t0] });
      }
      const took = S.iv.filter(e => e.b !== Infinity).map(e => e.code).join(), q2 = new P2Sim(); q2.load(ie.binary); q2.run(t1);
      check('v121: the Events strip (p2.sysSpan / P2Sim.sysAt) - CT1 twice, SE2 on a pin\'s rise, ATN, QMT: each flag set from the clock of its event to the clock a WAITCT1 / POLLxxx / Jxxx took it, at every clock the flags a POLL would read with the simulator stopped there; SE1 stays set from the boot ROM; a cog not watched has no log, and its span says since when it is known',
        !bad.length && cmp > 480 && took === '5,1,14,1,5,15' && S.iv.some(e => e.code === 4 && e.b === Infinity) && S.since === t0 - 1 && P2Sim.sysAt(S, t1).known && q2.cogs[0].evLog === null && q2.sysSpan('events', 0, t1, 64).since === t1,
        { bad, cmp, took, iv: S.iv, since: S.since - t0 });
    }
    {   // v121, the FIFO window's strip: p2.sysSpan('fifo') - the FIFO's own hub reads, the longs taken, the uses, the
        // level at each clock - from the log kept while the cog is watched. The simulator works the FIFO's reads out
        // only when something asks: the span must be the same from a run stopped at every clock and from one in one
        // piece, and the level at a clock the same seen then and seen 600 clocks later
      const sf = ['CON _clkfreq = 200_000_000', 'DAT org', ' rdfast #0, ##$1000', ' waitx #40', ' rfbyte a', ' rfbyte a', ' rflong a', ' rfword a', ' waitx #20', ' rflong a', ' rflong a', ' rflong a', ' rflong a', ' rflong a', ' rflong a',
        ' waitx #30', ' wrfast #0, ##$2000', ' wfbyte #1', ' wflong #2', ' waitx #30', ' rdfast #1, ##$1040', ' rfbyte a', '.l jmp #.l', 'a long 0', ''].join('\n');
      const iff = await compile(sf), probe = new P2Sim(); probe.load(iff.binary); probe.sysWatch([{ kind: 'fifo', cog: 0 }]); probe.run(400000);
      const tr = probe.cogs[0].ffLog.find((v, i, L) => i % 4 === 0 && L[i + 1] === 0), t0 = tr - 10, t1 = t0 + 600;
      const mk = () => { const p = new P2Sim(); p.load(iff.binary); p.run(t0 - 1); p.sysWatch([{ kind: 'fifo', cog: 0 }]); return p; };
      const q = mk(), then = []; for (let t = t0; t <= t1; t++) { q.run(t); then.push(P2Sim.sysAt(q.sysSpan('fifo', 0, t, 8), t).level); }
      const S = q.sysSpan('fifo', 0, t1, t1 - t0 + 1), one = mk(); one.run(t1); const S1 = one.sysSpan('fifo', 0, t1, t1 - t0 + 1);
      const bad = []; let top = 0; for (let t = t0; t <= t1; t++) { const l = P2Sim.sysAt(S, t).level; if (l > top) top = l; if (l !== then[t - t0] && bad.length < 4) bad.push({ t: t - t0, l, then: then[t - t0] }); }
      const n = k => S.ev.filter(e => e.k === k).length, uses = S.ev.filter(e => e.k === 4).map(e => e.n).join('');
      const sorted = S.ev.every((e, i) => !i || S.ev[i - 1].t <= e.t), atW = S.ev.find(e => e.k === 1), q2 = new P2Sim(); q2.load(iff.binary); q2.run(t1);
      check('v121: the FIFO strip (p2.sysSpan / P2Sim.sysAt) - RDFAST, bytes, words and longs taken, WRFAST and its writes, a second RDFAST: the events in clock order; the level climbs to 19 (no new read from 14 on: the last ones were on their way) and no further, drops as longs are taken and is read up again; the level at each of 601 clocks is the same seen then and seen at the end; a run stopped at every clock and a run in one piece give the same span; the level is not followed after WRFAST; a cog not watched has no log',
        !bad.length && sorted && top === S.depth && S.depth === 19 && S.full === 14 && n(0) === 2 && n(1) === 1 && uses === '1142444444111111' && n(3) >= 8 && n(2) >= 14 + n(3) - 2 && P2Sim.sysAt(S, atW.t + 5).level === null && P2Sim.sysAt(S, t0).level === null && P2Sim.sysAt(S, t1).level > 0
        && JSON.stringify(S1) === JSON.stringify(S) && S.since === t0 - 1 && q2.cogs[0].ffLog === null && q2.sysSpan('fifo', 0, t1, 64).ev.length === 0,
        { bad, sorted, top, n: [n(0), n(1), n(2), n(3), n(4)], uses, same: JSON.stringify(S1) === JSON.stringify(S), lvlEnd: P2Sim.sysAt(S, t1).level });
    }
    {   // v121, the Executor window's strip: p2.sysSpan('exec') - every instruction with its clock, PC and length, from
        // the log kept while the cog is watched. The instructions follow one another without a gap, each as long as it
        // is known to take; the run is the same watched and not watched
      const sx2 = ['CON _clkfreq = 200_000_000', 'DAT org', ' mov n, #3', '.a nop', ' waitx #10', ' rdlong v, ##$1000', ' qmul v, #3', ' getqx v', ' djnz n, #.a', ' jmp #\\$400 + 64', 'n long 0', 'v long 0', ' orgh $440', ' add v, #1', ' add v, #2', ' jmp #\\$440', ''].join('\n');
      const ix = await compile(sx2), plain = new P2Sim(); plain.load(ix.binary); plain.run(400000);
      const t0 = plain.cogs[0].qlog[0] - 40, t1 = t0 + 400;
      const mk = () => { const p = new P2Sim(); p.load(ix.binary); p.run(t0 - 1); p.sysWatch([{ kind: 'exec', cog: 0 }]); return p; };
      const q = mk(); for (let t = t0; t <= t1; t++) q.run(t);
      const one = mk(); one.run(t1);
      const S = q.sysSpan('exec', 0, t1, t1 - t0 + 1), S1 = one.sysSpan('exec', 0, t1, t1 - t0 + 1), I = S.ins;
      q.run(400000);                                    // (on to where the unwatched run stands: the log's ring rolls over meanwhile)
      const gapless = I.every((e, i) => !i || I[i - 1].t0 + I[i - 1].n === e.t0), dis = e => P2Sim.decode(e.w).name, lens = name => [...new Set(I.filter(e => dis(e) === name).map(e => e.n))].join();
      const a = P2Sim.sysAt(S, I[5].t0 + 1), hubIns = I.filter(e => e.pc >= 0x400);
      const sameRun = JSON.stringify(Array.from(q.cogs[0].reg.slice(0, 16))) === JSON.stringify(Array.from(plain.cogs[0].reg.slice(0, 16))) && q.cogs[0].t === plain.cogs[0].t && q.cogs[0].pc === plain.cogs[0].pc && q.instructions === plain.instructions;
      check('v121: the Executor strip (p2.sysSpan / P2Sim.sysAt) - a loop of NOP, WAITX #10, RDLONG, QMUL, GETQX, DJNZ three times round, then hub code: the instructions follow one another without a gap from the clock the cog was watched; NOP 2 clocks, WAITX #10 12, DJNZ 4 taken and 2 at its end, GETQX waiting out the CORDIC; the hub loop\'s instructions at $440 ..; a run stopped at every clock and one in one piece give the same span, and the watched run ends as an unwatched one',
        I.length > 30 && gapless && lens('NOP') === '2' && lens('WAITX') === '12' && lens('DJNZ') === '4,2' && I.filter(e => dis(e) === 'GETQX').every(e => e.n > 40) && I.filter(e => dis(e) === 'RDLONG').every(e => e.n >= 9 && e.n <= 16)
        && hubIns.length > 6 && hubIns.every(e => e.pc >= 0x440 && e.pc <= 0x448) && a.ins === I[5] && a.clock === 1 && a.known && JSON.stringify(S1) === JSON.stringify(S) && sameRun && plain.cogs[0].exLog === null,
        { n: I.length, gapless, nop: lens('NOP'), waitx: lens('WAITX'), djnz: lens('DJNZ'), getqx: lens('GETQX'), rd: lens('RDLONG'), hub: hubIns.slice(0, 4), same: JSON.stringify(S1) === JSON.stringify(S), sameRun, first: I.slice(0, 8) });
    }
    {   // v124, what v121 left undone: the Events strip's INT1..3 (idle / pending / in its routine, from the log kept
        // while the cog is watched) and the Executor strip's kind of step (ran, cancelled by its condition, cancelled
        // by a skip pattern, stepped over by SKIPF for nothing, an interrupt's entry in its place)
      const sk = ['CON _clkfreq = 200_000_000', 'DAT org', ' mov ijmp1, #isr', ' setint1 #1', ' getct t', ' addct1 t, #400', '.l skipf #%0110', ' add a, #1', ' add a, #2', ' add a, #3', ' add a, #4', ' skip #%01', ' add a, #5', ' add a, #6',
        ' cmp a, #0 wz', ' if_z add a, #7', ' waitx #20', ' jmp #.l', 'isr addct1 t, #400', ' add n, #1', ' reti1', 'a long 1', 'n long 0', 't long 0', ''].join('\n');
      const ik = await compile(sk), t0 = 300000, t1 = t0 + 1500, W = [{ kind: 'events', cog: 0 }, { kind: 'exec', cog: 0 }];
      const mk = () => { const p = new P2Sim(); p.load(ik.binary); p.run(t0 - 1); p.sysWatch(W); return p; };
      const q = mk(); for (let t = t0; t <= t1; t++) q.run(t);
      const one = mk(); one.run(t1);
      const E = q.sysSpan('events', 0, t1, 1501), X = q.sysSpan('exec', 0, t1, 1501), I = X.ins, ev1 = E.ints.ev.filter(e => e.j === 1);
      const sameSpans = JSON.stringify(one.sysSpan('events', 0, t1, 1501)) === JSON.stringify(E) && JSON.stringify(one.sysSpan('exec', 0, t1, 1501)) === JSON.stringify(X);
      const cyc = ev1.every((e, i) => { const b = i ? ev1[i - 1].s : E.ints.base[1]; return (b === 0 && e.s === 2) || (b === 2 && e.s === 3) || (b === 3 && e.s === 0); });
      const entries = I.filter(e => e.k === 4), ins3 = ev1.filter(e => e.s === 3), retis = I.filter(e => P2Sim.decode(e.w).name === 'RETI1' && e.k === 0);
      const entered = entries.length >= 3 && entries.length === ins3.length && entries.every((e, i) => e.t0 - ins3[i].t >= 0 && e.t0 - ins3[i].t <= 2 && e.pc < 16 && e.to === 16);   // (the entry may take the place of a taken branch's refetch: the routine is entered 2 clocks before the step's own clock)
      const left = ev1.filter(e => e.s === 0).every(e => retis.some(r => r.t0 + 2 === e.t)) && retis.length >= 3;
      const inIsr = I.filter(e => e.pc >= 16 && e.pc <= 18 && e.t0 >= t0).every(e => P2Sim.sysAt(E, e.t0).ints[1] === 3), outIsr = I.filter(e => e.pc === 14 && e.n > 20 && e.t0 >= t0).every(e => P2Sim.sysAt(E, e.t0 + 2).ints[1] !== 3);
      const by = k => I.filter(e => e.k === k), pcs = k => [...new Set(by(k).map(e => e.pc))].sort((a, b) => a - b).join(), ns = k => [...new Set(by(k).map(e => e.n))].join();
      const a4 = I.find(e => e.pc === 8 && e.k === 0 && e.t0 > t0 + 100), free = a4 ? P2Sim.sysAt(X, a4.t0).free.map(e => e.pc).join() : '';
      const q2 = new P2Sim(); q2.load(ik.binary); q2.run(t1); const U = q2.sysSpan('events', 0, t1, 64);
      check('v124: the Events strip\'s INT1 lane and the Executor strip\'s kinds - a CT1 interrupt every 400 clocks over a loop with SKIPF, SKIP and a false condition: INT1 goes idle, pending, in its routine, idle; it is "in its routine" from the clock of the entry (a step of its own, in an instruction\'s place, to the routine) to 2 clocks into RETI1 (the end of its first cycle: cog.sv int_state, v234), at every instruction of the routine and not in the loop\'s WAITX; SKIPF\'s two instructions are stepped over for nothing (no clock, listed with the ADD after them), SKIP\'s one is cancelled (2 clocks), the IF_Z ADD is not run (2 clocks); a run stopped at every clock and one in one piece give the same spans; a cog not watched has its states now and no changes',
        sameSpans && cyc && entered && left && inIsr && outIsr && pcs(3) === '6,7' && ns(3) === '0' && pcs(2) === '10' && ns(2) === '2' && pcs(1) === '13' && ns(1) === '2' && by(3).length >= 2 * by(2).length - 2 && by(1).length >= 10 && free === '6,7'
        && I.every((e, i) => !i || I[i - 1].t0 + I[i - 1].n === e.t0) && q2.cogs[0].intLog === null && U.ints.ev.length === 0 && same(U.ints.base, Array.from(q2.cogs[0].intState)),
        { sameSpans, cyc, entered, left, inIsr, outIsr, k: [0, 1, 2, 3, 4].map(k => [by(k).length, pcs(k), ns(k)]), free, base: E.ints.base, ev: ev1.slice(0, 9), entries: entries.slice(0, 3), retis: retis.slice(0, 3) });
    }
    {   // v127: the input pins asked for with no time while the cog last run is parked (WAITATN: its time is Infinity)
        // and a pin is on the pad solver (1k5 drive) - the solver was sent to integrate for ever, and the page's
        // snapshot hung the worker (bench/hdmi-audio.spin2 with logic pins, about one start in seven)
      const sw = 'CON _clkfreq = 200_000_000\nDAT org\n wrpin ##%001001 << 8, #8\n drvh #8\n waitatn\n';
      const iw = await compile(sw), pw = new P2Sim(); pw.load(iw.binary); pw.run(300000);
      const bb0 = P2Sim.prototype.bbStep; let nst = 0, got = -1, threw = false;
      P2Sim.prototype.bbStep = function (c, a, b) { if (++nst > 200000) throw new Error('the pad solver runs on'); return bb0.call(this, c, a, b); };
      try { got = pw.inPort(0); } catch (e) { threw = true; } finally { P2Sim.prototype.bbStep = bb0; }
      check('v127: reading the input pins with no time given while the cog is parked in WAITATN and a pin has a 1k5 drive (a pad of the solver) returns at once, the pin high - the solver is not sent past the chip\'s clock',
        !threw && nst < 200000 && ((got >>> 8) & 1) === 1 && pw.cogs[0].t === Infinity && pw.circ && pw.circ.padOf[8] >= 0 && pw.circ.t < pw.now + 2000, { threw, nst, got, t: pw.cogs[0].t, ct: pw.circ && pw.circ.t, now: pw.now });
    }
    {   // v108: (1) the streamer's capture (WFBYTE / WFWORD / WFLONG) goes through the FIFO, so WRFAST's block count
        // wraps it (it ran on through hub RAM); (2) bench/streamer-modes.spin2 never lets the streamer stop between
        // modes, even out of the modes whose commands are 2 or 4 samples (Chip: "a lot of streamer window updates
        // indicating that the streamer is not running"): cog_xfr.sv's act, by the replay, clock by clock over P0 clicks
      const wrapSrc = 'CON _clkfreq = 200_000_000\nDAT org\n dirh #8 addpins 7\n mov outa, ##$A500\n wrfast #1, ##$2000\n setxfrq ##$4000_0000\n xinit ##$EF06_0000 | 9 << 20 | 200, #0\n waitxfi\n.l jmp #.l\n';
      const wi = await compile(wrapSrc), wp = new P2Sim(); wp.load(wi.binary); wp.run(300000);
      const hubB = a => (wp.hub || wp.mem)[a], inside = [0, 1, 62, 63].map(k => hubB(0x2000 + k)), past = [64, 65, 100, 199].map(k => hubB(0x2000 + k));
      const smSrc = require('fs').readFileSync(require('path').join(__dirname, '..', 'bench', 'streamer-modes.spin2'), 'latin1').replace(/\r/g, '').replace(/MODE     = 0 /, 'MODE     = 10 ');
      const si = await compile(smSrc), sp = new P2Sim(); sp.load(si.binary);
      let T = 400000; sp.run(T); let lvl = 0; const gaps = [];
      for (let k = 0; k < 8; k++) { lvl ^= 1; sp.setInput(0, lvl); let idle = 0; for (let i = 0; i < 400; i++) { T++; sp.run(T); if (!(sp.xfrView(0, T, 64).regs.act & 1)) idle++; } gaps.push((sp.cogs[0].reg[0x1FD] >>> 24) + ':' + idle); }
      // (the records at $3000 survive the WF modes' writes, which wrap at $2400)
      check('v108: a streamer capture wraps where WRFAST says (200 bytes into one 64-byte block stay in it); bench/streamer-modes.spin2 hands over from one mode to the next without the streamer stopping, out of the 2- and 4-sample modes too (lines 10..16, a P0 click each)',
        same(inside, [0xA5, 0xA5, 0xA5, 0xA5]) && same(past, [0, 0, 0, 0]) && same(gaps, ['11:0', '12:0', '13:0', '14:0', '15:0', '16:0', '144:0', '17:0']), { inside, past, gaps });
    }
    {   // v105 (item 6, second batch): hub / FIFO / CORDIC / pin rows of docs/verilog-vs-simulator.md modelled from the
        // Verilog: the block count is Q[17:0] + 1; which cog COGINIT "new" picks, its D write (WC and a register only)
        // and its C; COGID's C for cogs 8..15; LOCKREL WC's C; LOCKNEW with none free; the CORDIC's single result
        // pair; RFxxxx / WFxxxx in the wrong FIFO mode; A / B selectors over 64 pins; A AND / OR / XOR B on a plain
        // pin's IN; the transition mode's RDPIN
      const k = await require('./sim/core105.js').check();
      check('simulator, from the Verilog (v105): SETQ ##$40001 + WRLONG moves 2 longs; COGINIT new picks the free cog of a half-used pair (cogs 0, 1, 4 running: 5), writes D only with WC, gives C by the hub\'s encoders (an explicit odd cog with no pair free: C = 1 though it starts) and D = 15 when none is free; COGID #9 WC is 0; LOCKREL WC of your own lock gives C = 0; the 17th LOCKNEW gives 15 with C; three QMULs left to finish read as the last one, again with QMT, and an unread result does not answer for a new command, while back-to-back results come in order; RFLONG after WRFAST reads 0 with Z and WFBYTE after RDFAST writes nothing; P31\'s A = +1 is P32 and P32\'s -1 is P31; FFF = AND / XOR combine A and B on IN; a transition pin\'s RDPIN is 1 after an even train',
        !k.halted && same(k.blk, [0x55, 0x55, 0]) && same(k.newD, [5, 0]) && same(k.noWc, [0x30, 1]) && same(k.expl, [3, 0]) && same(k.odd, [7, 1]) && same(k.full, [15, 1]) && same(k.cogid, [0, 1]) && same(k.lockrel, [0, 0]) && same(k.locknew, [15, 1]) &&
        same(k.inOrder, [15, 77]) && same(k.last, [18, 18, 1]) && k.fresh === 36 && same(k.rf, [0, 1]) && k.wf === 0 && same(k.sel, [1, 0]) && same(k.logic, [0, 1, 0]) && k.tra === 1 && k.running === '11111111', k);
    }
    {   // v104 (item 6): the cog-core differences read from the Verilog (docs/verilog-vs-simulator.md) and modelled: SCA's Z,
        // AUGS past a false instruction, CT1 before ADDCT1, the wait timeout's flags, Q after QDIV, CALLA / RETA waiting
        // for the hub slot, REP in hub-exec, WAITINT under STALLI, WRPIN with D[0] = 1, RDPIN WC in %10000
      const k = await require('./sim/core104.js').check();
      check('simulator (from the Verilog, v104): SCA WZ sets Z when a 16-bit input is zero, not when the result is; AUGS stays past an instruction whose condition is false; in cog 0 POLLCT1 is 0 at the start (the CT1 target the boot ROM left is still ahead) and a WAITSE1 with a timeout returns at once with C = Z = 0 (the SE1 flag the ROM left set); QDIV without SETQ leaves Q = 0; CALLA takes 5..12 clocks by the stack address\'s hub slot and RETA 11..18; a REP block in hub-exec pays a branch each pass; WAITINT under STALLI returns when the interrupt is pending and the ISR runs after ALLOWI; WRPIN with D[0] = 1 only acknowledges; RDPIN WC in %10000 gives the state that was timed',
        !k.halted && same(k.scaZ, [0, 1]) && k.augs === 0x12202 && k.pollct1 === 0 && same(k.timeout, [0, 0])   /* v109, bench81 / bench83 on silicon: in cog 0 the boot ROM's CT1 target is still ahead and its SE1 flag is set, so POLLCT1 is 0 and the WAITSE1 returns at once */ && k.muxq === 0xFFFFFFFF && k.waitint === 4 && same(k.isr, [0, 1]) && same(k.stateC, [1, 0]) && k.p40 === 0x4C &&
        same([...k.calla].sort((a, b) => a - b), [7, 8, 9, 10, 11, 12, 13, 14]) && k.reta.every(v => v >= 13 && v <= 20) && k.hubNops === 18 && k.hubRep > 50 && k.hubRep < 80, k);
    }
    {   // v102: what the cog sees of two smart pin modes the simulator had no model of (found by v101's explorer: the
        // Smart pin window showed IN rising and the bytes arriving, the cog's TESTP / RDPIN saw nothing). The smart DAC
        // modes: IN at each sample period's end, RDPIN A's highs in it. Async receive from another pin's waveform.
        // Every INA sample and RDPIN of the loops against the pin.sv port's registers at those clocks (tests/sim/pin-cog.js)
      const pc = await require('./sim/pin-cog.js').check();
      check('simulator: the smart DAC modes raise IN at each sample period\'s end and RDPIN reads A\'s highs in it; an async receive pin takes the bytes of another pin\'s waveform (an async-transmit pin, whole and fractional bit periods): every INA sample and RDPIN of the loops = the pin.sv port\'s IN and R at that clock, every byte sent arrives',
        pc.dac.n === 1800 && pc.dac.inOk === 1800 && pc.dac.rdOk === 1800 && pc.rx.n === 1200 && pc.rx.inOk === 1200 && pc.rx.reads > 300 && pc.rx.rdOk === pc.rx.reads && pc.bytes.every(b => b.got === 36 && b.ok === 36), pc);
    }
    {   // v101 (Chip's item 3): bench/smart-pin-modes.spin2, every smart pin mode on P8, one after another (P0 steps
        // on, the number on P56..P63), its inputs made by cog 1 and smart pins P6 / P7. It builds, each mode tried
        // here does its thing (IN events counted by the service loop, RDPIN's value), and a change on P0 goes on to
        // the next mode
      const srcM = require('fs').readFileSync(require('path').join(__dirname, '..', 'bench', 'smart-pin-modes.spin2'), 'latin1').replace(/\r/g, '');
      const runM = async (m, after) => { const img = await compile(srcM.replace(/MODE     = 0 /, 'MODE     = ' + m + ' ')); const p = new P2Sim(); p.dacTrace = true; p.load(img.binary); p.run(650000); if (after) after(p);
        const wq = p.smart[8].mode >>> 0, R = p.cogs[0].reg; let i = -1; if (wq) for (let k = 0; k < 0x1F0; k++) if ((R[k] >>> 0) === wq && (R[k + 3] >>> 0) < 8) i = k;
        return { m, sm: (wq >>> 1) & 31, rd: i < 0 ? null : R[i + 7] >>> 0, ev: i < 0 ? null : R[i + 8] >>> 0, leds: (p.pinsOut[1] >>> 24) & 255, dac: p.dacLog ? p.dacLog.filter(e => e.pin === 8).length : 0, halted: p.halted || null }; };
      const want = { 1: [1, r => r.ev > 100 && r.rd !== 0], 3: [2, r => r.dac > 1000], 5: [4, r => r.ev > 200], 6: [5, r => r.ev > 200], 7: [6, r => r.ev > 500], 9: [8, r => r.ev > 200], 12: [11, r => r.rd > 20 && r.rd < 2000], 15: [14, r => r.ev > 50 && r.rd >= 10 && r.rd <= 13],
        18: [16, r => r.ev > 1000], 21: [19, r => r.ev > 100], 26: [24, r => r.ev > 3000], 33: [28, r => r.ev > 300], 34: [29, r => r.ev > 50], 35: [30, r => r.ev > 200] };
      const got = []; for (const m of Object.keys(want)) got.push(await runM(+m));
      const stepped = await runM(7, p => { p.setInput(0, 1); p.run(680000); });
      check('bench/smart-pin-modes.spin2: every smart pin mode on P8 by turn - it builds, the modes tried each run (repository, DAC dither, pulses, transitions, NCO, PWM, quadrature, counting, timing, SINC, sync and async serial: IN events and RDPIN as expected), the number is on P56..P63, and a change on P0 goes on to the next mode',
        got.every(r => !r.halted && r.sm === want[r.m][0] && r.leds === r.m && want[r.m][1](r)) && stepped.leds === 8 && stepped.sm === 7, { got, stepped });
    }
    {   // the streamer replay (cog_xfr.sv) against the simulator's streamer: rollovers, outp on the pins, a synced start
      const out = require('child_process').spawnSync(process.execPath, [require('path').join(__dirname, 'sim', 'xfr-cal.js')], { encoding: 'utf8' });
      check('Streamer replay (tests/sim/xfr-cal.js): cog_xfr.sv driven by the cog\'s instructions has every rollover on the simulator\'s sample clocks and outp on the pins it drove (imm and RFBYTE), and a replay synced from a command\'s first clock agrees with the exact one',
        out.status === 0 && /all match/.test(out.stdout), (out.stdout || '') + (out.stderr || ''));
    }
    {   // the hub's random generator (hub_rnd.sv xoroshiro128**, a step every clock) and the pins' OTHER output (bench58)
      const M = (1n << 64n) - 1n, rl = (v, k) => ((v << BigInt(k)) | (v >> BigInt(64 - k))) & M;
      const step = ([a, b]) => { const x = a ^ b; return [rl(a, 24) ^ x ^ ((x << 16n) & M), rl(x, 37)]; };
      const scr = s0 => (9n * rl((5n * s0) & M, 7)) & M, big = x => (BigInt(x[1]) << 32n) | BigInt(x[0]);
      const ref = [0n, 0n]; let st = [1n, 0n]; for (let t = 0; t < 5000; t++) { ref.push(scr(st[0])); st = step(st); }
      const q = new P2Sim(), order = [7, 2, 4999, 3000, 12, 1500, 4000, 2];
      const okSeq = order.every(t => big(q.rndAt(t)) === ref[t]);
      const far = new P2Sim(), walk = new P2Sim(); for (let t = 0; t <= 3e6; t += 4000) walk.rndAt(t);
      const okJump = big(far.rndAt(3e6 + 5)) === big(walk.rndAt(3e6 + 5)) && big(far.rndAt(3e6 - 9)) === big(walk.rndAt(3e6 - 9));
      const x = q.rndAt(1234), xb = big(x), bit = n => Number((xb >> BigInt(n)) & 1n), c0 = q.rndCog(0, 1234);
      const okTaps = (c0 & 1) === bit(15) && (c0 >>> 31) === bit(52) && q.rndPin(0, 1234 + 5) === 1 - bit(0) && q.rndPin(2, 1234 + 5) === bit(2);
      check('simulator: the hub\'s random generator is xoroshiro128** stepped every clock (any clock, either way, long jumps), with hub.sv\'s cog and pin taps', okSeq && okJump && okTaps, { okSeq, okJump, okTaps });
      const s1 = new P2Sim(), s2 = new P2Sim(), s3 = new P2Sim();
      for (const z of [s1, s2]) { z.now = 900; z.hubset(0x80000000 | 0x1234567); z.now = 0; }
      const okSeed = big(s1.rndAt(2000)) === big(s2.rndAt(2000)) && big(s1.rndAt(2000)) !== big(s3.rndAt(2000)) && big(s1.rndAt(800)) === big(s3.rndAt(800)) && big(s1.rndAt(1500)) === big(s2.rndAt(1500));
      check('simulator: HUBSET with D[31] seeds the generator on its clock (repeatable; clocks before it unchanged)', okSeed);
      const r = await compile(fs.readFileSync(path.join(__dirname, 'sim', 'other-pins.spin2'), 'latin1'));
      const p = new P2Sim(); p.load(r.binary);
      while (p.hub32[0x7204 / 4] !== 1 && p.now < 4e7) p.run(p.now + 2000);
      const dHi = [p.dacNow[5], p.dacNow[6]];
      while (p.hub32[0x7208 / 4] !== 1 && p.now < 4e7) { p.run(p.now + 20000); p.flushWaves(); }
      const dLo = [p.dacNow[5], p.dacNow[6]];
      const a = [0, 1, 2, 3].map(i => (p.hub32[0x7000 / 4 + i] >>> 10) & 3), sm = Array.from(p.hub32.subarray(0x7010 / 4, 0x7010 / 4 + 64)).map(v => (v >>> 12) & 3);
      check('simulator: an odd pin\'s OTHER output is NOT its even neighbour\'s output (OUT only where a cog\'s DIR is high, before P_INVERT_OUTPUT: bench58)', JSON.stringify(a) === '[1,2,2,0]', a);
      const n1 = sm.filter(v => v === 1).length, n2 = sm.filter(v => v === 2).length;
      check('simulator: an even pin\'s OTHER output is noise, and its odd neighbour puts out the inverse', n1 + n2 === 64 && n1 > 16 && n2 > 16, sm.join(''));
      const n6 = p.dacLog.filter(e => e.pin === 6 && e.t > p.now - 2000), h6 = n6.filter(e => e.v === 255).length, l6 = n6.filter(e => e.v === 136).length;
      check('simulator: BIT_DAC with OTHER (TT = %11): an odd pin follows NOT its neighbour, an even pin dithers between its two levels by its noise bit, clock by clock', dHi[0] === 136 && dLo[0] === 255 && h6 + l6 === n6.length && h6 > 200 && l6 > 200, { dHi, dLo, h6, l6 });
      const L = p.log.filter(e => e.t > p.now - 300); let bad = 0; for (const e of L) if (((e.o0 >>> 12) & 1) !== p.drivenLevel(12, e.t)) bad++;
      check('simulator: OTHER noise pins reach the trace (the pin log, for the last clocks of each flush)', L.length > 100 && !bad, { n: L.length, bad });
    }
    {   // analog sources on pins (P2.setSource): the modulator follows a varying input clock by clock (each 500-clock
        // window of bits within about a bit of the density's integral), the waveforms are what they say, WAV
        // recordings play at their rate, noise is repeatable, and a copy of the chip replays the same bits
      const r = await compile(fs.readFileSync(path.join(__dirname, 'sim', 'adc-sources.spin2'), 'latin1'));
      const p = new P2Sim(); p.load(r.binary); p.run(2e6);
      p.setSource(2, { kind: 'sine', v: 1.65, amp: 1.0, f: 10000 }); p.setSource(3, { kind: 'sine', v: 1.65, amp: 0.05, f: 10000, rms: 0.01 });
      const t0 = p.now; p.run(t0 + 100000);
      const mids = [0.507, 0.507, 0.507, 0.507, 0.507, 0.5061, 0.5039, 0.4979], gains = [1, 1, 1, 1, 3.167 * 380990 / 380e3, 9.719 * 46990 / 46e3, 29.59 * 18490 / 17.5e3, 80.89 * 6590 / 5.6e3];   // (v81: bench48's gains less the input load)
      const worst = [2, 3].map(pin => {
        const sel = (p.smart[pin].mode >>> 15) & 7; let w = 0;
        for (let a = t0; a < t0 + 99000; a += 500) { let ones = 0, ex = 0; for (let t = a; t < a + 500; t++) { ones += p.adcBit(pin, t); ex += Math.max(0, Math.min(1, mids[sel] + gains[sel] * 0.6552 * (p.analogAt(pin, t) - 1.65) / 3.3)); } w = Math.max(w, Math.abs(ones - ex)); }
        return w;
      });
      check('simulator: an ADC pin follows a varying analog source clock by clock (sine at 1x, sine + noise at 10x)', worst.every(w => w < 1.5), worst);
      const q = new P2Sim(), at = (s, sec) => { q.setSource(5, s); return q.analogAt(5, Math.round(sec * q.freq)); };   // (freq 20 MHz, set at 0 s)
      P2Sim.addWav('ramp', 1000, Array.from({ length: 1000 }, (_, i) => i / 500 - 1));
      const vals = [at({ kind: 'square', v: 1, amp: 1, f: 100, duty: 0.25 }, 0.002), at({ kind: 'square', v: 1, amp: 1, f: 100, duty: 0.25 }, 0.003),
        at({ kind: 'triangle', v: 1, amp: 1, f: 100 }, 0.005), at({ kind: 'saw', v: 1, amp: 1, f: 100 }, 0.0025), at({ kind: 'sine', v: 1, amp: 1, f: 100, phase: 90 }, 0),
        at({ kind: 'wav', v: 1.65, amp: 1, wav: 'ramp' }, 0.75), at({ kind: 'sweep', v: 0, amp: 1, f0: 100, f1: 300, dur: 0.01 }, 0.0025), at({ kind: 'dc', v: 5 }, 0)].map(x => +x.toFixed(4));
      // square high for the first quarter, triangle at its top half way, saw at -0.5 a quarter in, sine at +90 deg,
      // the ramp at 0.5 three quarters in, the sweep: 100 * 0.0025 + 200 * 0.0025^2 / 0.02 = 0.3125 cycles, sin = 0.9239;
      // 5 V clamped to 3.6
      const want = [2, 0, 2, 0.5, 2, 2.15, 0.9239, 3.6];
      q.setSource(5, { kind: 'noise', v: 1, rms: 0.1 }); let m1 = 0, m2 = 0; const N = 20000; for (let t = 0; t < N; t++) { const v = q.analogAt(5, t) - 1; m1 += v; m2 += v * v; }
      const again = q.analogAt(5, 12345) === q.analogAt(5, 12345), rms = Math.sqrt(m2 / N);
      check('simulator: analog sources: square / triangle / saw / sine / WAV / sweep values, the clamp, and noise (rms, mean, the same value every time)',
        JSON.stringify(vals) === JSON.stringify(want) && Math.abs(rms - 0.1) < 0.005 && Math.abs(m1 / N) < 0.004 && again, { vals, rms, mean: m1 / N });
      const vm = require('vm'), ctx = { console, P2Sim, P2_OPCODES: global.P2_OPCODES || require('../src/p2ops.js'), self: {}, postMessage() {}, importScripts() {}, setTimeout, clearTimeout, performance, TextEncoder, TextDecoder };
      ctx.globalThis = ctx; vm.createContext(ctx);
      vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'p2sim-worker.js'), 'utf8'), ctx);
      p.setSource(2, { kind: 'sweep', v: 1.65, amp: 1.2, f0: 1000, f1: 50000, dur: 0.002, rms: 0.02 });
      p.run(p.now + 3000);
      const c = ctx.cloneSim(p), t1 = p.now;
      p.run(t1 + 60000); c.run(t1 + 60000);
      let diff = 0; for (let t = t1; t < t1 + 60000; t++) diff += p.adcBit(2, t) !== c.adcBit(2, t);
      check('simulator: a checkpoint copy of a pin with an analog source replays the same ADC bits', diff === 0 && c.sources[2].kind === 'sweep', diff);
    }
    {   // bench51 on Chip's P2 Edge (20 and 200 MHz): the raw-bitstream mode's period (9-bit counter: WYPIN 0 -> 512
        // clocks, 600 -> 88), and 256 back-to-back 32-clock raw windows at GIO / VIO / mid 1x / mid 100x / quarter 1x.
        // The modulator's feedback lags 3.5 ns, so its bits come in runs an ideal modulator wouldn't make (mid scale at
        // 200 MHz: 0011 / 00111, not 0101): the distribution of run lengths, compared with silicon's (sum of
        // |differences| of the fractions, 0 = the same, 2 = nothing alike), within 0.3 for each; the ideal modulator
        // is far off at 200 MHz (shown with p.adcIdeal)
      const bj = require('../tools/bench-jobs.js');
      const raw = t => { const R = {}; for (const l of bj.lines(t)) { const m = /^BENCH51 raw (\S+) \d+ :: (.*)$/.exec(l); if (m) (R[m[1]] = R[m[1]] || []).push(...m[2].split(/[ ,]+/).filter(x => x.startsWith('$')).map(x => parseInt(x.slice(1).replace(/_/g, ''), 16) >>> 0)); } return R; };
      const hist = ws => { const b = []; for (const w of ws) for (let i = 0; i < 32; i++) b.push((w >>> i) & 1); const h = {}; let c = 1; for (let i = 1; i < b.length; i++) { if (b[i] === b[i - 1]) c++; else { const k = b[i - 1] + ':' + Math.min(c, 12); h[k] = (h[k] || 0) + 1; c = 1; } } const n = Object.values(h).reduce((a, x) => a + x, 0); for (const k in h) h[k] /= n; return h; };
      const dist = (a, b) => { let s = 0; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) s += Math.abs((a[k] || 0) - (b[k] || 0)); return +s.toFixed(3); };
      const periods = t => bj.lines(t).filter(l => /period/.test(l)).map(l => l.split(' :: ')[1].split(/[ ,]+/).filter(x => /^\d+$/.test(x)).map(Number).reduce((a, x) => a + x, 0));
      const res = {}, ideal = {};
      for (const v of bj.variants('bench51')) {
        const bin = await bj.compile(v), si = fs.readFileSync(path.join(__dirname, 'silicon', v.name + '.txt'), 'utf8'), out = bj.simulate(bin, v);
        const S = raw(si), M = raw(out); res[v.name] = { periods: [periods(si), periods(out)] };
        for (const k of Object.keys(S)) res[v.name][k] = dist(hist(S[k]), hist(M[k] || []));
        if (v.clk === 200e6) { process.env.P2_ADC_IDEAL = '1';
          try { const I = raw(bj.simulate(bin, v)); for (const k of Object.keys(S)) ideal[k] = dist(hist(S[k]), hist(I[k] || [])); } finally { delete process.env.P2_ADC_IDEAL; } }
      }
      const ok = Object.values(res).every(r => Object.entries(r).every(([k, x]) => k === 'periods' || x < 0.3) && r.periods[0].every((x, i) => Math.abs(x - r.periods[1][i]) <= 12) && Math.abs(r.periods[0][0] - 4096) <= 12 && Math.abs(r.periods[0][3] - 704) <= 12);
      check('simulator: the ADC bitstream matches bench51 (raw-mode periods; run lengths with the 3.5 ns feedback lag at 20 and 200 MHz)', ok && ideal['mid-1x'] > 1, { res, ideal });
    }
    {   // the ADC's noise (bench49 / bench50: flicker, the same at every clock frequency): the Allan deviation of
        // back-to-back 8192-clock SINC2 conversions, silicon ~0.55 counts at GIO and 1x, ~4.2 at 100x; replays the same
      const r = await compile(fs.readFileSync(path.join(__dirname, 'sim', 'adc-noise.spin2'), 'latin1'), { debug: true });
      const runOnce = ideal => { const p = new P2Sim(); p.adcIdeal = ideal; let out = ''; p.onSerial = (pin, b) => { if (pin === 62) out += String.fromCharCode(b); };
        p.setWires([[0, 2], [1, 3]]); p.load(r.binary); while (!/BENCH DONE/.test(out) && p.now < 4e8) { p.run(p.now + 2e6); p.log.length = 0; } return out; };
      const allan = out => { const S = {}; for (const l of out.split(/\r?\n/)) { const m = /BENCH49 (s13 \S+) \d+ :: (.*)$/.exec(l); if (m) (S[m[1]] = S[m[1]] || []).push(...m[2].split(/[ ,]+/).filter(x => /^[\d_]+$/.test(x)).map(x => +x.replace(/_/g, ''))); }
        const A = {}; for (const k in S) { const v = S[k]; let s = 0; for (let i = 1; i < v.length; i++) s += (v[i] - v[i - 1]) ** 2; A[k] = +Math.sqrt(s / 2 / (v.length - 1)).toFixed(2); } return A; };
      const o1 = runOnce(false), o2 = runOnce(false), a = allan(o1), ai = allan(runOnce(true));
      check('simulator: the ADC carries silicon\'s noise (Allan deviation of 8192-clock conversions: GIO / 1x ~0.55 counts, 100x ~4.2), the same at every replay, none with p.adcIdeal',
        a['s13 gio'] > 0.3 && a['s13 gio'] < 0.9 && a['s13 mid-1x'] > 0.3 && a['s13 mid-1x'] < 0.9 && a['s13 mid-100x'] > 2.5 && a['s13 mid-100x'] < 7 && o1 === o2 && Object.values(ai).every(x => x === 0), { a, ai, same: o1 === o2 });
    }
    {   // bench48 on Chip's P2 Edge: the ADC's transfer curve at every gain (16-bit DAC sweeps through the P0-P2 jumper)
        // and P2's drive while in ADC mode. ADC readings carry noise, so within tolerances: the sweeps where they are
        // not saturated 60 counts of 16384, anything at 100x 130, the references and drive settings 30
      const bj = require('../tools/bench-jobs.js'), [v] = bj.variants('bench48');
      const out = bj.simulate(await bj.compile(v), v), si = fs.readFileSync(path.join(__dirname, 'silicon', 'bench48-200.txt'), 'utf8');
      const parse = t => { const m = {}; for (const l of bj.lines(t)) { const [k, val] = l.split(' :: '); m[k] = val.replace(/_/g, '').split(' ').filter(x => /^\d+$/.test(x)).map(Number)[0]; } return m; };
      const S = parse(si), M = parse(out), bad = [];
      for (const k of Object.keys(S)) {
        const a = S[k], b = M[k], sweep = / sweep /.test(k);
        if (sweep && (a < 1500 || a > 15000)) continue;
        const tol = /100x/.test(k) ? 130 : sweep ? 60 : 30;
        if (!(Math.abs(b - a) <= tol)) bad.push([k, a, b]);
      }
      check('simulator: the ADC matches bench48 (every gain\'s curve, GIO / VIO / FLOAT, the pin\'s drive in ADC mode) within its noise', Object.keys(S).length > 100 && !bad.length, bad.slice(0, 6));
    }
    {   // the same in composite mode, register by register: on from reset the output register's zero, then black (the
        // held stages are zero); on again the held output register and stages (rotated at their own clocks before the
        // stop), then two made from the held sums with the NCO from 0. The DAC log and the trace's waveform both
      const vm = require('vm'), ctx = { console, P2Sim, P2_OPCODES: global.P2_OPCODES || require('../src/p2ops.js'), self: {}, postMessage() {}, importScripts() {}, setTimeout, clearTimeout, performance, TextEncoder, TextDecoder };
      ctx.globalThis = ctx; vm.createContext(ctx);
      vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'p2sim-worker.js'), 'utf8'), ctx);
      const r = await compile(fs.readFileSync(path.join(__dirname, 'sim', 'csc-held-ntsc.spin2'), 'latin1'));
      const p = new P2Sim(); ctx.__p = p; vm.runInContext('p2 = __p; hdStart();', ctx);
      const sw = [], hook = p.cscSwitch;
      p.cscSwitch = (t, c, on, out, w) => { sw.push({ t, ct: c.t, cscT: c.cscT, cscPh: c.cscPh, frq: c.cfrq >>> 0 }); hook(t, c, on, out, w); };
      p.load(r.binary); p.run(20e6 * 0.03);
      const c = p.cogs[1], W = 0xC0402000, fyc = ph => P2Sim.cscComposite(W, c.cy >>> 0, c.ci >>> 0, c.cq >>> 0, 0x60, ph >>> 0).fyc;
      const off = sw[1] || {}, ph = n => (off.cscPh - Math.imul(off.frq, n - off.cscT)) >>> 0;
      const want = [[0, 60, 60, 60, 60], [fyc(ph(off.ct - 2)), fyc(ph(off.ct - 1)), fyc(ph(off.ct)), fyc(0), fyc(-off.frq)]];
      const lev = t => { let v = null; for (const e of p.dacLog) if (e.pin === 11 && e.t <= t) v = e.v; return v; };
      const wave = s => {   // the trace's waveform a quarter clock per column from 2 clocks before the switch: the levels at each clock
        ctx.__a = [p.seconds(s.t - 2), p.seconds(s.t + 8)];
        const mn = JSON.parse(vm.runInContext('JSON.stringify(compWave(__a[0], __a[1], 40))', ctx)).pins[11][0], at = {};
        mn.forEach((v, x) => { const k = Math.round(-2 + (x + 0.5) / 4); if (v !== null) (at[k] = at[k] || new Set()).add(v); });
        return [-2, -1, 0, 1, 2, 3, 4].map(k => at[k] ? [...at[k]].join('/') : null);
      };
      const got = sw.length === 3 ? [0, 2].map(i => [0, 1, 2, 3, 4].map(k => lev(sw[i].t + k))) : [];
      const w2 = sw.length === 3 ? wave(sw[2]) : [];
      check('simulator: a composite-mode converter turned on shows its held registers clock by clock (zero, then black, from reset; the held levels then two with the NCO from 0 after a stop), in the DAC log and the trace\'s waveform (none while it was off)',
        JSON.stringify(got) === JSON.stringify(want) && JSON.stringify(w2) === JSON.stringify([null, null, ...want[1].map(String)]), { got, want, w2 });
    }
    {   // a VGA monitor on a pin the converter drives in NTSC mode: the chroma moves the level clock by clock
      const vm = require('vm'), ctx = { console, P2Sim, P2_OPCODES: global.P2_OPCODES || require('../src/p2ops.js'), self: {}, postMessage() {}, importScripts() {}, setTimeout, clearTimeout, performance, TextEncoder, TextDecoder };
      ctx.globalThis = ctx; vm.createContext(ctx);
      vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'p2sim-worker.js'), 'utf8'), ctx);
      const p = new P2Sim(), c = p.cogs[0]; Object.assign(c, { cmod: 0x60, cy: 0x20400C00, ci: 0x3D59DE80, cq: 0x0AD23A80, cfrq: 0x10000000, cscT: 0, cscPh: 0 }); ctx.__p = p;
      const res = JSON.parse(vm.runInContext(`p2 = __p; mon = monMake({ id: 't', kind: 'vga', r: 11, g: 10, b: 9, h: 8, v: 12, cpp: 1 });
        const w = 0xC0400000, o = P2Sim.cscComposite(w, p2.cogs[0].cy, p2.cogs[0].ci, p2.cogs[0].cq, p2.cogs[0].cmod, 0);
        monRun(mon.cfg, [], [{ t: 100, pin: 11, v: o.fys, lo: 0, hi: 255, w, cog: 0 }, { t: 100, pin: 10, v: o.fys }, { t: 100, pin: 9, v: o.fys }]);
        monLine(200); monLine(264); const row = mon.lines[0], r = [], g = []; for (let x = 0; x < row.length / 3; x++) { r.push(row[x * 3]); g.push(row[x * 3 + 1]); }
        JSON.stringify({ r, g, y: o.fys })`, ctx));
      const per = res.r.slice(0, 16).join() === res.r.slice(16, 32).join(), varies = new Set(res.r).size > 4, flat = new Set(res.g).size === 1 && res.g[0] === res.y;
      check('monitors: a VGA monitor on a composite-mode converter pin sees the chroma subcarrier clock by clock (a 16-clock cycle for SETCFRQ $1000_0000); plain DAC pins stay level', per && varies && flat, res);
    }
    const ints = await runDbg('interrupts.spin2', 0.3);
    const im = /ints s = ([\d_]+), count = ([\d_]+), bad = ([\d_]+)/.exec(ints) || [], num = x => +String(x || 'NaN').replace(/_/g, '');
    check('simulator: a PASM ISR beside the Spin2 interpreter runs whole (SKIP / XBYTE patterns wait while an ISR is busy), and entering an interrupt takes C and Z from IJMPx (RESIx keeps the ISR\'s own flags)',
      num(im[1]) === 11265000 && num(im[2]) > 1000 && num(im[3]) === 0, ints.slice(-160));
    {   // Chip's interrupt-driven NTSC driver (its video is an ISR in the Spin2 cog): lines come every 63.556 µs
      const { compileFiles } = require('./simrun.js'), nd = path.join(__dirname, 'ntsc'), files = {};
      for (const f of ['NTSC_PAL_4bpp_interrupt_Demo.spin2', 'NTSC_PAL_4bpp_interrupt.spin2']) files[f] = fs.readFileSync(path.join(nd, f), 'latin1');
      for (const f of ['sea_416x240_4bpp.bmp', 'sea_832x480_4bpp.bmp']) files[f] = new Uint8Array(fs.readFileSync(path.join(nd, f)));
      const r = await compileFiles(files, 'NTSC_PAL_4bpp_interrupt_Demo.spin2');
      const p = new P2Sim(); let prev = 0; const syncs = [];
      p.cscSink = (t, c, w) => { const s = (w >>> 1) & 1; if (s && !prev && p.seconds() > 0.45) syncs.push(t); prev = s; };
      p.load(r.binary); while (p.seconds() < 0.47) p.run(p.now + 1e6);
      const per = syncs.slice(1).map((t, i) => (t - syncs[i]) / p.freq * 1e6), full = per.filter(x => Math.abs(x - 63.556) < 0.05).length;
      check('simulator: Chip\'s NTSC_PAL_4bpp_interrupt driver (video from an ISR beside Spin2) makes whole 63.56 µs lines', p.cogs[0].running && per.length > 100 && full > per.length * 0.8, { n: per.length, full, some: per.slice(0, 8).map(x => x.toFixed(2)) });
    }
    const strm = await runDbg('streamer.spin2', 0.06);
    check('simulator: the streamer captures a smart pin\'s IN and its neighbour\'s A-input (Parallax\'s 333 Mbaud LOGIC example; timing per bench6: first sample 2 clocks after XINIT; the TX pin\'s IN low from DIRH, high from the load, per bench63)', /`Serial \$[0-9A-F]BFF_FD55 \$FFFF_FAAA/.test(strm), strm.slice(-160));
    {   // a counter on a pulse pin keeps the edges from before each WYPIN (v71: two 5-pulse trains counted 5)
      const q = await compile(`CON _clkfreq = 200_000_000\nDAT org\n wrpin ##P_COUNT_RISES | P_MINUS1_A, #41\n dirh #41\n wrpin ##P_PULSE | P_OE, #40\n wxpin ##7 | 3 << 16, #40\n dirh #40\n waitx ##2000\n wypin #5, #40\n waitx ##1000\n wypin #5, #40\n waitx ##1000\n wypin #20, #40\n waitx #40\n wypin #20, #40\n waitx ##2000\n rdpin a, #41\n wrlong a, ##$4000\n wrlong ##$DEADBEEF, ##$3FFC\n jmp #$\na long 0\n`);
      const p = new P2Sim(); p.load(q.binary); const L = a => (p.hub[a] | (p.hub[a + 1] << 8) | (p.hub[a + 2] << 16) | (p.hub[a + 3] << 24)) >>> 0;
      while (p.now < 4e6 && L(0x3FFC) !== 0xDEADBEEF) p.run(p.now + 20000);
      check('simulator: a P_COUNT_RISES pin counts every pulse of a pulse pin across WYPINs (5 + 5, then 20 re-armed 44 clocks on: the 7 begun before the new count is there + 20 = 37; bench77\'s mid rows)', L(0x4000) === 37, L(0x4000));
    }
    const r = await compile(require('fs').readFileSync(require('path').join(__dirname, '../samples/blink.spin2'), 'latin1'));
    const p = new P2Sim(); p.load(r.binary); p.run(20e6 * 1.05);
    const changes = p.log.filter((e, i) => i && (e.o0 & 0xFF) !== (p.log[i - 1].o0 & 0xFF)).map(e => e.s);
    const gaps = changes.slice(1).map((t, i) => t - changes[i]);
    check('simulator: blink drives P0-P7 and P28-P31, changing them every 100 ms (multiples)', p.pinsDir[0] === 0xF00000FF && gaps.length >= 6 && gaps.every(g => Math.abs(g / 0.1 - Math.round(g / 0.1)) < 0.01), gaps);
    // in the page: the Virtual P2 view
    await ev(() => spin2commands.loadStarter());
    await ev(() => spin2commands.simulate());
    await page.waitForTimeout(700);
    const vs = await ev(() => ({ dir: spin2vp2.state && spin2vp2.state.dir[0], n: spin2vp2.events.length, view: spin2build.view, status: document.getElementById('vp2-status').textContent }));
    check('virtual P2: runs blink and shows P0-P7 and P28-P31 driven', vs.dir === 0xF00000FF && vs.n >= 3 && vs.view === 'vp2', vs);
    const box = await page.locator('#vp2-pins').boundingBox();
    const cell = Math.max(12, Math.min(20, (box.width - 40) / 32));
    await page.mouse.click(box.x + 34 + 20 * cell + cell / 2, box.y + 6 + cell / 2);
    await page.waitForTimeout(150);
    check('virtual P2: clicking a pin drives it from outside', await ev(() => ((spin2vp2.state.ext[0] >>> 20) & 1) === 1 && ((spin2vp2.state.inp[0] >>> 20) & 1) === 1));
    const stepIds = ['vp2-step', 'vp2-over', 'vp2-solve', 'vp2-stepsolve', 'vp2-out', 'vp2-clock'];
    const greyed = () => ev(ids => ids.map(id => document.getElementById(id).disabled), stepIds);
    const gRun = await greyed();
    await page.click('#vp2-run'); await page.waitForTimeout(150);
    const t1 = await ev(() => spin2vp2.state.seconds); await page.waitForTimeout(300);
    check('virtual P2: Pause stops the clock', !(await ev(() => spin2vp2.state.running)) && (await ev(() => spin2vp2.state.seconds)) === t1);
    const gPause = await greyed();
    await ev(() => spin2vp2.stop());
    const gStop = await greyed();
    check('virtual P2: Step / Over / Out / Clock are greyed while running, live once paused and when stopped; there is no Back button (v259)',
      gRun.every(d => d) && gPause.every(d => !d) && gStop.every(d => !d) && !(await ev(() => document.getElementById('vp2-back') || 'back' in spin2vp2)), { gRun, gPause, gStop });

    // DEBUG display windows: TERM, SCOPE and PLOT, fed by the virtual P2
    console.log('debug windows');
    const dsrc = fs.readFileSync(path.join(__dirname, 'sim', 'displays.spin2'), 'latin1');
    await ev(s => { editor.setText(s); document.getElementById('bp-debug').checked = true; return spin2commands.simulate(); }, dsrc);
    await page.waitForFunction(() => { const s = spin2displays.wins.get('myscope'); return s && s.pop >= 128; }, null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(200);
    const dw = await ev(() => {
      const px = (w, x, y) => { const c = w.canvas, d = c.getContext('2d').getImageData(Math.round(x * c.width / w.w), Math.round(y * c.height / w.h), 1, 1).data; return (d[0] << 16 | d[1] << 8 | d[2]); };
      const t = spin2displays.wins.get('myterm'), sc = spin2displays.wins.get('myscope'), pl = spin2displays.wins.get('myplot');
      let green = 0;
      for (let x = sc.ML; x < sc.ML + sc.W; x += 2) for (let y = sc.MT; y < sc.MT + sc.H; y += 2) if (px(sc, x, y) === 0x00FF00) green++;
      return { names: [...spin2displays.wins.keys()], titles: [...document.querySelectorAll('.dbgwin-title span')].map(e => e.textContent),
        serial: document.getElementById('vp2-serial').textContent, term: t && [t.cols, t.rows, t.row], scope: sc && [sc.nCh, sc.label.slice(0, 2), sc.pop], green,
        plotRed: pl && px(pl, 100 + 19, 100), plotBack: pl && px(pl, 5, 5) };
    });
    check('debug windows: the toolbar DEBUG switch puts the debugger in', await ev(() => spin2build.last.debug === true && !!document.querySelector('#toolbar #bp-debug')));
    check('debug windows: TERM, SCOPE and PLOT windows open with PNut titles (after "Virtual P2 \u00b7", whose windows they are)', same(dw.names, ['myterm', 'myscope', 'myplot']) && same(dw.titles, ['MyTerm - TERM \u00b7 Virtual P2', 'MyScope - SCOPE \u00b7 Virtual P2', 'MyPlot - PLOT \u00b7 Virtual P2']) /* (v261-pre6: the name first) */, dw);
    check('debug windows: display commands stay out of the DEBUG text pane, leaving no blank lines', dw.serial.includes('Cog0') && !dw.serial.includes('`') && !dw.serial.includes('\n\n'), dw.serial.slice(0, 200));
    check('debug windows: TERM is 32x8 and has scrolled to its last row', same(dw.term, [32, 8, 7]), dw.term);
    check('debug windows: SCOPE has two channels, a full buffer and a green trace', dw.scope[0] === 2 && same(dw.scope[1], ['Sine', 'Cos']) && dw.scope[2] === 128 && dw.green > 40, [dw.scope, dw.green]);
    check('debug windows: PLOT draws a red circle on a white background', dw.plotBack === 0xFFFFFF && ((dw.plotRed >> 16) & 255) > 200 && (dw.plotRed & 0xFFFF) < 0x4040, dw);
    check('debug windows: "Don\'t show backtick messages" starts ticked', await ev(() => [...document.querySelectorAll('.hide-cmds')].every(b => b.checked)));
    await page.locator('#pane-term > .bp-pane-head .vp2-term-tick .hide-cmds').uncheck();
    await page.waitForTimeout(150);
    const sc2 = await ev(() => { const el = document.getElementById('vp2-serial'), sp = el.querySelectorAll('.dbg-cmd');
      return { n: sp.length, first: sp[0] && sp[0].textContent, termBox: !document.querySelector('.term-real-tick .hide-cmds').checked, cog: el.textContent.includes('Cog0  INIT') }; });
    check('debug windows: unticking "Don\'t show backtick messages" lists the backtick lines dimmed, and both switches follow', sc2.n > 10 && sc2.first === '`TERM MyTerm SIZE 32 8 TEXTSIZE 11' && sc2.termBox && sc2.cog, sc2);
    await page.locator('#pane-term > .bp-pane-head .vp2-term-tick .hide-cmds').check();
    await page.waitForTimeout(150);
    check('debug windows: when a pane fills up, hidden window commands are dropped before ordinary DEBUG text', await ev(() => {
      let t = 'Cog0  INIT load\n';
      for (let i = 0; i < 5000; i++) t += '\x01`myplot clear set 1 2\x02\n';
      t = DebugDisplays.trim(t, 60000);
      return t.startsWith('Cog0  INIT load\n') && t.length <= 60000;
    }));
    check('debug windows: ticking it again hides them', await ev(() => !document.getElementById('vp2-serial').textContent.includes('`') && !document.querySelector('#vp2-serial .dbg-cmd')));
    const du = await ev(() => {
      const D = DebugDisplays, toks = D.tokenize("Name 'a b', -5 $1F %1010 %%13 1_000 TRUE");
      spin2displays.line('`TERM T2 SIZE 16 2'); const t = spin2displays.wins.get('t2');
      spin2displays.line("`T2 'abcd' 13 'x' 9 13 10 'y'"); const a = [t.col, t.row];
      spin2displays.line('`T2 RED 3 65'); const b = [t.textColor === D.rgbi8x(4, 3), t.textBackColor];
      spin2displays.line('`T2 0 2 3 3 1'); const c = [t.col, t.row];
      spin2displays.line('`T2 CLOSE');
      return { toks: toks.map(e => e.v), named: [D.rgbi8x(0, 8), D.rgbi8x(7, 8), D.rgbi8x(0, 15)], a, b, c, gone: !spin2displays.wins.has('t2'),
        alt: D.unpack(0x01, { count: 8, bits: 1, alt: true, signed: false }).join(''), sgn: D.unpack(0xF7, { count: 2, bits: 4, alt: false, signed: true }) };
    });
    check('debug windows: elements tokenize as PNut sends them', same(du.toks, ['Name', 'a b', -5, 31, 10, 7, 1000, -1]), du.toks);
    check('debug windows: named colours follow RGBI8X (ORANGE $FF8409, GRAY $848484, ORANGE 15 $FFF7EF)', same(du.named, [0xFF8409, 0x848484, 0xFFF7EF]), du.named);
    check('debug windows: TERM wraps lazily, tabs, and treats CR LF as one newline', same(du.a, [1, 1]), du.a);
    check('debug windows: TERM colour name takes a brightness, then the next number as the background', same(du.b, [true, 65]), du.b);
    check('debug windows: TERM codes 2/3 position the cursor and CLOSE closes the window', same(du.c, [3, 1]) && du.gone, du);
    check('debug windows: packed samples unpack with ALT and SIGNED', du.alt === '00000001' && same(du.sgn, [7, -1]), du);

    // other pins' serial output: hidden unless "Show serial data from other pins" is ticked
    await ev(s => { editor.setText(s); return spin2commands.simulate(); }, fs.readFileSync(path.join(__dirname, 'sim', 'streamer.spin2'), 'latin1'));
    await page.waitForFunction(() => spin2displays.wins.get('serial') && spin2displays.wins.get('serial').pop >= 32, null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(300);
    // (ticked, P25's lines can still be on their way from the decoder: wait for them rather than a fixed time)
    const op0 = await ev(() => { const el = document.getElementById('vp2-serial'), box = document.getElementById('vp2-others'), off = el.textContent;
      const def = box.checked; box.checked = true; box.dispatchEvent(new Event('change'));
      return { def, off: off.includes('P25:'), cog: off.includes('Cog0  INIT'), logic: spin2displays.wins.get('serial').pop }; });
    const on = await page.waitForFunction(() => document.getElementById('vp2-serial').textContent.includes('P25:'), null, { timeout: 5000 }).then(() => true, () => false);
    await ev(() => { const box = document.getElementById('vp2-others'); box.checked = false; box.dispatchEvent(new Event('change')); });
    const op = { ...op0, on };
    check('debug windows: other pins\' serial data is hidden by default and shown when ticked', !op.def && !op.off && op.on && op.cog, op);
    check('debug windows: the 333 Mbaud capture example fills its LOGIC window', op.logic === 32, op.logic);

    // the other six windows
    const dsrc2 = fs.readFileSync(path.join(__dirname, 'sim', 'displays2.spin2'), 'latin1');
    await ev(s => { editor.setText(s); return spin2commands.simulate(); }, dsrc2);
    await page.waitForFunction(() => { const s = spin2displays.wins.get('myspec'); return s && s.pop >= 256 && spin2displays.wins.get('mylogic').pop >= 32; }, null, { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(300);
    const d2 = await ev(() => {
      const W = n => spin2displays.wins.get(n);
      const count = (w, test) => { const c = w.canvas, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (test(d[i], d[i + 1], d[i + 2])) n++; return n; };
      const lg = W('mylogic'), xy = W('myxy'), ff = W('myfft'), sp = W('myspec'), bm = W('mybits'), mi = W('mymidi');
      const fftPeak = (() => { const p = [...ff.fft.power.slice(0, 64)]; return p.indexOf(Math.max(...p)); })();
      bm.flush();
      const bpx = [0, 1, 2].map(i => bm.px[i] & 0xFFFFFF);
      return { names: [...spin2displays.wins.keys()], logic: [lg.n, lg.label.slice(0, 4), lg.bits[2], count(lg, (r, g, b) => g > 200 && r < 60 && b < 60)],
        xy: [xy.nTraces, xy.pop, count(xy, (r, g, b) => g > 100 && r < 60 && b < 60)], fft: [ff.nCh, fftPeak, count(ff, (r, g, b) => g > 200 && r < 60 && b < 60)],
        spec: [sp.W, sp.H, sp.px.filter(v => (v & 0xFFFFFF) !== 0).length], bits: bpx, bitsWant: [0, 7, 14].map(v => { const c = DebugDisplays.translate(v, bm); return ((c & 0xFF) << 16) | (c & 0xFF00) | (c >> 16); }), midi: [mi.vel[60], mi.vel[64], mi.vel[67], mi.w, mi.h] };
    });
    check('debug windows: LOGIC, SCOPE_XY, FFT, SPECTRO, BITMAP and MIDI all open', same(d2.names, ['mylogic', 'myxy', 'myfft', 'myspec', 'mybits', 'mymidi']), d2.names);
    check('debug windows: LOGIC has clk, data and a 4-bit RANGE group, and draws green traces', d2.logic[0] === 6 && same(d2.logic[1], ['clk', 'data', 'cnt', '4']) && d2.logic[2] === 4 && d2.logic[3] > 50, d2.logic);
    check('debug windows: SCOPE_XY keeps a 64-point fading trail', d2.xy[0] === 1 && d2.xy[1] === 64 && d2.xy[2] > 20, d2.xy);
    check('debug windows: FFT finds the strongest tone (128-sample period → bin 2) and draws it', d2.fft[0] === 1 && d2.fft[1] === 2 && d2.fft[2] > 100, d2.fft);
    check('debug windows: SPECTRO is DEPTH x bins and paints columns', d2.spec[0] === 120 && d2.spec[1] === 64 && d2.spec[2] >= 10, d2.spec);
    check('debug windows: BITMAP plots RGB8 pixels left to right', same(d2.bits, d2.bitsWant) && d2.bits[1] === 0xFF2400, d2.bits);
    check('debug windows: MIDI shows note-on velocities with running status', same(d2.midi.slice(0, 3), [100, 127, 40]), d2.midi);
    check('debug windows: POS counts from the same corner as windows placed automatically', await ev(() => {
      spin2displays.closeAll();
      spin2displays.line('`TERM A SIZE 10 2'); spin2displays.line('`TERM B POS 300 0 SIZE 10 2');
      const [a, b] = ['a', 'b'].map(n => spin2displays.wins.get(n).el);
      const ok = a.offsetTop === b.offsetTop && b.offsetLeft === a.offsetLeft + 300;
      spin2displays.closeAll(); return ok;
    }));
    const du2 = await ev(() => {
      const D = DebugDisplays, f = new D.FFT(9);
      for (let i = 0; i < 512; i++) f.samp[i] = Math.round(1000 * Math.sin(2 * Math.PI * 16 * i / 512));
      f.run(0);
      spin2displays.line('`MIDI M2'); const m = spin2displays.wins.get('m2'), mg = [m.w, m.h]; spin2displays.line('`M2 CLOSE');
      spin2displays.line("`LOGIC L2 'CLK' $FF0000"); const l = spin2displays.wins.get('l2'), ln = l.n; spin2displays.line('`L2 CLOSE');
      spin2displays.line('`BITMAP B2 SIZE 2 2 TRACE 5'); const b = spin2displays.wins.get('b2'); const order = [];
      for (let i = 0; i < 4; i++) { order.push(b.pixelX + ',' + b.pixelY); b.step(); } spin2displays.line('`B2 CLOSE');
      return { p: [f.power[15], f.power[16], f.power[17]].map(Math.round), mg, ln, order };
    });
    check('debug windows: the FFT engine reads a 1000-amplitude tone as about 1000', Math.abs(du2.p[1] - 1000) < 20 && du2.p[0] < 600 && du2.p[2] < 600, du2.p);
    check('debug windows: the default MIDI keyboard is 1256 x 148 like PNut', same(du2.mg, [1256, 148]), du2.mg);
    check('debug windows: a bare number after a LOGIC name is the channel count', du2.ln === 32, du2.ln);
    check('debug windows: BITMAP TRACE 5 runs up the columns, left to right', same(du2.order, ['0,1', '0,0', '1,1', '1,0']), du2.order);
    await ev(() => spin2vp2.stop());
  }

  // ── source-level debugger (Virtual P2) ──
  if (sec('source debugger'))
  {
    await ev(() => window.spin2dbgcol && spin2dbgcol.set(380));      // (v264: the view is the column beside the code; these checks read every cell of its rows - it is as wide as shows them)
    const dir = path.join(__dirname, 'dbg');
    // the compiler's line map: Spin2 statements (a loop's closing jump on its repeat line), PASM, inline PASM, child objects
    const lm = await ev(async ([m, c]) => {
      const r = await new Promise(res => { const w = new Worker(URL.createObjectURL(new Blob([document.getElementById('pnut-src').textContent, '\n', document.getElementById('pnut-worker').textContent], { type: 'text/javascript' }))); w.onmessage = e => res(e.data.result); w.postMessage({ id: 1, sources: { 'main.spin2': m, 'child.spin2': c }, top: 'main.spin2', options: {} }); });
      const m2 = r.lineMap, at = {};
      for (let i = 0; i < m2.sites.length; i += 3) { const k = m2.files[m2.sites[i + 1]] + ':' + m2.sites[i + 2]; (at[k] = at[k] || []).push(m2.base + m2.sites[i]); }
      return { files: m2.files, lines: Object.keys(at) };
    }, [fs.readFileSync(path.join(dir, 'main.spin2'), 'latin1'), fs.readFileSync(path.join(dir, 'child.spin2'), 'latin1')]);
    // a PASM-only program (moved down by the clock setter, or by the debugger with DEBUG) runs from address 0
    const { compile: compileNode } = require('./simrun.js');
    const po = [];
    for (const dbg of [false, true]) {
      const r = await compileNode(fs.readFileSync(path.join(dir, 'pasmonly.spin2'), 'latin1'), { debug: dbg });
      const m = r.lineMap; for (let i = 0; i < m.sites.length; i += 3) if (m.sites[i + 2] === 5) po.push(m.base + m.sites[i]);
    }
    check('debugger: PASM-only programs map from address 0, with or without DEBUG and a clock setter', same(po, [12, 12]), po);
    check('debugger: the compiler maps code to Spin2, PASM and inline PASM lines, child objects included',
      same(lm.files, ['main.spin2', 'child.spin2']) && ['main.spin2:6', 'main.spin2:7', 'main.spin2:8', 'main.spin2:11', 'main.spin2:12', 'main.spin2:17', 'child.spin2:4', 'child.spin2:12', 'child.spin2:15'].every(k => lm.lines.includes(k)) && !lm.lines.includes('main.spin2:3'), lm);
    await ev(([m, c]) => { editor.setText(m); spin2build.addFile('child.spin2', new TextEncoder().encode(c)); }, [fs.readFileSync(path.join(dir, 'main.spin2'), 'latin1'), fs.readFileSync(path.join(dir, 'child.spin2'), 'latin1')]);
    const where = () => ev(() => { const d = spin2vp2.paused; return d && d.cog.loc ? d.cog.loc.file.replace(/^blink/, 'main') + ':' + d.cog.loc.line : null; });
    const waitStop = async (prev) => { for (let i = 0; i < 60; i++) { await page.waitForTimeout(50); const d = await ev(() => spin2vp2.paused && spin2vp2.paused.cog.loc && spin2vp2.paused.cog.loc.line + ':' + (spin2vp2.state && spin2vp2.state.seconds)); if (d && d !== prev) return; } };
    const stepTo = async (kind) => { const before = await ev(() => spin2vp2.paused && spin2vp2.paused.cog.loc && spin2vp2.paused.cog.loc.line + ':' + (spin2vp2.state && spin2vp2.state.seconds)); await ev(k => spin2vp2.step(k), kind); await waitStop(before); return where(); };
    const seq = [];
    seq.push(await stepTo('into'));                     // starts the program, stops at its first line
    seq.push(await stepTo('over'), await stepTo('over'), await stepTo('into'));
    const vars = await ev(() => document.getElementById('vp2-debug').innerText);
    const hv17 = await ev(() => Promise.all(['t', 'a', 'bb', 'table', 'msg', 'k', 'ptra'].map(async (w, i) => { const r = await editor.debugValue([16, 15, 15, 21, 22, 7, 16][i], w); return r ? r.title : null; })));
    seq.push(await stepTo('over'), await stepTo('out'), await stepTo('over'), await stepTo('into'));
    const childVars = await ev(() => document.getElementById('vp2-debug').innerText);
    const file = await ev(async () => { for (let i = 0; i < 20 && !(spin2project.active && /child/i.test(spin2project.active.name)); i++) await new Promise(r => setTimeout(r, 50)); return [spin2project.active.name, editor.debugLine]; });
    const tail = s => String(s).replace(/^[^:]*:/, '');
    check('debugger: Step / Over / Into / Out walk Spin2 lines, into methods and child objects', same(seq.map(tail), ['6', '7', '8', '17', '18', '8', '9', '4']) && String(seq[7]).startsWith('child'), seq);
    check('debugger: a method\'s parameters, results and locals show by name', /a\s+1\b/.test(vars) && /b\s+10\b/.test(vars) && /\bparam\b/.test(vars) && /\bresult\b/.test(vars) && /bb\[2\]/.test(vars), vars.slice(0, 300));
    const hv = hv17;
    check('debugger: hovering shows values: locals, params, arrays, DAT tables and strings, registers', hv[0] === 't = 0' && hv[1] === 'a = 1' && hv[2] === 'bb[] = 0, 0' && hv[3] === 'table[] = 10, 20, 30' && hv[4] === 'msg[] = "hi"' && hv[5] === 'k = 0' /* (v259-pre8: k is a local of main, which called the method it is stopped in: a caller's names have their values) */ && /^ptra = \d+$/.test(hv[6]), hv);
    check('debugger: stepping into a child object opens it in a tab, at the line', /^child/i.test(file[0]) && file[1] === 3, file);
    await ev(() => spin2project.activate(spin2project.top));
    check('debugger: a child object\'s VAR shows while stopped in it', /total\s+0\b/.test(childVars) && /flag/.test(childVars) && /v\s+11\b/.test(childVars), childVars.slice(0, 300));
    await ev(() => { editor.toggleBreakpoint(10); spin2vp2.runPause(); });
    await waitStop(null);
    const bp = await where(), inl = await ev(() => document.getElementById('vp2-debug').innerText);
    const atBp = await ev(() => [spin2project.active === spin2project.top, editor.debugLine]);
    const s1 = await stepTo('into');
    // (v145: PR0-PR7 aren't shown any more - Chip: little reason to; hovering pr0 in the editor gives it)
    const pr0 = await ev(() => !/PR0\s+\$00000005/.test(document.getElementById('vp2-debug').innerText));
    check('debugger: a breakpoint stops inline PASM, which steps by instruction (no PR0-PR7 table)', tail(bp || '') === '11' && tail(s1 || '') === '12' && pr0, [bp, s1, pr0]);
    check('debugger: the editor marks the line it stopped on', atBp[0] && atBp[1] === 10, atBp);
    await ev(() => { editor.toggleBreakpoint(10); spin2vp2.stop(); });
    // the disassembler: assemble with PNut-TS, decode each long back
    {
      const P2Disasm = require('../src/p2disasm.js');
      global.P2_OPCODES = require('../src/p2ops.js');
      const cases = [['mov x, y', 'mov x, y'], ['add x, #5', 'add x, #5'], ['if_c sub x, #1 wc', 'if_c sub x, #1 wc'], ['_ret_ mov x, y', '_ret_ mov x, y'],
        ['drvrnd #28 addpins 3', 'drvrnd #28 addpins 3'], ['waitx ##1000', 'waitx ##1000'], ['rdlong x, ptra++', 'rdlong x, ptra++'], ['wrlong x, --ptrb[4]', 'wrlong x, --ptrb[4]'],
        ['rdbyte x, ptra[3]', 'rdbyte x, ptra[3]'], ['testb x, #3 wc', 'testb x, #3 wc'], ['testbn x, #4 andz', 'testbn x, #4 andz'], ['testp #20 wc', 'testp #20 wc'],
        ['bitl x, #7', 'bitl x, #7'], ['cmp x, y wcz', 'cmp x, y wcz'], ['rep #2, #10', 'rep #2, #10'], ['mov outa, ##$12345678', 'mov outa, ##$12345678'],
        ['add pr0, #7', 'add pr0, #7'], ['ret', 'ret'], ['djnz x, #$0', 'djnz x, #$000'], ['jmp #$1', 'jmp #$001'], ['loc ptrb, #\\$1234', 'loc ptrb, #\\$1234'], ['getct x', 'getct x'], ['waitxfi', 'waitxfi']];
      const src = 'DAT\n  org\n' + cases.map(c => '  ' + c[0]).join('\n') + '\nx long 0\ny long 0\n';
      const r = await compileNode(src, {});
      const b = r.binary, L = i => (b[i * 4] | b[i * 4 + 1] << 8 | b[i * 4 + 2] << 16 | b[i * 4 + 3] << 24) >>> 0;
      const n = b.length >> 2, names = new Map([[n - 2, 'x'], [n - 1, 'y']]);
      const got = [];
      for (let i = 0; i < n - 2; i++) { const t = P2Disasm.disasm(L(i), { pc: i, prev: i ? L(i - 1) : null, names }).text.replace(/\s+/g, ' '); if (!/^aug[sd] /.test(t)) got.push(t); }
      const want = cases.map(c => c[1]);
      check('debugger: the disassembler reads back what PNut-TS assembled', same(got, want), got.filter((g, i) => g !== want[i]).concat(['want:'], want.filter((w, i) => w !== got[i])));
    }
    // self-modifying PASM: the code view shows the instruction as the cog holds it, marked modified
    // (the third stop: x = 3. With DEBUG on - as it is here - v141 and before stopped first in the DEBUG launcher, which
    // sat where the program would be and was taken for its line 4, so the third stop had x = 2; v142's mapLive)
    await ev(s => { editor.setText(s); editor.toggleBreakpoint(4); return spin2commands.simulate(); }, fs.readFileSync(path.join(dir, 'selfmod.spin2'), 'latin1'));
    await waitStop(null);
    for (let i = 0; i < 2; i++) { const b4 = await ev(() => spin2vp2.state && spin2vp2.state.seconds); await ev(() => spin2vp2.runPause()); for (let k = 0; k < 40; k++) { await page.waitForTimeout(50); if (await ev(t => spin2vp2.paused && spin2vp2.state.seconds !== t, b4)) break; } }
    const sm = await ev(() => document.getElementById('vp2-debug').innerText);
    const hx = await ev(async () => (await Promise.all([editor.debugValue(7, 'x'), editor.debugValue(4, 'patch')])).map(i => i && [i.title, ...i.detail].join(' | ')));
    const xd = await ev(async () => { const L = editor.buf.lines[7]; const i = await editor.debugValue(7, '0', { ch: L.lastIndexOf('0') }); return i && [i.title, ...i.detail].join(' | '); });
    check('debugger: hovering a datum in cog code shows the hub value and what the cog register holds', /^x\[0\] = 0 .*cog register \$006 \(under ORG\).*cog 0 holds 3 .*in register \$006/.test(xd || ''), xd);
    check('debugger: hovering a cog label shows the cog value, and the hub copy when it differs', /^x = 3 \| .* \| hub copy at \$0018: 0 /.test(hx[0]) && /^patch: mov y, #3 \| .*hub copy at \$000C: mov y, #0$/.test(hx[1]), hx);
    check('debugger: PASM stops disassemble the code as the cog holds it and flag self-modified instructions', /mov\s+y, #3\s+modified/.test(sm) && /long\s+\$00000003/.test(sm) && /loop\s+\$F1040C01\s+add\s+x, #1\s+@\$001/.test(sm) /* (v261-pre5: a label's row is the name, its long, what it is, and ITS PLACE in a column of its own - lane 3, his "do it") */, sm.slice(sm.indexOf('CODE'), sm.indexOf('CODE') + 400));
    await ev(() => { editor.toggleBreakpoint(4); spin2vp2.stop(); });

    // hub execution: breakpoints, stepping and disassembly from hub memory, ORGH labels as hub addresses
    await ev(s => { editor.setText(s); editor.toggleBreakpoint(6); return spin2commands.simulate(); }, fs.readFileSync(path.join(dir, 'hubexec.spin2'), 'latin1'));
    await waitStop(null);
    const hx1 = await where(), hx2 = await stepTo('into'), hxt = await ev(() => document.getElementById('vp2-debug').innerText);
    check('debugger: hub-execution code stops, steps and disassembles from hub, with ORGH labels named', tail(String(hx1)) === '7' && tail(String(hx2)) === '8' && /in hub/i.test(hxt) && /jmp\s+#loop/.test(hxt) && /loop\s+\$F1040201\s+add\s+x, #1\s+hub \$0404/.test(hxt), [hx1, hx2, hxt.slice(hxt.indexOf('CODE'), hxt.indexOf('CODE') + 300)]);
    await ev(() => { editor.toggleBreakpoint(6); spin2vp2.stop(); });

    await ev(s => { editor.setText(s); editor.toggleBreakpoint(4); return spin2commands.simulate(); }, "PUB go()\n  table[1] := 99\n  long[@table][2] += 5\n  msg[0] := \"H\"\n  repeat\n\nDAT\ntable     long    10, 20, 30\nmsg       byte    \"hi\", 0\n");
    await waitStop(null);
    const dc = await ev(async () => (await Promise.all([editor.debugValue(7, 'table'), editor.debugValue(8, 'msg'), editor.debugValue(1, 'table')])).map(i => i && i.title));
    check('debugger: hovering DAT data shows its current contents, not the source values', same(dc, ['table[] = 10, 99, 35', 'msg[] = "Hi"', 'table[] = 10, 99, 35']), dc);
    await ev(() => { editor.toggleBreakpoint(4); spin2vp2.stop(); });

    // hovering one datum: its own address (offsets through sizes, strings, repeats and continuation lines)
    const dsrc = fs.readFileSync(path.join(dir, 'datum.spin2'), 'latin1');
    await ev(s => { editor.setText(s); editor.toggleBreakpoint(5); return spin2commands.simulate(); }, dsrc);
    await waitStop(null);
    const DL = dsrc.split('\n'), chOf = (l, needle, plus = 0) => DL[l - 1].indexOf(needle) + plus;
    const dv = await ev(list => Promise.all(list.map(async ([l, ch]) => { const i = await editor.debugValue(l - 1, '', { ch }); return i && i.title; })),
      [[9, chOf(9, '20')], [10, chOf(10, '50')], [11, chOf(11, '"hi"', 2)], [12, chOf(12, '$1234')], [12, chOf(12, ' 5') + 1], [12, chOf(12, '9[')]]);
    check('debugger: hovering one datum reads its own address, through sizes, strings, repeats and continuation lines',
      same(dv, ['table[1] = 99', 'table[4] = -7', "msg[1] = 73  'I'", '@mixed+1 = 61236', '@mixed+3 = 190', 'mixed[7] = 9']), dv);
    await ev(() => { editor.toggleBreakpoint(5); spin2vp2.stop(); });

    // data under ORG: the hover gives its cog register (and byte/word within it) and what the stopped cog holds
    const osrc = fs.readFileSync(path.join(dir, 'orgdat.spin2'), 'latin1'), OL = osrc.split('\n');
    await ev(s => { editor.setText(s); editor.toggleBreakpoint(6); return spin2commands.simulate(); }, osrc);
    await waitStop(null);
    const od = await ev(list => Promise.all(list.map(async ([l, ch]) => { const i = await editor.debugValue(l - 1, '', { ch }); return i && [i.title, ...(i.detail || [])].join(' | '); })),
      [[9, OL[8].lastIndexOf('0')], [10, OL[9].indexOf('3')], [11, OL[10].indexOf('$2222')], [15, OL[14].indexOf('5')], [17, OL[16].indexOf('9')]]);
    check('debugger: hovering data under ORG reports its cog register (byte/word within it) and what the cog holds; ORGH data does not',
      /cog register \$003 \(under ORG\).*cog 1 holds 1 .*differs from hub/.test(od[0]) && /cog register \$004, byte 2/.test(od[1]) && /cog register \$005, word 1/.test(od[2]) &&
      /cog register \$100 \(under ORG\)/.test(od[3]) && !/under ORG/.test(od[4]), od);
    check('debugger: hovering DAT data gives the hub address and object offset from the label\'s symbol value',
      /\(under ORG\) · from hub \$[0-9A-F]{4}, object offset \$0014/.test(od[0]) && /object offset \$001A/.test(od[1]) && /object offset \$0024/.test(od[3]) && /hub data · object offset \$0028/.test(od[4]), od);
    await ev(() => { editor.toggleBreakpoint(6); spin2vp2.stop(); });

    // hovering while the program runs: VAR, DAT and the running method's locals; not a method that isn't running
    {
      const rsrc = "CON\n  _clkfreq = 200_000_000\n  K = 3 * 7\n  F = 1.5\n\nVAR\n  long count, spare\n\nPUB go() | i\n  repeat\n    i++\n    count := i\n    table[1] := i * 2\n\nPRI idle(z) | w\n  w := z\n\nDAT\ntable   long    5, 0\n";
      // compiled constants show without running anything
      await ev(s => editor.setText(s), rsrc);
      await ev(() => spin2build.ensureCompiled());
      const tip = (l, w) => ev(([l, w]) => { const L = editor.buf.lines[l]; const s0 = L.indexOf(w); const tok = editor.lex[l].tokens.find(t => t.s <= s0 && t.e > s0); const i = tok && editor.hover.info(l, tok); return i && i.title; }, [l, w]);
      const cons = [await tip(2, 'K'), await tip(3, 'F')];
      await ev(() => { editor.setText(editor.text.replace('    count := i\n', '    count := i\n    i += clkfreq_ - clkfreq_\n')); });
      await ev(() => spin2build.ensureCompiled());
      const cf = await tip(12, 'clkfreq_');
      check('hover: after a compile, constants (CON and compiler-set like clkfreq_) show their values', /^K = 21\b/.test(cons[0]) && /^F = 1\.5\b/.test(cons[1]) && /^clkfreq_ = 200000000\b/.test(cf || ''), [cons, cf]);
      await ev(() => spin2commands.simulate());
      await page.waitForTimeout(500);
      const live = await ev(async () => (await Promise.all([[11, 'count'], [19, 'table'], [10, 'i'], [16, 'w'], [15, 'z']].map(([l, w]) => editor.debugValue(l, w)))).map(i => i && [i.title, i.note || ''].join(' | ')));
      const n = s => +((/= (\d+)/.exec(s || '') || [])[1]);
      check('hover: while running, VAR, DAT and the running method\'s locals show live values; a method not running says so',
        n(live[0]) > 10 && / · live$/.test(live[0]) && /^table\[\] = 5, \d+/.test(live[1]) && n(live[2]) > 10 &&
        /^w \| no cog is in /.test(live[3]) && /^z \| /.test(live[4]), live);
      // the tip animates: it asks again while it stays up, and stops when it's hidden
      await ev(() => { const l = 11, L = editor.buf.lines[l], s0 = L.indexOf('count'); const tok = editor.lex[l].tokens.find(t => t.s <= s0 && t.e > s0); editor._tipKey = 'anim'; editor._showTip({ line: l, tok, ch: s0 }); });
      const frames = [];
      for (let k = 0; k < 8; k++) { await page.waitForTimeout(250); frames.push(await ev(() => !editor.tip.hidden && editor.tip.querySelector('.s2e-tip-title').textContent)); }
      await ev(() => editor.hideTip());
      check('hover: a live value animates while the tip is up', frames.every(Boolean) && new Set(frames).size >= 3, frames);
      await ev(() => spin2vp2.stop());
    }

    // hovering an instruction that takes ## shows both longs: the AUGS/AUGD and the instruction
    {
      const asrc = "PUB go()\n  coginit(1, @entry, 0)\n  repeat\n\nDAT\n        org\nentry   waitx   ##clkfreq_ / 10\n        drvnot  #0\n        jmp     #entry\n";
      await ev(s => { editor.setText(s); editor.toggleBreakpoint(7); return spin2commands.simulate(); }, asrc);
      await waitStop(null);
      const ai = await ev(async () => { const L = editor.buf.lines; const g = async (l, w, kind) => { const i = await editor.debugValue(l, w, { ch: L[l].indexOf(w), kind }); return i && [i.title, ...(i.detail || []), i.note].join(' | '); };
        return [await g(6, 'waitx', 'pasmInstr'), await g(6, 'entry', 'label'), await g(7, 'drvnot', 'pasmInstr')]; });
      check('hover: an instruction with ## disassembles both of its longs (AUGx and the instruction)',
        /^waitx ##\$1E8480 \| reg \$000 +\$[0-9A-F_]+ +augd #\$001E8400 \| reg \$001 +\$[0-9A-F_]+ +waitx #128 \| as cog 1 holds it · 2 longs/.test(ai[0] || '') &&
        /^entry: waitx ##\$1E8480/.test(ai[1] || '') && /^drvnot #0 \| reg \$002 /.test(ai[2] || ''), ai);
      await ev(() => { editor.toggleBreakpoint(7); spin2vp2.stop(); });
      // before any compile: the AUGx split from the source alone, with values when the expression is known
      const st = await ev(() => { editor.setText("CON\n  N = 1000\n\nDAT\n        org\n        waitx   ##clkfreq_ / 10\n        wrlong  ##N * 100, ##$40000\n        mov     x, ##N\n"); spin2build.reset();
        const g = l => { const L = editor.buf.lines[l], tok = editor.lex[l].tokens.find(t => t.k === 'pasmInstr'); const i = editor.hover.info(l, tok); return i && (i.detail || []).join(' | '); };
        return [g(5), g(6), g(7)]; });
      check('hover: before compiling, an instruction with ## shows its AUGx long(s) and the 9-bit field, with values when known',
        /^assembles to 2 longs: \|   augd +#\(clkfreq_ \/ 10\) & !\$1FF \|   waitx +#\(clkfreq_ \/ 10\) & \$1FF/.test(st[0] || '') &&
        /^assembles to 3 longs: \|   augd +#\$00018600 \|   augs +#\$00040000 \|   wrlong +#160, #0 .*##N \* 100 = 100000/.test(st[1] || '') &&
        /augs +#\$00000200 \|   mov +x, #488/.test(st[2] || ''), st);
    }

    // inline PASM: instructions (with ##), labels, locals by name, and data as the cog holds it
    {
      const isrc = "PUB go() | a, t\n  repeat\n    org\n            mov     t, ##50_000\n            add     cnt, #1\nloop        waitx   ##50_000\n            djnz    t, #loop\n            add     a, cnt\n            jmp     #done\ncnt         long    3\ndone\n    end\n";
      await ev(s => { editor.setText(s); editor.toggleBreakpoint(6); return spin2commands.simulate(); }, isrc);
      await waitStop(null);
      const ih = await ev(async () => { const g = async (l, w) => { const L = editor.buf.lines[l], s0 = L.indexOf(w), tok = editor.lex[l].tokens.find(t => t.s <= s0 && t.e > s0); const i = await editor.debugValue(l, w, { ch: s0, kind: tok.k }); return i && [i.title, ...(i.detail || [])].join(' | '); };
        return [await g(3, 'mov'), await g(6, 'djnz'), await g(5, 'loop'), await g(7, 'cnt'), await g(9, 'cnt'), await g(9, '3')]; });
      check('hover: inline PASM shows instructions (both longs for ##), labels, locals by name, and data as the cog holds it',
        /^mov t, ##50000 \| reg \$000 .*augs .* mov t, #336/.test(ih[0] || '') && /^djnz t, #loop/.test(ih[1] || '') && /^loop: waitx ##50000/.test(ih[2] || '') &&
        /^cnt = 4 \| cog register \$008 .*hub copy: 3 .*cog 0 holds 4 .*differs from hub/.test(ih[3] || '') && /^cnt = 4/.test(ih[4] || '') &&
        /^cnt\[0\] = 3 .*cog 0 holds 4 .*differs from hub/.test(ih[5] || ''), ih);
      await ev(() => { editor.toggleBreakpoint(6); spin2vp2.stop(); });
    }

    // while running, any part of an instruction shows it as simulated memory holds it: self-modified code is live
    {
      const msrc = fs.readFileSync(path.join(dir, 'selfmod.spin2'), 'latin1');
      await ev(s => { editor.setText(s); return spin2commands.simulate(); }, msrc);
      await page.waitForTimeout(300);
      const q = () => ev(async () => { const l = 4, L = editor.buf.lines[l]; const g = async (w, at) => { const s0 = at ?? L.indexOf(w), tok = editor.lex[l].tokens.find(t => t.s <= s0 && t.e > s0); const i = await editor.debugValue(l, w, { ch: s0, kind: tok.k, instr: true }); return i && i.title; };
        return [await g('mov'), await g('0', L.lastIndexOf('0')), await g('#', L.indexOf('#'))]; });
      const m1 = await q(); await page.waitForTimeout(200); const m2 = await q();
      check('hover: while running, an instruction (mnemonic, number or #) disassembles live from simulated memory, showing self-modification',
        m1.every(t => /^mov y, #\d+ +\(modified\)$/.test(t || '')) && m2[0] !== m1[0], [m1, m2]);
      await ev(() => spin2vp2.stop());
    }

    {
      const dk = await ev(() => { editor.setText("PUB go() | x\n  debug(udec(x), udec_(x), sdec_byte_array_(@x, 2), bool_(x), zstr_(@x), c_z)\n");
        const L = editor.buf.lines[1], g = w => { const s0 = L.indexOf(w + '('), tok = editor.lex[1].tokens.find(t => t.s <= s0 && t.e > s0); const i = editor.hover.info(1, tok); return tok.k + ' ' + (i && [i.title, ...(i.detail || [])].join(' | ')); };
        return ['udec', 'udec_', 'sdec_byte_array_', 'bool_', 'zstr_'].map(g); });
      check('DEBUG commands: the _ forms (UDEC_, BOOL_, ZSTR_ …) are recognized, and the hover says they print just the value',
        dk.every(t => /^debugMethod /.test(t)) && /UDEC_  —  DEBUG command \| UDEC_\(value\) .*without the expression text/.test(dk[1]) &&
        /SDEC_BYTE_ARRAY_\(address, count\) \| shows that many signed decimal bytes/.test(dk[2]) && /BOOL_\(value\)/.test(dk[3]) && /expression = value/.test(dk[0]), dk);
    }

    // the single-step debugger window (PNut-Term-TS's port of PNut's): a DEBUG breakpoint opens it for the cog;
    // its replies go back to the P2's RX pin, and Go lets the cog run on to the next break
    {
      await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
      await ev(() => { const d = document.getElementById('bp-debug'); if (!d.checked) d.click(); editor.setText("PUB go() | x\n  repeat\n    x++\n    debug\n"); });
      await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
      await ev(() => spin2commands.simulate());
      let opened = false;
      for (let i = 0; i < 80 && !opened; i++) { await page.waitForTimeout(100); opened = await ev(() => spin2displays.wins.has('debugger 0')); }
      const pic = () => ev(() => spin2displays.wins.get('debugger 0').canvas.toDataURL());
      await page.waitForTimeout(400);
      const before = await pic();
      const go = await ev(() => { const c = spin2displays.wins.get('debugger 0').canvas, r = c.getBoundingClientRect(); return [r.left + 920 * r.width / c.width, r.top + 410 * r.height / c.height]; });
      await page.mouse.click(go[0], go[1]); await page.waitForTimeout(700);
      const after = await pic();
      const pane = await ev(() => document.getElementById('vp2-serial').innerText);
      check('debugger window: a DEBUG break opens "Debugger - Cog 0", Go runs to the next break, and none of it shows as text',
        opened && before !== after && /Cog0\s+INIT/.test(pane) && !/[\x00-\x08]|‹/.test(pane), [opened, before === after, pane.slice(0, 200)]);
      await ev(() => { spin2vp2.stop(); const d = document.getElementById('bp-debug'); if (d.checked) d.click(); });
      await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
    }

    // FILE data: a .bmp dropped on the editor is added to the files FILE can use, and the build runs again
    {
      await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
      const fr = await ev(async () => {
        editor.setText('PUB go()\n  repeat\n\nDAT image1\tfile "bird_lut1.bmp"\n'); await spin2build.compile();
        const first = spin2build.last.missing.join();
        const dt = new DataTransfer(); const bytes = new Uint8Array(1142); bytes[0] = 66; bytes[1] = 77;
        dt.items.add(new File([bytes], 'bird_lut1.bmp'));
        window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
        for (let i = 0; i < 50 && !(spin2build.last && spin2build.last.ok); i++) await new Promise(r => setTimeout(r, 100));
        return [first, spin2build.last.ok, editor.text.startsWith('PUB go()')];
      });
      check('FILE "bird_lut1.bmp": reported as needed, then a dropped .bmp is added (not opened) and the program compiles', same(fr, ['bird_lut1.bmp', true, true]), fr);
    }

    // hovering while DEBUG output runs: the cog spends most of its time in the DEBUG ISR, which borrows its
    // registers; the hover must still read the program's own (DBASE etc.) and give a steadily rising i
    {
      await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
      await ev(() => { const d = document.getElementById('bp-debug'); if (!d.checked) d.click(); editor.setText("Pub bla() | i\n\n  repeat\n    i++\n    debug(udec(i))\n"); [...editor.breakpoints].forEach(l => editor.toggleBreakpoint(l)); });
      await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
      await ev(() => spin2commands.simulate());
      await page.waitForTimeout(600);
      const vals = [];
      for (let k = 0; k < 25; k++) { vals.push(await ev(async () => { const i = await editor.debugValue(3, 'i', { ch: 4, kind: 'localRef_long' }); return i && i.title; })); await page.waitForTimeout(20); }
      const nums = vals.map(v => +((/^i = (\d+)$/.exec(v || '') || [])[1] ?? NaN));
      check('hover: a local reads correctly while its cog is inside the DEBUG ISR (values only ever rise)',
        nums.every(n => n > 0) && nums.every((n, k) => !k || n >= nums[k - 1]) && nums[24] > nums[0], vals);
      await ev(() => { spin2vp2.stop(); const d = document.getElementById('bp-debug'); if (d.checked) d.click(); });
      await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
    }

    // the debugger window steps: M (break on MAIN) then Space runs exactly one instruction per press
    {
      await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
      await ev(() => { const d = document.getElementById('bp-debug'); if (!d.checked) d.click(); editor.setText("PUB go() | x\n  repeat\n    x++\n    debug\n"); [...editor.breakpoints].forEach(l => editor.toggleBreakpoint(l)); });
      await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
      await ev(() => spin2commands.simulate());
      for (let i = 0; i < 80; i++) { await page.waitForTimeout(100); if (await ev(() => spin2displays.wins.has('debugger 0'))) break; }
      const pcNow = () => ev(() => spin2displays.wins.get('debugger 0').dbg.state.message[14] & 0xFFFFF);
      const c = await ev(() => { const r = spin2displays.wins.get('debugger 0').canvas.getBoundingClientRect(); return [r.left + 400, r.top + 200]; });
      await page.mouse.click(c[0], c[1]);
      await page.keyboard.press('KeyM'); await page.waitForTimeout(300);
      const pcs = [], pats = [];
      for (let k = 0; k < 16; k++) {
        const before = await pcNow();
        await page.keyboard.press('Space');
        for (let i = 0; i < 20; i++) { await page.waitForTimeout(100); if ((await pcNow()) !== before) break; }   // (wait for the step to land: a busy machine is slow)
        await page.waitForTimeout(50);
        pcs.push(await pcNow()); pats.push(await ev(() => spin2displays.wins.get('debugger 0').dbg.state.message[3] >>> 0));
      }
      // each step moves to the next instruction that really runs: one long on, or past the ones a SKIPF pattern skips
      // (straight-line steps go one long on, or past the longs the pattern skips; branches go anywhere)
      const ok = pcs.filter((v, k) => k && pats[k - 1] === 0 && v === pcs[k - 1] + 1).length >= 1 &&
        pcs.some((v, k) => { if (!k) return false; let n = 1; while ((pats[k - 1] >>> n) & 1) n++; return n > 1 && v === pcs[k - 1] + n; });
      check('debugger window: with MAIN breaks, each Space steps one instruction on the Virtual P2', ok && new Set(pcs).size > 4, pcs.map(v => v.toString(16)));
      check('debugger window: a step never stops on an instruction that SKIP/SKIPF will skip', pats.every(p => !(p & 1)) && pats.some(p => p), pats.map(p => p.toString(2)));
      // GETBRK as seen at a stop inside a SKIPF sequence (step on until one comes up: where a step lands varies)
      let brk = null;
      for (let k = 0; k < 24; k++) {
        brk = await ev(() => { const m = spin2displays.wins.get('debugger 0').dbg.state.message; return [(m[2] >>> 16) & 0x1FF, (m[2] >>> 25) & 1, m[3] >>> 0]; });
        if (brk[2]) break;
        const before = await pcNow(); await page.keyboard.press('Space');
        for (let i = 0; i < 20; i++) { await page.waitForTimeout(100); if ((await pcNow()) !== before) break; }
      }
      check('debugger window: GETBRK reports the interrupted code\'s XBYTE mode (the Spin2 interpreter $1A1, or $081 for a variable operator) and its SKIPF pattern',
        [0x1A1, 0x081].includes(brk[0]) && brk[1] === 1 && brk[2] !== 0, brk.map(v => v.toString(16)));
      // the toolbar button shows the run and stops it
      const b1 = await ev(() => [document.querySelector('#toolbar .tb-sim').textContent, spin2vp2.active]);
      await page.click('#toolbar .tb-sim'); await page.waitForTimeout(300);
      const b2 = await ev(() => [document.querySelector('#toolbar .tb-sim').textContent, spin2vp2.active]);
      check('the toolbar\'s Virtual P2 button reads "Stop P2" while a program runs, and pressing it stops the run', same([b1, b2], [['Stop', true], ['Run', false]]), [b1, b2]);
      const left = await ev(() => spin2displays.wins.size);
      check('stopping the Virtual P2 closes the DEBUG windows (the debugger window included)', left === 0, left);
      // on silicon: Stop resets the P2 and closes the windows (here with no port open, just the windows)
      const hw = await ev(async () => { spin2hwdisplays.line('`TERM t1 SIZE 20 4'); spin2displays.line('`TERM t1 SIZE 20 4'); const before = [spin2hwdisplays.wins.size, spin2displays.wins.size]; await spin2download.stop(); const r = [before, spin2hwdisplays.wins.size, spin2displays.wins.size, (b => !b.hidden && b.disabled)(document.getElementById('tb-hwstop'))]; spin2displays.closeAll(); return r; });
      check('Stop for the P2 board closes the board\'s DEBUG windows (not the Virtual P2\'s) and is dimmed, still shown (v262-pre1; Chip, 25 Dec 19:28: it hid itself)', same(hw, [[1, 1], 0, 1, true]), hw);
      // v140: each P2 has its own windows - a breakpoint in cog 0 on both opens two debugger windows, each answering its own P2
      const two = await ev(() => {
        const sent = { hw: 0, sim: 0 }, frame = () => { const f = new Uint8Array(456).fill(0x11); f[0] = f[1] = f[2] = f[3] = 0; return f; };
        const a = new DebugDisplays.DebuggerLink(spin2hwdisplays, b => { sent.hw += b.length; }), b = new DebugDisplays.DebuggerLink(spin2displays, b => { sent.sim += b.length; });
        a.feed(frame()); const hw1 = sent.hw; b.feed(frame());
        const titles = [...document.querySelectorAll('.dbgwin-title span')].map(e => e.textContent).filter(t => /Debugger/.test(t)).sort();
        const r = { titles, hw: sent.hw, sim: sent.sim, hw1, distinct: spin2hwdisplays.wins.get('debugger 0') !== spin2displays.wins.get('debugger 0') };
        spin2hwdisplays.closeAll(); spin2displays.closeAll(); return r; });
      check('debugger: a break in cog 0 on the board and on the Virtual P2 opens two windows, "P2 \u00b7 Debugger - Cog 0" and "Virtual P2 \u00b7 Debugger - Cog 0", each replying to its own P2', same(two.titles, ['Debugger - Cog 0 \u00b7 P2', 'Debugger - Cog 0 \u00b7 Virtual P2']) /* (v261-pre6; Chip, 24 Dec 23:21, of a display's title: "Make the change." - THE NAME FIRST, then whose it is, as PNut's own "MyScope - SCOPE" begins: a narrow window cuts the part that is the same, not the part that differs) */ && two.distinct && two.hw1 === 52 && two.hw === 52 && two.sim === 52, two);
      // v141: new windows never open on top of each other (the second debugger window cascaded with an offset of 0)
      const spots = await ev(() => {
        const frame = c => { const f = new Uint8Array(456).fill(0x11); f[0] = c; f[1] = f[2] = f[3] = 0; return f; };
        new DebugDisplays.DebuggerLink(spin2hwdisplays, () => {}).feed(frame(0)); new DebugDisplays.DebuggerLink(spin2displays, () => {}).feed(frame(0));
        new DebugDisplays.DebuggerLink(spin2displays, () => {}).feed(frame(1)); spin2displays.line('`TERM p1 SIZE 20 4'); spin2hwdisplays.line('`TERM p1 SIZE 20 4');
        const at = [...document.querySelectorAll('.dbgwin')].map(e => [e.offsetLeft, e.offsetTop]);
        spin2hwdisplays.closeAll(); spin2displays.closeAll(); return at; });
      const clash = spots.some((a, i) => spots.some((b, k) => k > i && Math.abs(a[0] - b[0]) < 16 && Math.abs(a[1] - b[1]) < 16));
      check('debug windows: five new windows of both P2s (three debugger windows, two TERMs) all open at different spots', spots.length === 5 && !clash, spots);
      // DEBUG(x++) prints raw bytes 0, 1, 2…: none of them may hang the terminal (byte 8 used to), and 0..7 that aren't
      // debugger messages stay text
      const raw = await ev(async () => {
        const f = [...spin2serial.listeners][0], t0 = performance.now();
        for (let x = 0; x < 40; x++) f(new Uint8Array([...'Cog0  '].map(c => c.charCodeAt(0)).concat([x, 13, 10])));
        f(new Uint8Array([...'abc'].map(c => c.charCodeAt(0)).concat([8, 8, 13, 10])));
        await new Promise(r => requestAnimationFrame(() => setTimeout(r, 50)));
        return [Math.round(performance.now() - t0) < 3000, document.getElementById('term-out').textContent.includes('Cog0  !'), /\na\n/.test(document.getElementById('term-out').textContent), spin2displays.wins.size];
      });
      check('terminal: raw DEBUG bytes 0, 1, 2… don\'t hang it; backspaces rub out characters', same(raw, [true, true, true, 0]), raw);
      await ev(() => { const d = document.getElementById('bp-debug'); if (d.checked) d.click(); });
      await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
    }

    {
      const cols = await ev(() => [P2DebuggerDisasm(0x5D64002D, 0xEC), P2DebuggerDisasm(0xF18FAA01, 0xED), P2DebuggerDisasm(0x0C7801F7, 0xF2)]);
      check('debugger window disassembly: condition, mnemonic and operand columns, with WC/WZ effects',
        same(cols, ['if_nz'.padEnd(12) + 'ret', (''.padEnd(12) + 'sub     $1D5,#$001').padEnd(33) + 'wz', '_ret_'.padEnd(12) + 'rdfast  #$000,$1F7']), cols);
    }

    {
      // the serial port must really close (a port left open keeps the USB adapter stuck until the tab closes):
      // a fake port that, like Chrome's, refuses to close while its streams are locked
      const r = await ev(async () => {
        let opens = 0, closes = 0;
        const fake = {
          readable: null, writable: null,
          async open() { if (this.readable) throw new Error('The port is already open.'); opens++;
            this.readable = new ReadableStream({ pull: () => new Promise(() => {}) }); this.writable = new WritableStream({}); },
          async close() { if (this.readable.locked || this.writable.locked) throw new Error('Cannot close a locked stream'); closes++; this.readable = null; this.writable = null; },
          async setSignals() {}, getInfo: () => ({})
        };
        const s = new P2Serial(); s.port = fake;
        await s.open(2000000); await s.close(); await s.open(115200); await s.open(2000000); await s.close();
        return { opens, closes, open: !!fake.readable };
      });
      check('serial: close releases the reader and writer and really closes the port', r.opens === 3 && r.closes === 3 && !r.open, r);
    }

    // breakpoints follow their lines when text is inserted above them
    const moved = await ev(() => { editor.setText('a\nb\nc\n'); editor.toggleBreakpoint(2); editor.setSelection({ line: 0, ch: 0 }); editor.insertText('x\n'); return [...editor.breakpoints]; });
    check('debugger: breakpoints move with their lines as the text changes', same(moved, [3]), moved);
  }

  // ── analog input from the pin view ──
  await ev(() => window.spin2dbgcol && spin2dbgcol.set(216));
  if (sec('analog input'))
  {
    await ev(() => { editor.setText("CON _clkfreq = 200_000_000\nVAR long v\nPUB go()\n  pinstart(20, P_ADC_1X | P_ADC, %00_1101, 0)\n  repeat\n    v := rdpin(20)\n    debug(udec(v))\n    waitms(1)\n"); if (!document.getElementById('bp-debug').checked) document.getElementById('bp-debug').click(); });
    await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
    await ev(() => spin2vp2.simulate());
    for (let i = 0; i < 80 && !(await ev(() => spin2vp2.active)); i++) await page.waitForTimeout(100);
    let pop = false;
    for (let i = 0; i < 20 && !pop; i++) {           // (the panel may still be laying out)
      await page.waitForTimeout(150);
      const box = await ev(() => { const c = document.getElementById('vp2-pins').getBoundingClientRect(); const cell = Math.max(12, Math.min(20, (c.width - 40) / 32)); return [c.left + 34 + 20 * cell + cell / 2, c.top + 6 + cell / 2, c.width]; });
      if (box[2] < 100) continue;
      await page.mouse.click(box[0], box[1], { button: 'right' });
      pop = await ev(() => !!document.querySelector('.vp2-analog'));
    }
    await ev(() => { const n = document.querySelector('#src-v' /* (v262-pre7) lane 4's source box: the field reads every form of a number, so it is a text field with this id */); if (n) { n.value = '3.0'; n.dispatchEvent(new Event('change')); } });
    let txt = '';
    for (let i = 0; i < 40; i++) { await page.waitForTimeout(150); txt = await ev(() => spin2vp2.serialText); if ((txt.match(/v = 12[67]\d\d/g) || []).length > 2) break; }
    const vals = [...txt.matchAll(/v = ([\d_]+)\r?\n/g)].map(m => +m[1].replace(/_/g, ''));   // (whole lines: the last one may still be arriving)
    check('Virtual P2: right-clicking a pin sets an analog voltage that an ADC pin reads (3.0 V: about 12698 of 16384)',
      pop && vals.length > 3 && Math.abs(vals[vals.length - 1] - 12698) < 150, vals.slice(0, 2).concat(vals.slice(-2)));
    // a square wave instead (1.65 +- 1.35 V at 50 Hz): the conversions see both levels (3.0 V: ~12698, 0.3 V: ~3917)
    const sq = await ev(() => { const k = document.querySelector('#src-kind'); if (!k) return false;
      k.value = 'square'; k.dispatchEvent(new Event('change'));
      const f = (id, v) => { const n = document.querySelector('#' + id); n.value = v; n.dispatchEvent(new Event('change')); };
      f('src-v', '1.65'); f('src-amp', '1.35'); f('src-f', '50');
      return { rows: [...document.querySelectorAll('.vp2-source .vp2-analog-row')].filter(r => !r.hidden).length, src: spin2vp2.sources.get(20) }; });
    const n0 = (await ev(() => spin2vp2.serialText)).length;
    let both = [];
    for (let i = 0; i < 80; i++) { await page.waitForTimeout(150); const t = (await ev(() => spin2vp2.serialText)).slice(n0); both = [...t.matchAll(/v = ([\d_]+)/g)].map(m => +m[1].replace(/_/g, '')); if (both.some(v => Math.abs(v - 12698) < 150) && both.some(v => Math.abs(v - 3917) < 150)) break; }
    // the trace shows the source's waveform on the pin's row (the worker's srcWave, a column at a time): both levels
    let tw = null;
    for (let i = 0; i < 60; i++) { tw = await ev(() => { const c = spin2vp2.srcCache, w = c && c.pins[20]; if (!w) return null; const v = w[0].concat(w[1]).filter(x => x !== null); return { cols: c.cols, lo: Math.min(...v), hi: Math.max(...v), n: v.length }; }); if (tw && tw.lo < 0.4 && tw.hi > 2.9 && tw.hi < 3.1) break; await page.waitForTimeout(150); }   // (a window past the panel's in-between settings)
    check('Virtual P2: the trace draws a pin\'s analog source (the square wave\'s 0.3 V and 3.0 V levels on P20\'s row)', tw && tw.cols > 100 && Math.abs(tw.lo - 0.3) < 0.02 && Math.abs(tw.hi - 3.0) < 0.02, tw);
    check('Virtual P2: the pin panel puts a square wave on the pin, and the ADC reads both of its levels',
      sq && sq.src && sq.src.kind === 'square' && sq.src.f === 50 && both.some(v => Math.abs(v - 12698) < 150) && both.some(v => Math.abs(v - 3917) < 150), { sq, both: both.slice(0, 12) });
    {   // typing takes effect key by key (no change event, no blur); every number box is the sweep period box's size
      await page.focus('#src-f'); await page.keyboard.press('Control+A'); await page.keyboard.type('7');
      const k1 = await ev(() => spin2vp2.sources.get(20).f); await page.keyboard.type('5');
      const k2 = await ev(() => ({ f: spin2vp2.sources.get(20).f, focus: document.activeElement && document.activeElement.id,
        widths: [...new Set([...document.querySelectorAll('.vp2-source input[type=text]')].map(n => n.style.width))] }));
      check('Virtual P2: the pin panel applies a number as it is typed (7 then 75 Hz, still focused), all boxes 110 px',
        k1 === 7 && k2.f === 75 && k2.focus === 'src-f' && k2.widths.length === 1 && k2.widths[0] === '110px', { k1, k2 });
    }
    {   // a WAV recording through the panel's file input (16-bit PCM, 8 kHz, 0.5 s)
      const n = 4000, b = Buffer.alloc(44 + n * 2);
      b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
      b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
      for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(16000 * Math.sin(2 * Math.PI * 440 * i / 8000)), 44 + i * 2);
      await ev(() => { const k = document.querySelector('#src-kind'); k.value = 'wav'; k.dispatchEvent(new Event('change')); });
      await page.setInputFiles('#src-file', { name: 'tone.wav', mimeType: 'audio/wav', buffer: b });
      let w = null;
      for (let i = 0; i < 20; i++) { await page.waitForTimeout(100); w = await ev(() => ({ name: document.querySelector('.src-wavname').textContent, src: spin2vp2.sources.get(20) })); if (w.src && w.src.wav) break; }
      check('Virtual P2: the pin panel loads a WAV recording as the pin\'s source', w && w.src && w.src.kind === 'wav' && w.src.wav === 'tone.wav' && /0\.50 s at 8000 Hz/.test(w.name), w);
    }
    await ev(() => { const c = document.querySelector('.vp2-analog .clr'); if (c) c.click(); spin2vp2.stop(); document.getElementById('bp-debug').click(); });
  }

  // ── the breadboard: parts on the pins (src/p2sim.js setCircuit, src/breadboard.js) ──
  if (sec('breadboard'))
  {
    const { compile, P2Sim } = require('./simrun.js');
    const R = (q, i) => q.hub32[(0x7F000 >> 2) + i];
    const CIRC = 'pot P0 10k 30%\nr P1 GND 10k\nc P1 GND 100n\nr P3 GND 10k\nc P3 GND 100n\nr P8 a 330\nled a GND red\nbutton P9 GND';
    {   // the parser: values with suffixes, defaults, names, notes, errors with their lines
      const r = P2Sim.parseBreadboard("pot P0 10k 30%\nR7: r P8 a 4k7 ' note\nled a GND green\nswitch P10 3V3 on\nc x VIO 2.2uF v0=1\nldr P11\nbogus P1\nr P1 GND\ngen s GND square 1.65 1 1k duty=25%");
      const by = id => r.parts.find(p => p.id === id) || {};
      check('breadboard: the parser reads values (4k7, 2.2uF, 30%), defaults (pot ends on 3V3 / GND, one-ended parts to GND), names and notes, and reports bad lines',
        same(by('POT1').nets, ['3V3', 'P0', 'GND']) && by('POT1').pos === 0.3 && Math.abs(by('R7').r - 4700) < 1e-9 && by('LED1').color === 'green' && by('LED1').vf === 2.1 &&
        by('SW1').on === true && same(by('SW1').nets, ['P10', '3V3']) && Math.abs(by('C1').c - 2.2e-6) < 1e-15 && by('C1').v0 === 1 && same(by('C1').nets, ['x', '3V3']) && same(by('LDR1').nets, ['P11', 'GND']) &&
        by('GEN1').spec.kind === 'square' && by('GEN1').spec.duty === 0.25 && same(r.errors.map(e => e.line), [7, 8]), r);
      const q = new P2Sim(); q.setCircuit('wire P20 P21\nr P1 GND 1k\nwire P1 P2');
      check('breadboard: a wire between pins only is a jumper (setWires); a wire to a node with parts joins it', same(q.wires, [[20, 21]]) && q.circ.pinNode[1] === q.circ.pinNode[2] && q.circ.pinNode[1] >= 0, { w: q.wires, n: Array.from(q.circ.pinNode.slice(0, 3)) });
      const f = P2Sim.findBreadboard("CON x = 1\n{ breadboard\n  r P0 GND 1k\n}\nPUB go()\n");
      check('breadboard: the block is found in the source ({ breadboard ... }), with its line', f && f.line === 2 && /r P0 GND 1k/.test(f.text), f);
    }
    {   // RC time against 0.69 R C, the ADC through a pot as a DC source, a button with the pin's own pull-up, an LED's
        // average current on a 25% PWM pin, and a checkpoint copy replaying exactly
      const r = await compile(fs.readFileSync(path.join(__dirname, 'sim', 'breadboard.spin2'), 'latin1'));
      const p = new P2Sim(); p.load(r.binary); p.setCircuit(CIRC); p.run(200e6 * 0.03);
      // 10k / 100n from 3.3 V (10k against the pin's 15 ohms: 3.295 V) to 1.545 V: 0.7576 ms = 151,520 clocks, plus the reading loop
      const rc = [R(p, 0), R(p, 1), R(p, 2), R(p, 3)];
      const q = new P2Sim(); q.load(r.binary); q.setSource(0, 3.3 * 0.3); q.run(200e6 * 0.03);
      const led = p.circView().parts.find(x => x.id === 'LED1').glowI;   // (v258-pre20: i is the current now, glowI the 30 ms average) (3.3 - 1.8) / (330 + 20 + 15) x 25%: 1.03 mA
      check('breadboard: RC time (Spin2 polling and a PASM WAITSE1) is 0.76 R C (the 1.545 V threshold), the ADC reads a pot as it reads the same DC voltage, a 25% PWM LED averages 1.03 mA',
        rc.every(x => Math.abs(x - 151700) < 400) && Math.abs(R(p, 4) - R(q, 4)) <= 3 && Math.abs(led - 1.027e-3) < 0.02e-3, { rc, adc: [R(p, 4), R(q, 4)], led });
      const b0 = R(p, 5); p.setPart('BTN1', { pressed: true }); p.run(p.now + 400000); const b1 = R(p, 5); p.setPart('BTN1', { pressed: false }); p.run(p.now + 400000); const b2 = R(p, 5);
      check('breadboard: a button to GND pulls a pin with a 15k pull-up low while pressed', b0 === 1 && b1 === 0 && b2 === 1, [b0, b1, b2]);
      const vm = require('vm'), ctx = { console, P2Sim, P2_OPCODES: global.P2_OPCODES || require('../src/p2ops.js'), self: {}, postMessage() {}, importScripts() {}, setTimeout, clearTimeout, performance, TextEncoder, TextDecoder, Map, Set, Array, Object, Math, JSON, Float64Array, Uint8Array, Int16Array, Int32Array, Uint32Array, Float32Array };
      ctx.globalThis = ctx; vm.createContext(ctx);
      vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'p2sim-worker.js'), 'utf8'), ctx);
      const a = new P2Sim(); a.load(r.binary); a.setCircuit(CIRC); a.run(200e6 * 0.0031);     // (in the middle of a discharge)
      const cp = ctx.cloneSim(a), t1 = a.now;
      a.run(t1 + 200e6 * 0.012); cp.run(t1 + 200e6 * 0.012);
      let dv = 0; for (let t = t1; t < t1 + 200000; t += 7) dv += a.circV(1, t) !== cp.circV(1, t);
      let db = 0; for (let t = a.now - 3000; t < a.now; t++) db += a.adcBit(0, t) !== cp.adcBit(0, t);
      // and the answer doesn't depend on when it was looked at: the same run in big steps, without reading the circuit on the way
      const big = new P2Sim(); big.load(r.binary); big.setCircuit(CIRC); big.run(t1 + 200e6 * 0.012);
      let dq = 0; for (let t = t1; t < t1 + 200000; t += 7) dq += a.circV(1, t) !== big.circV(1, t);
      check('breadboard: a checkpoint copy replays the circuit exactly (voltages and ADC bits), and a run read on the way equals one that wasn\'t',
        dv === 0 && db === 0 && dq === 0 && same([0, 1, 2, 3, 4].map(i => R(a, i)), [0, 1, 2, 3, 4].map(i => R(cp, i))), { dv, db, dq });
    }
    {   // an analog source on a breadboard pin: the solver's steps follow it (each step takes the source's value once:
        // 1 us steps held a 300 kHz sweep as a staircase in the trace and the ADC, Chip's report of 10 Nov)
      const r = await compile(fs.readFileSync(path.join(__dirname, 'sim', 'breadboard.spin2'), 'latin1'));
      const p = new P2Sim(); p.load(r.binary); p.setCircuit('r P20 GND 1M'); p.run(200e6 * 0.0005);
      p.setSource(20, { kind: 'sweep', v: 1.65, amp: 1.5, f0: 10000, f1: 1000000, dur: 0.01 }); p.run(p.now + 200e6 * 0.003);
      let worst = 0; for (let t = p.now - 20000; t < p.now - 100; t += 3) worst = Math.max(worst, Math.abs(p.analogAt(20, t) - p.srcValue(p.sources[20], 20, t)));
      check('breadboard: a node with a swept analog source follows it (the time step follows the source)', worst < 0.1, { worst, dt: p.circ.dtSec * p.freq });
    }
    {   // P_SYNC_IO on a plain pin: its output is registered, so the breadboard sees the drive a clock after the pin log
        // (NEXT 8, v78; bbDrive used the pin log as is)
      const at = [];
      for (const sync of [0, 1]) {
        const src = `{ breadboard\n  r P0 N 1k\n  c N GND 1n\n}\nCON _clkfreq = 200_000_000\nPUB go()\n  wrpin(0, ${sync ? 'P_SYNC_IO' : '0'})\n  pinl(0)\n  waitus(50)\n  pinh(0)\n  repeat\n`;
        const r = await compile(src), p = new P2Sim(); p.load(r.binary); p.setCircuit(P2Sim.findBreadboard(src).text);
        for (let k = 0; k < 100 && !p.log.some(e => e.o0 & e.d0 & 1); k++) p.run(p.now + 1e5);
        p.run(p.now + 2000);
        const t = Math.round(p.log.find(e => e.o0 & e.d0 & 1).t);
        at.push([p.circV(0, t - 1), p.circV(0, t), p.circV(0, t + 1)].map(v => +v.toFixed(2)));
      }
      check('breadboard: a P_SYNC_IO pin drives its node a clock after its pin-log change', at[0][0] === 0 && at[0][1] > 3 && at[1][1] === 0 && at[1][2] > 3, at);
    }
    {   // a fast-driven PWM pin into 10k / 1 uF (1 us steps): edges landing in a step's first eighth (here the fall,
        // 1010 / 1210 clocks after the rise) were averaged into the whole next step, so the pin showed ~0.25 V held for
        // 1 us after each fall and 3.215 V after each rise (Chip's scope picture of 11 Nov); a lone edge ends a step now
      const off = [];
      for (const du of [820, 1010, 1210]) {
        const src = `{ breadboard\n  r P8 filt 10k\n  c filt GND 1u\n}\nCON _clkfreq = 200_000_000\nPUB go()\n  pinstart(8, P_PWM_SAWTOOTH | P_OE, 1 | 2000 << 16, ${du})\n  repeat\n`;
        const r = await compile(src), p = new P2Sim(); p.load(r.binary); p.setCircuit(P2Sim.findBreadboard(src).text); p.run(4e6); p.run(8e6);
        let n = 0; for (let t = p.now - 6000; t < p.now; t++) { const v = p.circV(8, t); if (v > 0.05 && v < 3.25) n++; }
        off.push(n);
      }
      check('breadboard: a fast-driven PWM pin sits on its rails between edges (no fraction of the swing held for a step after an edge)', off.every(n => n === 0), { off });
    }
    {   // the pad's input modes (p2sim.js "the pad's input receivers"; measured in bench52-54): thresholds on analog
        // sources, hysteresis, the level, IN / OUT inversion, a feedback oscillator, a keeper, replay and read-independence
      const r = await compile(fs.readFileSync(path.join(__dirname, 'sim', 'pads.spin2'), 'latin1'));
      const p = new P2Sim(); p.load(r.binary);
      const tri = { kind: 'triangle', v: 1.65, amp: 1.65, f: 10000 };   // (0..3.3 V, 100 us)
      for (const q of [10, 12, 14, 16]) p.setSource(q, tri);
      p.setSource(17, 1.0);
      p.run(200e6 * 0.002);
      const t0 = p.now, per = 20000, V = t => 1.65 + 1.65 * (1 - 4 * Math.abs(((((t - t0) / per + 0.25) % 1) + 1) % 1 - 0.5));   // (hmm: the source's own value is the reference)
      const edges = q => { const up = [], dn = []; let l = p.levelAt(q, t0); for (let t = t0 + 1; t < t0 + 2 * per; t++) { const v = p.levelAt(q, t); if (v !== l) (v ? up : dn).push(p.analogAt(q, t)); l = v; } return { up: up.map(x => +x.toFixed(3)), dn: dn.map(x => +x.toFixed(3)) }; };
      const sch = edges(10), lvl = edges(12), inv = edges(14), cmp = edges(16);
      const near = (a, v, e) => a.length >= 1 && a.every(x => Math.abs(x - v) < e);
      check('pads: a Schmitt input switches up at ~2.06 V and down at ~1.12 V; a level input at D/256 x 3.3 V; plain logic at 1.545 V (inverted by P_INVERT_IN); pin > neighbour at the neighbour\'s voltage',
        near(sch.up, 2.059, 0.03) && near(sch.dn, 1.125, 0.03) && near(lvl.up, 0.825, 0.02) && near(lvl.dn, 0.825, 0.02) && near(inv.dn, 1.545, 0.02) && near(inv.up, 1.545, 0.02) && near(cmp.up, 1.0, 0.04) && near(cmp.dn, 1.0, 0.04), { sch, lvl, inv, cmp });
      p.run(200e6 * 0.025);
      const f = p.hub32[0x7F000 >> 2] / 0.01;
      check('pads: P_INVERT_OUTPUT drives a pin low for OUT high; a Schmitt feedback pin with P_INVERT_OUTPUT through 150k oscillates at ~280 kHz (silicon: 279 kHz); a keeper holds',
        p.levelAt(24, p.now) === 0 && Math.abs(f - 280e3) < 25e3 && p.circ.pads.length >= 5, { f, out24: p.levelAt(24, p.now), keeper: p.levelAt(26, p.now) });
      // a checkpoint copy replays the pads exactly; a run read on the way equals one that wasn't
      const vm = require('vm'), ctx = { console, P2Sim, P2_OPCODES: global.P2_OPCODES || require('../src/p2ops.js'), self: {}, postMessage() {}, importScripts() {}, setTimeout, clearTimeout, performance, TextEncoder, TextDecoder, Map, Set, Array, Object, Math, JSON, Float64Array, Uint8Array, Int16Array, Int32Array, Uint32Array, Float32Array };
      ctx.globalThis = ctx; vm.createContext(ctx);
      vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'p2sim-worker.js'), 'utf8'), ctx);
      const mk = () => { const q = new P2Sim(); q.load(r.binary); for (const k of [10, 12, 14, 16]) q.setSource(k, tri); q.setSource(17, 1.0); return q; };
      const a = mk(); a.run(200e6 * 0.004); const cp = ctx.cloneSim(a), t1 = a.now;
      a.run(t1 + 200e6 * 0.004); cp.run(t1 + 200e6 * 0.004);
      const big = mk(); big.run(t1 + 200e6 * 0.004);
      let d1 = 0, d2 = 0; for (let t = t1; t < t1 + 100000; t += 3) { const x = a.levelAt(20, t); d1 += x !== cp.levelAt(20, t); d2 += x !== big.levelAt(20, t); }
      for (let t = t1; t < t1 + 100000; t += 3) d1 += a.levelAt(10, t) !== cp.levelAt(10, t);
      check('pads: a checkpoint copy replays the pads (an oscillator, a Schmitt on a source) exactly, and a run read on the way equals one that wasn\'t', d1 === 0 && d2 === 0, { d1, d2 });
    }
    {   // the Breadboard window's examples, each run with its circuit and a knob / button / light changed
      const EX = require('../src/bb-examples.js'), out = {};
      for (const ex of EX) {
        const r = await compile(ex.text, { debug: true });
        const p = new P2Sim(); let txt = ''; p.onSerial = (pin, b) => { if (pin === 62) txt += String.fromCharCode(b); };
        p.load(r.binary); const errs = p.setCircuit(P2Sim.findBreadboard(ex.text).text);
        const run = ms => { const end = p.now + 200e6 * ms / 1000; while (p.now < end) p.run(Math.min(end, p.now + 2e6)); };
        const nums = () => [...txt.matchAll(/= ([\d_]+)\r?\n/g)].map(m => +m[1].replace(/_/g, ''));
        const led = () => { const l = p.circView().parts.find(x => x.kind === 'led'); return l ? +(l.glowI * 1e3).toFixed(2) : null; };      // (v258-pre20: the 30 ms average; i is the current now)
        const o = out[ex.file] = { errs: errs.length };
        if (ex.file === 'bb_pot_adc.spin2') { run(40); o.a = nums().pop(); o.ledA = led(); p.setPart('POT1', { pos: 0.2 }); txt = ''; run(20); o.b = nums().pop(); o.ledB = led(); }
        if (ex.file === 'bb_rctime.spin2') { run(60); o.a = nums().pop(); p.setPart('POT1', { pos: 0.2 }); txt = ''; run(60); o.b = nums().pop(); }
        if (ex.file === 'bb_button_led.spin2') { run(30); o.a = led(); p.setPart('BTN1', { pressed: true }); run(30); p.setPart('BTN1', { pressed: false }); run(30); o.b = led(); }
        if (ex.file === 'bb_pwm_filter.spin2') { run(560); o.v = [...txt.matchAll(/duty = (\d+), .* = ([\d_]+)/g)].map(m => [+m[1], +m[2].replace(/_/g, '')]).slice(0, 5); }
        if (ex.file === 'bb_night_light.spin2') { run(30); o.a = led(); p.setPart('LDR1', { light: 0.1 }); run(30); o.b = led(); }
        if (ex.file === 'bb_schmitt_osc.spin2') { run(150); o.a = nums().pop(); p.setPart('POT1', { pos: 0.8 }); txt = ''; run(100); o.b = nums().pop(); }
        if (ex.file === 'bb_level_led.spin2') { run(10); o.a = led(); p.setPart('POT1', { pos: 0.8 }); run(40); o.b = led(); }
      }
      const E = out, ok = Object.values(E).every(o => !o.errs) &&
        Math.abs(E['bb_pot_adc.spin2'].a - 1650) < 10 && Math.abs(E['bb_pot_adc.spin2'].b - 660) < 10 && E['bb_pot_adc.spin2'].ledA > 2.5 * E['bb_pot_adc.spin2'].ledB / 1.1 &&
        Math.abs(E['bb_rctime.spin2'].a - 3794) < 30 && Math.abs(E['bb_rctime.spin2'].b - 6071) < 40 &&
        E['bb_button_led.spin2'].a === 0 && E['bb_button_led.spin2'].b > 4 &&
        E['bb_pwm_filter.spin2'].v.length === 5 && E['bb_pwm_filter.spin2'].v.every(([d, mv]) => Math.abs(mv - d * 3.3) < 40) &&
        E['bb_night_light.spin2'].a === 0 && E['bb_night_light.spin2'].b > 4 &&
        Math.abs(E['bb_schmitt_osc.spin2'].a - 64500) < 2000 && Math.abs(E['bb_schmitt_osc.spin2'].b - 29100) < 1500 &&
        E['bb_level_led.spin2'].a === 0 && E['bb_level_led.spin2'].b > 0.6;
      check('breadboard: the examples (the boost converter is run in tests/inductor-checks.js; here it compiles and wires - pot into the ADC dimming an LED, RC time, button toggling an LED, PWM through an RC filter, night light, a Schmitt-trigger oscillator, a comparator lighting an LED) do what they say', ok, E);
    }
    // the window: an example opened from its menu runs live, the knob turns the reading down, Add part writes a line,
    // editing the block while it runs rewires the circuit
    await ev(() => { if (!document.getElementById('bp-debug').checked) document.getElementById('bp-debug').click(); spin2breadboard.open(); });
    await page.click('#bb-win .bb-ex'); await page.click('.bb-menu button >> nth=0');
    let live = null;
    for (let i = 0; i < 80; i++) { await page.waitForTimeout(150); live = await ev(() => ({ info: document.querySelector('#bb-win .bb-info').textContent, txt: spin2vp2.serialText.slice(-200) })); if (live.info === 'live' && /mv = 1_6[45]\d/.test(live.txt)) break; }
    const k = (await ev(() => spin2breadboard.hits)).find(h => h.kind === 'knob');
    await page.mouse.move(k.cx, k.cy); await page.mouse.down(); await page.mouse.move(k.cx, k.cy + 60, { steps: 6 }); await page.mouse.up();   // (down 60 px: 50% -> 10%)
    let after = '';
    for (let i = 0; i < 60; i++) { await page.waitForTimeout(150); after = await ev(() => spin2vp2.serialText.slice(-60)); if (/mv = 3[23]\d\r?\n/.test(after)) break; }
    const wave = await ev(() => { const c = spin2vp2.srcCache; return c && c.pins[0] ? c.pins[0][0].filter(v => v !== null).length : 0; });
    check('Breadboard window: an example opened from its menu runs with its circuit, dragging the knob turns the ADC reading from 1650 to 330 mV, the pot\'s pin is on the trace',
      k && live.info === 'live' && /mv = 1_6[45]\d/.test(live.txt) && /mv = 3[23]\d/.test(after) && wave > 50, { live, after, k, wave });
    await ev(() => spin2breadboard.open());
    await page.click('#bb-win .bb-add'); await page.click('.bb-menu button >> text=Push button');
    await page.waitForTimeout(400);
    const blk = await ev(() => Breadboard.blockOf(editor.text));
    // rewire while running: the LED's resistor 220 -> 2.2k (the LED's current drops about tenfold)
    const i0 = await ev(() => { const v = spin2vp2.state && spin2vp2.state.circ; return v ? v.parts.find(p => p.kind === 'led').glowI : null; });      // (v258-pre20: the average, not the current now)
    await ev(() => { const t = editor.text, i = t.indexOf('P8 a 220') + 8; const b = t.slice(0, i), l = b.split('\n').length - 1; editor.setSelection({ line: l, ch: i - b.lastIndexOf('\n') - 1 }); editor.insertText('0'); });
    let i1 = null;
    for (let i = 0; i < 40; i++) { await page.waitForTimeout(150); i1 = await ev(() => { const v = spin2vp2.state && spin2vp2.state.circ; return v ? v.parts.find(p => p.kind === 'led').glowI : null; }); if (i0 && i1 && i1 < i0 / 5) break; }
    check('Breadboard window: Add part writes a line into the block (a push button on a free pin), and editing the block while running rewires the circuit (220 -> 2200 ohms: the LED\'s current drops)',
      /button P1 GND/.test(blk || '') && i0 > 0.2e-3 && i1 < i0 / 5, { blk, i0, i1 });
    await ev(() => { spin2vp2.stop(); document.getElementById('bb-win').hidden = true; document.getElementById('bp-debug').click(); });
  }

  // ── the Scope window: triggered captures (src/p2sim-worker.js scTick / scCapture, src/scope.js) ──
  if (sec('scope'))
  {
    const { compile, P2Sim } = require('./simrun.js');
    const r = await compile(fs.readFileSync(path.join(__dirname, 'sim', 'scope.spin2'), 'latin1'));
    const msgs = [], vm = require('vm'), ctx = { console, P2Sim, P2_OPCODES: global.P2_OPCODES || require('../src/p2ops.js'), self: {}, postMessage(m) { msgs.push(m); }, importScripts() {}, setTimeout, clearTimeout, performance, TextEncoder, TextDecoder };
    ctx.globalThis = ctx; vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'p2sim-worker.js'), 'utf8'), ctx);
    const p = new P2Sim(); p.dacTrace = true; p.load(r.binary);
    p.setSource(20, { kind: 'square', v: 1.65, amp: 1.5, f: 50000, duty: 0.3, rms: 0.05 });
    ctx.__p = p; vm.runInContext('p2 = __p; running = true;', ctx);
    const X = s => vm.runInContext(s, ctx), set = c => { ctx.__c = c; X('scopeSet(__c)'); X('if (scope) scope.wall = -1e9'); };
    // as the worker does it: a slice, the report (flushWaves, the DAC log), then the scope's look (its 45 ms pause between captures skipped)
    const go = n => { for (let i = 0; i < n; i++) { p.run(p.now + 200000); p.flushWaves(); X('drainDac(); scTick(); if (scope) scope.wall = -1e9'); } };
    const caps = () => msgs.filter(m => m.cap).map(m => m.cap);
    {   // a square-wave source (with noise) on P20, rising through 1.65 V, 30% before the trigger: every capture at the
        // same phase of the wave, the low part before the trigger and the high part after it, its period measured
      set({ ch: [20, 8, 4, -1], trig: { ch: 0, edge: 'rise', level: 1.65 }, win: 40e-6, pre: 0.3, mode: 'normal', cols: 400 }); go(30);
      const C = caps(), ph = C.slice(2).map(c => ((c.trig * 50000 + 0.5) % 1) - 0.5),   // (not the first: the boot switches the clock from RCFAST at ~10 ms)
      d = C.length && C[C.length - 1].ch[0], j = 120;
      const mean = (a, b) => { let s = 0, n = 0; for (let k = a; k < b; k++) { s += (d.mn[k] + d.mx[k]) / 2; n++; } return s / n; };
      const res = { n: C.length, ph: [Math.min(...ph), Math.max(...ph)], before: d && mean(j - 20, j - 2), after: d && mean(j + 2, j + 20), per: C.length && C[C.length - 1].meas.period, kinds: d && C[C.length - 1].ch.map(x => x && x.kind) };
      check('scope: a square-wave source triggers at the same phase every capture (within a clock; noise does not retrigger), the pre-trigger part is there, its period is measured',
        res.n >= 20 && res.ph[1] - res.ph[0] < 1.5 / 4000 && Math.abs(res.before - 0.15) < 0.05 && Math.abs(res.after - 3.15) < 0.05 && Math.abs(res.per - 20e-6) < 1e-9 && same(res.kinds, ['src', 'dig', 'dac', null]), res);
    }
    {   // the NCO pin (a smart pin's own output: its edges, not the pin log's) falling: each trigger on a whole clock,
        // a whole number of 1 us periods apart; the DAC ramp's steps
      msgs.length = 0; set({ ch: [8, 4, -1, -1], trig: { ch: 0, edge: 'fall', level: 1.65 }, win: 4e-6, pre: 0.5, mode: 'normal', cols: 400 }); go(20);
      const C = caps(), T = C.map(c => c.trig), d = C[C.length - 1].ch[0];
      const clk = T.every(t => Math.abs(t * 200e6 - Math.round(t * 200e6)) < 1e-3), apart = T.slice(1).every((t, i) => Math.abs((t - T[i]) * 1e6 - Math.round((t - T[i]) * 1e6)) < 1e-6);
      const edge = d.mx[199] > 3 && d.mn[200] < 0.1 && d.mn[199] > 3 && d.mx[201] < 0.1, per = C[C.length - 1].meas.period;
      msgs.length = 0; set({ ch: [4, -1, -1, -1], trig: { ch: 0, edge: 'rise', level: 1.65 }, win: 200e-6, pre: 0.5, mode: 'normal', cols: 400 }); go(30);
      const D = caps(), dv = D.length && D[D.length - 1].ch[0], lv = dv ? [...new Set(Array.from(dv.mn).map(v => Math.round(v * 255 / 3.3)))].sort((a, b) => a - b) : [];
      check('scope: a smart pin\'s waveform triggers on whole clocks a whole number of periods apart (edge at the trigger column, 1 us measured), a DAC ramp shows its levels',
        C.length >= 10 && clk && apart && edge && Math.abs(per - 1e-6) < 1e-12 && D.length > 5 && lv[0] === 0 && lv.includes(128) && lv[lv.length - 1] === 240 && lv.every(v => v % 16 === 0 || v % 16 === 1), { n: C.length, T: T.slice(0, 3), clk, apart, edge, per, nD: D.length, lv });
    }
    {   // single: one capture, then it stops; normal with nothing crossing the level: none; auto: free-runs (no trigger)
      msgs.length = 0; set({ ch: [8, -1, -1, -1], trig: { ch: 0, edge: 'rise', level: 1.65 }, win: 4e-6, pre: 0.5, mode: 'single', cols: 400, run: true }); go(10);
      const single = { caps: caps().length, states: msgs.map(m => m.state), run: X('scope.run') };
      msgs.length = 0; set({ ch: [8, -1, -1, -1], trig: { ch: 0, edge: 'rise', level: 4 }, win: 4e-6, pre: 0.5, mode: 'normal', cols: 400, run: true }); go(10);
      const normal = caps().length;
      msgs.length = 0; set({ ch: [8, -1, -1, -1], trig: { ch: 0, edge: 'rise', level: 4 }, win: 4e-6, pre: 0.5, mode: 'auto', cols: 400, run: true }); go(10);
      const auto = caps(), A = auto[auto.length - 1];
      // stopped, a wider window shows the same trigger again (zooming into a single capture)
      msgs.length = 0; set({ ch: [8, -1, -1, -1], trig: { ch: 0, edge: 'rise', level: 1.65 }, win: 4e-6, pre: 0.5, mode: 'single', cols: 400, run: false }); set({ ch: [8, -1, -1, -1], trig: { ch: 0, edge: 'rise', level: 1.65 }, win: 4e-6, pre: 0.5, mode: 'single', cols: 400, run: true }); go(5);
      const T1 = caps()[0].trig; set({ ch: [8, -1, -1, -1], trig: { ch: 0, edge: 'rise', level: 1.65 }, win: 8e-6, pre: 0.5, mode: 'single', cols: 400 }); X('scNow(false)');
      const again = caps().pop();
      check('scope: single mode stops after one capture, normal waits when nothing crosses the level, auto free-runs, a stopped capture is shown again with new settings',
        single.caps === 1 && single.states.filter(s => s === 'stop').length >= 1 && single.run === false && normal === 0 && auto.length > 3 && A.trig === null && Math.abs(A.to - A.from - 4e-6) < 1e-12 &&
        again.trig === T1 && Math.abs(again.to - again.from - 8e-6) < 1e-12, { single, normal, auto: auto.length, A: A && [A.trig, A.from, A.to], T1, again: again && [again.trig, again.from, again.to] });
    }
    {   // a breadboard node by its name as a channel and as the trigger: tests/sim/breadboard.spin2's 25% PWM on P8
        // (1000-clock frames) through 330 ohms into an LED: node "a" (the anode, ~1.9 V while on) triggers every 5 us;
        // GND reads 0 V, a name that isn't there reads nothing (and doesn't trigger)
      const rb = await compile(fs.readFileSync(path.join(__dirname, 'sim', 'breadboard.spin2'), 'latin1'));
      const q = new P2Sim(); q.dacTrace = true; q.load(rb.binary); q.setCircuit('r P8 a 330\nled a GND red');
      ctx.__p = q; X('p2 = __p;'); msgs.length = 0;
      set({ ch: ['a', 'P8', 'gnd', 'zz'], trig: { ch: 0, edge: 'rise', level: 1.0 }, win: 20e-6, pre: 0.25, mode: 'normal', cols: 400, run: true });
      for (let i = 0; i < 25; i++) { q.run(q.now + 200000); q.flushWaves(); X('drainDac(); scTick(); if (scope) scope.wall = -1e9'); }
      const C = caps(), c = C[C.length - 1], a = c && c.ch[0], fin = x => Array.from(x).filter(v => v === v);
      const res = c && { n: C.length, kinds: c.ch.map(x => x.kind), per: c.meas.period, a: [Math.min(...fin(a.mn)), Math.max(...fin(a.mx))], at: [(a.mn[98] + a.mx[98]) / 2, (a.mn[102] + a.mx[102]) / 2],
        gnd: [Math.min(...fin(c.ch[2].mn)), Math.max(...fin(c.ch[2].mx))], zz: fin(c.ch[3].mn).length, apart: C.slice(1).every((x, i) => Math.abs((x.trig - C[i].trig) / 5e-6 - Math.round((x.trig - C[i].trig) / 5e-6)) < 0.01) };
      msgs.length = 0; set({ ch: ['zz', -1, -1, -1], trig: { ch: 0, edge: 'rise', level: 1.0 }, win: 20e-6, pre: 0.25, mode: 'normal', cols: 400 });
      for (let i = 0; i < 5; i++) { q.run(q.now + 200000); q.flushWaves(); X('scTick(); if (scope) scope.wall = -1e9'); }
      const none = caps().length;
      check('scope: a breadboard node by its name is a channel and the trigger (an LED anode on 25% PWM: ~1.9 V pulses every 5 us), GND reads 0 V, an unknown name reads nothing and never triggers',
        res && res.n > 10 && same(res.kinds, ['node', 'bb', 'node', 'none']) && Math.abs(res.per - 5e-6) < 1e-9 && res.a[0] < 0.05 && res.a[1] > 1.6 && res.a[1] < 2.2 && res.at[0] < 1.0 && res.at[1] > 1.0 &&
        res.gnd[0] === 0 && res.gnd[1] === 0 && res.zz === 0 && res.apart && none === 0, { res, none });
    }
    {   // a node over a window longer than the history of steps (Chip, 11 Nov: "running out of data on the yellow
        // trace", P0 PWM at 1k5 into an RC: a pad node, steps of an 8th of a clock, the 16384 steps covered ~0.3 ms):
        // a 2 ms window of the filter node and the pin follows the node everywhere (the thinned history), not the
        // oldest step's value; the trigger finds the sweep's fall
      const rb = await compile("CON _clkfreq = 200_000_000\nPUB go() | d\n  pinstart(0, P_PWM_SAWTOOTH | P_OE | P_HIGH_1K5 | P_LOW_1K5, 1 | 1000 << 16, 0)\n  repeat\n    repeat d from 0 to 1000 step 10\n      wypin(0, d)\n      waitus(10)\n");
      const q = new P2Sim(); q.dacTrace = true; q.load(rb.binary); q.setCircuit('r P0 filt 1k\nc filt GND 100n');
      ctx.__p = q; X('p2 = __p;'); msgs.length = 0;
      set({ ch: ['filt', 0, -1, -1], trig: { ch: 0, edge: 'fall', level: 1.8 }, win: 2e-3, pre: 0.5, mode: 'normal', cols: 500, run: true });
      const live = [];                                 // (the node as it ran: read at each report, inside the history of steps)
      for (let i = 0; i < 400; i++) { q.run(q.now + 20000); q.flushWaves(); if (q.circ.t < q.now) q.bbAdvance(q.circ, q.now); live.push([q.seconds(), q.bbAt(q.circ, q.circ.ref.filt, q.now)]); X('drainDac(); scTick(); if (scope) scope.wall = -1e9'); }
      const C = caps(), c = C[C.length - 1], f = c && c.ch[0], pz = c && c.ch[1];
      let worst = 0, n = 0, holes = 0;
      if (c) { for (const [t, v] of live) { const j = Math.floor((t - c.from) / (c.to - c.from) * c.cols); if (j < 1 || j >= c.cols - 1) continue; n++; const lo = Math.min(f.mn[j - 1], f.mn[j]), hi = Math.max(f.mx[j], f.mx[j - 1]); worst = Math.max(worst, v < lo ? lo - v : v > hi ? v - hi : 0); }
        for (let j = 0; j < c.cols; j++) if (!(f.mn[j] === f.mn[j]) || !(pz.mn[j] === pz.mn[j])) holes++; }
      const flat = c ? Math.max(...Array.from(f.mx).slice(0, 200)) - Math.min(...Array.from(f.mn).slice(0, 200)) : 0;
      check('scope: a breadboard node over a window longer than the history of steps (a 1k5 PWM pin into an RC, 2 ms) follows the node across the whole window, the pin too; the trigger finds it',
        C.length >= 2 && c.trig !== null && n >= 5 && worst < 0.01 && holes === 0 && flat > 0.3 && Math.abs(((f.mn[250] + f.mx[250]) / 2) - 1.8) < 0.05 && Math.min(...pz.mn) < 0.8 && Math.max(...pz.mx) > 2.2,
        { caps: C.length, trig: c && c.trig, n, worst, holes, flat, at: c && [f.mn[250], f.mx[250]] });
      set(null);
    }
    {   // the rails by name work without a circuit (v64 read them only when some part used them: Chip's "3V3" showed nothing)
      const q = new P2Sim(); q.load(r.binary); ctx.__p = q; X('p2 = __p;'); msgs.length = 0;
      set({ ch: ['3V3', 'vio', 'GND', -1], trig: { ch: 0, edge: 'rise', level: 1.0 }, win: 20e-6, pre: 0.25, mode: 'auto', cols: 200, run: true });
      for (let i = 0; i < 10; i++) { q.run(q.now + 200000); q.flushWaves(); X('scTick(); if (scope) scope.wall = -1e9; if (scope) scope.trigS = -1e9; if (scope) scope.lastCapS = -1e9'); }
      X('scNow(true)');
      const C = caps(), c = C[C.length - 1], fin = x => Array.from(x).filter(v => v === v), lv = c && c.ch.slice(0, 3).map(x => [Math.min(...fin(x.mn)), Math.max(...fin(x.mx))]);
      check('scope: 3V3 / VIO and GND by name read 3.3 V and 0 V with no breadboard circuit', c && same(c.ch.slice(0, 3).map(x => x.kind), ['node', 'node', 'node']) && lv.every((x, i) => Math.abs(x[0] - [3.3, 3.3, 0][i]) < 1e-6 && Math.abs(x[1] - [3.3, 3.3, 0][i]) < 1e-6), { kinds: c && c.ch.map(x => x && x.kind), lv });
    }
    {   // the window: opened from the Virtual P2 bar, channel 1 typed onto P8 (as it is typed), captures with the
        // trigger and its period; Single stops it
      await ev(src => { editor.setText(src); }, fs.readFileSync(path.join(__dirname, 'sim', 'scope.spin2'), 'latin1'));
      await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
      await ev(() => { try { localStorage.removeItem('spin2.scope'); } catch {} spin2vp2.simulate(); });
      for (let i = 0; i < 80 && !(await ev(() => spin2vp2.active)); i++) await page.waitForTimeout(100);
      await page.evaluate(() => document.getElementById('vp2-scope').click());   // (v205: Scope... is in the Tools area, which this opens)
      await page.focus('#sc-win .sc-row[data-i="0"] .sc-pin'); await page.keyboard.press('Control+A'); await page.keyboard.type('8');
      await ev(() => { const s = document.querySelector('#sc-win .sc-tdiv'); s.value = String(Scope.TDIV.find(v => Math.abs(v - 500e-9) < 1e-12)); s.dispatchEvent(new Event('change')); });
      let w = null;
      for (let i = 0; i < 60; i++) { await page.waitForTimeout(150); w = await ev(() => { const c = spin2scope.capture; return { state: spin2scope.state, pin: c && c.ch[0] && c.ch[0].pin, trig: c && c.trig, per: c && c.meas.period, win: c && c.to - c.from, info: document.querySelector('#sc-win .sc-info').textContent, badge: document.querySelector('#sc-win .sc-state').textContent }; }); if (w.state === 'trig' && w.pin === 8 && w.per && Math.abs(w.win - 5e-6) < 1e-9) break; }
      await page.click('#sc-win .sc-single');
      let s = null;
      for (let i = 0; i < 40; i++) { await page.waitForTimeout(150); s = await ev(() => ({ state: spin2scope.state, trig: spin2scope.capture && spin2scope.capture.trig, run: document.querySelector('#sc-win .sc-run').textContent })); if (s.state === 'stop') break; }
      await page.waitForTimeout(500);
      const s2 = await ev(() => spin2scope.capture && spin2scope.capture.trig);
      check('Scope window: opened from the bar, P8 typed into channel 1, 500 ns/div: triggered captures with the 1 MHz period; Single stops on one capture',
        w && w.state === 'trig' && w.pin === 8 && Math.abs(w.per - 1e-6) < 1e-12 && /period 1 µs \(1 MHz\)/.test(w.info) && w.badge === "Trig'd" && s && s.state === 'stop' && s.run === 'Run' && s2 === s.trig, { w, s, s2 });
      // the scroll wheel over V/div, time/div and the centre changes them at once (up = larger), and the page doesn't scroll
      const wh = await ev(() => {
        const r = document.querySelector('#sc-win .sc-row[data-i="0"]'), vd = r.querySelector('.sc-vdiv'), off = r.querySelector('.sc-off'), td = document.querySelector('#sc-win .sc-tdiv');
        const roll = (el, dy, shift) => { const e = new WheelEvent('wheel', { deltaY: dy, shiftKey: !!shift, bubbles: true, cancelable: true }); el.dispatchEvent(e); return e.defaultPrevented; };
        vd.value = '0.5'; vd.dispatchEvent(new Event('change')); off.value = '1.65'; off.dispatchEvent(new Event('input'));
        const v0 = +vd.value, t0 = +td.value, pv = roll(vd, -100); const v1 = +vd.value; roll(td, 100); const t1 = +td.value;
        const cv = document.querySelector('#sc-win canvas'), pc = roll(cv, -100), t2 = +td.value; roll(cv, 100); const t3 = +td.value;   // (over the display: time/div)
        roll(off, -100); roll(off, -100); const o1 = off.value; roll(off, 100, true); const o2 = off.value;
        const cfg = JSON.parse(localStorage.getItem('spin2.scope') || 'null');
        return { v0, v1, t0, t1, t2, t3, pc, o1, o2, pv, saved: cfg && [cfg.ch[0].vdiv, cfg.ch[0].off, cfg.tdiv] };
      });
      check('Scope window: the scroll wheel steps V/div and time/div through their lists, forward = zoom in (v212; time/div over the display too) and a channel\'s position by a tenth of a division (Shift: a hundredth), applied at once; the position stays when V/div changes (v181: the box is where 0 V sits in divisions, it was the voltage at the centre line)',
        wh.v0 === 0.5 && wh.v1 === 0.2 && wh.t1 > wh.t0 && wh.pc && wh.t2 < wh.t1 && wh.t3 === wh.t1 && wh.o1 === '1.85' && wh.o2 === '1.84' && wh.pv && (!wh.saved || (wh.saved[0] === 0.2 && Math.abs(wh.saved[1] + 1.84 * 0.2) < 1e-9 && Math.abs(wh.saved[2] - wh.t1) < 1e-15)), wh);
      await ev(() => { spin2scope.close(); spin2vp2.stop(); });
    }
  }

  // ── the Smart pin window: one pin's registers by their Verilog names (src/pinstate.js, the worker's pinSend) ──
  if (sec('smart pin window'))
  {
    await ev(() => { editor.setText('CON _clkfreq = 200_000_000\nDAT org\n wrpin ##P_NCO_FREQ | P_OE, #0\n wxpin #1, #0\n wypin ##$1000_0000, #0\n dirh #0\n.l waitx #100\n jmp #.l\n'); });
    await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
    await ev(() => { spin2pinstate.open(0); return spin2vp2.simulate(); });
    await page.waitForTimeout(800); await ev(() => spin2vp2.runPause());
    const rd = () => ev(() => { const w = document.getElementById('ps-win'), m = /clock ([\d,]+)/.exec(w.querySelector('.ps-foot').textContent);
      return { st: w.querySelector('.ps-state').textContent, mode: w.querySelector('.ps-mode').textContent, names: [...w.querySelectorAll('.ps-n')].map(e => e.textContent), bits: w.querySelectorAll('.ps-bit').length, clk: m ? +m[1].replace(/,/g, '') : 0 }; });
    let a = null; for (let i = 0; i < 40; i++) { await page.waitForTimeout(100); a = await rd(); if (a.st === 'exact') break; }
    await ev(() => spin2vp2.clock(64));
    let b = null; for (let i = 0; i < 80; i++) { await page.waitForTimeout(100); b = await rd(); if (b.clk && b.clk > a.clk) break; }
    check('Smart pin window: an NCO pin\'s registers by their Verilog names (per~, per, add, acc, carry) and its 116-bit pool, exact when paused; Clock 64 shows it 64 clocks on',
      a.st === 'exact' && /%00110 NCO frequency/.test(a.mode) && /pin_mod\.sv/.test(a.mode) && a.names.join() === 'per~,per,add,acc,carry' && a.bits === 116 && b.clk === a.clk + 64, { a, b });
    // the span's lowest choice is 16 clocks (16 columns); the gray register labels (pool rows, the table's bits column) explain the pool
    const sp8 = await ev(() => { const s = document.querySelector('#ps-win .ps-span'); s.value = '16'; s.dispatchEvent(new Event('change'));
      const w = document.getElementById('ps-win'); return { opts: [...s.options].map(o => +o.value), rn: [...w.querySelectorAll('.ps-rn')].map(e => e.textContent + ':' + /116 flip-flops/.test(e.title)), bt: [...w.querySelectorAll('.ps-b')].every(e => /116 flip-flops/.test(e.title)), bits: [...w.querySelectorAll('.ps-bit')].some(e => /116 flip-flops/.test(e.title)) }; });
    let sp8n = 0; for (let i = 0; i < 30; i++) { await page.waitForTimeout(100); sp8n = await ev(() => { const v = spin2pinstate.view && spin2pinstate.view(); return v && v.rows && v.rows.pins[0] ? v.rows.pins[0].in[0].length : 0; }); if (sp8n === 16) break; }
    check('Smart pin window: "the last 16 clocks" (a column a clock); hovering the gray register labels sq / xq / yq / zq / a / b explains the 116-bit pool, the bit boxes keep their own tips',
      sp8.opts[0] === 16 && sp8.rn.join() === 'sq:true,xq:true,yq:true,zq:true,a:true,b:true' && sp8.bt && !sp8.bits && sp8n === 16, { sp8, sp8n });
    await ev(() => { const s = document.querySelector('#ps-win .ps-span'); s.value = '64'; s.dispatchEvent(new Event('change')); });
    // the Clock button: exactly N system clocks from a stop; the NCO's acc moves by add ($1000_0000) every clock
    const acc = () => ev(() => { const r = [...document.querySelectorAll('#ps-win tr')].find(t => t.querySelector('.ps-n') && t.querySelector('.ps-n').textContent === 'acc'); const m = r && /= (\d+)/.exec(r.querySelector('.ps-v').textContent); return m ? +m[1] : -1; });
    const clk = async (n, from) => { await ev(n => { document.getElementById('vp2-clock-n').value = String(n); document.getElementById('vp2-clock').click(); }, n);
      let r = null; for (let i = 0; i < 60; i++) { await page.waitForTimeout(100); r = await rd(); if (r.clk !== from.clk && r.st === 'exact') break; } r.acc = await acc(); r.status = await ev(() => document.getElementById('status') ? document.getElementById('status').textContent : ''); return r; };
    for (let i = 0; i < 80 && !(b.st === 'exact' && !/catching up/.test(await ev(() => document.querySelector('#ps-win .ps-foot').textContent))); i++) { await page.waitForTimeout(100); b = await rd(); }   // (the replay caught up)
    b.acc = await acc();
    const c1 = await clk(1, b), c7 = await clk(7, c1);
    check('Clock button: steps exactly 1 and then 7 system clocks from a stop (the Smart pin window\'s clock and the NCO acc follow: +$1000_0000 a clock), the status shows the clock',
      c1.clk === b.clk + 1 && c7.clk === c1.clk + 7 && c1.acc === (b.acc + 0x1000_0000) % 2 ** 32 && c7.acc === (c1.acc + 7 * 0x1000_0000) % 2 ** 32, { b, c1, c7 });
    // the trace at a stop: a pin too fast to log every edge (this NCO toggles every 8 clocks) still has its latest
    // clocks' edges in the pin log, and the automatic window after a Clock step is 100 clocks
    const tr = await ev(() => { const now = spin2vp2.paused.clock, e = spin2vp2.events;
      const ed = []; for (let i = 1; i < e.length; i++) if ((e[i].o0 ^ e[i - 1].o0) & 1) ed.push(e[i].t);
      const sorted = e.every((x, i) => !i || x.s >= e[i - 1].s);
      const last = ed.filter(t => t > now - 400 && t <= now); return { now, sorted, n: last.length, gaps: [...new Set(last.slice(1).map((t, i) => t - last[i]))] }; });
    check('trace at a stop: a fast NCO pin\'s latest edges are in the pin log (every 8 clocks over the last 400), in time order after a Clock', tr.sorted && tr.n >= 45 && tr.gaps.length === 1 && tr.gaps[0] === 8, tr);
    await ev(() => { document.getElementById('vp2-clock-n').value = '1'; localStorage.removeItem('spin2.clockN'); document.querySelector('#ps-win .x').click(); spin2vp2.stop(); });
    // several Smart pin windows: an NCO on P0 and a PWM on P2, each window its own pin, mode and rows, both exact when
    // paused; Clock steps both; closing one keeps the other live; the bar's button opens another window each click
    await ev(() => { editor.setText('CON _clkfreq = 200_000_000\nDAT org\n wrpin ##P_NCO_FREQ | P_OE, #0\n wxpin #1, #0\n wypin ##$1000_0000, #0\n dirh #0\n wrpin ##P_PWM_SAWTOOTH | P_OE, #2\n wxpin ##(100 << 16) | 1, #2\n wypin #30, #2\n dirh #2\n.l waitx #100\n jmp #.l\n'); });
    await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
    await ev(() => { spin2pinstate.open(0); spin2pinstate.open(2); spin2pinstate.open(0); return spin2vp2.simulate(); });
    await page.waitForTimeout(800); await ev(() => spin2vp2.runPause());
    const rw = id => ev(id => { const w = document.getElementById(id); if (!w || w.hidden) return null; const m = /clock ([\d,]+)/.exec(w.querySelector('.ps-foot').textContent);
      return { st: w.querySelector('.ps-state').textContent, mode: w.querySelector('.ps-mode').textContent, names: [...w.querySelectorAll('.ps-n')].map(e => e.textContent).join(), clk: m ? +m[1].replace(/,/g, '') : 0, pin: +w.querySelector('.ps-pin').value }; }, id);
    const both = async (ok) => { let a = null, b = null; for (let i = 0; i < 60; i++) { await page.waitForTimeout(100); a = await rw('ps-win'); b = await rw('ps-win-2'); if (ok(a, b)) break; } return { a, b }; };
    const w1 = await both((a, b) => a && b && a.st === 'exact' && b.st === 'exact' && a.clk === b.clk);
    const nWin = await ev(() => document.querySelectorAll('.ps-win').length);
    await ev(() => { document.getElementById('vp2-clock-n').value = '5'; document.getElementById('vp2-clock').click(); });
    const w2 = await both((a, b) => a && b && a.clk === w1.a.clk + 5 && b.clk === w1.a.clk + 5 && a.st === 'exact' && b.st === 'exact');
    await ev(() => { document.querySelector('#ps-win .x').click(); document.getElementById('vp2-clock-n').value = '3'; document.getElementById('vp2-clock').click(); });
    const w3 = await both((a, b) => !a && b && b.clk === w2.b.clk + 3 && b.st === 'exact');
    const wat = await ev(() => spin2pinstate.watching());
    // (v267) THE PAGE'S OWN STATE MUST BE AT THIS CLOCK BEFORE THE BUTTON IS PRESSED: the button gives the window "the next smart pin not shown" from the page's
    // last state message (st.smart), which comes by itself, after the pin window's own view. Beside other units it had not come yet: the list was the running
    // program's, with P62 (DEBUG's serial pin, its DIR high while it sends) in it, and the window opened on P62, not P0 - red in every whole run since v264.
    if (w3.b) await page.waitForFunction(c => document.getElementById('vp2-status').textContent.replace(/,/g, '').includes('clock ' + c), w3.b.clk, { timeout: 8000 }).catch(() => {});
    await ev(() => document.getElementById('vp2-pinstate').click());   // (another window: the smart pin not shown yet, P0, in the hidden first window)
    const w4 = await both((a, b) => a && b && a.st === 'exact');
    check('Smart pin windows: two at once (an NCO on P0, a PWM on P2), each its own pin / mode / registers, both exact when paused; Clock steps both; closing one keeps the other live; the bar\'s button opens another on the smart pin not shown',
      nWin === 2 && w1.a && w1.b && w1.a.pin === 0 && w1.b.pin === 2 && /%00110/.test(w1.a.mode) && /%01001/.test(w1.b.mode) && w1.a.names !== w1.b.names && w1.a.st === 'exact' && w1.b.st === 'exact' &&
      w2.a.clk === w1.a.clk + 5 && w2.b.clk === w1.b.clk + 5 && !w3.a && w3.b.clk === w2.b.clk + 3 && wat.length === 1 && wat[0].pin === 2 && w4.a && w4.a.pin === 0 && w4.b.pin === 2,
      { w1, w2, w3, w4, nWin, wat });
    // their Scene view (the default): the mode's family as a picture with live values (the NCO's Z += Y, the PWM's frame
    // counter), only the rows it needs, now / next; Details swaps in the registers, and the choice is kept per window
    const scn = await ev(async () => {
      const rd = id => { const w = document.getElementById(id), q = s => w.querySelector(s);
        return { on: !q('.xs-scene').hidden && q('.xs-detail').hidden, lit: q('.xs-vs').classList.contains('on'), cap: q('.xs-cap').textContent, boxes: [...w.querySelectorAll('.xs-flow .xs-bh')].map(e => e.textContent).join('|'),
          flow: q('.xs-flow').textContent, scv: q('.ps-scv').offsetHeight, queue: q('.xs-queue').textContent }; };
      const a = rd('ps-win'), b = rd('ps-win-2'), w = document.getElementById('ps-win-2'), q = s => w.querySelector(s);
      q('.xs-vd').click(); await new Promise(r => setTimeout(r, 300));
      const d = { detail: !q('.xs-detail').hidden && q('.xs-scene').hidden, names: [...w.querySelectorAll('.ps-n')].map(e => e.textContent).join(), cv: q('.ps-cv').offsetHeight,
        saved: (JSON.parse(localStorage.getItem('spin2.pinstate')).wins || []).map(x => x.mode).join(), first: rd('ps-win').on };
      q('.xs-vs').click(); await new Promise(r => setTimeout(r, 300));
      return { a, b, d, back: rd('ps-win-2').on }; });
    check('Smart pin windows: the Scene (the default) shows the mode\'s family as a picture with live values (NCO: Z += Y, Y $10000000; PWM: the frame counter of 100, duty 30), its rows and now / next; Details swaps in the registers, kept per window',
      scn.a.on && scn.a.lit && /^NCO/.test(scn.a.cap) && /Z \+= Y/.test(scn.a.boxes) && /Y \$10000000/.test(scn.a.flow) && scn.a.scv > 40 && /now/.test(scn.a.queue) && /next carry/.test(scn.a.queue) &&
      scn.b.on && /^PWM/.test(scn.b.cap) && /frame counter/i.test(scn.b.boxes) && / of 100/.test(scn.b.flow) && /duty 30/.test(scn.b.flow) && scn.b.scv > 40 && /frame ends/.test(scn.b.queue) &&
      scn.d.detail && /fra~/.test(scn.d.names) && scn.d.cv > 100 && scn.d.saved === 'scene,detail' && scn.d.first && scn.back, scn);
    // the scroll wheel over the trace steps its length (the trace window select; up = longer), over a Smart pin window's rows its span
    const whl = await ev(() => {
      const roll = (el, dy) => { const e = new WheelEvent('wheel', { deltaY: dy, bubbles: true, cancelable: true }); el.dispatchEvent(e); return e.defaultPrevented; };
      const s = document.getElementById('vp2-window'), tr = document.getElementById('vp2-trace'); s.value = '0.00001'; s.dispatchEvent(new Event('change'));
      const pv = roll(tr, -100), up = s.value; roll(tr, 100); roll(tr, 100); const dn = s.value;
      for (let i = 0; i < 20; i++) roll(tr, 100); const lo = s.value; s.value = '0'; s.dispatchEvent(new Event('change'));
      roll(tr, 100); const fromAuto = s.value; s.value = '0'; s.dispatchEvent(new Event('change'));
      const sp = document.querySelector('#ps-win-2 .ps-span'), cv = document.querySelector('#ps-win-2 .ps-cv'); sp.value = '64'; sp.dispatchEvent(new Event('change'));
      roll(cv, -100); const s1 = sp.value; roll(cv, 100); roll(cv, 100); const s2 = sp.value; sp.value = '64'; sp.dispatchEvent(new Event('change'));
      return { pv, up, dn, lo, fromAuto, s1, s2 }; });
    check('the scroll wheel over the Virtual P2 trace steps the trace length, forward = zoom in (v212: 10 µs -> 5 µs forward, -> 20 µs back, back as far as 5 s, never onto auto; from auto onto a timed length) and over a Smart pin window\'s rows its span (64 -> 32 -> 128 clocks)',
      whl.pv && whl.up === '0.000005' && whl.dn === '0.00002' && whl.lo === '5' && whl.fromAuto !== '0' && whl.s1 === '32' && whl.s2 === '128', whl);
    await ev(() => { document.getElementById('vp2-clock-n').value = '1'; localStorage.removeItem('spin2.clockN'); for (const x of document.querySelectorAll('.ps-win .x')) x.click(); spin2vp2.stop(); });
    // v100 (Chip's item 2): every Smart pin Scene has the WRPIN value field by field, the smart mode above and the
    // pad below - what drives the output, what enables it, how it drives, the receiver, the A / B inputs, IN - with
    // the fields that set each part marked on it. Pins of every pad kind: plain logic (smart off), an inverted NCO, a
    // DAC level, a level comparator with feedback, BIT_DAC, a SINC pin on an ADC pad, a filtered counter on its neighbour
    await ev(t => editor.setText(t), 'CON _clkfreq = 200_000_000\nDAT org\n dirh #0\n wrpin ##P_NCO_FREQ | P_OE | P_INVERT_OUTPUT, #4\n wxpin #20, #4\n wypin ##$0800_0000, #4\n dirh #4\n wrpin ##P_DAC_990R_3V | (160 << 8), #6\n dirh #6\n' +
      ' wrpin ##P_ADC_1X | (%11000 << 1), #8\n wxpin #%00_0110, #8\n dirh #8\n wrpin ##P_LEVEL_A_FBN | (128 << 8), #10\n dirh #10\n wrpin ##P_DAC_124R_3V | P_BITDAC | ($F2 << 8), #12\n dirh #12\n' +
      ' wrpin ##P_MINUS1_A | P_PLUS1_B | P_FILT1_AB | P_COUNT_RISES, #14\n wxpin #0, #14\n dirh #14\n dirh #13\n.l outnot #0\n outnot #13\n waitx #60\n jmp #.l\n');
    await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
    await ev(() => spin2vp2.simulate()); await page.waitForTimeout(1300); await ev(() => spin2vp2.runPause()); await page.waitForTimeout(400);
    const padOf = async p => { await ev(p => { for (const x of document.querySelectorAll('.ps-win .x')) x.click(); spin2pinstate.open(p); }, p);
      for (let i = 0; i < 40; i++) { await page.waitForTimeout(100); const r = await ev(p => { const v = spin2pinstate.view(), w = document.getElementById('ps-win'); if (!v || v.pin !== p || !w || w.hidden) return null;
        const b = w.querySelector('.xs-vs'); if (b && !b.classList.contains('on')) { b.click(); return null; }
        const boxes = s => [...w.querySelectorAll(s + ' .xs-box')].map(x => ({ head: x.querySelector('.xs-bh').textContent.replace(/\s+/g, ' ').trim(), tags: [...x.querySelectorAll('.xs-bh .ps-tg')].map(t => t.dataset.k).join(''), text: x.querySelector('.xs-bb').innerText.replace(/\s+/g, ' ') }));
        const order = [...w.querySelectorAll('.xs-scene > *')].map(e => e.className.split(' ').pop());
        return { wq: v.wq >>> 0, bits: [...w.querySelectorAll('.ps-wr .ps-f b')].map(x => x.textContent).join(''), names: [...w.querySelectorAll('.ps-wr .ps-f i')].map(x => x.textContent).filter(Boolean).join(' '), val: w.querySelector('.ps-wv').textContent,
          top: w.querySelector('.ps-smarth').textContent, pad: w.querySelector('.ps-padh').textContent, caps: ['.ps-padout', '.ps-padin'].map(c => getComputedStyle(w.querySelector(c), '::before').content + '|' + getComputedStyle(w.querySelector(c)).borderTopWidth), out: boxes('.ps-padout'), inn: boxes('.ps-padin'), order }; }, p); if (r) return r; } return null; };
    const pd = {}; for (const p of [0, 4, 6, 8, 10, 12, 14]) pd[p] = await padOf(p);
    // (v108, Chip: the pad's two directions each in its own faint frame - the control logic to the pin's voltage,
    // the pin's voltage back to the logic)
    const bitsOk = Object.values(pd).every(r => r && /control logic . pin voltage\"\|1px/.test(r.caps[0]) && /pin voltage . return logic\"\|1px/.test(r.caps[1]) && r.bits === r.wq.toString(2).padStart(32, '0') && r.val === 'WRPIN $' + r.wq.toString(16).toUpperCase().padStart(8, '0') && r.order.indexOf('ps-wr') < r.order.indexOf('ps-smarth') && r.order.indexOf('ps-smarth') < r.order.indexOf('ps-padh') && r.order.indexOf('ps-padh') < r.order.indexOf('ps-padout') && r.order.indexOf('ps-padout') < r.order.indexOf('ps-padin'));
    const T = (r, row, i) => r ? r[row][i].text : '', H = (r, row, i) => r ? r[row][i].head + ' ' + r[row][i].tags : '';
    check('Smart pin window: every Scene shows the WRPIN value field by field (the 32 bits in order, each field named), the smart mode above and the pad below: what the output follows, what enables it, the drive, the pin, the receiver, the A / B inputs and IN, each marked with the fields that set it - plain logic, an inverted NCO, a DAC level, a level comparator with feedback, BIT_DAC, an ADC pad under SINC, a filtered counter',
      bitsOk && /AAAA BBBB FFF pad mode C I O HHH LLL TT SSSSS/.test(pd[0].names) && /%00000/.test(pd[0].top) && /P_LOGIC_A/.test(pd[0].pad) && /^OUT/.test(T(pd[0], 'out', 0)) && /^DIR/.test(T(pd[0], 'out', 1)) && /high: fast low: fast/.test(T(pd[0], 'out', 2)) && /P0 > 1.55 V/.test(T(pd[0], 'inn', 1))
      && /%00110/.test(pd[4].top) && /the smart output/.test(T(pd[4], 'out', 0)) && /TSO/.test(H(pd[4], 'out', 0)) && /always on/.test(T(pd[4], 'out', 1)) && /the smart pin's IN flag/.test(T(pd[4], 'inn', 3))
      && /pad mode DDDDDDDD TT/.test(pd[6].names) && /P_DAC_990R_3V/.test(pd[6].pad) && /the level D = 160 2\.07 V/.test(T(pd[6], 'out', 0)) && /DAC, 990 Ω/.test(T(pd[6], 'out', 2)) && /the pin's ADC while OUT is high/.test(T(pd[6], 'inn', 1))
      && /P_ADC_1X/.test(pd[8].pad) && /ADC: a bit stream of the pin, 1×/.test(T(pd[8], 'inn', 1)) && /always off/.test(T(pd[8], 'out', 1))
      && /P_LEVEL_A_FBN/.test(pd[10].pad) && /NOT the comparison/.test(T(pd[10], 'out', 0)) && /through 1\.5 kΩ/.test(T(pd[10], 'out', 2)) && /P10 > 1\.65 V/.test(T(pd[10], 'inn', 1)) && /MD/.test(H(pd[10], 'inn', 1))
      && /BIT_DAC: OUT picks high 3\.30 V, low 0\.44 V/.test(T(pd[12], 'out', 0))
      && /A = P13's pad/.test(T(pd[14], 'inn', 2)) && /B = P15's pad/.test(T(pd[14], 'inn', 2)) && /ABF/.test(H(pd[14], 'inn', 2)),
      { bitsOk, names: pd[0] && pd[0].names, p0: pd[0] && [pd[0].top, pd[0].pad, pd[0].out.map(b => b.text), pd[0].inn.map(b => b.text), pd[0].order], p4: pd[4] && [H(pd[4], 'out', 0), pd[4].out.map(b => b.text)], p6: pd[6] && [pd[6].names, pd[6].out.map(b => b.text), T(pd[6], 'inn', 1)], p8: pd[8] && [pd[8].pad, T(pd[8], 'inn', 1)], p10: pd[10] && [pd[10].out.map(b => b.text), H(pd[10], 'inn', 1), T(pd[10], 'inn', 1)], p12: pd[12] && T(pd[12], 'out', 0), p14: pd[14] && [H(pd[14], 'inn', 2), T(pd[14], 'inn', 2)] });
    await ev(() => { for (const x of document.querySelectorAll('.ps-win .x')) x.click(); spin2vp2.stop(); });
    // the Streamer window: the bar's button opens it on the cog with a streamer; paused it is exact, Clock steps it; its
    // mode name, the pins it drives (P8..P11) and its DAC channels' pins (P16..P19) in the strip
    await ev(() => { for (const x of document.querySelectorAll('.ps-win .x')) x.click(); editor.setText('CON _clkfreq = 200_000_000\nDAT org\n wrpin ##P_DAC_75R_2V | P_TT_01, #16 addpins 3\n dirh #16 addpins 3\n dirh #8 addpins 7\n mov pa, ##$1000\n mov pb, #0\n.f wrlong pb, pa\n add pb, ##$0403_0201\n add pa, #4\n cmp pa, ##$1100 wc\n if_c jmp #.f\n.l rdfast #0, ##$1000\n setxfrq ##$2000_0000\n xinit ##$A091_0000 | 40, #0\n xcont ##$AF91_0000 | 30, #0\n xzero ##$6F91_0000 | 16, ##$8421_C3A5\n waitxfi\n waitx #200\n jmp #.l\n'); });
    await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
    await ev(() => spin2vp2.simulate()); await page.waitForTimeout(600);
    await ev(() => document.getElementById('vp2-streamer').click()); await page.waitForTimeout(400); await ev(() => spin2vp2.runPause());
    const xw = () => ev(() => { const w = document.getElementById('xs-win'); if (!w || w.hidden) return null; const m = /clock ([\d,]+)/.exec(w.querySelector('.ps-foot').textContent);
      return { st: w.querySelector('.ps-state').textContent, mode: w.querySelector('.xs-mode').textContent, clk: m ? +m[1].replace(/,/g, '') : 0, cog: +w.querySelector('.xs-cog').value,
        o: [...w.querySelectorAll('.xs-strip .xs-p.o')].map(e => +e.dataset.pin).join(), d: [...w.querySelectorAll('.xs-strip .xs-p.d')].map(e => +e.dataset.pin).join(), why: w.querySelector('.xs-why').textContent.length, regs: w.querySelectorAll('.xs-tab tr').length,
        cap: w.querySelector('.xs-cap').textContent, boxes: w.querySelectorAll('.xs-flow .xs-box').length, sceneOn: !w.querySelector('.xs-scene').hidden, scv: w.querySelector('.xs-scv').offsetHeight, queue: w.querySelector('.xs-queue').textContent, dt: [...w.querySelectorAll('.xs-dt tr')].map(t => t.textContent).join('|') }; });
    let x1 = null; for (let i = 0; i < 40; i++) { await page.waitForTimeout(100); x1 = await xw(); if (x1 && x1.st === 'exact' && x1.clk) break; }
    await ev(() => { document.getElementById('vp2-clock-n').value = '7'; document.getElementById('vp2-clock').click(); });
    let x2 = null; for (let i = 0; i < 40; i++) { await page.waitForTimeout(100); x2 = await xw(); if (x2 && x2.clk === x1.clk + 7) break; }
    check('Streamer window: the bar\'s button opens it on cog 0 (its streamer), exact when paused, Clock steps it; the mode by its cog_xfr.sv name, P8..P11 driven, P16..P19 its DAC channels, the registers and the mode in words',
      x1 && x1.st === 'exact' && x1.cog === 0 && /m_(rfbyte_4p4d|imm_4p4d)/.test(x1.mode) && x2 && x2.clk === x1.clk + 7 && x2.st === 'exact' && x1.d === '16,17,18,19' && (x1.o === '8,9,10,11' || x2.o === '8,9,10,11') && x1.why > 200 && x1.regs > 15, { x1, x2 });
    // its Scene view (the default): the kind of mode in words, source -> destination boxes, only the rows it needs, now / next;
    // Details shows the registers and the full rows instead, and the choice is kept
    const xv = await ev(async () => { const w = document.getElementById('xs-win'), q = s => w.querySelector(s); q('.xs-vd').click(); await new Promise(r => setTimeout(r, 200));
      const d = { scene: !q('.xs-scene').hidden, detail: !q('.xs-detail').hidden, cv: q('.xs-cv').offsetHeight, saved: (JSON.parse(localStorage.getItem('spin2.xfrwin')).wins[0] || {}).mode };
      q('.xs-vs').click(); await new Promise(r => setTimeout(r, 200)); return { d, back: !q('.xs-scene').hidden && q('.xs-detail').hidden }; });
    // (paused in the program's waitx the streamer is idle: that scene has no picture; Clock on until it runs)
    let xs = await xw(), idle = null;
    for (let i = 0; i < 12 && xs && /^Idle/.test(xs.cap); i++) {
      if (!idle) idle = xs;
      await ev(() => { document.getElementById('vp2-clock-n').value = '50'; document.getElementById('vp2-clock').click(); });
      const c0 = xs.clk; for (let k = 0; k < 40; k++) { await page.waitForTimeout(100); xs = await xw(); if (xs && xs.clk !== c0) break; }
    }
    check('Streamer window: its Scene (the default) shows the mode as a picture (where the samples come from, where they go, only the rows it needs, now / next), idle no picture; Details swaps in every register and row, and is remembered',
      xs && xs.sceneOn && /pins \/ DACs/.test(xs.cap) && xs.boxes >= 2 && xs.scv > 60 && (xs.dt === '' || /X3bit 3 → \$00\/\$FF\$[0F]{2}P19\|X2bit 2.*X0bit 0 → \$00\/\$FF\$[0F]{2}P16$/.test(xs.dt)) && /now/.test(xs.queue) && /next/.test(xs.queue) && (!idle || idle.scv === 0) && xv.d.detail && !xv.d.scene && xv.d.cv > 100 && xv.d.saved === 'detail' && xv.back, { xs, idle, xv });
    // slow motion: the window's speed (a copy of the bar's Speed, kept in step) at 1/1M (200 clocks a second at 200 MHz)
    // animates it while running, frame by frame; the bar's Speed back to real time shows in the window too
    const sm = await ev(async () => {
      const w = document.getElementById('xs-win'), sp = document.getElementById('vp2-speed'), xs = w.querySelector('.xs-speed'), clk = () => +(/clock ([\d,]+)/.exec(w.querySelector('.ps-foot').textContent) || [0, '0'])[1].replace(/,/g, '');
      spin2vp2.runPause(); await new Promise(r => setTimeout(r, 300));
      xs.value = '0.000001'; xs.dispatchEvent(new Event('change')); const on = sp.value, lit = xs.classList.contains('on'); await new Promise(r => setTimeout(r, 500));
      const seen = new Set(), c0 = clk(); for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 100)); seen.add(clk()); }
      const c1 = clk(); sp.value = '1'; sp.dispatchEvent(new Event('change')); const off = xs.value, unlit = !xs.classList.contains('on'); spin2vp2.runPause(); await new Promise(r => setTimeout(r, 300));
      return { on, lit, off, unlit, frames: seen.size, adv: c1 - c0, opts: xs.options.length }; });
    check('Streamer window: its speed (the bar\'s Speed, kept in step) at 1/1M animates it while running, a few hundred clocks a second, a frame every update; real time again shows in it',
      sm.on === '0.000001' && sm.lit && sm.off === '1' && sm.unlit && sm.opts >= 8 && sm.frames >= 8 && sm.adv > 50 && sm.adv < 3000, sm);
    await ev(() => { spin2vp2.stop(); });
    // v111: the system windows (FIFO, Events, CORDIC, Hub, Executor): the bar's buttons open them, each shows its
    // picture of a running program (bench/streamer-modes.spin2 in a hub-read mode: the FIFO is the streamer's)
    {
      await ev(t => editor.setText(t), fs.readFileSync(path.join(root, 'bench', 'streamer-modes.spin2'), 'latin1').replace(/\r/g, '').replace(/MODE     = 0 /, 'MODE     = 28 '));
      await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
      await ev(() => spin2vp2.simulate());
      await page.waitForTimeout(1500);
      await ev(() => spin2vp2.runPause());
      await page.waitForTimeout(400);
      await ev(() => { for (const k of ['fifo', 'events', 'cordic', 'hub', 'exec']) document.getElementById('vp2-' + k).click(); });
      let sy = null;
      for (let i = 0; i < 30; i++) { await page.waitForTimeout(100); sy = await ev(() => { const o = {}; for (const k of ['fifo', 'events', 'cordic', 'hub', 'exec']) { const w = document.getElementById('sy-' + k), v = spin2sys.view(k); if (!w || w.hidden || !v) return null;
        o[k] = { cap: w.querySelector('.xs-cap').textContent, st: w.querySelector('.ps-state').textContent, boxes: w.querySelectorAll('.xs-box').length, rows: w.querySelectorAll('.sy-rows tr').length, title: w.querySelector('.mon-title').textContent }; }
        o.fifoV = { user: spin2sys.view('fifo').user, write: spin2sys.view('fifo').write, cur: document.querySelectorAll('#sy-fifo .xs-g.cur').length, link: !!document.querySelector('#sy-fifo [data-xfr]') };
        o.evs = document.querySelectorAll('#sy-events .sy-ev').length; o.cogRows = document.querySelectorAll('#sy-hub .sy-tab tr').length; o.pipes = document.querySelectorAll('#sy-cordic .sy-pipe').length; return o; }); if (sy) break; }
      await ev(() => { for (const k of ['fifo', 'events', 'cordic', 'hub', 'exec']) document.querySelector('#sy-' + k + ' .x').click(); });
      check('System windows: the bar\'s FIFO / Events / CORDIC / Hub / Executor buttons each open a window with its picture of the paused program - the FIFO as the streamer\'s hub-read source with the pointer boxed in hub RAM, 16 event flags, the cogs\' CORDIC pipelines, the eight cogs with their hub slots, the executor\'s next instruction and stack',
        sy && sy.fifo.st === 'paused' && /Reading hub RAM/.test(sy.fifo.cap) && sy.fifoV.user === 'streamer-read' && !sy.fifoV.write && sy.fifoV.cur === 1 && sy.fifoV.link && sy.fifo.boxes === 3 && sy.fifo.rows > 6
        && sy.evs === 16 && /flag/.test(sy.events.cap) && sy.events.boxes === 3 && sy.pipes === 2 && sy.cogRows === 9 && /2 cogs running/.test(sy.hub.cap) && sy.exec.boxes === 6 && sy.exec.rows > 10 && sy.exec.title === 'Executor', sy);
    }
    // v121: the CORDIC window's strip - the last clocks, a column a clock. Paused: its last column is the chip's clock;
    // Clock 1 moves every command one column left; the span is the header's; pointing at a clock says what is in which stage
    {
      await ev(t => editor.setText(t), 'CON _clkfreq = 200_000_000\nDAT org\n.l qmul a, #3\n qdiv a, #7\n getqx r\n qrotate a, #5\n getqy r\n waitx #40\n add a, #1\n jmp #.l\na long 1000\nr res 1\n');
      await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
      await ev(() => spin2vp2.simulate());
      await page.waitForTimeout(1200);
      await ev(() => spin2vp2.runPause());
      await page.waitForTimeout(400);
      await ev(() => { document.getElementById('vp2-cordic').click(); });
      // (the strip as drawn: its clocks, cog 0's commands, and for the first command whose slot is at least 3 columns
      // in: its column and whether the canvas has its colour there and none 2 columns before its instruction)
      const grab = () => ev(() => { const s = spin2sys.strip('cordic'); if (!s) return null;
        const c = s.data.cogs[0], L = s.lanes.find(l => l.id === 0), cv = document.querySelector('#sy-cordic .sy-cv'), dpr = cv.width / parseFloat(cv.style.width), ctx = cv.getContext('2d');
        const px = (t, row) => { const d = ctx.getImageData(Math.round((s.x(t) + s.cw / 2) * dpr), Math.round((L.y + row * L.rh + 3) * dpr), 1, 1).data; return d[0] + d[1] + d[2]; };
        const e = c.cmds.find(e => e.t0 - 2 >= s.from + 1 && e.in + 4 <= s.to && !c.cmds.some(o => o !== e && o.row === e.row && o.t0 <= e.t0 - 2 && o.out >= e.t0 - 2));
        return { from: s.from, to: s.to, span: s.span, cw: s.cw, clock: spin2vp2.paused ? spin2vp2.paused.clock : null, cmds: c.cmds, reads: c.reads.length, e, x: e ? s.x(e.in) : -1, lit: e ? px(e.in + 2, e.row) : -1, dark: e ? px(e.t0 - 2, e.row) : -1,
          hidden: document.querySelector('#sy-cordic .sy-strip').hidden, st: document.querySelector('#sy-cordic .ps-state').textContent }; });
      let s1 = null; for (let i = 0; i < 30 && !s1; i++) { await page.waitForTimeout(100); s1 = await grab(); }
      await ev(() => { document.getElementById('vp2-clock-n').value = '1'; document.getElementById('vp2-clock').click(); });
      let s2 = null; for (let i = 0; i < 30; i++) { await page.waitForTimeout(100); s2 = await grab(); if (s2 && s1 && s2.to !== s1.to) break; }
      // (pointing at the command's 10th clock in the pipeline: iteration 6 of 50)
      const tip = await ev(() => { const s = spin2sys.strip('cordic'), c = s.data.cogs[0], L = s.lanes.find(l => l.id === 0), e = c.cmds.find(e => e.in + 10 <= s.to && e.in >= s.from), cv = document.querySelector('#sy-cordic .sy-cv'), r = cv.getBoundingClientRect();
        cv.dispatchEvent(new MouseEvent('mousemove', { clientX: r.left + s.x(e.in + 10) + s.cw / 2, clientY: r.top + L.y + e.row * L.rh + 3, bubbles: true }));
        const t = document.querySelector('#sy-cordic .sy-hint').textContent; cv.dispatchEvent(new MouseEvent('mouseleave')); return t; });
      const sp = await ev(async () => { const sel = document.querySelector('#sy-cordic .sy-span'); sel.value = '64'; sel.dispatchEvent(new Event('change')); for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 100)); const s = spin2sys.strip('cordic'); if (s && s.span === 64) break; }
        const s = spin2sys.strip('cordic'), o = { span: s.span, from: s.from, to: s.to }; sel.value = '256'; sel.dispatchEvent(new Event('change')); document.querySelector('#sy-cordic .x').click(); return o; });
      check('CORDIC window: under its picture a strip of the last 256 clocks, a column a clock, the chip\'s clock its last - cog 0\'s commands as bars at their clocks (58 from slot to results), the GETQX / GETQYs; Clock 1 moves a command one column left; pointing at its 10th clock says iteration 6 of 50; the header\'s span of 64 clocks shows 64',
        s1 && s2 && !s1.hidden && s1.span === 256 && s1.to - s1.from === 255 && (s1.clock === null || s1.clock === s1.to) && s1.cmds.length >= 3 && s1.cmds.every(e => e.out - e.in === 58) && s1.reads >= 1 && s1.e && s1.lit > 150 && s1.dark < 150
        && s2.to === s1.to + 1 && s2.from === s1.from + 1 && s2.e && s2.e.in === s1.e.in && Math.abs((s1.x - s2.x) - s1.cw) < 0.01 && s2.lit > 150 && s2.dark < 150 && /iteration 6 of 50 \(sec03\)/.test(tip) && /cog 0/.test(tip)
        && sp.span === 64 && sp.to - sp.from === 63,
        { s1: s1 && { ...s1, cmds: s1.cmds.length }, s2: s2 && { ...s2, cmds: s2.cmds.length }, tip, sp });
    }
    // v121: the Hub, Events, FIFO and Executor windows' strips. Opened on a paused program (the Events / FIFO / Executor
    // logs begin there), 300 clocks on each has what the cog did; Clock 1 moves every strip one column
    {
      await ev(t => editor.setText(t), 'CON _clkfreq = 200_000_000\nDAT org\n locknew L\n getct t\n addct1 t, #50\n.l rdfast #0, ##$1000\n rfbyte a\n rflong a\n locktry L wc\n qmul a, #3\n getqx a\n lockrel L\n pollct1 wc\n if_c addct1 t, #50\n waitx #30\n jmp #.l\nL long 0\nt long 0\na long 0\n');
      await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
      await ev(() => spin2vp2.simulate());
      await page.waitForTimeout(1200);
      await ev(() => spin2vp2.runPause());
      await page.waitForTimeout(400);
      await ev(() => { for (const k of ['hub', 'events', 'fifo', 'exec']) document.getElementById('vp2-' + k).click(); });
      const KS = ['hub', 'events', 'fifo', 'exec'];
      const grab = () => ev(KS => { const o = { clock: spin2vp2.paused ? spin2vp2.paused.clock : null };
        for (const k of KS) { const s = spin2sys.strip(k); if (!s) return null; const d = s.data;
          const items = k === 'hub' ? d.ops.map(e => [e.t0, e]) : k === 'events' ? d.iv.filter(e => e.b !== null && isFinite(e.b)).map(e => [e.b, e]) : k === 'fifo' ? d.ev.filter(e => e.k !== 6).map(e => [e.t, e]) : d.ins.filter(e => e.n >= 0).map(e => [e.t0, e]);
          o[k] = { from: s.from, to: s.to, span: s.span, cw: s.cw, x: s.x(0), since: d.since ?? null, items, lanes: s.lanes.length, hidden: document.querySelector('#sy-' + k + ' .sy-strip').hidden, st: document.querySelector('#sy-' + k + ' .ps-state').textContent }; }
        return o; }, KS);
      let s0 = null; for (let i = 0; i < 30 && !s0; i++) { await page.waitForTimeout(100); s0 = await grab(); }
      const clk = async n => { const before = await grab(); await ev(n => { document.getElementById('vp2-clock-n').value = String(n); document.getElementById('vp2-clock').click(); }, n);
        let s = null; for (let i = 0; i < 40; i++) { await page.waitForTimeout(100); s = await grab(); if (s && before && KS.every(k => s[k].to === before[k].to + n)) break; } return s; };
      const s1 = await clk(300), s2 = await clk(1);
      const tip = await ev(() => { const s = spin2sys.strip('exec'), L = s.lanes[0], e = s.data.ins.find(e => e.n === 2 && e.t0 > s.from + 4), cv = document.querySelector('#sy-exec .sy-cv'), r = cv.getBoundingClientRect();
        cv.dispatchEvent(new MouseEvent('mousemove', { clientX: r.left + s.x(e.t0) + s.cw / 2, clientY: r.top + L.y + 3, bubbles: true }));
        const t = document.querySelector('#sy-exec .sy-hint').textContent; cv.dispatchEvent(new MouseEvent('mouseleave')); return t; });
      await ev(KS => { for (const k of KS) document.querySelector('#sy-' + k + ' .x').click(); }, KS);
      const ok = s0 && s1 && s2 && KS.every(k => !s1[k].hidden && s1[k].span === 256 && s1[k].to === s1.clock && s1[k].items.length > 0 && s2[k].to === s1[k].to + 1 && Math.abs((s1[k].x - s2[k].x) - s1[k].cw) < 0.01);
      check('Hub / Events / FIFO / Executor windows: each has its strip of the last 256 clocks, the chip\'s clock its last column - sys instructions and the lock, the flags as they are set and taken, the FIFO\'s reads and uses, every instruction; the Events / FIFO / Executor logs begin where the window was opened; Clock 1 moves each strip one column; pointing at an instruction gives its address and disassembly',
        ok && s0.events.since === s0.clock && s0.exec.since === s0.clock && s0.fifo.since === s0.clock && s0.exec.items.length === 0 && s1.hub.lanes >= 4 && s1.events.lanes === 19 && /cog 0 · clock [\d,]+.*\$0[0-9A-F]{2}  \w+.*clock 1 of 2/.test(tip),
        { tip, s0: s0 && KS.map(k => [k, s0[k].to, s0[k].since, s0[k].items.length]), s1: s1 && KS.map(k => [k, s1[k].to, s1[k].items.length, s1[k].hidden, s1[k].lanes]), s2: s2 && KS.map(k => [k, s2[k].to, s2[k].x - s1[k].x]), clocks: [s0 && s0.clock, s1 && s1.clock] });
    }
    // v111 (Chip: "load raw binary images that just run from $00000"): the bar's "Load binary..." - an image goes to hub
    // RAM at $00000 and cog 0 starts there; Restart runs it again; running the editor's program goes back to the source
    {
      // (the image: built in the page from a counter on P56..P63; then the editor gets another program, which leaves P56..P63 alone)
      const st1 = await ev(async () => {
        const idle = async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); };
        editor.setText('CON _clkfreq = 200_000_000\nDAT org\n dirh #56 addpins 7\n.l add outb, ##$0100_0000\n waitx #50\n jmp #.l\n'); await idle();
        const r = await spin2build.ensureCompiled(), b = new Uint8Array(r.binary);
        editor.setText('CON _clkfreq = 200_000_000\nDAT org\n dirh #8\n.l jmp #.l\n'); await idle();
        await spin2vp2.loadBinary(b, 'count.binary'); await new Promise(r => setTimeout(r, 1200));
        const s = spin2vp2.state; return { n: b.length, raw: spin2vp2.rawImage(), run: !!(s && s.running), dir: s ? s.dir[1] >>> 24 : -1, btn: !!document.getElementById('vp2-loadbin') }; });
      const bytes = { length: st1.n };
      const st2 = await ev(async () => { document.getElementById('vp2-restart').click(); await new Promise(r => setTimeout(r, 900)); const s = spin2vp2.state; return { raw: spin2vp2.rawImage(), dir: s ? s.dir[1] >>> 24 : -1 }; });
      // (v120: the toolbar's own "Load binary..." holds the image for Load RAM / Load Flash too - window.spin2raw, a chip)
      const hold = await ev(() => ({ btn: !!document.getElementById('tb-loadbin'), held: !!(window.spin2raw && window.spin2raw.image), name: window.spin2raw && window.spin2raw.image && window.spin2raw.image.name, chip: !document.getElementById('tb-binchip').hidden, text: document.getElementById('tb-binname').textContent, title: document.title }));
      const st3 = await ev(async () => { await spin2vp2.simulate(); await new Promise(r => setTimeout(r, 900)); return { raw: spin2vp2.rawImage(), held: !!(window.spin2raw && window.spin2raw.image), chip: !document.getElementById('tb-binchip').hidden }; });
      check('Propeller Bench: the toolbar has "Load binary..."; an image taken is held for Load RAM, Load Flash and Virtual P2 and its chip shows its name; running the program in the editor lets it go; the page is titled Propeller Bench',
        hold.btn && hold.held && hold.name === 'count.binary' && hold.chip && /count\.binary/.test(hold.text) && /Propeller Bench$/.test(hold.title) && !st3.held && !st3.chip, { hold, st3 });
      await ev(() => spin2vp2.runPause());
      check('Virtual P2: "Load binary..." runs a raw image from $00000 (cog 0 drives P56..P63 as the image says, no source needed), Restart runs the same image again, and running the program in the editor goes back to the source',
        st1.btn && st1.raw && st1.raw.name === 'count.binary' && st1.raw.length === bytes.length && st1.dir === 255 && st2.raw && st2.raw.name === 'count.binary' && st2.dir === 255 && st3.raw === null, { st1, st2, st3 });
    }
    // v99 (Chip's item 1): the Scene of a capture mode says what goes on. bench/streamer-modes.spin2 in mode 50,
    // m_wfword_8p1a (a scope byte over 8 pins, written to hub, DAC channels on): the scope bus box lists SETSCP's four
    // pins (each a link to its Smart pin window, what its byte is, which bits of the sample it fills), the sample box
    // has the word of the last rollover field by field (= the replay's imm2), and ONE box says where the sample goes:
    // hub RAM and the DAC channels, both at once (it was a chain: sample -> hub RAM -> out to, as if hub RAM fed the
    // DACs; the pins' "now" was the last sample; the rows had the 32-bit DAC register and two rows named "sample").
    // v104 (Chip, 15 Nov: "these modes need to show the breakdown of the rflong bits, like the modes before it, where
    // you see the whole 32 bit value with a box moving over the active bit(s)"): the RFLONG -> LUT modes (and the
    // RFBYTE bit modes) show the hub long / byte split into its groups, the one going out boxed
    {
      const got = [];
      for (const mode of [16, 18, 117, 21]) {   // (100 + n: line n with ALT = 1)
        await ev(t => editor.setText(t), fs.readFileSync(path.join(root, 'bench', 'streamer-modes.spin2'), 'latin1').replace(/\r/g, '').replace(/MODE     = 0 /, 'MODE     = ' + mode % 100 + ' ').replace(/ALT      = 0 /, 'ALT      = ' + (mode >= 100 ? 1 : 0) + ' '));
        await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
        await ev(() => { const b = document.querySelector('#xs-win .xs-vs'); if (b) b.click(); });
        await ev(() => spin2vp2.simulate());
        await page.waitForTimeout(1500);
        await ev(() => spin2vp2.runPause());
        let sc = null;
        for (let i = 0; i < 40; i++) { await page.waitForTimeout(100); sc = await ev(() => { const w = document.getElementById('xs-win'), v = spin2xfr.view(), st = spin2vp2.state; if (!v || !st || st.running || !w) return null;
          const b = [...w.querySelectorAll('.xs-flow .xs-box')].find(b => /^hub RAM/.test(b.querySelector('.xs-bh').textContent)); if (!b) return { name: v.modeName, state: w.querySelector('.ps-state').textContent };
          const cells = [...b.querySelectorAll('.xs-g')], cur = cells.findIndex(c => c.classList.contains('cur'));
          return { name: v.modeName, head: b.querySelector('.xs-bh').firstChild.textContent.trim(), nw: (b.querySelector('.xs-bh .xs-new') || {}).textContent, nwOn: !!b.querySelector('.xs-bh .xs-new.on'), nwAnim: b.querySelector('.xs-bh .xs-new') && getComputedStyle(b.querySelector('.xs-bh .xs-new')).animationName, nwOp: b.querySelector('.xs-bh .xs-new') && getComputedStyle(b.querySelector('.xs-bh .xs-new')).opacity, per: Math.min(1, (v.regs.frq >>> 0) / 2147483648), t: v.t, from: (b.querySelector('.xs-from') || {}).textContent, getAddr: v.getAddr, getT: v.getT, sd: [...w.querySelectorAll('.xs-flow .xs-dt tr')].map(r => r.textContent).filter(s => /SETDACS/.test(s)), cells: cells.map(c => c.textContent), cur, imm2: v.regs.imm2 >>> 0, getq: v.regs.get_q >>> 0, tic: v.regs.tic, state: w.querySelector('.ps-state').textContent }; }); if (sc && sc.state === 'exact') break; }
        got.push({ mode, ...sc });
      }
      const hx = (v, d) => '$' + v.toString(16).toUpperCase().padStart(d, '0');
      const okG = (g, n, G, wide) => g && g.cells && g.cells.length === G && g.head === 'hub RAM ' + (wide === 32 ? 'long' : 'byte')
        // (v105, Chip: "HUB RAM BYTE<newline>$xx from $xxxxx": the value and the hub address it was read at)
        // (v107, Chip: "NEW" after the head, full as the value is taken, gone when its last sample is out)
        // (v108: it flashes on the update that first shows a take, and is not there otherwise)
        && g.nw === 'new' && (g.nwOn ? g.nwAnim !== 'none' : g.nwOp === '0')
        && g.getAddr > 0 && g.getT > 0 && g.from === (wide === 32 ? hx(g.getq, 8) : hx(g.getq & 255, 2)) + ' from ' + hx(g.getAddr, 5)
        // (v105: a channel the mode doesn't drive says which SETDACS byte it keeps)
        && g.sd.every(s => { const m = /^X(\d)SETDACS \[(\d+):(\d+)\]/.exec(s); return m && +m[2] === 8 * m[1] + 7 && +m[3] === 8 * m[1]; })
        && g.cells.map(c => parseInt(c, n >= 8 ? 16 : 2)).reduce((a, c, k) => a + c * 2 ** (k * n), 0) === (wide === 32 ? g.getq : g.getq & 255)
        && (g.cur < 0 ? !!g.tic : parseInt(g.cells[g.cur], n >= 8 ? 16 : 2) === (g.imm2 & ((1 << n) - 1)));
      check('Streamer window: the RFLONG -> LUT Scenes show the whole hub long split into its offsets with the one going out boxed, as the immediate modes do (1-bit: 32 cells, 4-bit: 8, the alternate order too), and the RFBYTE bit modes the byte\'s samples: the cells make up the long / byte read, and the boxed group is the offset / sample out now',
        got[0].name === 'm_rflut_1b' && okG(got[0], 1, 32, 32) && got[1].name === 'm_rflut_4b' && okG(got[1], 4, 8, 32) && got[2].name === 'm_rflut_2b' && okG(got[2], 2, 16, 32) && /^m_rfbyte_2p/.test(got[3].name) && okG(got[3], 2, 4, 8) && got.some(g => g.cur >= 0) && got.some(g => g.sd.length > 0), got);
    }
    // v104 (Chip, 15 Nov: "these modes need to show the wfbyte getting built as the bit(s) are captured"): the capture
    // bit modes show the byte as it fills, the sample just taken boxed, the groups not in yet dim
    {
      const got = [];
      for (const mode of [37, 39, 137]) {
        await ev(t => editor.setText(t), fs.readFileSync(path.join(root, 'bench', 'streamer-modes.spin2'), 'latin1').replace(/\r/g, '').replace(/MODE     = 0 /, 'MODE     = ' + mode % 100 + ' ').replace(/ALT      = 0 /, 'ALT      = ' + (mode >= 100 ? 1 : 0) + ' '));
        await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
        await ev(() => { const b = document.querySelector('#xs-win .xs-vs'); if (b) b.click(); });
        await ev(() => spin2vp2.simulate());
        await page.waitForTimeout(1500);
        await ev(() => spin2vp2.runPause());
        let sc = null;
        for (let i = 0; i < 40; i++) { await page.waitForTimeout(100); sc = await ev(() => { const w = document.getElementById('xs-win'), v = spin2xfr.view(), st = spin2vp2.state; if (!v || !st || st.running || !w) return null;
          const b = [...w.querySelectorAll('.xs-flow .xs-box')].find(b => b.querySelector('.xs-bh').textContent === 'byte being built'); if (!b) return { name: v.modeName, state: w.querySelector('.ps-state').textContent };
          const cells = [...b.querySelectorAll('.xs-g')];
          return { name: v.modeName, cells: cells.map(c => c.textContent), cls: cells.map(c => c.classList.contains('cur') ? 'c' : c.classList.contains('mt') ? '-' : 'f'), fill: +b.querySelector('.xs-gs').dataset.fill, wfb: v.regs.wfb, sub: b.querySelector('.xs-bs').textContent, state: w.querySelector('.ps-state').textContent }; }); if (sc && sc.state === 'exact') break; }
        got.push({ mode, ...sc });
      }
      // (cells are bit 7 first; those in show the byte register's bits)
      const okB = (g, n, alt) => { if (!g || !g.cells) return false; const G = 8 / n; if (g.cells.length !== G || !(g.fill >= 1 && g.fill <= G)) return false;
        const want = []; for (let k = G - 1; k >= 0; k--) { const inn = alt ? k < g.fill : k >= G - g.fill; want.push(inn ? ((g.wfb >>> (k * n)) & ((1 << n) - 1)).toString(2).padStart(n, '0') : '·'.repeat(n)); }
        return same(g.cells, want) && g.cls[alt ? G - 1 : 0] === 'c' && g.cls.filter(c => c !== '-').length === g.fill && new RegExp('^' + g.fill + ' of ' + G + ' samples in').test(g.sub); };
      check('Streamer window: the capture bit modes (WFBYTE from 1 / 2 / 4 pins) show the byte as it is built - the groups taken so far with the byte register\'s bits, the sample just taken boxed at the top (alt: at the bottom), the rest dim, and how many of the samples are in',
        got[0].name === 'm_wfbyte_1p1d' && okB(got[0], 1, false) && got[1].name === 'm_wfbyte_2p1d' && okB(got[1], 2, false) && got[2].name === 'm_wfbyte_1p1d' && okB(got[2], 1, true), got);
    }
    // The DDS scene the same: the LUT long to the DACs and to X, Y at once
    for (const [mode, what] of [[50, 'wf'], [54, 'dds']]) {
      await ev(t => editor.setText(t), fs.readFileSync(path.join(root, 'bench', 'streamer-modes.spin2'), 'latin1').replace(/\r/g, '').replace(/MODE     = 0 /, 'MODE     = ' + mode % 100 + ' ').replace(/ALT      = 0 /, 'ALT      = ' + (mode >= 100 ? 1 : 0) + ' '));
      await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
      await ev(() => { const b = document.querySelector('#xs-win .xs-vs'); if (b) b.click(); });
      await ev(() => spin2vp2.simulate());
      await page.waitForTimeout(1500);
      await ev(() => spin2vp2.runPause());
      let sc = null;
      for (let i = 0; i < 40; i++) { await page.waitForTimeout(100); sc = await ev(() => { const w = document.getElementById('xs-win'), v = spin2xfr.view(), st = spin2vp2.state; if (!v || !st || st.running || !w) return null;
        const boxes = [...w.querySelectorAll('.xs-flow .xs-box')].map(b => ({ head: b.querySelector('.xs-bh').textContent, text: b.querySelector('.xs-bb').textContent, sub: (b.querySelector('.xs-bs') || {}).textContent || '', pins: [...b.querySelectorAll('[data-pin]')].map(a => +a.dataset.pin) }));
        return { name: v.modeName, imm2: v.regs.imm2 >>> 0, scp: v.scpPins, boxes, cap: w.querySelector('.xs-cap').textContent, state: w.querySelector('.ps-state').textContent }; }); if (sc && sc.state === 'exact') break; }
      const bx = h => sc && sc.boxes.find(b => b.head === h), heads = sc ? sc.boxes.map(b => b.head) : [];
      if (what === 'wf') {
        const sb = bx('scope bus'), sm2 = bx('sample'), to = bx('the sample goes to'), h4 = n => '$' + n.toString(16).toUpperCase().padStart(4, '0');
        check('Streamer window: a capture mode\'s Scene (m_wfword_8p1a) - the scope bus\'s four pins with what each byte is and where it goes in the sample, the sample of the last rollover field by field, and one box for where it goes: hub RAM and the DAC channels at once (no chain through hub RAM)',
          sc && sc.name === 'm_wfword_8p1a' && sb && same(sb.pins, [43, 42, 41, 40]) && /scope/.test(sb.text) && /SINC/.test(sb.text) && /\[15:8\]/.test(sb.text) && sc.scp && sc.scp.length === 4 && sc.scp[0].kind === 'scope' && sc.scp[2].kind === 'sinc'
          && bx('pins') && /P32–P39/.test(bx('pins').text) && sm2 && sm2.text.startsWith(h4(sc.imm2 & 0xFFFF)) && /\[15:8\]P41/.test(sm2.text.replace(/\s/g, '')) && /\[7:0\]P32–P39/.test(sm2.text.replace(/\s/g, ''))
          && to && /hub RAM a word each sample/.test(to.text) && /DAC from the sample/.test(to.text) && /both at once/.test(to.sub) && !heads.includes('out to') && !heads.includes('hub RAM') && /P41's scope byte \(bits 15:8\) over pins P32–P39 \(bits 7:0\)/.test(sc.cap),
          sc && { name: sc.name, heads, sb: sb && sb.text, sample: sm2 && sm2.text, to: to && to.text.slice(0, 80), cap: sc.cap.slice(0, 140) });
      } else {
        const to = bx('the LUT long goes to');
        check('Streamer window: the DDS Scene - the LUT long goes to the DAC channels and, its sine and cosine times the input pins, to X and Y, in one box (not a chain through the DACs)',
          sc && sc.name === 'm_dds' && to && /DAC from the LUT long/.test(to.text) && /X, Y/.test(to.text) && /P32/.test(to.text) && !heads.includes('out to') && !heads.some(h => /inputs/.test(h)), sc && { name: sc.name, heads, to: to && to.text.slice(0, 120) });
      }
      await ev(() => spin2vp2.stop());
    }
    await ev(() => { document.querySelector('#xs-win .x').click(); document.getElementById('vp2-clock-n').value = '1'; localStorage.removeItem('spin2.clockN'); spin2vp2.stop(); });
    // the Colour converter window: the bar's button opens it on the cog with its converter on; paused it is exact, Clock
    // steps it; its Scene: the channels in, the matrix, the carrier, the levels out by channel and pin; Details has the
    // registers and is remembered; the Streamer Scene's "colour converter" stage opens it
    await ev(src => { for (const x of document.querySelectorAll('.ps-win .x')) x.click(); editor.setText(src); }, CSC_PROG('10_1_000_0'));
    await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
    await ev(() => spin2vp2.simulate()); await page.waitForTimeout(600);
    await ev(() => document.getElementById('vp2-csc').click()); await page.waitForTimeout(400); await ev(() => spin2vp2.runPause());
    const ccw = () => ev(() => { const w = document.getElementById('cs-win'); if (!w || w.hidden) return null; const m = /clock ([\d,]+)/.exec(w.querySelector('.ps-foot').textContent);
      return { st: w.querySelector('.ps-state').textContent, mode: w.querySelector('.xs-mode').textContent, clk: m ? +m[1].replace(/,/g, '') : 0, cog: +w.querySelector('.xs-cog').value, cap: w.querySelector('.xs-cap').textContent,
        boxes: w.querySelectorAll('.xs-flow .xs-box').length, mx: [...w.querySelectorAll('.cs-mx tr')].map(t => t.textContent).join('|'), dt: [...w.querySelectorAll('.xs-dt tr')].slice(1).map(t => t.textContent).join('|'), flow: w.querySelector('.xs-flow').textContent,
        scv: w.querySelector('.xs-scv').offsetHeight, sceneOn: !w.querySelector('.xs-scene').hidden, queue: w.querySelector('.xs-queue').textContent }; });
    let cc1 = null; for (let i = 0; i < 40; i++) { await page.waitForTimeout(100); cc1 = await ccw(); if (cc1 && cc1.st === 'exact' && cc1.clk) break; }
    await ev(() => { document.getElementById('vp2-clock-n').value = '7'; document.getElementById('vp2-clock').click(); });
    let cc2 = null; for (let i = 0; i < 40; i++) { await page.waitForTimeout(100); cc2 = await ccw(); if (cc2 && cc1 && cc2.clk === cc1.clk + 7) break; }
    const ccd = await ev(async () => { const w = document.getElementById('cs-win'), q = s => w.querySelector(s); q('.xs-vd').click(); await new Promise(r => setTimeout(r, 200));
      const d = { scene: !q('.xs-scene').hidden, detail: !q('.xs-detail').hidden, cv: q('.xs-cv').offsetHeight, regs: w.querySelectorAll('.xs-tab tr').length, why: q('.xs-why').textContent.length, saved: (JSON.parse(localStorage.getItem('spin2.cscwin')).wins[0] || {}).mode };
      q('.xs-vs').click(); await new Promise(r => setTimeout(r, 200)); const back = !q('.xs-scene').hidden && q('.xs-detail').hidden;
      // (the Streamer window's Scene: its colour converter stage, a click opens this window again)
      q('.x').click(); document.getElementById('vp2-streamer').click(); await new Promise(r => setTimeout(r, 300)); document.getElementById('vp2-clock').click();
      let link = null; for (let i = 0; i < 30 && !link; i++) { await new Promise(r => setTimeout(r, 100)); link = document.querySelector('#xs-win [data-csc]'); }
      const lt = link ? link.textContent : ''; if (link) link.click(); await new Promise(r => setTimeout(r, 400));
      return { d, back, lt, reopened: !w.hidden }; });
    check('Colour converter window: the bar\'s button opens it on cog 0 (its converter on), exact when paused, Clock steps it; its Scene shows the channels in, the matrix, the carrier and each channel\'s level and pin (composite + S-video: X3 X2 composite, X1 chroma, X0 luma on P19..P16); Details swaps in every register and is remembered; the Streamer Scene\'s colour converter stage opens it',
      cc1 && cc1.st === 'exact' && cc1.cog === 0 && /Composite \+ S-video/.test(cc1.mode) && cc2 && cc2.clk === cc1.clk + 7 && cc2.st === 'exact' && cc1.sceneOn && /3\.579545 MHz/.test(cc1.cap) && cc1.boxes >= 4 && /Y387515/.test(cc1.mx) && /I46-21-25/.test(cc1.mx) &&
      /^X3composite.*P19\|X2composite.*P18\|X1chroma \(C\).*P17\|X0luma \(Y\).*P16$/.test(cc1.dt) && /the streamer \(m_imm_32p4d\)/.test(cc1.flow) && cc1.scv > 60 && /SETCMOD %0_0_10_1_000_0/.test(cc1.queue) &&
      ccd.d.detail && !ccd.d.scene && ccd.d.cv > 100 && ccd.d.regs > 15 && ccd.d.why > 200 && ccd.d.saved === 'detail' && ccd.back && /colorspace.*composite \+ S-video/i.test(ccd.lt) && ccd.reopened, { cc1, cc2, ccd });
    // v93: one stacking order for the floating windows - whichever was clicked last is on top, whatever its kind
    const zo = await ev(async () => {
      document.getElementById('vp2-pinstate').click(); await new Promise(r => setTimeout(r, 300));
      const ws = ['ps-win', 'xs-win', 'cs-win'].map(id => document.getElementById(id)), z = () => ws.map(w => +w.style.zIndex), top = () => { const a = z(); return a.indexOf(Math.max(...a)); };
      const out = { open: ws.every(w => w && !w.hidden), first: top(), order: [] };
      for (const k of [1, 0, 2, 0, 1]) { ws[k].dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); out.order.push(top()); }
      let last = 0; for (let i = 0; i < 1000; i++) last = window.spin2front(ws[i % 3]);      // (renumbered past 900: still in order, under the menus)
      out.z = z(); out.last = last; document.querySelector('#ps-win .x').click(); return out; });
    check('floating windows share one stacking order: a Smart pin, Streamer or Colour converter window clicked last is on top of the others, and stays under 1000 after many clicks',
      zo.open && zo.first === 0 && zo.order.join('') === '10201' && zo.z[0] > zo.z[2] && zo.z[2] > zo.z[1] && Math.max(...zo.z) < 1000 && zo.last > 1000, zo);
    await ev(() => { for (const x of document.querySelectorAll('.ps-win .x')) x.click(); document.getElementById('vp2-clock-n').value = '1'; localStorage.removeItem('spin2.clockN'); localStorage.removeItem('spin2.cscwin'); spin2vp2.stop(); });
  }

  // ── opening a file that's already open, changed on disk ──
  if (sec('reopen'))
  {
    const ro = await ev(async () => {
      const enc = s => new TextEncoder().encode(s), ask = () => document.querySelector('.ui-ask'), r = {};
      const click = re => [...ask().querySelectorAll('button')].find(b => re.test(b.textContent)).click();
      await spin2commands.openFiles([{ name: 'reopen-test.spin2', bytes: enc('CON MODE = 1\n') }]);
      await spin2commands.openFiles([{ name: 'reopen-test.spin2', bytes: enc('CON MODE = 2\n') }]);
      r.clean = editor.buf.text.slice(0, 12); r.cleanAsked = !!ask();
      editor.buf.replace({ line: 0, ch: 11 }, { line: 0, ch: 12 }, '9', null);
      let p = spin2commands.openFiles([{ name: 'reopen-test.spin2', bytes: enc('CON MODE = 3\n') }]); await new Promise(z => setTimeout(z, 150));
      r.asked = !!ask(); click(/Load from disk/); await p;
      r.disk = editor.buf.text.slice(0, 12); r.diskDirty = editor.buf.dirty; editor.buf.undo(); r.undo = editor.buf.text.slice(0, 12);
      p = spin2commands.openFiles([{ name: 'reopen-test.spin2', bytes: enc('CON MODE = 4\n') }]); await new Promise(z => setTimeout(z, 150));
      click(/Keep/); await p; r.keep = editor.buf.text.slice(0, 12);
      editor.buf.markSaved(); await spin2project.close(spin2project.byName('reopen-test.spin2'));
      return r; });
    check('opening a file already open: a clean tab takes the file as it is now; one with unsaved edits asks - Load from disk (one undo step back to the edits) or Keep my edits',
      ro.clean === 'CON MODE = 2' && !ro.cleanAsked && ro.asked && ro.disk === 'CON MODE = 3' && !ro.diskDirty && ro.undo === 'CON MODE = 9' && ro.keep === 'CON MODE = 9', ro);
  }

  // ── protocol decoders ──
  if (sec('decoders'))
  {
    // async serial from a smart pin, decoded from the trace
    await ev(() => { spin2vp2.clearDecoders(); spin2vp2.addDecoder({ kind: 'uart', pin: 10, baud: 1000000 });
      editor.setText("CON _clkfreq = 200_000_000\nPUB go()\n  pinstart(10, P_ASYNC_TX | P_OE, (clkfreq / 1_000_000) << 16 | 7, 0)\n  repeat\n    wypin(10, \"H\")\n    waitus(20)\n    wypin(10, \"i\")\n    waitus(100)\n"); });
    await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
    await ev(() => spin2vp2.simulate());
    let labels = [];
    for (let i = 0; i < 30 && labels.length < 4; i++) { await page.waitForTimeout(150); labels = await ev(() => spin2vp2.decode().map(x => x.label)); }
    labels = labels.filter(l => l !== '\u2026');      // (v264: a long list ends with the mark that there is more - on a quick machine the first look already has it, and the check was red by chance)
    check('decoders: async serial sent by a smart pin is decoded from the trace', labels.length >= 4 && labels.every((l, i) => l === (labels[0] === "'H'" ? (i % 2 ? "'i'" : "'H'") : (i % 2 ? "'H'" : "'i'"))), labels);
    await ev(() => { spin2vp2.stop(); spin2vp2.clearDecoders(); });
    // SPI and I2C on made-up pin changes
    const r = await ev(() => {
      const ev = []; let t = 0; const port = (bits) => { let o = 0, d = 0; for (const [p, v, dr] of bits) { if (v) o |= 1 << p; if (dr) d |= 1 << p; } return { o, d }; };
      const st = { 0: [0, 1], 1: [0, 1], 2: [1, 1], 3: [1, 0], 4: [1, 0] };   // pin: [level, driven]
      const push = () => { let o0 = 0, d0 = 0; for (const p in st) { if (st[p][0]) o0 |= 1 << p; if (st[p][1]) d0 |= 1 << p; } ev.push({ s: t, o0, o1: 0, d0, d1: 0 }); t += 1e-6; };
      push(); st[2][0] = 0; push();                                       // SPI: CS (P2) low, SCK P0, MOSI P1, mode 0, $A5
      for (let k = 7; k >= 0; k--) { st[1][0] = (0xA5 >> k) & 1; push(); st[0][0] = 1; push(); st[0][0] = 0; push(); }
      st[2][0] = 1; push();
      const spi = P2Decoders.spi(ev, { sck: 0, mosi: 1, miso: -1, cs: 2, mode: 0 }).map(x => x.label);
      // I2C on P3 (SCL) / P4 (SDA), open drain: driven = low, floating = high. START, $A0 (address $50 write), ACK, STOP
      const ev2 = []; t = 0; const pin = { 3: 1, 4: 1 };
      const p2 = () => { let o0 = 0, d0 = 0; for (const p in pin) if (!pin[p]) d0 |= 1 << p; ev2.push({ s: t, o0, o1: 0, d0, d1: 0 }); t += 1e-6; };
      p2(); pin[4] = 0; p2(); pin[3] = 0; p2();
      for (let k = 7; k >= 0; k--) { pin[4] = (0xA0 >> k) & 1; p2(); pin[3] = 1; p2(); pin[3] = 0; p2(); }
      pin[4] = 0; p2(); pin[3] = 1; p2(); pin[3] = 0; p2();                // ACK
      pin[4] = 0; p2(); pin[3] = 1; p2(); pin[4] = 1; p2();                // STOP
      const i2c = P2Decoders.i2c(ev2, { scl: 3, sda: 4 }).map(x => x.label);
      return { spi, i2c };
    });
    check('decoders: SPI (mode 0, CS framed) and I2C (start, address + R/W, ACK, stop) decode', r.spi.join() === '$A5' && r.i2c.join() === 'S,$50 W,P', r);
    // (v97, item 0) the decoders on a trace that isn't whole: an SPI bus with no CS (SCK P0, MOSI P1), bytes $00 $01 ...
    // 1. the page drops the trace's oldest part mid-byte: the bytes must stay the bytes (syncAfter); 2. a stretch
    // left out as busy on the bus's pins: no byte across it, a mark instead, and the bytes after it are whole
    // bytes again when the stretch ends on a byte boundary; a busy stretch on other pins changes nothing
    const g = await ev(() => {
      const evs = []; let t = 0, sck = 0, mosi = 0; const push = () => { evs.push({ s: t, o0: sck | mosi << 1, o1: 0, d0: 3, d1: 0 }); t += 1e-6; };
      push(); for (let n = 0; n < 40; n++) for (let k = 7; k >= 0; k--) { mosi = (n >> k) & 1; push(); sck = 1; push(); sck = 0; push(); }
      const d = { kind: 'spi', sck: 0, mosi: 1, miso: -1, cs: -1, mode: 0 }, val = a => a.filter(x => !x.gap).map(x => x.value).join();
      const whole = val(P2Decoders.run(evs, [d]));
      // cut in the middle of byte 10 (3 of its bits gone)
      const cut = 1 + 10 * 24 + 3 * 3, sync = P2Decoders.syncAfter(evs, [d], Infinity, {}, evs[cut].s), rest = evs.slice(cut);
      const cutNew = val(P2Decoders.run(rest, [d], Infinity, { sync })), cutOld = val(P2Decoders.run(rest, [d]));
      // bytes 20..23 left out as busy (SCK and MOSI moved there); and the same stretch with other pins' masks
      const a = evs[1 + 20 * 24].s, b = evs[1 + 24 * 24].s, part = evs.filter(e => e.s < a || e.s >= b);
      const gap = P2Decoders.run(part, [d], Infinity, { busy: [{ from: a, to: b, m0: 3, m1: 0 }] }), other = val(P2Decoders.run(evs, [d], Infinity, { busy: [{ from: a, to: b, m0: 0xF0, m1: 0 }] }));
      // and mid-byte: bytes 20, 21 and half of 22 left out: what follows is not on a byte boundary, so nothing may claim to be byte 22
      const b2 = evs[1 + 22 * 24 + 12].s, part2 = evs.filter(e => e.s < a || e.s >= b2), gap2 = P2Decoders.run(part2, [d], Infinity, { busy: [{ from: a, to: b2, m0: 3, m1: 0 }] });
      return { whole, cutNew, cutOld, gap: val(gap), marks: gap.filter(x => x.gap).length, other, across: gap2.filter(x => !x.gap && x.t0 < b2 && x.t1 > a).length, nogap: val(P2Decoders.run(part, [d])) };
    });
    const seq = (a, b) => Array.from({ length: b - a }, (_, i) => a + i).join();
    check('decoders: bytes stay the same bytes when the trace loses its oldest part mid-byte, and none is made across a stretch the trace left out',
      g.whole === seq(0, 40) && g.cutNew === seq(11, 40) && g.cutOld !== g.cutNew && g.gap === seq(0, 20) + ',' + seq(24, 40) && g.marks === 1 && g.other === g.whole && g.across === 0, g);
  }

  // ── listening to a DAC pin ──
  if (sec('listen'))
  {
    await ev(() => { editor.setText("CON _clkfreq = 200_000_000\nPUB go() | i\n  wrpin(8, P_DAC_990R_3V)\n  pinl(8)\n  repeat\n    repeat i from 0 to 47\n      wrpin(8, P_DAC_990R_3V | (128 + qsin(100, i, 48)) << 8)\n      waitct(getct() + clkfreq / 48_000 - 400)\n"); document.getElementById('vp2-speed').value = '100'; });
    await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
    await ev(() => spin2vp2.simulate()); await ev(() => document.getElementById('vp2-speed').dispatchEvent(new Event('change')));
    let r = null;
    for (let i = 0; i < 40; i++) { await page.waitForTimeout(250); r = await ev(async () => { const rd = await spin2vp2.renderDac(8, 0.05); if (!rd || rd.seconds < 0.049) return null; let zc = 0; for (let i = 1; i < rd.buf.length; i++) if (rd.buf[i - 1] < 0 && rd.buf[i] >= 0) zc++; return { zc, n: rd.buf.length }; }); if (r) break; }
    check('listen: a DAC pin\'s recorded output renders as audio (a 1 kHz tone: about 50 cycles in 50 ms)', r && r.zc > 40 && r.zc < 55 && r.n > 2340 && r.n <= 2400, r);
    await ev(() => { spin2vp2.stop(); document.getElementById('vp2-speed').value = '1'; document.getElementById('vp2-speed').dispatchEvent(new Event('change')); });
  }

  // ── a fast DAC keeps its history (not only the newest few thousand changes) ──
  if (secOn('listen')) {
    await ev(() => { editor.setText("CON _clkfreq = 200_000_000\nPUB go()\n  coginit(1, @dds, 0)\n  repeat\nDAT org\ndds     wrpin   ##P_DAC_990R_3V, #8\n        dirh    #8\nloop    add     n, #1\n        setbyte v, n, #1\n        wrpin   v, #8\n        jmp     #loop\nv       long    P_DAC_990R_3V\nn       long    0\n"); });
    await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
    await ev(() => spin2vp2.simulate());
    let span = 0;
    for (let i = 0; i < 30 && span < 2e-4; i++) { await page.waitForTimeout(150); span = await ev(() => { const d = spin2vp2.dacEvents.filter(e => e[1] === 8); return d.length > 1 ? d[d.length - 1][0] - d[0][0] : 0; }); }
    check('trace: a DAC pin changing every few clocks keeps a long history (thinned to an outline, not cut to the last few microseconds)', span >= 2e-4, span);
    await ev(() => spin2vp2.stop());
  }

  // ── VGA monitor ──
  if (sec('monitor'))
  {
    await ev(() => { editor.setText("CON _clkfreq = 200_000_000\nPUB go()\n  coginit(1, @vga, 0)\n  repeat\nDAT org\nvga     mov     dira, #%11111\n        mov     outa, #%11000\nframe   mov     n, #40\nline    andn    outa, #%10000\n        waitx   #40\n        or      outa, #%10000\n        waitx   #60\n        or      outa, #%00001\n        waitx   #200\n        xor     outa, #%00011\n        waitx   #200\n        xor     outa, #%00110\n        waitx   #200\n        andn    outa, #%00111\n        waitx   #100\n        djnz    n, #line\n        andn    outa, #%01000\n        waitx   ##1700\n        or      outa, #%01000\n        jmp     #frame\nn       long    0\n");
      spin2vp2.setMonitor({ r: 0, g: 1, b: 2, h: 4, v: 3, digital: true }); });
    await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
    await ev(() => spin2vp2.simulate());
    let px = null;
    for (let i = 0; i < 60; i++) { await page.waitForTimeout(150); px = await ev(() => { const c = spin2vp2.monitorCanvas; if (!c || c.width !== 800 || c.height < 30) return null; const d = c.getContext('2d').getImageData(0, Math.floor(c.height / 2), c.width, 1).data; const runs = []; let last = ''; for (let x = 0; x < c.width; x++) { const k = [d[x * 4], d[x * 4 + 1], d[x * 4 + 2]].map(v => v > 128 ? 1 : 0).join(''); if (k !== last) { runs.push(k); last = k; } } return { h: c.height, runs }; }); if (px) break; }
    check('monitor: a VGA-style signal on the pins (H/V sync, R/G/B) shows as a frame: red, green and blue bars on 40 lines',
      px && px.h === 40 && px.runs.join(' ') === '000 100 010 001 000', px);
    await ev(() => { spin2vp2.setMonitor(null); spin2vp2.stop(); });
  }

  // ── HDMI: a streamer in HDMI mode shows its picture ──
  if (sec('hdmi'))
  {
    const src = [
      "CON _clkfreq = 250_000_000", "DAT org",
      "        setcmod #$100", "        setxfrq ##$0CCCCCCC+1",
      "        wrpin   ##%10110_1111_0111_10_00000_0, #7<<6", "        drvl    #7<<6",   // (BIT_DAC 124R $F7 by OUT, as P2 HDMI drivers do)
      "frame   mov     n, #16",
      "line    xcont   mh, s001", "        xcont   mb, s000", "        xcont   mp, red", "        xcont   mp, blue", "        djnz    n, #line",
      "        xcont   mh, s223", "        xcont   mv, s222", "        xcont   mh, s223", "        xcont   mv, s222",
      "        mov     n, #3",
      "blank   xcont   mh, s001", "        xcont   mv, s000", "        djnz    n, #blank",
      "        jmp     #frame",
      "s000    long    %1101010100_1101010100_1101010100_10", "s001    long    %1101010100_1101010100_0010101011_10",
      "s222    long    %0101010100_0101010100_0101010100_10", "s223    long    %0101010100_0101010100_1010101011_10",
      "red     long    $FF00_0000", "blue    long    $0000_FF00",
      "mh      long    $7081_0000 + 16", "mb      long    $7081_0000 + 8", "mp      long    $7081_0000 + 32", "mv      long    $7081_0000 + 72",
      "n       res     1", ""].join('\n');
    await ev(t => { spin2project.activate(spin2project.top); editor.setText(t); }, src);
    await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
    await ev(() => spin2vp2.simulate());
    let px = null;
    for (let i = 0; i < 60 && !px; i++) { await page.waitForTimeout(150); px = await ev(() => { const w = document.querySelector('.vp2-monwin[data-kind="hdmi"]'); if (!w) return null; const c = w.querySelector('canvas'); const g = c.getContext('2d'); const a = g.getImageData(2, 8, 1, 1).data, b = g.getImageData(c.width - 3, 8, 1, 1).data; return { w: c.width, h: c.height, left: [...a.slice(0, 3)], right: [...b.slice(0, 3)] }; }); }
    check('hdmi: a cog streaming in HDMI mode opens the HDMI monitor with its picture (sync from the TMDS control symbols)', px && px.w === 64 && px.h === 16 && same(px.left, [255, 0, 0]) && same(px.right, [0, 0, 255]), px);
    // the HDMI pins' TMDS bits for a short window: the clock pair at 1/10 the clock, each pair complementary, and the
    // red pair's symbols decode back to the red pixels ($FF)
    const hb = await ev(async () => { await spin2vp2.runPause(); const now = spin2vp2.state.seconds; return spin2vp2.hdmiBits(now - 30e-6, now); });
    const per = 1 / 250e6, pins = hb && hb.pins || {}, tg = a => (a || []).slice(1);
    const clkT = tg(pins[1]), clkGaps = clkT.slice(1).map((t, i) => Math.round((t - clkT[i]) / per));
    const comp = [0, 2, 4, 6].every(b => same(tg(pins[b]).map(t => Math.round(t / per)), tg(pins[b + 1]).map(t => Math.round(t / per))));
    const levelAt = (a, t) => { let v = a[0]; for (let k = 1; k < a.length && a[k] <= t + per / 2; k++) v ^= 1; return v; };
    const decoded = new Set();
    const tEnd = clkT[clkT.length - 1] || 0;
    for (const t of clkT) if (levelAt(pins[1], t) === 1 && t + 10 * per < tEnd) {               // bit 0 of a symbol starts where the clock rises
      const bits = []; for (let k = 0; k < 10; k++) bits.push(levelAt(pins[7], t + k * per));
      let d = 0; for (let k = 0; k < 8; k++) d |= (bits[9] ? 1 - bits[k] : bits[k]) << k;
      let v = d & 1; for (let k = 1; k < 8; k++) v |= (bits[8] ? ((d >> k) ^ (d >> (k - 1))) & 1 : 1 - (((d >> k) ^ (d >> (k - 1))) & 1)) << k;
      const sym = bits.reduce((a, b, k) => a | (b << k), 0);
      if (![0x354, 0x0AB, 0x154, 0x2AB].includes(sym)) decoded.add(v);
    }
    check('hdmi: zoomed in, the HDMI pins show the TMDS bits: clock pair at 1/10 the clock, pairs complementary, red pixels decode to $FF',
      clkGaps.length > 20 && clkGaps.every(g => g === 5) && comp && decoded.has(255) && [...decoded].every(v => v === 255 || v === 0), [clkGaps.slice(0, 6), comp, [...decoded]]);
    await ev(() => { spin2vp2.stop(); const w = document.querySelector('.vp2-monwin'); if (w) w.querySelector('.x').click(); });
  }

  // ── VGA through the colour-space converter: found by itself (Chip's 80 x 40 text driver) ──
  if (sec('vga'))
  {
    const fl = ['vga_text_demo.spin2', 'VGA_640x480_text_80x40.spin2'].map(n => ({ name: n, bytes: [...fs.readFileSync(path.join(__dirname, 'vga', n))] }));
    await ev(f => { localStorage.removeItem('spin2.monitorZoomChoice'); return spin2commands.openFiles(f.map(x => ({ name: x.name, bytes: new Uint8Array(x.bytes) }))); }, fl);
    await ev(() => { spin2project.activate(spin2project.top); return spin2vp2.simulate(); });
    let v = null;
    for (let i = 0; i < 120 && !(v && v.h === 525 && v.frames >= 2); i++) { await page.waitForTimeout(500); v = await ev(() => { const w = document.querySelector('.vp2-monwin[data-kind="auto"]'); if (!w) return null; const c = w.querySelector('canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const cols = new Set(); for (let i = 0; i < d.length; i += 4 * 97) cols.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]); return { h: c.height, frames: +((w.querySelector('.mon-info').textContent.match(/frame (\d+)/) || [])[1] || 0), cols: cols.size, cyan: [...cols].some(k => { const [r, g, b] = k.split(',').map(Number); return r < 40 && g > 120 && b > 120; }) }; }); }
    check('vga: a cog\'s colour-space converter in VGA mode (SETCMOD %01) drives H sync and R G B on its DAC pins; the VGA monitor finds them and shows the text', v && v.h === 525 && v.cyan && v.cols >= 3, v);
    const start = await ev(() => { const b = document.querySelector('.vp2-monwin .mon-zoom button[data-k].on'), c = document.querySelector('.vp2-monwin canvas'); return b ? b.dataset.k : 'fit ' + c.width + 'x' + c.height; });
    check('monitor: a picture that leaves most of the screen free starts at 1×', start === '1', start);
    // 1x-4x: exact screen pixels per picture pixel; a hand resize goes back to fitting the window
    const z = await ev(async () => {
      const w = document.querySelector('.vp2-monwin'), c = w.querySelector('canvas'), dpr = devicePixelRatio || 1;
      w.querySelector('.mon-zoom button[data-k="2"]').click();
      const exact = [parseFloat(c.style.width), c.width * 2 / dpr, w.querySelector('.mon-zoom button[data-k].on') && w.querySelector('.mon-zoom button[data-k].on').dataset.k];
      const r = w.getBoundingClientRect(); w.dispatchEvent(new PointerEvent('pointerdown', { clientX: r.right - 5, clientY: r.bottom - 5, bubbles: true }));
      w.style.width = '420px'; await new Promise(r => setTimeout(r, 200)); window.dispatchEvent(new PointerEvent('pointerup'));
      return { exact, after: [c.style.width, !!w.querySelector('.mon-zoom button[data-k].on')] };
    });
    check('monitor: 2× shows each picture pixel as exactly 2×2 screen pixels; resizing the window by hand goes back to fitting', Math.abs(z.exact[0] - z.exact[1]) < 0.5 && z.exact[2] === '2' && z.after[0] === '' && !z.after[1], z);
    // Crop: just the 640 x 480 picture, without the porches and syncs; off again gives the whole 800 x 525 frame
    const cr = await ev(async () => {
      const w = document.querySelector('.vp2-monwin'), c = w.querySelector('canvas'), b = w.querySelector('.mon-crop');
      b.click(); const on = [c.width, c.height, b.classList.contains('on'), localStorage.getItem('spin2.monitorCrop')];
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, lit = (x, y) => { const o = (y * c.width + x) * 4; return d[o] + d[o + 1] + d[o + 2] > 30; };
      const edges = [lit(1, 240), lit(638, 240), lit(320, 1), lit(320, 478)];
      b.click(); return { on, edges, off: [c.width, c.height] };
    });
    check('monitor: Crop shows only the 640 × 480 picture (its edges lit, no black porches), and turning it off gives the whole 800 × 525 frame again',
      same(cr.on, [640, 480, true, '1']) && cr.edges.every(Boolean) && same(cr.off, [800, 525]), cr);
    // a left drag anywhere on the window (here on the picture) moves it
    const box0 = await ev(() => { const r = document.querySelector('.vp2-monwin canvas').getBoundingClientRect(), w = document.querySelector('.vp2-monwin').getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, x: w.left, y: w.top }; });
    await page.mouse.move(box0.cx, box0.cy); await page.mouse.down(); await page.mouse.move(box0.cx - 50, box0.cy + 30, { steps: 4 }); await page.mouse.up();
    const box1 = await ev(() => { const w = document.querySelector('.vp2-monwin').getBoundingClientRect(); return { x: w.left, y: w.top }; });
    check('monitor: dragging on the picture moves the window', Math.abs(box1.x - (box0.x - 50)) < 2 && Math.abs(box1.y - (box0.y + 30)) < 2, { box0, box1 });
    await ev(() => { spin2vp2.stop(); const w = document.querySelector('.vp2-monwin'); if (w) w.querySelector('.x').click(); const p = spin2project; for (const n of ['vga_text_demo.spin2', 'VGA_640x480_text_80x40.spin2']) { const d = p.byName(n); if (d) { d.buf.markSaved(); p.close(d); } } });
  }
  // ── HDTV component video (Y Pb Pr with tri-level sync on Y): found by itself (Chip's 240 x 90 text driver) ──
  if (sec('hdtv'))
  {
    const fl = [['vga_text_demo.spin2', 'hdtv_text_demo.spin2'], ['HDTV_1920x1080_text_240x90.spin2', 'HDTV_1920x1080_text_240x90.spin2']].map(([n, f]) => ({ name: n, bytes: [...fs.readFileSync(path.join(__dirname, 'vga', f))] }));
    await ev(f => spin2commands.openFiles(f.map(x => ({ name: x.name, bytes: new Uint8Array(x.bytes) }))), fl);
    await ev(() => { spin2project.activate(spin2project.top); return spin2vp2.simulate(); });
    let v = null;
    for (let i = 0; i < 160 && !(v && v.frames >= 2); i++) { await page.waitForTimeout(500); v = await ev(() => { const w = document.querySelector('.vp2-monwin[data-kind="auto"]'); if (!w) return null; const c = w.querySelector('canvas'), g = c.getContext('2d'); const px = (x, y) => [...g.getImageData(x, y, 1, 1).data.slice(0, 3)]; return { title: w.querySelector('.mon-title').textContent, w: c.width, h: c.height, frames: +((w.querySelector('.mon-info').textContent.match(/frame (\d+)/) || [])[1] || 0), bg: px(1800, 900) }; }); }
    check('hdtv: component video (Y Pb Pr, tri-level sync on Y) is found and decoded: 2200 pixels a line, the dark cyan background comes out dark cyan',
      v && /Component/.test(v.title) && v.w === 2200 && v.h > 1100 && v.bg[0] < 20 && v.bg[1] > 40 && v.bg[1] < 110 && Math.abs(v.bg[1] - v.bg[2]) < 20, v);
    await ev(() => { spin2vp2.stop(); const w = document.querySelector('.vp2-monwin'); if (w) w.querySelector('.x').click(); const p = spin2project; for (const n of ['vga_text_demo.spin2', 'HDTV_1920x1080_text_240x90.spin2']) { const d = p.byName(n); if (d) { d.buf.markSaved(); p.close(d); } } });
  }

  // ── several monitors at once: two cogs streaming HDMI, each in its own window ──
  if (sec('monitors'))
  {
    const src = [
      "CON _clkfreq = 250_000_000", "PUB go()", "  coginit(1, @hd, 0)", "  coginit(2, @hd, 0)", "  repeat", "DAT org",
      "hd      setcmod #$100", "        setxfrq ##$0CCCCCCC+1",
      "frame   mov     n, #16",
      "line    xcont   mh, s001", "        xcont   mb, s000", "        xcont   mp, red", "        xcont   mp, blue", "        djnz    n, #line",
      "        xcont   mh, s223", "        xcont   mv, s222", "        xcont   mh, s223", "        xcont   mv, s222",
      "        mov     n, #3",
      "blank   xcont   mh, s001", "        xcont   mv, s000", "        djnz    n, #blank",
      "        jmp     #frame",
      "s000    long    %1101010100_1101010100_1101010100_10", "s001    long    %1101010100_1101010100_0010101011_10",
      "s222    long    %0101010100_0101010100_0101010100_10", "s223    long    %0101010100_0101010100_1010101011_10",
      "red     long    $FF00_0000", "blue    long    $0000_FF00",
      "mh      long    $7081_0000 + 16", "mb      long    $7081_0000 + 8", "mp      long    $7081_0000 + 32", "mv      long    $7081_0000 + 72",
      "n       res     1", ""].join('\n');
    await ev(t => { spin2project.activate(spin2project.top); editor.setText(t); spin2vp2.setMonitor(null); }, src);
    await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
    await ev(() => spin2vp2.simulate());
    let ws = [];
    for (let i = 0; i < 60 && ws.length < 2; i++) { await page.waitForTimeout(200); ws = await ev(() => [...document.querySelectorAll('.vp2-monwin[data-kind="hdmi"]')].map(w => w.querySelector('.mon-title').textContent)); }
    const listed = await ev(() => spin2vp2.monitors.map(m => m.title));
    check('monitors: two cogs streaming HDMI open two monitor windows, and Monitor… lists both', ws.length === 2 && ws.some(t => /cog 1/.test(t)) && ws.some(t => /cog 2/.test(t)) && listed.filter(t => /HDMI/.test(t)).length === 2, [ws, listed]);
    // (this program never sets up P0-P7: each window says No signal and why, and the status bar warns)
    const ns = await ev(() => ({ win: [...document.querySelectorAll('.vp2-monwin[data-kind="hdmi"] .mon-nosig')].map(e => e.hidden ? '' : e.textContent), status: document.getElementById('build-status') ? document.getElementById('build-status').textContent : '' }));
    check('hdmi: streaming to pins that are not set up shows No signal with the reason (DIR low)', ns.win.length === 2 && ns.win.every(t => /No signal/.test(t) && /P0, P1, P2, P3, P4, P5, P6, P7: not driven \(DIR low\)/.test(t)), ns);
    await ev(() => { spin2vp2.stop(); for (const w of document.querySelectorAll('.vp2-monwin')) w.querySelector('.x').click(); });
  }

  // ── HDMI sound (v122): bench/hdmi-audio.spin2's data islands, decoded by the monitor, shown under the picture, played ──
  if (sec('hdmi audio'))
  {
    const src = fs.readFileSync(path.join(root, 'bench', 'hdmi-audio.spin2'), 'latin1');
    await ev(t => { spin2project.activate(spin2project.top); editor.setText(t); }, src);
    await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
    await ev(() => spin2vp2.simulate());
    let au = null;
    for (let i = 0; i < 300 && !(au && au.n >= 2400); i++) { await page.waitForTimeout(200); au = await ev(() => spin2vp2.hdmiAudioInfo('hdmi1')); }
    const got = await ev(() => {
      const a = spin2vp2.hdmiAudio('hdmi1', 0.05), w = document.querySelector('.vp2-monwin[data-kind="hdmi"]'), c = w && w.querySelector('canvas'); if (!a || !w) return null;
      let pk = 0, zc = 0; for (let i = 1; i < a.R.length; i++) { pk = Math.max(pk, Math.abs(a.R[i])); if (a.R[i - 1] < 0 && a.R[i] >= 0) zc++; }
      return { n: a.L.length, rate: a.rate, pk, zc, w: c.width, h: c.height, row: !w.querySelector('.mon-audio').hidden, play: !w.querySelector('.mon-au-play').hidden, tip: w.querySelector('.mon-audio').title };
    });
    check('hdmi audio: bench/hdmi-audio.spin2 opens the HDMI monitor with its 640 x 480 picture and, under it, the sound decoded from the data islands: 48 kHz, 16-bit stereo PCM, N 6144 and CTS 25000, nothing bad; the right channel is the program\'s C4 (261.6 Hz, amplitude 8000 of 32768)',
      au && /♪ 48 kHz · 16-bit stereo PCM · N 6144, CTS 25000 · \d+\.\d\d s decoded/.test(au.text) && !/⚠/.test(au.text) && got && got.n === 2400 && got.rate === 48000 && Math.abs(got.pk * 32768 - 8000) < 40 && got.zc >= 12 && got.zc <= 14
      && got.w === 640 && got.h === 480 && got.row && got.play && /AVI InfoFrame: video code 1/.test(got.tip) && /Audio InfoFrame: 2 channels/.test(got.tip), { au: au && { text: au.text, n: au.n }, got });
    await ev(() => spin2vp2.runPause());
    await page.click('.vp2-monwin[data-kind="hdmi"] .mon-au-play');
    await page.waitForTimeout(400);
    const played = await ev(() => document.querySelector('.vp2-monwin[data-kind="hdmi"] .mon-au-text').textContent);
    await page.click('.vp2-monwin[data-kind="hdmi"] .mon-au-stop');
    await ev(() => document.getElementById('vp2-listen').click());      // (the monitor's window lies over the bar here)
    await page.waitForFunction(() => document.querySelector('.vp2-decode .play') || document.querySelector('.vp2-decode .dim:not(:only-child)') && !/Looking/.test(document.querySelector('.vp2-decode').textContent), null, { timeout: 5000 }).catch(() => {});   // (v242: the list of sources is asked of the simulator - it comes a moment later)
    const lis = await ev(() => { const s = document.querySelector('#lis-pin'); return s ? [...s.options].map(o => o.value + '=' + o.textContent) : null; });
    await ev(() => document.querySelector('.vp2-decode .play').click());
    await page.waitForTimeout(300);
    const lisNote = await ev(() => { const n = document.querySelector('.lis-note'); return n ? n.textContent : null; });
    await ev(() => document.getElementById('vp2-listen').click());
    check('hdmi audio: Play under the picture plays the newest 2 s (or says why the browser would not); Listen offers the HDMI monitor\'s sound as a source and plays it, and does not list the HDMI pins P8..P15 as DAC pins (v124)',
      /playing \d\.\d\d s|would not play sound/.test(played) && lis && lis.some(o => /^h:hdmi1=HDMI monitor \(cog 1, P8-P15\)/.test(o)) && !lis.some(o => /=P(8|9|1[0-5])( |$)/.test(o)) && /Playing \d\.\d+ s of the HDMI sound \(48000 Hz, stereo\)|would not play sound/.test(lisNote || ''), { played, lis, lisNote });
    await ev(() => { spin2vp2.stop(); for (const w of document.querySelectorAll('.vp2-monwin')) w.querySelector('.x').click(); });
  }

  // ── NTSC and PAL composite video: decoded like a TV (Chip's NTSC_PAL driver, progressive, colour quadrants) ──
  if (sec('ntsc / pal'))
  for (const pal of [0, 1]) {
    const demo = "CON _clkfreq = 300_000_000\nOBJ video : \"NTSC_PAL\"\nPUB go() : i\n  repeat i from $00 to $FF\n    long[@image+$36][i] <<= 8\n  video.start(" + pal + ", 0, 360, 256, 0, 192, 0, @image+$36, @image+$436, 32+7*3 addpins 1)\n  repeat\nDAT orgh\nimage file \"bars256x192.bmp\"\n";
    const fl = [['ntsc_demo.spin2', Buffer.from(demo, 'latin1')], ['NTSC_PAL.spin2', fs.readFileSync(path.join(__dirname, 'ntsc', 'NTSC_PAL.spin2'))], ['bars256x192.bmp', fs.readFileSync(path.join(__dirname, 'ntsc', 'bars256x192.bmp'))]].map(([n, b]) => ({ name: n, bytes: [...b] }));
    await ev(f => { spin2vp2.setMonitor(null); return spin2commands.openFiles(f.map(x => ({ name: x.name, bytes: new Uint8Array(x.bytes) }))); }, fl);
    await ev(() => { spin2project.activate(spin2project.top); return spin2vp2.simulate(); });
    let v = null;
    for (let i = 0; i < 200 && !(v && v.frames >= 2); i++) { await page.waitForTimeout(500); v = await ev(() => { const w = document.querySelector('.vp2-monwin[data-kind="auto"]'); if (!w) return null; const c = w.querySelector('canvas'), g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data;
      // the picture's box: rows and columns brighter than the blanking; then the four quadrants' middles (the BMP's rows run bottom up)
      let x0 = c.width, x1 = 0, y0 = c.height, y1 = 0; for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) { const o = (y * c.width + x) * 4; if (d[o] + d[o + 1] + d[o + 2] > 150) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
      const at = (fx, fy) => { const x = Math.round(x0 + fx * (x1 - x0)), y = Math.round(y0 + fy * (y1 - y0)), o = (y * c.width + x) * 4; return [d[o], d[o + 1], d[o + 2]]; };
      return { title: w.querySelector('.mon-title').textContent, frames: +((w.querySelector('.mon-info').textContent.match(/frame (\d+)/) || [])[1] || 0), red: at(0.25, 0.75), blue: at(0.75, 0.75), green: at(0.25, 0.25), white: at(0.75, 0.25) }; }); }
    const big = (c, i) => c[i] > 120 && c[i] > c[(i + 1) % 3] + 60 && c[i] > c[(i + 2) % 3] + 60;
    check(`ntsc / pal: ${pal ? 'PAL' : 'NTSC'} composite (colour-space converter %11, chroma on the subcarrier) decodes against the colour burst into the right colours`,
      v && new RegExp(pal ? '^PAL' : '^NTSC').test(v.title) && big(v.red, 0) && big(v.green, 1) && big(v.blue, 2) && v.white.every(x => x > 170), v);
    {   // the trace's waveform of the composite pin carries the chroma (the pin log alone has only the luma steps)
      const cw = await ev(async () => {
        const c = spin2vp2.state.comp; if (!c) return null;
        // a whole field's worth (20 ms: a PAL field, 1.2 NTSC ones), a column per 5 µs: each column swings with the chroma (luma alone
        // would be flat). (v234: it was the last 10 ms - HALF a PAL field, so the share of swinging columns went with where
        // the look fell in the field: 24% .. 71% in twelve looks, on v233 as on v234, against the mark of 30%. A whole field: 60%, every time.)
        const to = c.to, from = Math.max(c.from, to - 20e-3), r = await spin2vp2.compWave(from, to, 4000); if (!r || !r.pins || !r.pins[53]) return r;
        const [mn, mx] = r.pins[53], sw = mn.map((v, i) => v === null ? null : mx[i] - v).filter(x => x !== null);
        // and at clock resolution over 4 µs of a picture line: the subcarrier's cycles (about 14 in 4 µs)
        // (v234: looked for in a STEADY stretch - three columns swinging alike, which an edge of the luma is not - and in up to six
        // of them, a line apart: the sync pulses of the vertical interval are steady too, and have no subcarrier. It was the
        // column behind the first of six swinging ones: with 5 us columns that is the back porch often, flat - 0 turns in 6 looks of 10)
        let turns = 0, at = [];
        for (let i = 51, k = 0; i < sw.length - 1 && k < 6 && turns < 20; i++) {
          if (!(sw[i] > 25 && Math.abs(sw[i] - sw[i - 1]) <= 2 && Math.abs(sw[i] - sw[i + 1]) <= 2)) continue;
          const t = from + (to - from) * i / 4000, z = await spin2vp2.compWave(t, t + 4e-6, 1200), v = z.pins[53][0];
          let n = 0, dir = 0; for (let q = 1; q < v.length; q++) { if (v[q] === null || v[q - 1] === null || v[q] === v[q - 1]) continue; const d = Math.sign(v[q] - v[q - 1]); if (dir && d !== dir) n++; dir = d; }
          at.push([i, n]); turns = Math.max(turns, n); k++; i += 13;
        }
        return { cols: sw.length, swinging: sw.filter(x => x > 25).length, turns, at };
      });
      check(`ntsc / pal: ${pal ? 'PAL' : 'NTSC'} composite pin's trace waveform carries the chroma subcarrier, not just the luma steps`, cw && cw.cols > 1000 && cw.swinging > cw.cols * 0.3 && cw.turns >= 20, cw);
    }
    if (!pal) {   // running, the trace's waveform is for the window ending now (it came a report late and was drawn off to the left)
      await ev(() => { const s = document.getElementById('vp2-window'); s.value = '0.0001'; s.dispatchEvent(new Event('change')); });
      const lag = []; await page.waitForTimeout(1000);
      for (let i = 0; i < 8; i++) { await page.waitForTimeout(200); lag.push(await ev(() => { const c = spin2vp2.compCache, s = spin2vp2.state; return !s.running ? 'paused' : c ? Math.round((s.seconds - c.to) * 1e9) : 'none'; })); }
      await ev(() => { const s = document.getElementById('vp2-window'); s.value = '0'; s.dispatchEvent(new Event('change')); });
      check('ntsc: running, the composite pin\'s trace waveform ends at the trace\'s "now" (not a report behind)', lag.every(x => x === 0), lag);
    }
    if (!pal) {   // Crop: the standard's active picture (52.66 µs × 480 lines), with Chip's centred picture in the middle of it
      const cr = await ev(() => { const w = document.querySelector('.vp2-monwin[data-kind="auto"]'), c = w.querySelector('canvas'), b = w.querySelector('.mon-crop'); b.click();
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let x0 = c.width, x1 = 0, y0 = c.height, y1 = 0;
        for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const o = (y * c.width + x) * 4; if (d[o] + d[o + 1] + d[o + 2] > 60) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
        const r = { w: c.width, h: c.height, left: x0, right: c.width - 1 - x1, top: y0, bottom: c.height - 1 - y1 }; b.click(); return r; });
      check('ntsc: Crop shows the standard\'s active picture, 754 × 480, with the centred picture in the middle', cr.w === 754 && cr.h === 480 && Math.abs(cr.left - cr.right) < 8 && Math.abs(cr.top - cr.bottom) < 6, cr);
    }
    if (!pal) {   // the pin log of a converter pin: each level with its chroma swing, and timed as it reaches the pin (5 clocks
                  // after the converter's input), the same clock the trace's waveform shows it
      await ev(() => spin2vp2.runPause()); await page.waitForFunction(() => !spin2vp2.state.running);
      const r = await ev(async () => {
        const st = spin2vp2.state, f = st.freq, D = spin2vp2.dacEvents.filter(d => d[1] === 53 && d[0] > st.comp.from + 1e-4), off = [];
        for (let k = 1; k < D.length && off.length < 6; k++) if (D[k][2] === 0 && D[k - 1][2] > 0) {     // sync starts
          const t = D[k][0], w = (await spin2vp2.compWave(t - 20.5 / f, t + 19.5 / f, 40)).pins[53][0];   // (a column a clock)
          off.push(w.findIndex((v, i) => i > 0 && v === 0 && w[i - 1] > 0) - 20);
        }
        return { banded: D.filter(d => d[4] !== undefined && d[5] - d[4] > 20).length, label: st.dac[53], off };
      });
      check('ntsc: a converter pin\'s logged levels carry the chroma swing, and reach the pin on the clock the trace\'s waveform does (5 clocks after the input)',
        r.banded > 100 && r.label && r.label.length === 4 && r.off.length >= 3 && r.off.every(x => x === 0), r);
    }
    await ev(() => { spin2vp2.stop(); for (const w of document.querySelectorAll('.vp2-monwin')) w.querySelector('.x').click(); const p = spin2project; for (const n of ['ntsc_demo.spin2', 'NTSC_PAL.spin2']) { const d = p.byName(n); if (d) { d.buf.markSaved(); p.close(d); } } });
  }

  // ── no colour burst: the colour killer shows the picture in grey (Chip's driver with its burst made blank) ──
  if (sec('colour killer'))
  {
    const demo = "CON _clkfreq = 300_000_000\nOBJ video : \"NTSC_PAL\"\nPUB go() : i\n  repeat i from $00 to $FF\n    long[@image+$36][i] <<= 8\n  video.start(0, 0, 360, 256, 0, 192, 0, @image+$36, @image+$436, 32+7*3 addpins 1)\n  repeat\nDAT orgh\nimage file \"bars256x192.bmp\"\n";
    const drv = fs.readFileSync(path.join(__dirname, 'ntsc', 'NTSC_PAL.spin2'), 'latin1').replace('xcont   dc_,cb_', 'xcont   dc_,#1');
    const fl = [['ntsc_demo.spin2', Buffer.from(demo, 'latin1')], ['NTSC_PAL.spin2', Buffer.from(drv, 'latin1')], ['bars256x192.bmp', fs.readFileSync(path.join(__dirname, 'ntsc', 'bars256x192.bmp'))]].map(([n, b]) => ({ name: n, bytes: [...b] }));
    await ev(f => { spin2vp2.setMonitor(null); return spin2commands.openFiles(f.map(x => ({ name: x.name, bytes: new Uint8Array(x.bytes) }))); }, fl);
    await ev(() => { spin2project.activate(spin2project.top); return spin2vp2.simulate(); });
    let v = null;
    for (let i = 0; i < 200 && !(v && v.frames >= 2); i++) { await page.waitForTimeout(500); v = await ev(() => { const w = document.querySelector('.vp2-monwin[data-kind="auto"]'); if (!w) return null; const c = w.querySelector('canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let spread = 0, lv = new Set(); for (let y = 0; y < c.height; y += 3) for (let x = Math.round(c.width * 0.2); x < c.width * 0.9; x += 3) { const o = (y * c.width + x) * 4; spread = Math.max(spread, Math.max(d[o], d[o + 1], d[o + 2]) - Math.min(d[o], d[o + 1], d[o + 2])); lv.add(d[o] >> 5); }
      return { frames: +((w.querySelector('.mon-info').textContent.match(/frame (\d+)/) || [])[1] || 0), spread, levels: lv.size }; }); }
    check('colour killer: NTSC with no colour burst shows in grey (R = G = B everywhere), the bars as different greys', v && v.spread < 16 && v.levels >= 4, v);
    await ev(() => { spin2vp2.stop(); for (const w of document.querySelectorAll('.vp2-monwin')) w.querySelector('.x').click(); const p = spin2project; for (const n of ['ntsc_demo.spin2', 'NTSC_PAL.spin2']) { const d = p.byName(n); if (d) { d.buf.markSaved(); p.close(d); } } });
  }

  // ── interlaced NTSC / PAL: the two fields woven the right way round. A grey sawtooth, brighter by a big step every
  //    bitmap row for 8 rows, reads down the picture as 7 steps up and 1 drop; with the fields swapped each pair of
  //    lines is reversed (1 0 3 2 5 4 7 6): half the steps go down ──
  if (sec('interlace'))
  for (const pal of [0, 1]) {
    const demo = "CON _clkfreq = 300_000_000\nOBJ video : \"NTSC_PAL\"\nPUB go() : y\n  repeat y from 0 to 255\n    long[@pals][y] := y * $01_01_01_00\n  repeat y from 0 to 479\n    bytefill(@bmp + y * 256, (y & 7) * 32 + 16, 256)\n  video.start(" + pal + ", 1, 360, 256, 0, 240, 0, @pals, @bmp, 32+7*3 addpins 1)\n  repeat\nDAT orgh\npals long 0[256]\nbmp byte 0[256*480]\n";
    const fl = [['il_demo.spin2', Buffer.from(demo, 'latin1')], ['NTSC_PAL.spin2', fs.readFileSync(path.join(__dirname, 'ntsc', 'NTSC_PAL.spin2'))]].map(([n, b]) => ({ name: n, bytes: [...b] }));
    await ev(f => { spin2vp2.setMonitor(null); return spin2commands.openFiles(f.map(x => ({ name: x.name, bytes: new Uint8Array(x.bytes) }))); }, fl);
    await ev(() => { spin2project.activate(spin2project.top); return spin2vp2.simulate(); });
    let v = null;
    for (let i = 0; i < 240 && !(v && v.il && v.frames >= 2); i++) { await page.waitForTimeout(500); v = await ev(() => { const w = document.querySelector('.vp2-monwin[data-kind="auto"]'); if (!w) return null;
      const c = w.querySelector('canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, x = Math.round(c.width * 0.6);
      // down one column, inside the picture (rows lit above the blanking level): how often the brightness turns back
      const L = []; for (let y = 0; y < c.height; y++) { const o = (y * c.width + x) * 4; L.push(d[o] + d[o + 1] + d[o + 2]); }
      const lit = L.map((l, y) => [l, y]).filter(([l]) => l > 60), y0 = lit.length ? lit[0][1] + 8 : 0, y1 = lit.length ? lit[lit.length - 1][1] - 8 : 0;
      const big = Math.max(...L.slice(y0, y1 + 1)) - Math.min(...L.slice(y0, y1 + 1)), th = big / 16;   // (half a step)
      let up = 0, down = 0; for (let y = y0 + 1; y <= y1; y++) { const dl = L[y] - L[y - 1]; if (dl > th) up++; else if (dl < -th) down++; }
      return { il: /interlaced/.test(w.querySelector('.mon-title').textContent), frames: +((w.querySelector('.mon-info').textContent.match(/frame (\d+)/) || [])[1] || 0), rows: y1 - y0, up, down }; }); }
    check(`interlace: ${pal ? 'PAL' : 'NTSC'} interlaced fields are woven in the right order (a grey sawtooth: 7 steps up to a drop, not a zigzag)`, v && v.il && v.rows > 300 && v.up > 200 && v.down < (v.up + v.down) * 0.2, v);
    await ev(() => { spin2vp2.stop(); for (const w of document.querySelectorAll('.vp2-monwin')) w.querySelector('.x').click(); const p = spin2project; for (const n of ['il_demo.spin2', 'NTSC_PAL.spin2']) { const d = p.byName(n); if (d) { d.buf.markSaved(); p.close(d); } } });
  }

  // ── composite by hand on a DAC pin (no colour-space converter): software-made black-and-white NTSC bars ──
  if (sec('composite by hand'))
  {
    const src = [
      "CON _clkfreq = 200_000_000", "PUB go()", "  coginit(1, @tv, 0)", "  repeat", "DAT org",
      "tv      cogid   x", "        setnib  dm, x, #2", "        wrpin   dm, #8", "        drvl    #8", "        setxfrq ##$8000_0000",
      "fld     mov     n, ##240",
      "line    xcont   ms, #0", "        xcont   mp, #40", "        xcont   ma, #60", "        xcont   ma, #110", "        xcont   ma, #160", "        xcont   ma, #210", "        xcont   mf, #40", "        djnz    n, #line",
      "        mov     n, #6",
      "vs      xcont   mb, #0", "        xcont   mw, #40", "        djnz    n, #vs",
      "        mov     n, #16",
      "vb      xcont   ms, #0", "        xcont   mv, #40", "        djnz    n, #vb",
      "        jmp     #fld",
      "dm      long    P_DAC_75R_2V | P_CHANNEL",
      "ms      long    $7F01_0000 + 940", "mp      long    $7F01_0000 + 1120", "ma      long    $7F01_0000 + 2600", "mf      long    $7F01_0000 + 300",
      "mb      long    $7F01_0000 + 11000", "mw      long    $7F01_0000 + 1760", "mv      long    $7F01_0000 + 11820",
      "x       res     1", "n       res     1", ""].join('\n');
    await ev(t => { spin2project.activate(spin2project.top); editor.setText(t); spin2vp2.setMonitor({ kind: 'composite', pin: 8, std: 'ntsc' }); }, src);
    await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
    await ev(() => spin2vp2.simulate());
    let v = null;
    for (let i = 0; i < 120 && !(v && v.frames >= 2); i++) { await page.waitForTimeout(500); v = await ev(() => { const w = [...document.querySelectorAll('.vp2-monwin')].find(w => /NTSC/.test(w.querySelector('.mon-title').textContent)); if (!w) return null; const c = w.querySelector('canvas'), g = c.getContext('2d'); const y = Math.round(c.height / 2), bars = [0.33, 0.52, 0.71, 0.9].map(f => [...g.getImageData(Math.round(c.width * f), y, 1, 1).data.slice(0, 3)]); return { title: w.querySelector('.mon-title').textContent, frames: +((w.querySelector('.mon-info').textContent.match(/frame (\d+)/) || [])[1] || 0), bars }; }); }
    check('composite by hand: an NTSC monitor on a DAC pin decodes software-made composite (four grey bars, brighter left to right)',
      v && /P8/.test(v.title) && v.bars.every(b => Math.abs(b[0] - b[1]) < 25 && Math.abs(b[1] - b[2]) < 25) && v.bars.every((b, i) => i === 0 || b[1] > v.bars[i - 1][1] + 20), v);
    await ev(() => { spin2vp2.stop(); spin2vp2.setMonitor(null); for (const w of document.querySelectorAll('.vp2-monwin')) w.querySelector('.x').click(); });
  }

  // ── profiler ──
  if (sec('profiler'))
  {
    await ev(() => { editor.setText("CON _clkfreq = 200_000_000\nVAR long x\nPUB go() | i\n  repeat\n    repeat i from 1 to 100\n      x += i * 3\n    waitus(10)\n"); });
    await ev(async () => { for (let i = 0; i < 100 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
    await ev(() => { const b = document.getElementById('vp2-prof'); if (!b.checked) b.click(); return spin2vp2.simulate(); });
    let prof = [];
    for (let i = 0; i < 40 && prof.length < 3; i++) { await page.waitForTimeout(150); prof = await ev(() => [...(editor.profile || new Map())].map(([l, p]) => [l + 1, +p.pct.toFixed(1)])); }
    const hot = prof.slice().sort((a, b) => b[1] - a[1])[0];
    check('profiler: with Profile on, the editor shows each line\'s share of the clocks; the inner loop is the hot line', hot && (hot[0] === 5 || hot[0] === 6) && hot[1] > 40, prof);
    // (v247) the time, the hits and the block's total
    await page.waitForTimeout(600);
    const pb = await ev(() => { const g = l => { const p = (editor.profile || new Map()).get(l - 1); return p ? { clk: p.clocks, hits: p.hits, label: p.label, block: p.block ? p.block.clocks : 0, bl: p.blockLabel || '' } : null; }; return { m: g(3), outer: g(4), inner: g(5), body: g(6), wait: g(7) }; });
    check('profiler (v247): a line shows its time and its hits (the loop\'s body is come to about 100 times for each pass of the outer loop), and a line with a block under it shows the block\'s total - REPEAT its own clocks and its lines\', the method all of its lines',
      pb.body && pb.wait && pb.inner && pb.outer && pb.m && /\d (s|ms|\u00b5s|ns) \u00b7 .* clk \u00b7 .* hits?$/.test(pb.body.label) && pb.body.hits > 50 * pb.wait.hits && pb.body.hits < 150 * (pb.wait.hits + 1)
      && pb.inner.block >= pb.inner.clk + pb.body.clk * 0.9 && /^block /.test(pb.inner.bl) && pb.outer.block >= pb.inner.block + pb.wait.clk * 0.9 && /^method /.test(pb.m.bl) && pb.m.block >= pb.outer.block && !pb.body.block, pb);
    await ev(() => { document.getElementById('vp2-prof').click(); spin2vp2.stop(); });
    const cleared = await ev(() => !editor.profile);
    check('profiler: turning it off (or stopping) clears the notes', cleared);
  }

  // ── assistant tools (no Claude needed: the tools are called directly) ──
  if (sec('assistant'))
  {
    await ev(() => { spin2vp2.stop(); editor.setText("CON _clkfreq = 20_000_000\nPUB go()\n  repeat\n    pintoggle(56)\n    waitus(100)\n"); });
    const run = await ev(() => spin2assistant._tool('test_program', { clocks: 400000 }));
    const edges = await ev(() => spin2assistant._tool('inspect_run', { what: 'pins', pins: [56], max: 50 }));
    const e0 = edges.edges && edges.edges.P56, e56 = e0 && (e0.first || e0), gaps = Array.isArray(e56) ? e56.slice(2).map((e, i) => e[0] - e56[i + 1][0]) : [];
    check('assistant: test_program runs the editor code on a private simulator; inspect_run gives P56\'s edges (about 100 us apart)',
      run.compiled && run.finished && gaps.length > 5 && gaps.every(g => g > 1950 && g < 2200), [run.error, gaps.slice(0, 6)]);   // (2160 since v95: the loop's Spin2 overhead at silicon's pace; 2128 before)
    const prof = await ev(() => spin2assistant._tool('test_program', { clocks: 400000, profile: true }));
    const top = prof.profile && prof.profile.lines[0];
    check('assistant: test_program can profile: clocks per source line, the hot line first', top && (top.line === 4 || top.line === 5) && prof.profile.lines.every(l => l.clocks > 0), prof.profile && prof.profile.lines.slice(0, 3));
    const dec = await ev(async () => { await spin2assistant._tool('test_program', { source: "CON _clkfreq = 200_000_000\nPUB go()\n  pinstart(10, P_ASYNC_TX | P_OE, (clkfreq / 1_000_000) << 16 | 7, 0)\n  wypin(10, \"O\")\n  waitus(20)\n  wypin(10, \"K\")\n  repeat\n", clocks: 2000000 }); return spin2assistant._tool('decode', { kind: 'uart', pin: 10, baud: 1000000 }); });
    check('assistant: decode reads async serial from a trial run', dec.decoded && dec.decoded.map(x => x.label).join('') === "'O''K'", dec);
    const bad = await ev(() => spin2assistant._tool('test_program', { edits: [{ find: 'waitus(100)', replace: 'waitus(' }] }));
    const untouched = await ev(() => editor.text.includes('waitus(100)'));
    check('assistant: a trial edit that does not compile reports the errors and leaves the editor alone',
      bad.compiled === false && bad.errors.length > 0 && untouched, bad);
    // (v238) THE PANE IS GONE: a proposed change goes into the editor at once, its lines marked, with Keep and Undo on a bar
    // above the code (it was a diff card in the pane, applied on Accept)
    const pe = await ev(() => spin2assistant._tool('propose_edits', { summary: 't', edits: [{ find: 'waitus(100)', replace: 'waitus(250)' }] }));
    const inNow = await ev(() => ({ text: editor.text.includes('waitus(250)') && !editor.text.includes('waitus(100)'), marks: [...editor.aiMarks], bar: !document.getElementById('aichange').hidden, what: document.querySelector('#aichange .aic-what').textContent, said: PropellerBench.where().lastAiChange }));
    await ev(() => document.querySelector('#aichange .aic-undo').click());
    const undone = await ev(() => ({ text: editor.text.includes('waitus(100)') && !editor.text.includes('waitus(250)'), marks: editor.aiMarks.size, bar: !document.getElementById('aichange').hidden, said: PropellerBench.where().lastAiChange }));
    await ev(() => spin2assistant._tool('propose_edits', { summary: 't', edits: [{ find: 'waitus(100)', replace: 'waitus(250)' }] }));
    await ev(() => document.querySelector('#aichange .aic-keep').click());
    const kept = await ev(() => ({ text: editor.text.includes('waitus(250)'), marks: editor.aiMarks.size, bar: !document.getElementById('aichange').hidden, said: PropellerBench.where().lastAiChange }));
    check('assistant (v238): a proposed edit is in the editor at once, its line marked and the bar above the code shown (bench_state: pending); Undo takes it out again (undone); proposed again, Keep leaves the text and clears the marks and the bar (kept)',
      pe.applied && inNow.text && inNow.marks.length === 1 && inNow.marks[0] === 4 && inNow.bar && /Changed by the AI: t/.test(inNow.what) && inNow.said === 'pending'
      && undone.text && undone.marks === 0 && !undone.bar && undone.said === 'undone' && kept.text && kept.marks === 0 && !kept.bar && kept.said === 'kept', { pe, inNow, undone, kept });
    // the program an AI tested is kept, so it can be proposed whole (use_last_test) without writing it out again
    const cont = await ev(async () => {
      const A = spin2assistant, prog = "CON _clkfreq = 20_000_000\nPUB go()\n  repeat\n    pintoggle(56)\n    waitms(50)\n";
      const t = await A._tool('test_program', { source: prog, clocks: 100000 });
      const r = await A._tool('propose_edits', { summary: 'blink', use_last_test: true });
      const applied = editor.text === prog || spin2project.top.buf.text === prog, where = document.querySelector('#aichange .aic-where').textContent;
      document.querySelector('#aichange .aic-keep').click();
      return { compiled: t.compiled, r, applied, where, src: (await A._tool('get_source', { file: '@last_test' })).lines, noPane: !document.getElementById('aipanel') && !document.getElementById('tb-ai') && typeof A.send === 'undefined' };
    });
    check('assistant (v238): the last tested program is proposed whole (use_last_test) and stands in the editor, the bar naming the file and its lines; @last_test still reads it; there is no Assistant pane, no Assistant button and no chat in the page',
      cont.compiled && cont.r && cont.r.applied && cont.applied && /lines? \d/.test(cont.where) && cont.src === 6 && cont.noPane, cont);
    const disp = await ev(async () => { const r = await spin2assistant._tool('show_display', { title: 't', html: '<p>x</p>', data: [{ what: 'smart', pin: 56 }] }); const w = [...document.querySelectorAll('.aidisp-win')].pop(), f = w && w.querySelector('iframe'); const out = [r.shown, f && f.getAttribute('sandbox'), w && w.querySelector('.aidisp-title').textContent, w && getComputedStyle(w).position]; if (w) w.querySelector('.aidisp-head button:last-child').click(); return [...out, document.querySelectorAll('.aidisp-win').length]; });
    check('assistant (v238): a display opens as a window of its own, in a sandboxed frame (scripts only), titled, and its x closes it', disp[0] === true && disp[1] === 'allow-scripts' && disp[2] === 't' && disp[3] === 'fixed' && disp[4] === 0, disp);
    // the Knowledge Base comes from GitHub in the standalone page: served here from a local clone when there is one
    const kbDir = process.env.P2KB_DIR || '/tmp/p2kb';
    if (fs.existsSync(path.join(kbDir, 'deliverables/ai/p2kb-index.json'))) {
      await page.route('https://raw.githubusercontent.com/ironsheep/P2-Knowledge-Base/main/**', r => { const f = path.join(kbDir, r.request().url().split('/main/')[1]);
        r.fulfill({ status: fs.existsSync(f) ? 200 : 404, body: fs.existsSync(f) ? fs.readFileSync(f) : '', headers: { 'access-control-allow-origin': '*' } }); });
      const kb = await ev(() => spin2assistant._tool('kb_search', { query: 'rdlong', max: 3 }));
      const doc = kb.results && await ev(p => spin2assistant._tool('kb_read', { path: p, chars: 100 }), kb.results[0].path);
      const wxm = await ev(() => spin2assistant._tool('kb_read', { path: 'language/pasm2/waitxmt.yaml', chars: 30000 })), sf = await ev(() => spin2assistant._tool('kb_search', { query: 'silicon findings interrupt entry timing', max: 4 }));
      check('assistant: a Knowledge Base page comes with what the chip showed - WAITXMT\'s page ends with the finding sent for it (measured_on_silicon: XMT fires when a buffered command moves into the streamer) - and the findings\' own pages are found by search', /measured_on_silicon:/.test(wxm.text || '') && /XMT fires when a buffered command/.test(wxm.text || '') && sf.results.some(r => /^guides\/silicon-findings-/.test(r.path)), { tail: (wxm.text || '').slice(-300), sf: sf.results && sf.results.map(r => r.path) });
      check('assistant: the P2 Knowledge Base answers searches and reads (RDLONG\'s page first)', kb.results && kb.results[0].path === 'language/pasm2/rdlong.yaml' && /RDLONG/.test(doc.text), kb.results && kb.results.map(r => r.path));
    } else console.log('  (P2 Knowledge Base check skipped: no local clone at ' + kbDir + ')');
    // our colorspace converter document: found by a search, read whole, and pointed to from SETCMOD's page
    const csc = await ev(async () => { const A = spin2assistant, keep = [A.kbMode, A.kbDocs, A.kbExtra];
      A.kbMode = 'packed'; A.kbDocs = [{ path: 'language/pasm2/setcmod.yaml', t: 'instruction: SETCMOD\n' }, { path: 'language/pasm2/rdlong.yaml', t: 'instruction: RDLONG\n' }].map(d => ({ ...d, lt: d.t.toLowerCase(), lp: d.path })); A._kbExtra();
      const s1 = await A._tool('kb_search', { query: 'colorspace converter NTSC', max: 3 }), s2 = await A._tool('kb_read', { path: 'language/pasm2/setcmod.yaml' });
      const r = await A._tool('kb_read', { path: 'architecture/colorspace-converter.md', chars: 30000 });
      [A.kbMode, A.kbDocs, A.kbExtra] = keep; return { first: s1.results[0].path, see: s2.text, more: r.more, has: ['SETCFRQ', 'CORDIC', '1.646', 'p[1:0] = %01', '$809000_01', 'dac0 = $FF if (p[0] XOR D[0])'].map(k => r.text.includes(k)) }; });
    check('assistant: the colorspace converter document is in the Knowledge Base (found, read whole, linked from SETCMOD)', csc.first === 'architecture/colorspace-converter.md' && /see_also: architecture\/colorspace-converter\.md/.test(csc.see) && !csc.more && csc.has.every(Boolean), csc);
  }

  // ── tabs: a project of several files ──
  // ── inside a sandboxed frame like the claude.ai viewer's (no confirm()/prompt(), no file pickers) ──
  if (sec('framed'))
  {
    const wrap = path.join(require('os').tmpdir(), 'spin2-framed.html');
    fs.writeFileSync(wrap, `<!doctype html><body style="margin:0"><iframe id="f" sandbox="allow-scripts allow-same-origin allow-downloads" style="width:1200px;height:780px;border:0" src="${DIST}"></iframe></body>`);
    const pg = await ctx.newPage();
    await pg.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} });
    await pg.goto('file://' + wrap);
    let fr = null; for (let i = 0; i < 100 && !fr; i++) { await pg.waitForTimeout(100); fr = pg.frames().find(f => f.url().endsWith('.html') && f !== pg.mainFrame()); }
    await fr.waitForFunction(() => window.editor && window.spin2project && window.spin2commands);
    const fe = (f, a) => fr.evaluate(f, a);
    // a changed tab closes after the page's own dialog (confirm() returns Cancel at once in such a frame)
    await fe(() => { spin2project.newFile(); editor.insertText('x := 1\n', null); });
    const n0 = await fe(() => spin2project.docs.length);
    await fe(() => { const t = document.querySelector('#tabs .tab.on') /* (v261-pre7: the new file is the TOP file and stands first, not last - the changed tab is the one in front) */; t.querySelector('.tab-x').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })); });
    await fr.waitForSelector('.ui-ask');
    const ask = await fe(() => [...document.querySelectorAll('.ui-ask button')].map(b => b.textContent));
    await fe(() => [...document.querySelectorAll('.ui-ask button')].find(b => b.textContent === "Don't save").click());
    await fr.waitForFunction(n => spin2project.docs.length === n - 1 && !document.querySelector('.ui-ask'), n0);
    check('framed: closing a changed tab asks in the page\'s own dialog (Save / Don\'t save / Cancel), and Don\'t save closes it', ask.join('|') === "Save|Don't save|Cancel", ask);
    // Save As: asks for a name, downloads under it, and the tab takes the name
    await fe(() => { editor.insertText('CON _clkfreq = 20_000_000\nPUB go()\n', null); });
    const dl = pg.waitForEvent('download', { timeout: 10000 }).catch(() => null);
    await fe(() => { spin2commands.saveAs(); });
    await fr.waitForSelector('.ui-ask-input');
    await fe(() => { document.querySelector('.ui-ask-input').value = 'renamed'; [...document.querySelectorAll('.ui-ask button')].find(b => b.textContent === 'Download').click(); });
    const d1 = await dl;
    await fr.waitForFunction(() => spin2project.active.name === 'renamed.spin2');
    const st = await fe(() => ({ name: spin2project.active.name, dirty: spin2project.active.buf.dirty }));
    check('framed: Save As asks for the name, downloads under it, and the tab takes it (saved)', d1 && d1.suggestedFilename() === 'renamed.spin2' && !st.dirty, { file: d1 && d1.suggestedFilename(), st });
    // Save: no dialog, downloads under the tab's name
    await fe(() => { editor.insertText('\' more\n', null); });
    const dl2 = pg.waitForEvent('download', { timeout: 10000 }).catch(() => null);
    await fe(() => spin2commands.save());
    const d2 = await dl2, st2 = await fe(() => ({ ask: !!document.querySelector('.ui-ask'), dirty: spin2project.active.buf.dirty }));
    check('framed: Save downloads under the tab\'s name with no dialog', d2 && d2.suggestedFilename() === 'renamed.spin2' && !st2.ask && !st2.dirty, { file: d2 && d2.suggestedFilename(), st2 });
    // with the viewer's 'downloads' capability, which saves only some extensions (.spin2 isn't one): Save As hands over
    // name.spin2.zip holding name.spin2 (it used to be refused there, silently)
    {
      const pv = await ctx.newPage();
      await pv.addInitScript(() => {
        try { localStorage.removeItem('spin2.tabs'); } catch {}
        for (const k of ['showSaveFilePicker', 'showOpenFilePicker']) { delete Window.prototype[k]; delete window[k]; }
        const ok = /\.(gif|png|jpe?g|webp|mp4|webm|txt|json|md|docx|pptx|epub|csv|ttf|html|svg|pdf|xlsx|zip|fig)$/i;
        window.__saved = [];
        const dl = Object.freeze({ save: async ({ filename, data }) => { if (!ok.test(filename)) throw { code: 'rejected_extension', message: 'not allowed' }; window.__saved.push([filename, [...new Uint8Array(await data.arrayBuffer())]]); return { status: 'saved' }; } });
        window.claude = { use: n => new Promise(r => setTimeout(() => r(n === 'downloads' ? dl : null), 30)) };
      });
      await pv.goto(DIST); await pv.waitForFunction(() => window.editor && window.spin2project && window.spin2commands);
      await pv.waitForTimeout(300);
      await pv.evaluate(() => editor.setText('PUB go()\n  repeat\n'));
      pv.evaluate(() => spin2commands.saveAs());
      await pv.waitForSelector('.ui-ask-input');
      await pv.evaluate(() => { document.querySelector('.ui-ask-input').value = 'viewer.spin2'; document.querySelector('.ui-ask button.main').click(); });
      await pv.waitForFunction(() => window.__saved.length || document.querySelector('.ui-ask'), null, { timeout: 5000 }).catch(() => {});
      const vs = await pv.evaluate(() => ({ saved: window.__saved.map(([n, b]) => [n, b.length, String.fromCharCode(...b.slice(30, 30 + 12))]), dirty: spin2project.active.buf.dirty, name: spin2project.active.name }));
      check('viewer: Save As of a .spin2 goes through the viewer\'s downloads as name.spin2.zip holding name.spin2, and the tab is saved',
        vs.saved.length === 1 && vs.saved[0][0] === 'viewer.spin2.zip' && vs.saved[0][2] === 'viewer.spin2' && !vs.dirty && vs.name === 'viewer.spin2', vs);
      await pv.close();
    }
    // Close all: Cancel keeps the changed tab; Don't save closes everything, leaving an empty Untitled tab
    await fe(() => { spin2project.newFile(); editor.insertText('y\n', null); spin2project.newFile(); });
    let p = fe(() => spin2project.closeAll());
    await fr.waitForSelector('.ui-ask'); await fe(() => [...document.querySelectorAll('.ui-ask button')].find(b => b.textContent === 'Cancel').click());
    const c1 = await p, left1 = await fe(() => spin2project.docs.length);
    // (Close all asks once per changed tab: an earlier step sometimes leaves a second one changed (bb_pot_adc.spin2), and
    // with one click the second question stayed open and this await never came back - the v90 / v92 "framed" hangs)
    let c2; p = fe(() => spin2project.closeAll()).then(v => { c2 = v; });
    for (let i = 0; i < 12 && c2 === undefined; i++) {
      await Promise.race([p, fr.waitForSelector('.ui-ask', { timeout: 5000 }).catch(() => {})]);
      if (c2 !== undefined) break;
      await fe(() => { const b = [...document.querySelectorAll('.ui-ask button')].find(b => b.textContent === "Don't save"); if (b) b.click(); });
      await new Promise(r => setTimeout(r, 100));
    }
    const left2 = await fe(() => spin2project.docs.map(d => d.name + ':' + d.buf.text.length));
    check('framed: Close all stops at Cancel, and with Don\'t save closes every tab (an empty Untitled one is left)', c1 === false && left1 >= 2 && c2 === true && left2.length === 1 && /^Untitled.*:0$/.test(left2[0]), { c1, left1, c2, left2 });
    await pg.close();
  }

  if (sec('tabs'))
  {
    const topSrc = "CON _clkfreq = 20_000_000\nOBJ m : \"mathy\"\nPUB go() | x\n  x := m.twice(21)\n  debug(udec(x))\n  repeat\n";
    const child = "CON K = 2\n\nPUB twice(v) : r\n  r := v * K\n";
    await ev(([t, c]) => { const p = spin2project; for (const d of p.docs.slice(1)) { d.buf.markSaved(); p.close(d); } p.activate(p.top); editor.setText(t); spin2build.addFile('mathy.spin2', new TextEncoder().encode(c)); }, [topSrc, child]);
    // Ctrl+click obj.method: the object opens in a tab, at the method
    await ev(() => editor.onCtrlClick({ line: 3, ch: 10 }));
    let t = null;
    for (let i = 0; i < 20 && !(t && t.active === 'mathy.spin2'); i++) { await page.waitForTimeout(50); t = await ev(() => ({ active: spin2project.active.name, top: spin2project.top.name, tabs: [...document.querySelectorAll('#tabs .tab')].map(e => e.textContent), line: editor.sel.head.line })); }
    check('tabs: Ctrl+click on obj.method() opens the object in a tab, at the method; the top file stays first', t.active === 'mathy.spin2' && t.line === 2 && t.tabs.length === 2 && /^TOP/.test(t.tabs[0]) && /mathy/.test(t.tabs[1]), t);
    // an edit in the object's tab is what gets built
    await ev(() => { editor.setSelection({ line: 0, ch: 8 }, { line: 0, ch: 9 }); editor.insertText('3'); });
    const run = await ev(() => spin2assistant._tool('test_program', { clocks: 3000000, debug: true }));
    check('tabs: the build uses the text in the object\'s tab (edited, not saved)', /x = 63/.test(run.debugOutput || ''), (run.debugOutput || run.errors || '').slice(-200));
    check('tabs: an edited tab shows it is not saved', await ev(() => document.querySelector('#tabs .tab.on').classList.contains('dirty')));
    // (v250-pre12) a tab dragged onto another's far half goes after it; onto its near half, ahead of it; a click alone moves nothing
    { const names = () => ev(() => spin2project.docs.map(d => d.name)), box = n => ev(n => { const t = [...document.querySelectorAll('#tabs .tab')].find(x => x.querySelector('.tab-name').textContent === n); const r = t.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, n);
      const n0 = await names(), a = n0[0], b = n0[n0.length - 1];
      let A = await box(a), Bx = await box(b); await page.mouse.move(A.x + A.w / 2, A.y + A.h / 2); await page.mouse.down(); await page.mouse.move(A.x + A.w / 2 + 20, A.y + A.h / 2, { steps: 3 }); await page.mouse.move(Bx.x + Bx.w * 0.8, Bx.y + Bx.h / 2, { steps: 5 });
      const edge = await ev(() => !!document.querySelector('#tabs .tab.drop-after') && !!document.querySelector('#tabs .tab.dragging')); await page.mouse.up(); await page.waitForTimeout(150);
      const n1 = await names(); A = await box(a); Bx = await box(n1[0]); await page.mouse.move(A.x + A.w / 2, A.y + A.h / 2); await page.mouse.down(); await page.mouse.move(A.x + A.w / 2 - 20, A.y + A.h / 2, { steps: 3 }); await page.mouse.move(Bx.x + Bx.w * 0.2, Bx.y + Bx.h / 2, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(150);
      const n2 = await names(); A = await box(n2[1]); await page.mouse.move(A.x + A.w / 2, A.y + A.h / 2); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(150); const n3 = await names();
      check('tabs: a tab is dragged to another place - a blue edge shows the side it will go to; dropped on the last tab\'s far half it is last, dropped on the first tab\'s near half it is first again; a click moves nothing; the top file stays the top file',
        n0.length > 1 && edge && n1[n1.length - 1] === a && n1.slice(0, -1).join() === n0.slice(1).join() && n2.join() === n0.join() && n3.join() === n2.join(), { n0, n1, n2, n3, edge }); }
    // each tab keeps its own undo
    await ev(() => { spin2project.activate(spin2project.top); editor.undo(); });
    const undo1 = await ev(() => [spin2project.top.buf.text.includes('m.twice(21)'), spin2project.byName('mathy.spin2').buf.text.includes('K = 3')]);
    await ev(() => { spin2project.activate(spin2project.byName('mathy.spin2')); editor.undo(); });
    const undo2 = await ev(() => editor.text.includes('K = 2'));
    check('tabs: undo stays within its own tab', undo1[0] && undo1[1] && undo2, [undo1, undo2]);
    // a compile error in the object: its tab comes forward with the error marked
    await ev(() => { editor.setSelection({ line: 3, ch: 11 }, { line: 3, ch: 12 }); editor.insertText('Kx'); spin2project.activate(spin2project.top); });
    await ev(() => spin2build.compile());
    const err = await ev(() => ({ active: spin2project.active.name, diags: editor.diagnostics.map(d => d.line), line: editor.sel.head.line }));
    check('tabs: a compile error in an object shows in its tab, at the line', err.active === 'mathy.spin2' && err.diags.includes(3) && err.line === 3, err);
    await ev(() => { editor.undo(); });
    // a breakpoint in the object's tab stops the Virtual P2 there
    await ev(() => { editor.toggleBreakpoint(3); spin2project.activate(spin2project.top); return spin2vp2.simulate(); });
    let bp = null;
    for (let i = 0; i < 60 && !(bp && bp.line === 3); i++) { await page.waitForTimeout(100); bp = await ev(() => ({ paused: !!spin2vp2.paused, active: spin2project.active.name, line: editor.debugLine })); }
    check('tabs: a breakpoint set in an object\'s tab stops there, and that tab comes forward', bp.paused && bp.active === 'mathy.spin2' && bp.line === 3, bp);
    await ev(() => { editor.toggleBreakpoint(3); spin2vp2.stop(); });
    // kept between visits
    await ev(() => { spin2project.activate(spin2project.byName('mathy.spin2')); editor.setSelection({ line: 0, ch: 8 }, { line: 0, ch: 9 }); editor.insertText('5'); spin2project.persist(); });
    await open();
    const back = await ev(() => ({ tabs: spin2project.docs.map(d => d.name + (d.buf.dirty ? '*' : '')), top: spin2project.top.name, text: spin2project.byName('mathy.spin2').buf.text }));
    check('tabs: the open tabs (and unsaved changes) come back after a reload', back.tabs.length === 2 && back.top !== 'mathy.spin2' && /mathy\.spin2\*/.test(back.tabs[1]) && back.text.includes('K = 5'), back);
    // Open… with several files: the program becomes the top tab, its object a tab beside it, data goes to the compiler
    const multi = await ev(() => {
      const enc = s => new TextEncoder().encode(s);
      return spin2commands.openFiles([{ name: 'kid.spin2', bytes: enc('PUB f() : r\n  r := 7\n') }, { name: 'prog.spin2', bytes: enc('OBJ k : "kid"\nPUB go() | x\n  x := k.f()\n') }, { name: 'logo.bmp', bytes: new Uint8Array([66, 77, 0, 0]) }])
        .then(() => ({ top: spin2project.top.name, active: spin2project.active.name, tabs: spin2project.docs.map(d => d.name), data: spin2build.extraFiles().map(f => f.name) }));
    });
    check('tabs: Open… with several files opens each source in a tab (the program as the top file, its object beside it) and gives data files to the compiler',
      multi.top === 'prog.spin2' && multi.active === 'prog.spin2' && multi.tabs.includes('kid.spin2') && multi.data.includes('logo.bmp'), multi);
    await ev(() => { const p = spin2project; for (const n of ['prog.spin2', 'kid.spin2']) { const d = p.byName(n); if (d) { d.buf.markSaved(); p.close(d); } } const m = p.byName('mathy.spin2'); if (m) p.setTop(p.docs.find(d => d !== m) || m); });
    // Save All where files can't be written: one .zip of the project
    const dl = page.waitForEvent('download');
    await ev(() => spin2project.downloadZip());
    const z = await dl, zp = await z.path(), zb = fs.readFileSync(zp);
    const names = []; for (let i = 0; i + 30 < zb.length; i++) if (zb.readUInt32LE(i) === 0x04034b50) { const n = zb.readUInt16LE(i + 26); names.push(zb.slice(i + 30, i + 30 + n).toString()); }
    check('tabs: the project downloads as a .zip of its files', /\.zip$/.test(z.suggestedFilename()) && names.includes('mathy.spin2') && names.length >= 2 && await ev(() => !spin2project.anyDirty), [z.suggestedFilename(), names]);
    await ev(() => { const p = spin2project; for (const d of p.docs.slice(1)) p.close(d); p.activate(p.top); });
  }

  // ── drawing ──
  if (sec('drawing')) {
    await ev(() => spin2commands.loadDemo());
    const ms = await ev(() => { const t0 = performance.now(); for (let i = 0; i < 10; i++) { editor._scopes = null; editor.draw(); } return (performance.now() - t0) / 10; });
    check('a full redraw stays well under one frame', ms < 16, ms);
  }

  check('no errors in the page', !pageErrors.length, pageErrors);
  clearTimeout(stall.timer);
  unitReport(!RUN_NO_MODULES && !RUN_MODULES && !RUN_NO_SECTIONS && !RUN_SECTIONS);
  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed   (longest quiet stretch ${(stall.longest / 1000).toFixed(1)} s, in ${stall.where}; the stall limit is ${STALL / 1000} s)`);
  process.exit(failed ? 1 : 0);
})();
