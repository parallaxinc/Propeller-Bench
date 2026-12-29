// ─────────────────────────────────────────────────────────────
//  THE SOAK (lane 10, 25 Dec 2026): one unit of the suite, N times, alone or while the machine is loaded - and
//  HOW MANY OF N FAILED, AND WHICH CHECK. A unit that fails beside others and passes alone costs every lane a
//  second run and hides a real failure behind "it is only the load"; this is how such a unit is found, its cause
//  narrowed, and its mend proved.
//
//    node tests/flake/soak.js UNIT [UNIT ...]     each unit N times under load, then the table
//      --n 20           how many runs of each (default 20 under load, 5 with --alone)
//      --alone          nothing beside it (the other half of the rule below)
//      --loops 2        the load: this many busy loops beside it (default: one per processor; 0: none - for two soaks
//                       started side by side, each the other's load, as two parts of the suite are)
//      --beside NAME    the load: this unit running beside it, again and again (in place of the busy loops)
//      --both           first --alone (5), then under load (20): the whole verdict in one go
//      --stop           stop a unit's runs at its first failure (to look at the log at once)
//      --json FILE      the table as JSON too (the report's numbers)
//      --keep           keep every run's log, not only a failed run's
//    A unit is a module's file name without .js, or a section of run.js (as node tests/fast.js --only takes them).
//
//  THE RULE (LANES/LANE-10.md): a unit is FLAKY when it fails at least once in 20 under load and never in 5 alone.
//  One that fails alone too is not the load's: it fails by chance - a race in the test itself, or a fault of the app
//  (the first three soaked were of this kind: one run in five to ten, alone). MENDED is 0 of 20 under load and 0 of
//  3 alone.
//
//  It runs a unit exactly as tests/fast.js does (node tests/run.js with RUN_MODULES / RUN_SECTIONS and RUN_REPORT),
//  so what fails here is what fails there. It builds nothing: npm run build:web first. It changes no file of the
//  repository; the logs go to the system's temporary folder, and their place is printed.
//  A busy loop is a process that does nothing but count: with one per processor the unit's own node, the browser
//  and the simulators' workers get a share of the machine instead of all of it - which is what a part of the suite
//  running beside it does, without that part's own chances.
// ─────────────────────────────────────────────────────────────
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..', '..'), T = path.join(ROOT, 'tests');
const argv = process.argv.slice(2);
const flag = n => { const i = argv.indexOf('--' + n); if (i < 0) return false; argv.splice(i, 1); return true; };
const val = n => { const i = argv.indexOf('--' + n); if (i < 0) return undefined; return argv.splice(i, 2)[1]; };
const ALONE = flag('alone'), BOTH = flag('both'), STOP = flag('stop'), KEEP = flag('keep');
const N = +(val('n') || 0), LOOPS = val('loops'), BESIDE = val('beside'), JSON_OUT = val('json');
const units = argv.filter(a => !a.startsWith('--'));

