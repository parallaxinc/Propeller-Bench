// The findings measured on Chip's P2 Edge while the Virtual P2 was made clock-exact - docs/p2kb-findings-2026-11.yaml,
// the file sent to Stephen Moraco for the P2 Knowledge Base - into the assistant's LOCAL knowledge, until the
// Knowledge Base has them: src/kb-findings.js
//   window.P2KB_FINDINGS  [{ id, target, paths: [knowledge base pages named in kb_target], effect, source, refines }]
//                         assistant.js adds each to the pages it names (a "measured_on_silicon" note when that page
//                         is read) - so RDLONG's or the interrupts' page comes with what the chip showed
//   pages                 guides/silicon-findings-<area>.md in P2KB_EXTRA: all of them, by area, searchable
//   node tools/gen-findings.js [--check]
const fs = require('fs'), path = require('path'), zlib = require('zlib'), root = path.join(__dirname, '..');
function make() {
  const t = fs.readFileSync(path.join(root, 'docs', 'p2kb-findings-2026-11.yaml'), 'utf8').replace(/\r/g, ''), body = t.slice(t.indexOf('\nfindings:\n') + 11);
  const kb = Object.keys(JSON.parse(zlib.gunzipSync(Buffer.from(fs.readFileSync(path.join(root, 'vendor', 'p2kb.b64'), 'utf8'), 'base64')).toString('utf8')));
  const val = s => { s = s.replace(/^\s*>-?\s*\n?/, '').split('\n').map(l => l.trim()).filter(Boolean).join(' ').trim(); return /^".*"$/.test(s) ? s.slice(1, -1).replace(/\\"/g, '"') : s; };
  const F = [];
  for (const part of ('\n' + body).split(/\n(?=  [a-z0-9_]+:\s*\n)/)) {
    const m = /^\n?  ([a-z0-9_]+):\s*\n/.exec(part); if (!m) continue;
    const f = { id: m[1] }, rest = part.slice(m[0].length);
    for (const kv of ('\n' + rest).split(/\n(?=    [a-z_]+:)/)) { const k = /^\n?    ([a-z_]+):([\s\S]*)$/.exec(kv); if (k) f[k[1]] = val(k[2]); }
    if (!f.effect) throw new Error('no effect: ' + f.id);
    // the pages of the Knowledge Base this finding names (kb_target is prose: paths, and names beside them)
    const paths = new Set(), tg = f.kb_target || '';
    for (const w of tg.match(/[\w\-\/]+\.yaml/g) || []) { const hit = kb.find(k => k === w) || kb.find(k => k.endsWith('/' + w.split('/').pop())); if (hit) paths.add(hit); }
    for (const w of tg.match(/\b(?:and |, )?([a-z0-9]+)\.yaml|\b(pollct[23]|waitct[1-3]|addct[1-3])\b/g) || []) { const n = w.replace(/^(and |, )/, '').replace(/\.yaml$/, ''), hit = kb.find(k => k === 'language/pasm2/' + n + '.yaml'); if (hit) paths.add(hit); }
    F.push({ id: f.id, target: tg, paths: [...paths], effect: f.effect, source: f.source || '', refines: f.refines || '' });
  }
  const AREAS = [
    ['streamer', 'the streamer, the colour-space converter and the pixel mixer', /streamer|xzero|xcont|xinit|setxfrq|pixel|getscp|goertzel|hdmi|video/i],
    ['smart-pins', 'smart pins, the ADC and the DAC', /smart[-_ ]pin|sinc|\badc\b|\bdac\b|wrpin|usb|serial/i],
    ['pins', 'the pins themselves: thresholds, drive, timing', /electrical|pin-drive|io_pin|pins?\b/i],
    ['cog-hub', 'the cog, the hub, events, interrupts, hub execution, the FIFO, the CORDIC, DEBUG', /./],
  ];
  const pages = {};
  for (const [key, what] of AREAS) pages[key] = { what, list: [] };
  for (const f of F) pages[AREAS.find(a => a[2].test(f.target + ' ' + f.id))[0]].list.push(f);
  const out = {};
  for (const [key, p] of Object.entries(pages)) {
    let s = `# Measured on silicon: ${p.what}\n\nCategory: Silicon findings. Aliases: measured, silicon, bench, real chip, findings, ${p.list.map(f => f.id.replace(/_/g, ' ')).join(', ')}.\n\n` +
      `What a real P2 (Chip Gracey's P2 Edge) did in the bench programs written to make this app's simulator clock-exact,\nNovember 2026 - ${p.list.length} findings. They were sent to the P2 Knowledge Base; until it has them they are here, and each is\nalso shown with the Knowledge Base page it belongs to. The simulator behaves as these say. Where a finding and\nanother page disagree, the finding was measured.\n\n`;
    for (const f of p.list) s += `## ${f.id.replace(/_/g, ' ')}\n\n${f.effect}\n\n- belongs with: ${f.target}\n${f.refines ? '- refines: ' + f.refines + '\n' : ''}- source: ${f.source}\n\n`;
    out['guides/silicon-findings-' + key + '.md'] = s;
  }
  const js = `// MADE BY tools/gen-findings.js from docs/p2kb-findings-2026-11.yaml - do not edit: change the YAML and run it.\n` +
    `window.P2KB_FINDINGS = ${JSON.stringify(F.map(f => ({ id: f.id, paths: f.paths, effect: f.effect, source: f.source })))};\n` +
    `Object.assign(window.P2KB_EXTRA, ${JSON.stringify(out, null, 0)});\n`;
  return { js, n: F.length, withPage: F.filter(f => f.paths.length).length, pages: Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length])), F };
}
module.exports = make;
if (require.main === module) { const r = make(), f = path.join(root, 'src', 'kb-findings.js');
  if (process.argv.includes('--check')) { const same = fs.existsSync(f) && fs.readFileSync(f, 'utf8') === r.js; console.log(same ? 'src/kb-findings.js is up to date' : 'src/kb-findings.js DIFFERS: run node tools/gen-findings.js'); process.exit(same ? 0 : 1); }
  fs.writeFileSync(f, r.js); console.log(`src/kb-findings.js: ${r.n} findings, ${r.withPage} attached to Knowledge Base pages;`, r.pages); }
