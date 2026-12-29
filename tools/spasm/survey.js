// node tools/spasm/survey.js ROOT [LIBRARY] > survey.json: every .spin file under ROOT as a top file -
// does the original compile (OpenSpin), does ours compile it, does our PASM assemble. (13 Dec 2026: the
// Propeller Tool's Library / Examples folders.) Objects are looked for as the Propeller Tool does: beside the
// file, then in LIBRARY. One file at a time in a child (node survey.js -one FILE LIBRARY), so a hang is a result.
const fs = require('fs'), path = require('path'), cp = require('child_process');
function tree(d, out) { for (const n of fs.readdirSync(d).sort()) { const f = path.join(d, n); if (fs.statSync(f).isDirectory()) tree(f, out); else if (/\.spin$/i.test(n)) out.push(f); } return out; }
function one(f, lib) {
  const H = require('./harness.js'), { compile } = require('./gen.js');
  const bytes = {}, text = {};
  for (const dir of [lib, path.dirname(f)]) if (dir && fs.existsSync(dir)) for (const n of fs.readdirSync(dir)) {   // beside the file wins
    const g = path.join(dir, n); if (g === f || !fs.statSync(g).isFile()) continue;
    bytes[n] = fs.readFileSync(g); if (/\.spin$/i.test(n)) text[n] = H.readText(g); else if (bytes[n].length < 200000) text[n] = bytes[n].toString('latin1');          // (a FILE: its bytes, for the size sum)
  }
  const r = { file: f }, src = H.readText(f), name = path.basename(f);
  try { const o = H.OpenSpin.compile(Object.assign({}, bytes, { [name]: fs.readFileSync(f) }), name, {}); if (!o.binary) throw new Error('OpenSpin: ' + (o.error ? o.error.line + ':' + o.error.column + ' ' + o.error.message : o.text)); r.bytecode = o.binary.length; } catch (e) { r.original = String(e.message).slice(0, 200); return r; }
  let out; r.wide = 0;
  try { const t0 = Date.now(); out = compile(src, name, { files: text }); r.ms = Date.now() - t0; r.wide = (out.text.match(/[^\x00-\xff]/g) || []).length; r.est = out.size; r.fit = out.fit; r.cogs = out.report.map(c => ({ root: c.root, longs: c.longs, hub: c.kernel ? c.hub : 0, loaded: c.loaded || 0 })); }
  catch (e) { r[e.constructor.name === 'SpinError' && !/internal/.test(e.message) ? 'refused' : 'crash'] = String(e.message).slice(0, 300); r.line = e.line; if (!r.refused) r.stack = String(e.stack).split('\n').slice(1, 3).join(' | ').slice(0, 300); return r; }
  try { const ob = r.wide ? Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from(out.text, 'utf16le')]) : Buffer.from(out.text, 'latin1'); const o = H.OpenSpin.compile(Object.assign(Object.fromEntries(Object.entries(bytes).filter(([n]) => !/\.spin$/i.test(n))), { 'o.spin': ob }), 'o.spin', {}); if (!o.binary) throw new Error('OpenSpin: ' + (o.error ? o.error.line + ':' + o.error.column + ' ' + o.error.message : o.text)); r.pasm = o.binary.length; r.size = out.size; r.unsure = out.sizeUnsure; if (process.env.KEEP) fs.writeFileSync(process.env.KEEP, ob); } catch (e) { r.assemble = String(e.message).slice(0, 300); if (process.env.KEEP) fs.writeFileSync(process.env.KEEP, out.text, 'utf8'); }
  return r;
}
if (process.argv[2] === '-one') { let r; try { r = one(process.argv[3], process.argv[4]); } catch (e) { r = { file: process.argv[3], crash: 'survey: ' + e.message }; } process.stdout.write(JSON.stringify(r)); }
else {
  const root = process.argv[2], lib = process.argv[3] || '', all = [];
  for (const f of tree(root, [])) {
    const p = cp.spawnSync(process.execPath, [__filename, '-one', f, lib], { timeout: 120000, maxBuffer: 1 << 24 });
    let r; try { r = JSON.parse(p.stdout.toString()); } catch (e) { r = { file: f, crash: p.error ? 'timeout (120 s)' : 'died: ' + p.stderr.toString().slice(-300) }; }
    r.file = path.relative(root, f); all.push(r);
    process.stderr.write((r.original ? 'o' : r.refused ? 'R' : r.crash ? 'X' : r.assemble ? 'A' : '.'));
  }
  process.stderr.write('\n'); process.stdout.write(JSON.stringify(all, null, 1));
}
