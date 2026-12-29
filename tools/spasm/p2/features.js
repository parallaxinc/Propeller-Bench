// The feature programs in tools/spasm/p2/t both ways (memory compared): node tools/spasm/p2/features.js
const fs = require('fs'), path = require('path'); const { both } = require('./diff.js'); const T = path.join(__dirname, 't');
(async () => { let bad = 0; const rd = f => fs.readFileSync(f, 'latin1');
  for (const n of fs.readdirSync(T).sort()) { const p = path.join(T, n); let r;
    if (fs.statSync(p).isDirectory()) { const extra = {}; for (const m of fs.readdirSync(p)) if (m !== 't.spin2') extra[m] = rd(path.join(p, m)); r = await both(rd(path.join(p, "t.spin2")), { extra, n: 250, max: 600e6 }); }
    else for (const copts of [{}, { hub: 'all', noRegVars: true, calla: true }]) { r = await both(rd(p), { n: 16, copts: Object.assign(/lowregs/.test(n) ? { pack: false } : {}, copts) }); if (!r.ok) break; }
    if (!r.ok) bad++; console.log(n.padEnd(24) + (r.ok ? 'the same' : 'DIFFERENT ' + (r.error || r.invalid || r.diffs.join(' | ')))); }
  console.log(bad ? bad + ' DIFFERENT' : 'all the same'); process.exit(bad ? 1 : 0); })();
