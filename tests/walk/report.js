// LANE 7: THE REPORT. Reads what the surveys and the walk wrote in tests/walk/out/ and writes FINDINGS-7.md, sorted BY LANE
// (2..6, as LANES/LANE-n.md divide the windows), with the pictures beside it in lane-7-pictures/.
//     node tests/walk/report.js [--batch N] [--note "text"] [--carry OLD-FINDINGS-7.md]      -> tests/walk/out/FINDINGS-7.md, tests/walk/out/lane-7-pictures/
// --carry: a survey that was not run again (its file is not in out/) keeps the tables of the earlier findings, said so in
// its heading - for a batch on THE SAME BUILD, where measuring again would give the same lines.
const path = require('path'), fs = require('fs'), W = require('./lib');
const OUT = W.OUT, args = process.argv.slice(2), arg = n => { const i = args.indexOf(n); return i < 0 ? '' : args[i + 1]; };
const rd = f => { try { return JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8')); } catch { return null; } };
const CH = { p2: 'VP2', p1: 'VP1', real: 'real P1' }, LANES = { 2: 'the editor and Values', 3: 'the debugger', 4: 'the chip windows and instruments', 5: 'the board, the breadboard and the add-ons', 6: 'the top bar, files, dialogs and help', 0: 'no lane named (the integrator\'s to place)' };
const PIC = path.join(OUT, 'lane-7-pictures'); fs.mkdirSync(PIC, { recursive: true });
const esc = s => String(s == null ? '' : s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const md = [], out = s => md.push(s);
const git = (() => { try { return require('child_process').execSync('git log -1 --format=%h\\ %s pinmap', { cwd: W.ROOT }).toString().trim().slice(0, 90); } catch { return ''; } })();

// ── the targets (rule B) ──
const T = {}, rank = f => /dead/.test(f) ? 0 : /^covered/.test(f) ? 1 : /corner/.test(f) ? 2 : /cut/.test(f) ? 3 : /off/.test(f) ? 4 : /thin/.test(f) ? 5 : 6;
const tfiles = ['p2', 'p1', 'real'].map(c => [c, rd(`targets-${c}.json`)]).filter(x => x[1]), counts = {}, pointer = {}, nohint = {}, unnamed = new Set(), surveyed = {};
for (const [chip, d] of tfiles) for (const t of d.targets) {
  counts[chip] = (counts[chip] || 0) + 1; (surveyed[t.lane] = surveyed[t.lane] || new Set()).add(t.win);
  if (/^UNNAMED/.test(t.win)) unnamed.add(t.win);
  const norm = t.what.replace(/\.(on|sel|off|na|hot|lit|live|paused|top|docked|open|cur|path|last|pri|pub|p1-only|p2-only)\b/g, '');
  for (const f of t.faults) { const pw = t.pw || t.w, ph = t.ph || t.h, size = `${Math.round(pw)} x ${Math.round(ph)}`, small = f.f === 'small' || f.f === 'thin handle';
    const sk = !small ? (f.note || f.by || '').replace(/\d+/g, '#') : pw >= 19.5 ? 'h' + Math.round(ph) : ph >= 19.5 ? 'w' + Math.round(pw) : size;      // (short ones of one height are one line, whatever their widths)
    const shared = t.shared ? 'every window\'s title bar' : t.win, key = [t.lane, shared, norm.replace(/#[\w-]+/, ''), t.kind, f.f, sk].join('|');
    const g = T[key] = T[key] || { lane: t.lane, win: shared, what: norm.replace(/#[\w-]+/, ''), ids: new Set(), kind: t.kind, f: f.f, ws: [], hs: [], note: f.note || '', by: f.by || '', at: f.at || '', texts: new Set(), chips: new Set(), wins: new Set(), scenes: new Set(), n: 0 };
    g.ws.push(Math.round(pw)); g.hs.push(Math.round(ph)); const idm = /#[\w-]+/.exec(norm); if (idm) g.ids.add(idm[0]);
    g.texts.add(t.text || t.what); g.chips.add(chip); g.wins.add(t.win); g.scenes.add(chip + '/' + t.scene); g.n++; }
  if (t.cursorFault) { const k = [t.lane, t.win, norm, t.kind, t.cursorFault].join('|'); (pointer[k] = pointer[k] || { lane: t.lane, win: t.win, what: norm, kind: t.kind, cur: t.cursorFault, texts: new Set(), chips: new Set() }).texts.add(t.text); pointer[k].chips.add(chip); }
  if (t.noHint) { const k = [t.lane, t.win, norm].join('|'); (nohint[k] = nohint[k] || { lane: t.lane, win: t.win, what: norm, texts: new Set(), chips: new Set() }).texts.add(t.text); nohint[k].chips.add(chip); }
}
const rng2 = a => { const lo = Math.min(...a), hi = Math.max(...a); return lo === hi ? String(lo) : lo + '..' + hi; };
for (const g of Object.values(T)) { g.size = rng2(g.ws) + ' x ' + rng2(g.hs); g.min = Math.min(Math.min(...g.ws), Math.min(...g.hs)); if (g.ids.size === 1) g.what = g.what.replace(/^(\w+)/, '$1' + [...g.ids][0]); }
const tl = [...Object.values(T)].sort((a, b) => a.lane - b.lane || rank(a.f) - rank(b.f) || a.min - b.min || a.win.localeCompare(b.win));
// the pictures the survey took (one a scene with a fault): copied, named for the chip and the window
const pics = {}; for (const [chip] of tfiles) { const dir = path.join(OUT, 'targets-' + chip); if (!fs.existsSync(dir)) continue; for (const f of fs.readdirSync(dir)) { const to = `targets-${chip}-${f}`; fs.copyFileSync(path.join(dir, f), path.join(PIC, to)); pics[chip + '/' + f.replace(/\.png$/, '')] = to; } }
const picOf = g => { for (const s of g.scenes) { const [chip, scene] = s.split('/'); const p = pics[chip + '/' + scene.replace(/[^\w.-]+/g, '_')]; if (p) return p; } return ''; };

for (const c of ['p2', 'p1', 'real']) { const dir = path.join(OUT, 'many-' + c); if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) fs.copyFileSync(path.join(dir, f), path.join(PIC, f)); }
for (const f of fs.readdirSync(OUT)) if (/^proof-.*\.png$/.test(f)) fs.copyFileSync(path.join(OUT, f), path.join(PIC, f));
// ── stillness (rule G) ──
const still = []; for (const c of ['p2', 'p1', 'real']) for (const s of ['held', 'running']) { const d = rd(`still-${c}-${s}.json`); if (d) still.push(d); }
const many = ['p2', 'p1', 'real'].map(c => rd(`many-${c}.json`)).filter(Boolean), walk = (() => { const L = fs.readdirSync(OUT).filter(f => /^walk-faults.*\.json$/.test(f)).sort().map(f => rd(f)).filter(Boolean); if (!L.length) return null; return { steps: L.reduce((a, d) => a + d.steps, 0), seeds: L.flatMap(d => d.seeds), faults: L.flatMap(d => d.faults) }; })();      // (walk-faults.json and any walk-faults-<name>.json beside it: a walk on another chip, kept under its own name)
// the walk's faults: one line a fault however often it was met; a window off the screen and the dock are lane 4's, the page's own scroll lane 6's
if (walk) { const seen = new Map(), WL = { 'Tools list': 4, dock: 4, page: 6 }, W4 = /^(FIFO|PSRAM|Flash|SD card|Hub|Memory|CORDIC|Streamer|Colorspace|Smart pin|Events|Executor|Pin map|Counters|Video|HyperRAM|USB keyboard|Scope|Decode|Listen|EEPROM)/;
  for (const f of walk.faults) { if (f.rule === 'slow' && !args.includes('--with-slow')) continue; if (f.what === 'dock' && f.rule === 'off-screen') continue;
    const k = f.rule + '|' + f.what + '|' + f.note.replace(/\d+/g, '#').slice(0, 60), o = seen.get(k); if (o) { o.times += f.times || 1; if (!o.seeds.includes(f.seed)) o.seeds.push(f.seed); continue; }
    f.lane = f.lane || WL[f.what] || (W4.test(f.what) ? 4 : /^Monitor/.test(f.what) ? 3 : /add-on|Breadboard/.test(f.what) ? 5 : 0); f.seeds = f.seeds || [f.seed]; f.times = f.times || 1; seen.set(k, f);
    try { fs.copyFileSync(path.join(OUT, 'walk', f.pic), path.join(PIC, f.pic)); } catch {} }
  walk.all = walk.faults.length; walk.faults = [...seen.values()]; }
const press = ['p2', 'p1', 'real'].map(c => rd(`press-${c}.json`)).filter(Boolean), keys = ['p2', 'p1', 'real'].map(c => rd(`keys-${c}.json`)).filter(Boolean), menus = ['p2', 'p1', 'real'].map(c => rd(`menus-${c}.json`)).filter(Boolean), resizes = ['p2', 'p1', 'real'].map(c => rd(`resize-${c}.json`)).filter(Boolean);
for (const c of ['p2', 'p1', 'real']) for (const k of ['press-', 'keys-', 'menus-', 'resize-']) { const dir = path.join(OUT, k + c); if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) fs.copyFileSync(path.join(dir, f), path.join(PIC, f)); }
// the surveys again at another page size or in another theme (tests/walk/variant.js): only what is NOT so at 1920 x 1080 in Dark
const variants = fs.readdirSync(OUT).filter(f => /^variant-.*\.json$/.test(f)).map(f => rd(f)).filter(Boolean);
for (const v of variants) for (const r of v.rows) if (r.pic && r.picFrom) { try { fs.copyFileSync(r.picFrom, path.join(PIC, r.pic)); } catch {} }
// an earlier FINDINGS-7.md, cut into its lanes and their parts
const carry = (() => { const f = arg('--carry'); if (!f) return null; let t; try { t = fs.readFileSync(f, 'utf8'); } catch { return null; } const lanes = {}, sum = {}, batch = (/batch (\d+)/.exec(t.split('\n')[0]) || [])[1] || '?'; let lane = null, sub = null;
  for (const line of t.split('\n')) { const sm = /^\| (target survey|stillness survey|many survey|random walk) \|/.exec(line); if (sm && lane === null) { sum[sm[1]] = line; continue; }
    const m = /^## FOR LANE (\d|\?):/.exec(line); if (m) { lane = m[1] === '?' ? 0 : +m[1]; lanes[lane] = {}; sub = null; continue; }
    if (/^## /.test(line)) { lane = /^## What was looked at/.test(line) ? 'looked' : null; sub = null; if (lane) { lanes[lane] = { all: [] }; sub = 'all'; } continue; }
    if (lane === null) continue; const h = /^### (.*)$/.exec(line);
    if (h) { sub = /^Targets/.test(h[1]) ? 'targets' : /^Stillness/.test(h[1]) ? 'still' : /^Many/.test(h[1]) ? 'many' : /^The random walk/.test(h[1]) ? 'walk' : /^The pointer/.test(h[1]) ? 'pointer' : /^No hover hint/.test(h[1]) ? 'hint' : 'other'; lanes[lane][sub] = [line]; continue; }
    if (sub && lanes[lane][sub]) lanes[lane][sub].push(line); }
  return { lanes, sum, batch }; })();
const old = (lane, sub) => carry && carry.lanes[lane] && carry.lanes[lane][sub] ? carry.lanes[lane][sub] : null;
const kept = (lane, sub, why) => { const L = old(lane, sub); if (!L) return false; out(L[0] + ` - AS MEASURED FOR BATCH ${carry.batch} (${why})`); for (const l of L.slice(1)) out(l); if (L[L.length - 1] !== '') out(''); return true; };
const SAME = arg('--why') || 'not measured again: the build is the same';      // (--why "...": another reason, when the tables carried are of an older bundle)

out(`# FINDINGS OF LANE 7, THE ROBOT${arg('--batch') ? ' - batch ' + arg('--batch') : ''}`);
out('');
out(`Written by tests/walk/report.js on ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC from the build of \`${git}\` (branch pinmap), the plain page dist/p2-bench.html, Chromium at 1920 x 1080, scale 1.`);
out('Lane 7 changed no file of the app. Its tools are tests/walk/*.js on branch lane-7 (LANES\\lane-7.bundle); every table here is made again by running them.');
if (arg('--note')) { out(''); out(arg('--note')); }
out('');
out('THE PROGRAM IN EVERY RUN is demos/many/Cogs_In_One_Method (eight cogs in one method on the Virtual chips, seven on the real P1): its pins never move and its one variable is added 0, so its data stands still - paused and running.');
out('The real P1 is the simulated board of tests/p1-realdebug-checks.js (tests/fake-p2.js running src/p1sim.js on the wire).');
out('');
{ const extra = path.join(__dirname, 'NOTES.md'); if (fs.existsSync(extra)) { out(fs.readFileSync(extra, 'utf8').trim()); out(''); out('THE TABLES, LANE BY LANE, FOLLOW.'); out(''); } }
out('## What is in this file');
out('');
out('| survey | rule | what was measured | state |');
out('|---|---|---|---|');
const sumLine = (name, fresh, line) => out(fresh || !(carry && carry.sum[name]) ? line : carry.sum[name].replace(/\| [^|]*\|\s*$/, `| as in batch ${carry.batch} (${SAME}) |`));
sumLine('target survey', tfiles.length, `| target survey | B (and E, D) | ${tfiles.map(([c, d]) => `${CH[c]}: ${d.targets.length} targets`).join('; ') || 'not run'} | ${tfiles.length ? 'in this batch' : 'not yet'} |`);
sumLine('stillness survey', still.length, `| stillness survey | G | ${still.map(d => `${CH[d.chip]} ${d.state}: ${d.regions.length} windows and parts`).join('; ') || 'not run'}, ${still[0] ? still[0].ms / 1000 : 10} s each | ${still.length ? 'in this batch' : 'not yet'} |`);
sumLine('many survey', many.length, `| many survey | M | ${many.length ? many.map(d => CH[d.chip] + ': ' + d.checks.length + ' checks').join('; ') : 'eight cogs in one method, two windows of a kind, two of an add-on'} | ${many.length ? 'in this batch' : 'not yet'} |`);
out(`| random walk | L, A | ${walk ? walk.steps + ' steps in ' + walk.seeds.length + ' seeds (' + [...new Set(walk.seeds.map(s => Math.floor(s.seed / 1000) * 1000))].map(k => { const q = walk.seeds.filter(s => Math.floor(s.seed / 1000) * 1000 === k); return q[0].seed + ' to ' + q[q.length - 1].seed; }).join(', ') + '; ' + [...new Set(walk.seeds.map(s => CH[s.chip] || s.chip))].join(', ') + '), ' + walk.faults.length + ' different faults' : 'seeded; every step checked'} | ${walk ? 'in this batch' : 'not yet'} |`);
if (resizes.length) out(`| resize survey | A, L | every floating window opened at 1920 x 1080, left where it opens and dragged far right and low, and the page then made 1366 x 640, 1280 x 590 and 1024 x 700; the dock made wide and the page made smaller - ${resizes.map(d => CH[d.chip] + ': ' + d.rows.length + ' checks').join('; ')} | in this batch |`);
if (press.length) out(`| cell survey | A, B, F (and E, D, G) | the cells of Memory, the rows of the Hub, the Pin map's pins and the pin strip's pins pressed one by one - ${press.map(d => CH[d.chip] + ': ' + d.rows.length + ' checks').join('; ')} | in this batch |`);
if (keys.length) out(`| keys survey | J, K | every window's controls for the keyboard's focus, its order and its look; the four number forms in every number field - ${keys.map(d => CH[d.chip] + ': ' + d.rows.length + ' checks, ' + (d.fields || []).length + ' number fields').join('; ')} | in this batch |`);
if (menus.length) out(`| menu survey | C | a right click on one of each kind of thing in every window: the browser's menu refused, the app's own menu whole and shut by Esc - ${menus.map(d => CH[d.chip] + ': ' + d.rows.length + ' checks').join('; ')} | in this batch |`);
for (const v of variants) out(`| the target survey again: ${v.label} | B | ${v.said || ''} | in this batch |`);
out('');
out('HOW TO READ A TARGET\'S LINE. "pressed" is the box a press counts in, in CSS pixels at scale 1 (a switch\'s box is its label\'s). The faults:');
out('- **dead margin** - the target stands alone in a box that has an edge, a ground or a hover look, and a press in that box beside the target counts for nothing (rule B: "no dead margin between a thing\'s edge and where a press counts").');
out('- **covered / corner covered** - something else is under its middle / under one of its corners (2 px in from the corner, or inside the round of a round corner).');
out('- **cut off** - part of it is outside a box that hides what overflows, with no scroll bar to reach it. **off the page** - outside the page.');
out('- **small** - under 20 px wide or high (a field under 18 high). **thin handle** - a divider under 6 px. The rule says 20; many are 18 or 19: they are listed, shortest first, and the lane decides.');
out('A fault that is the same on several chips is one line (the chips are named). A picture has the faulty targets boxed: red for dead, covered or cut; yellow for small.');
out('THE PICTURES: every one named in a table is in LANES\\lane-7-pictures.zip; the few that the first list above speaks of are also loose in LANES\\lane-7-pictures\\.');
out('');

for (const lane of [2, 3, 4, 5, 6, 0]) {
  const rows = tl.filter(g => g.lane === lane), sr = [], sc = [];
  for (const d of still) { for (const r of d.regions) if (r.lane === lane && r.n) sr.push({ d, r }); for (const c of d.canvases) if (c.lane === lane && c.draws > 2 && !(c.what === 'canvas.s2e-canvas' && c.draws <= d.ms / 450) && !(c.what === 'canvas.s2e-minimap' && c.draws <= d.ms / 450)) sc.push({ d, c }); }
  const mrows = many.flatMap(d => d.checks.filter(c => c.lane === lane && !c.ok).map(c => ({ d, c }))), wrows = walk ? walk.faults.filter(f => (f.lane || 0) === lane) : [];
  const pall = press.flatMap(d => d.rows.filter(r => r.lane === lane).map(r => ({ d, r }))), kall = keys.concat(menus).flatMap(d => d.rows.filter(r => r.lane === lane).map(r => ({ d, r }))), vall = variants.flatMap(v => v.rows.filter(r => r.lane === lane).map(r => ({ v, r }))), rall = resizes.flatMap(d => d.rows.filter(r => r.lane === lane).map(r => ({ d, r })));
  if (!rows.length && !sr.length && !sc.length && !mrows.length && !wrows.length && !pall.length && !rall.length && !kall.length && !vall.length && lane === 0 && !(carry && carry.lanes[0])) continue;
  out(`## FOR LANE ${lane || '?'}: ${LANES[lane]}`); out('');
  // rule B
  if (!tfiles.length && kept(lane, 'targets', SAME)) { /* carried */ } else {
  out(`### Targets (rule B) - ${rows.reduce((a, g) => a + g.n, 0)} faults in ${rows.length} lines`); out('');
  if (!rows.length) out(tfiles.length ? 'None found.' : 'Not run yet.');
  else { out('| window | target | fault | pressed | chips | n | picture |'); out('|---|---|---|---|---|---|---|');
    for (const g of rows) { const tx = [...g.texts].filter(Boolean), txt = tx.slice(0, 9).map(t => '"' + t + '"').join(', ') + (tx.length > 9 ? ` ... (${tx.length})` : '');
      const detail = g.f === 'dead margin' ? g.note : /covered/.test(g.f) ? `${g.at ? 'at ' + g.at + ': ' : ''}under ${g.by}` : g.f === 'cut off' ? `${g.note}` : '';
      const win = g.win === 'every window\'s title bar' ? `every window's title bar (${g.wins.size} windows)` : g.win;
      out(`| ${esc(win)} | \`${esc(g.what)}\` ${esc(txt)} | **${g.f}**${detail ? ': ' + esc(detail) : ''} | ${g.size} | ${[...g.chips].map(c => CH[c]).join(', ')} | ${g.n} | ${picOf(g) ? '`' + picOf(g) + '`' : ''} |`); } }
  out(''); }
  // the same survey at another size or in another theme: what is not so at 1920 x 1080 in Dark
  const quiet = [];
  for (const v of variants) { const L = vall.filter(x => x.v === v); out(`### Targets again: ${v.label} - what is not so at 1920 x 1080 in the Dark theme`); out('');
    if (!L.length) { md.pop(); md.pop(); quiet.push(v.label); continue; } out('| window | target | fault here | pressed | chips | picture |'); out('|---|---|---|---|---|---|');
    for (const { r } of L) out(`| ${esc(r.win)} | ${esc(r.what)} | ${esc(r.fault)} | ${esc(r.size || '')} | ${esc(r.chips || '')} | ${r.pic ? '`' + r.pic + '`' : ''} |`); out(''); }
  if (quiet.length) { out(`The target survey again ${quiet.join('; ')}: nothing in this lane that is not so at 1920 x 1080 in Dark.`); out(''); }
  // rule G
  if (!still.length && kept(lane, 'still', SAME)) { /* carried */ } else {
  out('### Stillness (rule G) - changes counted by a MutationObserver in ten seconds'); out('');
  if (!sr.length && !sc.length) out(still.length ? 'Every window and part of this lane that was watched counted nothing.' : 'Not run yet.');
  else { const held = sr.filter(x => x.d.state === 'held'), run = sr.filter(x => x.d.state === 'running');
    const table = (list, head) => { if (!list.length) return; out(head); out(''); out('| window | chip | changes | of which | where (the elements written most) | attributes |'); out('|---|---|---|---|---|---|');
      for (const { d, r } of list.sort((a, b) => b.r.n - a.r.n)) out(`| ${esc(r.name)} | ${CH[d.chip]} | **${r.n}** | ${Object.entries(r.kinds).filter(k => k[1]).map(k => k[1] + ' ' + (k[0] === 'childList' ? 'children' : k[0] === 'characterData' ? 'text' : 'attributes')).join(', ')} | ${esc(r.where.map(w => '`' + w[0] + '` ' + w[1]).join(', '))} | ${esc(r.attrs.map(w => w[0] + ' ' + w[1]).join(', '))} |`); out(''); };
    table(held, '**HELD (the Virtual chips paused, the real P1 stopped at a breakpoint): nothing may change. Each line is a fault.**');
    table(run, '**RUNNING (the same program; its data stands still, only the clock and the instruction count move): what is written while nothing a person reads has changed. A line that shows a clock is right to move; the others are writes of the same thing.**');
    if (sc.length) { out('**CANVASES** (a canvas says nothing to a MutationObserver: its redraws were counted; the editor\'s cursor blink, 19 in ten seconds, is left out)'); out(''); out('| window | canvas | chip | state | redraws in 10 s |'); out('|---|---|---|---|---|');
      for (const { d, c } of sc.sort((a, b) => b.c.draws - a.c.draws)) out(`| ${esc(c.name)} | \`${c.what}\` | ${CH[d.chip]} | ${d.state} | **${c.draws}** |`); out(''); } }
  const zero = [...new Set(still.filter(d => d.state === 'held').flatMap(d => d.regions.filter(r => r.lane === lane && !r.n).map(r => r.name)))].filter(n => !sr.some(x => x.d.state === 'held' && x.r.name === n));
  if (zero.length) { out(`At zero while held, on every chip watched: ${zero.join(', ')}.`); out(''); } }
  // pressed one by one (rules A, B, F) and the keys (J, K): the checks that fail, in a table; those that hold, counted and named
  const checks = (all, head, what) => { if (!all.length) return; const bad = all.filter(x => x.r.fault), good = all.filter(x => !x.r.fault); out(head); out('');
    out(`${good.length} of ${all.length} checks hold${bad.length ? '; these do not:' : '.'}`); out('');
    if (bad.length) { out(`| ${what} | what was tried | what happened | chip | picture |`); out('|---|---|---|---|---|');
      const seen = new Map(); for (const x of bad) { const k = x.r.win.replace(/ \((the )?(Virtual P[12]|real P1)\)/, '') + '|' + x.r.what.replace(/\((the )?(Virtual P[12]|real P1)\)/g, '').replace(/\d+/g, '#') + '|' + x.r.fault.replace(/\d+/g, '#').slice(0, 50), o = seen.get(k); if (o) { o.chips.add(CH[x.d.chip]); continue; } seen.set(k, { x, chips: new Set([CH[x.d.chip]]) }); }
      for (const { x, chips } of seen.values()) out(`| ${esc(x.r.win)} | ${esc((x.r.rule ? '(' + x.r.rule + ') ' : '') + x.r.what)} | ${esc(x.r.fault)} | ${[...chips].join(', ')} | ${x.r.pic ? '`' + x.r.pic + '`' : ''} |`); out(''); }
    if (good.length) { const by = new Map(); for (const x of good) { const k = x.r.what.replace(/ ?\((the )?(Virtual P[12]|real P1)\)/g, '').replace(/\s+/g, ' ').replace(/ - \d+ cells x 5 points = \d+ presses/, ''); if (!by.has(k)) by.set(k, new Set()); by.get(k).add(CH[x.d.chip]); }
      out('What holds:'); for (const [k, c] of by) out(`- ${k.trim()} [${[...c].join(', ')}]`); out(''); } };
  checks(pall, '### Pressed one by one (rules A, B, F) - the cells of the tables that listen as a whole, and the pins drawn in a canvas', 'window');
  checks(rall, '### The page made smaller under what is open (rules A, L) - every window at 1366 x 640, 1280 x 590 and 1024 x 700', 'window');
  checks(kall, '### The keyboard alone (rule J), what is typed (rule K)' + (menus.length ? ' and the right click (rule C)' : ''), 'window');
  const mall = many.flatMap(d => d.checks.filter(c => c.lane === lane));
  if (!many.length) kept(lane, 'many', SAME);
  if (mall.length && !mrows.length) { out('### Many (rule M)'); out(''); out(`All ${mall.length} checks hold (${[...new Set(mall.map(c => c.setup.replace(/\(line \d+\)/, '').replace(/\d+/g, 'n').slice(0, 70)))].slice(0, 6).join('; ')} ...).`); out(''); }
  if (mrows.length) { out('### Many (rule M)'); out(''); out(`${mall.length - mrows.length} of ${mall.length} checks hold; these do not:`); out(''); out('| what was set up | fault | chip | picture |'); out('|---|---|---|---|'); for (const { d, c } of mrows) out(`| ${esc(c.setup)} | ${esc(c.fault)} | ${CH[d.chip]} | ${c.pic ? '`' + c.pic + '`' : ''} |`); out(''); }
  if (wrows.length) { out('### The random walk'); out(''); out('To play one again: `node tests/walk/walk.js --seed SEED --steps STEP --chip CHIP` (the same build, the same steps; chip real is the real P1\'s debugger on the simulated board).'); out(''); out('| fault | what | first met: chip seed . step | met | the steps before it | picture |'); out('|---|---|---|---|---|---|'); for (const f of wrows) out(`| **${esc(f.rule)}** | ${esc(f.what + (f.note ? ': ' + f.note : ''))} | ${f.chip} ${f.seed} . ${f.step} | ${f.times} times in ${f.seeds.length} seed${f.seeds.length > 1 ? 's' : ''} | ${esc((f.last || []).slice(-5).map(x => x.replace(/ at \d+,\d+$/, '')).join(' > '))} | ${f.pic ? '`' + f.pic + '`' : ''} |`); out(''); }
  if (walk && old(lane, 'walk')) { const L = old(lane, 'walk'); out(`### The random walk of batch ${carry.batch} (other seeds, the same build: its lines stand)`); for (const l of L.slice(1)) out(l); if (L[L.length - 1] !== '') out(''); }
  // rules E and D, short
  const pt = Object.values(pointer).filter(p => p.lane === lane), nh = Object.values(nohint).filter(p => p.lane === lane);
  if (!tfiles.length) { kept(lane, 'pointer', SAME); kept(lane, 'hint', SAME); }
  if (pt.length) { out('### The pointer (rule E): a thing that is pressed and does not show the hand'); out(''); for (const p of pt) out(`- ${p.win}: \`${p.what}\` (${p.kind}) ${[...p.texts].filter(Boolean).slice(0, 5).map(t => '"' + t + '"').join(', ')}${p.texts.size > 5 ? ` ... (${p.texts.size})` : ''} - the pointer is \`${p.cur}\` [${[...p.chips].map(c => CH[c]).join(', ')}]`); out(''); }
  if (nh.length) { out('### No hover hint (rule D: "a hover says what a press will do")'); out(''); for (const p of nh) out(`- ${p.win}: \`${p.what}\` ${[...p.texts].filter(Boolean).slice(0, 6).map(t => '"' + t + '"').join(', ')}${p.texts.size > 6 ? ` ... (${p.texts.size})` : ''} [${[...p.chips].map(c => CH[c]).join(', ')}]`); out(''); }
}
out('## What was looked at'); out('');
if (!tfiles.length && old('looked', 'all')) for (const l of old('looked', 'all')) { if (l.trim() && !/^(No page error|PAGE ERRORS)/.test(l)) out(l); }
else for (const lane of [2, 3, 4, 5, 6]) out(`- lane ${lane}: ${[...(surveyed[lane] || [])].sort().join(', ') || 'nothing yet'}`);
if (unnamed.size) out(`- floating things the robot could not name (told here so that they get a lane): ${[...unnamed].join(', ')}`);
const errs = [...tfiles.map(x => x[1]), ...still, ...press, ...keys, ...menus, ...resizes].flatMap(d => (d.errs || []).concat(d.cons || []));
out(''); out(errs.length ? `PAGE ERRORS DURING THE SURVEYS (rule L): ${[...new Set(errs)].slice(0, 12).map(e => '`' + e.slice(0, 160) + '`').join('; ')}` : 'No page error and no console error during the surveys (rule L).');
fs.writeFileSync(path.join(OUT, 'FINDINGS-7.md'), md.join('\n') + '\n');
console.log(`wrote ${path.join(OUT, 'FINDINGS-7.md')}: ${md.length} lines, ${tl.length} target lines, ${fs.readdirSync(PIC).length} pictures`);
