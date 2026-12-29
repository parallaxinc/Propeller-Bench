// A whole Spin2 program both ways through the app's own test_program (DEBUG on): the DEBUG text compared.
// node tools/spasm/p2/dbg.js file.spin2 [clocks] [-v]      module: debugBoth(file, clocks) -> { same, a, b, pasm }
const fs = require('fs'), path = require('path'), os = require('os'); const B = require('../../bench-headless.js'); const { compile } = require('./gen.js'); const { filesOf } = require('./cc.js');
const clean = s => String(s || '').split('\n').filter(l => !/^Cog\d\s+INIT /.test(l)).join('\n');
async function debugBoth(f, clocks, copts) {
  const files = filesOf(f), name = path.basename(f); const r = compile(files, name, Object.assign(process.env.PACK ? { pack: true } : {}, copts || {}));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spasm2-')); for (const [n, t] of Object.entries(files)) fs.writeFileSync(path.join(dir, n), t, 'latin1');
  for (const n of fs.readdirSync(path.dirname(f))) if (!/\.spin2$/i.test(n) && fs.statSync(path.join(path.dirname(f), n)).isFile()) fs.copyFileSync(path.join(path.dirname(f), n), path.join(dir, n));
  const outName = name.replace(/\.spin2$/i, '') + '_PASM.spin2'; fs.writeFileSync(path.join(dir, outName), r.pasm, 'latin1');
  const bench = B.create({ dir }); const run = async n => { const x = await bench.tool('test_program', { file: n, clocks: clocks || 20e6 }); return typeof x === 'string' ? JSON.parse(x) : x; };
  const a = await run(name), b = await run(outName);
  // programs run on: the faster one gets further, so one text must be the start of the other (whole lines)
  const la = clean(a.debugOutput).split('\n').slice(0, -1), lb = clean(b.debugOutput).split('\n').slice(0, -1), nmin = Math.min(la.length, lb.length);
  const pre = nmin > 0 && la.slice(0, nmin).join('\n') === lb.slice(0, nmin).join('\n') && !a.debugOutputTruncated && !b.debugOutputTruncated;
  return { same: pre && !!a.compiled && !!b.compiled, lines: nmin, a, b, pasm: r.pasm, report: r.report, ta: clean(a.debugOutput), tb: clean(b.debugOutput) };
}
module.exports = { debugBoth, clean };
if (require.main === module) (async () => { let r; try { r = await debugBoth(process.argv[2], +process.argv[3] || 20e6); } catch (e) { console.log('ERROR', e.message); process.exit(1); } console.log(r.same ? 'THE SAME DEBUG OUTPUT, ' + r.lines + ' lines' : 'DIFFERENT', '(' + r.ta.split('\n').length + ' lines / ' + r.tb.split('\n').length + ')');
  if (!r.a.compiled || !r.b.compiled) console.log(JSON.stringify(r.a).slice(0, 300), '\n', JSON.stringify(r.b).slice(0, 600));
  if (!r.same || process.argv.includes('-v')) { const A = r.ta.split('\n'), Bb = r.tb.split('\n'); let k = 0; while (k < A.length && A[k] === Bb[k]) k++; console.log('first difference at line', k, '\n  bytecode: ' + A.slice(k, k + 3).join(' / ') + '\n  compiled: ' + Bb.slice(k, k + 3).join(' / ')); }
  process.exit(0); })();
