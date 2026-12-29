// Run ONE block of tests/run.js alone (a full run takes ~8 minutes): the node-level / worker blocks of its "simulator"
// section, each a `{ ... }` block that begins with a comment.
//   node tests/audit/one.js "<text of the block's first comment>"      e.g.  node tests/audit/one.js "v102: what the cog sees"
//   SPIN2_ROOT=<another copy> uses that copy's src / simrun (an older release: does the check fail there?)
// The block is cut out of run.js as it is now and run with small stand-ins for check / same / compile / CSC_PROG.
// (Braces inside the block's strings could fool the cutting; the worker blocks have none.)
const fs = require('fs'), path = require('path');
const HERE = path.join(__dirname, '..', '..'), ROOT = (process.env.SPIN2_ROOT || HERE).replace(/\\/g, '/');
const src = fs.readFileSync(path.join(HERE, 'tests', 'run.js'), 'utf8');
const at = src.indexOf(process.argv[2]); if (!process.argv[2] || at < 0) { console.log('no block with that text'); process.exit(2); }
const a = src.lastIndexOf('\n    {', at) + 1;
let depth = 0, b = a; for (let i = src.indexOf('{', a); i < src.length; i++) { const c = src[i]; if (c === '{') depth++; else if (c === '}') { depth--; if (!depth) { b = i + 1; break; } } }
const T = (ROOT + '/tests').replace(/'/g, "\\'");
const body = src.slice(a, b).replace(/require\('\.\//g, "require('" + T + "/").replace(/require\('\.\.\/src\//g, "require('" + ROOT + "/src/").replace(/__dirname/g, JSON.stringify(ROOT + '/tests'));
const { compile, compileFiles, P2Sim } = require(ROOT + '/tests/simrun.js');
const CSC_PROG = eval('(' + src.slice(src.indexOf('const CSC_PROG = ') + 17, src.indexOf('// pipes as 1-based')).trim().replace(/;$/, '') + ')');
let failed = 0;
const check = (label, ok, detail) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + label + (ok ? '' : '\n   ' + JSON.stringify(detail))); };
const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
(async () => { await eval('(async () => ' + body + ')()'); process.exit(failed ? 1 : 0); })().catch(e => { console.log('ERROR', e); process.exit(1); });
