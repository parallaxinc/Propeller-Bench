// node tools/spasm/small.js: the small test programs (tools/spasm/t), each as bytecode and compiled in every form -
// the standard one, every method in the hub, a big program, and the denser forms (the first cog's program last, a
// file's methods shared by its objects) - the longs they leave at $7000 compared (diff.js).
const fs = require('fs'), path = require('path'), { both } = require('./diff.js'), H = require('./harness.js');
const T = path.join(__dirname, 't'), rd = n => fs.readFileSync(path.join(T, n), 'latin1');
const TESTS = [['recursion.spin'], ['recframe.spin'], ['twocogs.spin'], ['abort.spin'], ['spr.spin'], ['objindex.spin', 'cnt.spin'], ['moves.spin'], ['frame.spin'], ['caserange.spin'], ['noorg.spin'], ['logic.spin'], ['prepro.spin', 'ppinc.spin', 'ppkid.spin'], ['lookup.spin'], ['loops.spin'], ['bytes.spin'], ['bitrange.spin'], ['div10.spin'], ['step.spin'], ['share.spin', 'shobj.spin', 'shkid.spin'], ['hf.spin'], ['a1.spin'], ['ab.spin'], ['h1.spin'], ['mc.spin']];
const FORMS = [{}, { hub: 'all' }, { big: 1 }, { dense: 1 }, { dense: 2 }, { dense: 2, hub: 'all' }, { dense: 2, big: 1 }, { wholeFrame: true }, { dense: 3 }, { dense: 3, hub: 'all' }, { helpers: true }];
let bad = 0, n = 0;
for (const [top, ...objs] of TESTS) {
  const bytes = {}, text = {}; for (const o of objs) { bytes[o] = Buffer.from(rd(o), 'latin1'); text[o] = rd(o); }
  for (const form of FORMS) {
    const r = both(rd(top), { files: bytes, copts: Object.assign({ files: text }, form), max: 80e6 }); n++;
    if (r.invalid) { console.log(top, 'NOT A PROGRAM:', r.invalid); bad++; break; }
    if (!r.ok) { bad++; console.log(top, JSON.stringify(form), r.error || 'DIFFERENT: ' + r.diffs.slice(0, 4).join('; ')); }
  }
}
console.log(n + ' runs, ' + bad + ' wrong');
process.exit(bad ? 1 : 0);
