// node tools/spasm/p2/corpus.js dir [dir...]  - every .spin2 there through the compiler and then PNut-TS: what compiles, what stops it
const fs = require('fs'), path = require('path'); const H = require('./harness.js'); const { compile } = require('./gen.js');
(async () => { const all = {}; for (const d of process.argv.slice(2)) for (const n of fs.readdirSync(d)) if (/\.spin2$/i.test(n)) all[n] = require('./cc.js').readText(path.join(d, n));
  const BIN = {}; for (const d of process.argv.slice(2)) for (const f of fs.readdirSync(d)) if (!/\.spin2$/i.test(f) && fs.statSync(path.join(d, f)).isFile()) BIN[f] = fs.readFileSync(path.join(d, f));
  const why = {}; let ok = 0, n = 0; const good = [];
  for (const name of Object.keys(all).sort()) { if (!/^\s*PUB\b/im.test(all[name])) continue; n++; let r;
    try { r = compile(all, name, {}); } catch (e) { const k = String(e.message).replace(/^.*?: line \d+: /, '').replace(/"[^"]*"/g, '"x"').slice(0, 70); (why[k] = why[k] || []).push(name); continue; }
    try { await H.compile(name, r.pasm, BIN, { debug: true }); ok++; good.push(name + ' (' + r.report.methods.length + ' methods, ' + r.report.registers + ' regs)'); } catch (e) { const k = 'PNut: ' + String(e.message).replace(/^.*error:/, '').slice(0, 60); (why[k] = why[k] || []).push(name); if (process.env.KEEP) fs.writeFileSync('/tmp/corpus-' + name, r.pasm); } }
  console.log(ok + ' of ' + n + ' compile and assemble'); if (process.argv.includes) console.log(good.join('\n'));
  for (const [k, v] of Object.entries(why).sort((a, b) => b[1].length - a[1].length)) console.log(String(v.length).padStart(3) + '  ' + k + '   [' + v.slice(0, 4).join(', ') + ']'); })();
