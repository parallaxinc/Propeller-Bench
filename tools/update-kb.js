// One command to bring the assistant's knowledge up to date (v215).
//
//   node tools/update-kb.js [--p2 <P2-Knowledge-Base checkout>] [--p1 <P1KB folder>] [--findings]
//
//   --p2 <dir>   pack the P2 Knowledge Base (github.com/ironsheep/P2-Knowledge-Base, cloned to <dir>) into
//                vendor/p2kb.b64                                              (tools/gen-kb.js)
//   --p1 <dir>   take the P1 Knowledge Base from Chip's P1KB folder: integration/p1kb.txt -> vendor/p1kb.b64, and
//                the text of integration/P1-ASSISTANT-RULES.md below its --- line -> AI_P1_RULES in src/assistant.js
//                (it was pasted in by hand)
//   always       make src/kb-gen.js again (the P2 pitfalls and compiler-errors pages: every mistake compiled, every
//                silent one run - tools/gen-p2-guides.js) and src/kb-findings.js (the silicon findings, from
//                docs/p2kb-findings-2026-11.yaml - tools/gen-findings.js), and say what each pack holds
//
// Then: node tools/build-web.js, and the checks that read these - node tests/app-guide-checks.js,
// tests/assistant-p1-checks.js, tests/bench-api-checks.js - and the assistant section of tests/run.js.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..'), arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const count = f => { try { const o = JSON.parse(zlib.gunzipSync(Buffer.from(fs.readFileSync(f, 'utf8').trim(), 'base64')).toString('utf8')); const k = Object.keys(o); return k.length + ' documents, ' + Math.round(k.reduce((s, x) => s + o[x].length, 0) / 1024) + ' KB of text'; } catch (e) { return 'NOT READABLE: ' + e.message; } };
const said = [];

const p2 = arg('--p2');
if (p2) {
  if (!fs.existsSync(path.join(p2, 'deliverables/ai/P2'))) { console.error('no deliverables/ai/P2 under ' + p2 + ': is it a P2-Knowledge-Base checkout?'); process.exit(1); }
  execFileSync(process.execPath, [path.join(__dirname, 'gen-kb.js'), p2], { stdio: 'inherit' });
  let ver = ''; try { ver = execFileSync('git', ['-C', p2, 'describe', '--tags', '--always'], { encoding: 'utf8' }).trim(); } catch (e) {}
  said.push('P2 pack made from ' + p2 + (ver ? ' (' + ver + ')' : ''));
}

const p1 = arg('--p1');
if (p1) {
  const pack = path.join(p1, 'integration', 'p1kb.txt'), rules = path.join(p1, 'integration', 'P1-ASSISTANT-RULES.md');
  if (!fs.existsSync(pack)) { console.error('no integration/p1kb.txt under ' + p1 + ' (the P1KB makes it with its tools/pack_for_bench.py)'); process.exit(1); }
  fs.writeFileSync(path.join(root, 'vendor', 'p1kb.b64'), fs.readFileSync(pack, 'utf8').trim());
  require('child_process').execFileSync(process.execPath, [path.join(__dirname, 'gen-docs-p1.js')], { stdio: 'inherit' });   // (v218) the editor's P1 hover text is made from this pack: src/docs-p1.js
  said.push('P1 pack copied from ' + pack);
  if (fs.existsSync(rules)) {
    let t = fs.readFileSync(rules, 'utf8').replace(/\r/g, ''); const cut = t.indexOf('\n---'); if (cut >= 0) t = t.slice(t.indexOf('\n', cut + 1) + 1);
    t = t.trim().replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
    const f = path.join(root, 'src', 'assistant.js'), s = fs.readFileSync(f, 'utf8'), a = s.indexOf('const AI_P1_RULES = `'), b = s.indexOf('`;\n', a);
    if (a < 0 || b < 0) { console.error('AI_P1_RULES not found in src/assistant.js'); process.exit(1); }
    const was = s.slice(a + 'const AI_P1_RULES = `'.length, b);
    if (was === t) said.push('AI_P1_RULES already matches P1-ASSISTANT-RULES.md');
    else { fs.writeFileSync(f, s.slice(0, a) + 'const AI_P1_RULES = `' + t + s.slice(b)); said.push('AI_P1_RULES in src/assistant.js replaced (' + was.length + ' -> ' + t.length + ' characters): READ THE DIFF - it is the P1 assistant\'s prompt'); }
  } else said.push('no integration/P1-ASSISTANT-RULES.md under ' + p1 + ': AI_P1_RULES left as it is');
}

(async () => {
  { const make = require('./gen-findings.js'), r = make(), f = path.join(root, 'src', 'kb-findings.js'), had = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
    if (had !== r.js) fs.writeFileSync(f, r.js); said.push('silicon findings: ' + r.n + (had !== r.js ? ' (src/kb-findings.js written)' : ' (unchanged)')); }
  { const make = require('./gen-p2-guides.js'), r = await make(), f = path.join(root, 'src', 'kb-gen.js'), had = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
    if (had !== r.js) fs.writeFileSync(f, r.js); said.push('P2 pitfalls / compiler errors: ' + r.errs + ' mistakes, ' + r.msgs + ' messages, ' + r.runs + ' run' + (had !== r.js ? ' (src/kb-gen.js written)' : ' (unchanged)')); }
  console.log('\n' + said.map(x => '- ' + x).join('\n'));
  console.log('- vendor/p2kb.b64: ' + count(path.join(root, 'vendor', 'p2kb.b64')));
  console.log('- vendor/p1kb.b64: ' + count(path.join(root, 'vendor', 'p1kb.b64')));
  console.log('\nNow: node tools/build-web.js && node tests/app-guide-checks.js && node tests/assistant-p1-checks.js && node tests/bench-api-checks.js');
})().catch(e => { console.error(e); process.exit(1); });