// the units, read from run.js as fast.js reads them
const RUN = fs.readFileSync(path.join(T, 'run.js'), 'utf8');
const MODULES = [...RUN.matchAll(/unit\('\.\/([a-z0-9-]+)\.js'\)/g)].map(m => m[1]);
const SECTIONS = [...RUN.matchAll(/^  if \(sec\('([^']+)'/gm)].map(m => m[1]);
const sectionsJson = (() => { try { return JSON.parse(fs.readFileSync(path.join(T, 'sections.json'), 'utf8')); } catch { return {}; } })();
const kindOf = u => MODULES.includes(u) ? 'module' : SECTIONS.includes(u) ? 'section' : null;
// a section that leans on the ones before it runs with them (fast.js does the same when it tries a failure again)
const withLeans = u => { if (kindOf(u) !== 'section' || sectionsJson[u] !== false) return [u]; const i = SECTIONS.indexOf(u); let j = i; while (j > 0 && sectionsJson[SECTIONS[j]] === false) j--; return SECTIONS.slice(j, i + 1); };

if (!units.length || units.some(u => !kindOf(u)) || (BESIDE && !kindOf(BESIDE))) {
  const bad = units.concat(BESIDE || []).filter(u => !kindOf(u));
  console.log((bad.length ? 'not units: ' + bad.join(', ') + '\n' : '') + 'node tests/flake/soak.js UNIT [UNIT ...] [--n 20] [--alone | --both] [--loops 2 | --beside UNIT] [--stop] [--json FILE]');
  process.exit(2);
}
if (!fs.existsSync(path.join(ROOT, 'dist', 'p2-bench.html'))) { console.log('no dist/p2-bench.html: npm run build:web first'); process.exit(2); }

const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-soak-'));
let seq = 0;
const envFor = us => { const env = { ...process.env }; const secs = us.filter(u => kindOf(u) === 'section'), mods = us.filter(u => kindOf(u) === 'module');
  if (secs.length) env.RUN_SECTIONS = secs.join(','); else env.RUN_NO_SECTIONS = '1'; if (mods.length) env.RUN_MODULES = mods.join(','); else env.RUN_NO_MODULES = '1'; return env; };
// one run of a unit -> { failed, fails: [labels], s, log }
function runOnce(unit, tag) {
  const id = ++seq, log = path.join(OUT, `${unit.replace(/\W+/g, '_')}-${tag}-${id}.log`), rep = log.replace(/\.log$/, '.json');
  const us = withLeans(unit), env = { ...envFor(us), RUN_REPORT: rep }, t0 = Date.now();
  return new Promise(res => {
    const out = fs.openSync(log, 'w');
    const p = spawn(process.execPath, ['tests/run.js'], { cwd: ROOT, env, stdio: ['ignore', out, out] });
    p.on('close', code => {
      fs.closeSync(out); const s = +((Date.now() - t0) / 1000).toFixed(1);
      let r = null; try { r = JSON.parse(fs.readFileSync(rep, 'utf8')); } catch {}
      const mine = r && r.units.find(x => x.name === unit);
      let fails, checks = 0;
      if (mine) { fails = mine.fails.slice(); checks = mine.checks; if (mine.failed && !fails.length) fails = ['(failed, with no label)']; }
      else fails = ['(no report: the run ended with code ' + code + ')'];
      // the detail printed under a failed check (what it read) is the best clue: keep the first lines of each
      const text = fs.readFileSync(log, 'utf8'), details = {};
      text.split('\n').forEach((l, i, a) => { const m = /^\s*✗ (.*)$/.exec(l); if (m && a[i + 1] && /^\s{6}/.test(a[i + 1])) details[m[1].slice(0, 160)] = a[i + 1].trim().slice(0, 400); });
      try { fs.unlinkSync(rep); } catch {}
      if (!fails.length && !KEEP) { try { fs.unlinkSync(log); } catch {} }
      res({ failed: fails.length > 0, fails, details, s, checks, log: fails.length || KEEP ? log : null });
    });
  });
}
// the load: busy loops, or another unit again and again -> a function that takes it away
function load() {
  const kids = []; let on = true;
  if (BESIDE) { const again = () => { if (!on) return; const p = spawn(process.execPath, ['tests/run.js'], { cwd: ROOT, env: envFor(withLeans(BESIDE)), stdio: 'ignore' }); kids[0] = p; p.on('close', again); }; again(); }
  else { const n = (LOOPS !== undefined && /^\d+$/.test(LOOPS) ? +LOOPS : os.cpus().length); for (let i = 0; i < n; i++) kids.push(spawn(process.execPath, ['-e', 'for(;;){}'], { stdio: 'ignore' })); }
  return () => { on = false; for (const k of kids) { try { k.kill('SIGKILL'); } catch {} } if (BESIDE) unlink(); };
}
// A unit stopped in the middle can leave a helper behind (helper-checks: the `bench link` that `bench send --link` starts in
// a process of its own, on the ports every page dials) and the next unit's page would link to it: it is ended, as that
// unit itself ends it (`bench unlink`), when a unit that ran beside is stopped.
function unlink() { const { spawnSync } = require('child_process'), helper = path.join(ROOT, 'tools', 'bench-mcp.js'); if (!fs.existsSync(helper)) return;
  for (let i = 0; i < 6; i++) { const r = spawnSync(process.execPath, [helper, 'unlink'], { encoding: 'utf8', timeout: 20000 }); if (!/"stopped":\s*true/.test(r.stdout || '')) break; } }
const med = a => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };
async function soak(unit, n, loaded) {
  const tag = loaded ? 'load' : 'alone', off = loaded ? load() : () => {};
  const by = new Map(), secs = [], logs = []; let bad = 0, done = 0, checks = 0, detail = {};
  process.stdout.write(`  ${unit} ${loaded ? 'under load' : 'alone'}: `);
  try { for (let k = 0; k < n; k++) { const r = await runOnce(unit, tag); done++; secs.push(r.s); checks = Math.max(checks, r.checks);
    process.stdout.write(r.failed ? 'F' : '.');
    if (r.failed) { bad++; logs.push(r.log); for (const f of new Set(r.fails)) by.set(f, (by.get(f) || 0) + 1); Object.assign(detail, r.details); if (STOP) break; } } }
  finally { off(); }
  console.log(`  ${bad} of ${done} failed (${Math.min(...secs)} / ${med(secs)} / ${Math.max(...secs)} s)`);
  return { unit, loaded, n: done, failed: bad, checks, s: { min: Math.min(...secs), med: med(secs), max: Math.max(...secs) }, by: [...by].sort((a, b) => b[1] - a[1]).map(([check, times]) => ({ check, times, read: detail[check] })), logs };
}

(async () => {
  const stop = () => process.exit(130); process.on('SIGINT', stop); process.on('SIGTERM', stop);
  console.log(`the soak: ${units.join(', ')} - ${os.cpus().length} processors; the load is ${BESIDE ? 'the unit ' + BESIDE + ' beside it' : ((LOOPS !== undefined && /^\d+$/.test(LOOPS) ? +LOOPS : os.cpus().length)) + ' busy loops'}`);
  const rows = [];
  for (const u of units) {
    const row = { unit: u };
    if (ALONE || BOTH) row.alone = await soak(u, N && ALONE ? N : 5, false);
    if (!ALONE) row.load = await soak(u, N || 20, true);
    row.verdict = row.load && row.alone ? (row.alone.failed ? 'FAILS ALONE TOO (chance, not the load: a race in the test, or a fault of the app)' : row.load.failed ? 'FLAKY' : 'HOLDS')
      : row.load ? (row.load.failed ? 'fails under load' : 'holds under load') : (row.alone.failed ? 'fails alone' : 'holds alone');
    rows.push(row);
  }
  console.log('\nunit                             alone        under load    verdict');
  for (const r of rows) {
    const f = x => x ? `${x.failed} of ${x.n}`.padEnd(13) : '-'.padEnd(13);
    console.log(`${r.unit.padEnd(32)} ${f(r.alone)}${f(r.load)} ${r.verdict}`);
    for (const x of [r.alone, r.load]) if (x) for (const b of x.by) console.log(`    ${String(b.times).padStart(2)} x  ${x.loaded ? 'load ' : 'alone'}  ${b.check}${b.read ? '\n            read: ' + b.read : ''}`);
  }
  const anyLog = rows.some(r => [r.alone, r.load].some(x => x && x.logs.length));
  if (anyLog || KEEP) console.log(`(the failed runs' output: ${OUT})`); else { try { fs.rmdirSync(OUT); } catch {} }
  if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify({ at: new Date().toISOString(), processors: os.cpus().length, load: BESIDE ? 'beside ' + BESIDE : 'busy loops', rows }, null, 1));
  process.exit(rows.some(r => (r.load && r.load.failed) || (r.alone && r.alone.failed)) ? 1 : 0);
})();
