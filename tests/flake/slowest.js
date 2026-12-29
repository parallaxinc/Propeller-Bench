// ─────────────────────────────────────────────────────────────
//  THE SLOWEST UNITS AND WHAT THEY SPEND THEIR TIME ON (lane 10, 25 Dec 2026).
//    node tests/flake/slowest.js            the ten slowest units of tests/timings.json, each run once, alone
//    node tests/flake/slowest.js --n 15     the fifteen slowest          --plan   which they are, and run nothing
//    node tests/flake/slowest.js a,b,c      these units
//    --json FILE    the table as JSON too
//  For each: its seconds, the seconds it SLEPT for a fixed time (page.waitForTimeout: every run pays them whether
//  the page needed them or not), the seconds it WAITED FOR A THING (waitForFunction and its kin), what is left
//  (work: the page, the compilers, the chips), and the lines of the test that sleep most - tests/flake/sleep-meter.js
//  does the counting. A fixed sleep that could be a wait is time every stage pays, and the first to be too short
//  under load. Builds nothing (npm run build:web first), changes no file; silicon and tq load no page and are left out.
// ─────────────────────────────────────────────────────────────
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..'), T = path.join(ROOT, 'tests');
const argv = process.argv.slice(2);
const flag = n => { const i = argv.indexOf('--' + n); if (i < 0) return false; argv.splice(i, 1); return true; };
const val = n => { const i = argv.indexOf('--' + n); if (i < 0) return undefined; return argv.splice(i, 2)[1]; };
const PLAN = flag('plan'), N = +(val('n') || 10), JSON_OUT = val('json');
const RUN = fs.readFileSync(path.join(T, 'run.js'), 'utf8');
const MODULES = [...RUN.matchAll(/unit\('\.\/([a-z0-9-]+)\.js'\)/g)].map(m => m[1]), SECTIONS = [...RUN.matchAll(/^  if \(sec\('([^']+)'/gm)].map(m => m[1]);
const sectionsJson = (() => { try { return JSON.parse(fs.readFileSync(path.join(T, 'sections.json'), 'utf8')); } catch { return {}; } })();
const kindOf = u => MODULES.includes(u) ? 'module' : SECTIONS.includes(u) ? 'section' : null;
const withLeans = u => { if (kindOf(u) !== 'section' || sectionsJson[u] !== false) return [u]; const i = SECTIONS.indexOf(u); let j = i; while (j > 0 && sectionsJson[SECTIONS[j]] === false) j--; return SECTIONS.slice(j, i + 1); };
const timings = (() => { try { return JSON.parse(fs.readFileSync(path.join(T, 'timings.json'), 'utf8')).units; } catch { return []; } })();
const named = argv.filter(a => !a.startsWith('--')).join(',').split(',').map(s => s.trim()).filter(Boolean);
const units = named.length ? named : timings.filter(u => kindOf(u.name)).sort((a, b) => b.s - a.s).slice(0, N).map(u => u.name);
const bad = units.filter(u => !kindOf(u)); if (bad.length) { console.log('not units (of a page): ' + bad.join(', ')); process.exit(2); }
const was = u => (timings.find(x => x.name === u) || {}).s;
if (PLAN) { for (const u of units) console.log(u.padEnd(32) + (was(u) === undefined ? '' : String(was(u)).padStart(7) + ' s in tests/timings.json')); process.exit(0); }
if (!fs.existsSync(path.join(ROOT, 'dist', 'p2-bench.html'))) { console.log('no dist/p2-bench.html: npm run build:web first'); process.exit(2); }

const rows = [], tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-slowest-'));
for (const u of units) {
  const us = withLeans(u), env = { ...process.env, RUN_REPORT: path.join(tmp, 'r.json'), SLEEP_METER: path.join(tmp, 'm.json') };
  const secs = us.filter(x => kindOf(x) === 'section'), mods = us.filter(x => kindOf(x) === 'module');
  if (secs.length) env.RUN_SECTIONS = secs.join(','); else env.RUN_NO_SECTIONS = '1'; if (mods.length) env.RUN_MODULES = mods.join(','); else env.RUN_NO_MODULES = '1';
  for (const f of [env.RUN_REPORT, env.SLEEP_METER]) { try { fs.unlinkSync(f); } catch {} }
  spawnSync(process.execPath, ['--require', path.join(__dirname, 'sleep-meter.js'), 'tests/run.js'], { cwd: ROOT, env, stdio: 'ignore' });
  let r = null, m = null; try { r = JSON.parse(fs.readFileSync(env.RUN_REPORT, 'utf8')); m = JSON.parse(fs.readFileSync(env.SLEEP_METER, 'utf8')); } catch {}
  const mine = r && r.units.find(x => x.name === u);
  if (!mine || !m) { rows.push({ unit: u, error: 'no report' }); console.log(u.padEnd(32) + ' (no report)'); continue; }
  const sites = Object.entries(m.sites).map(([at, v]) => ({ at, n: v.n, s: +(v.ms / 1000).toFixed(1) })).sort((a, b) => b.s - a.s);
  const row = { unit: u, s: mine.s, checks: mine.checks, failed: mine.failed, sleeps: m.sleeps, slept_s: +(m.sleep_ms / 1000).toFixed(1), waits: m.waits, waited_s: +(m.wait_ms / 1000).toFixed(1), sites: sites.slice(0, 5) };
  row.rest_s = +(row.s - row.slept_s - row.waited_s).toFixed(1); rows.push(row);
  console.log(`${u.padEnd(32)}${String(row.s).padStart(7)} s   slept ${String(row.slept_s).padStart(6)} s in ${String(row.sleeps).padStart(4)}   waited ${String(row.waited_s).padStart(6)} s in ${String(row.waits).padStart(4)}   rest ${String(row.rest_s).padStart(6)} s${row.failed ? '   (' + row.failed + ' FAILED)' : ''}`);
  for (const x of row.sites.slice(0, 3)) console.log(`      ${String(x.s).padStart(6)} s  ${String(x.n).padStart(4)} x  ${x.at}`);
}
if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify({ at: new Date().toISOString(), rows }, null, 1));
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
