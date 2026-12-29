#!/usr/bin/env node
// (v218) The P1's hover help, made from the P1 Knowledge Base as the P2's is from the P2's (tools/gen-docs.py):
//   node tools/gen-docs-p1.js        vendor/p1kb.b64 -> src/docs-p1.js  (SPIN1_DOCS = { spin, pasm, sym })
// An entry is [label, syntax, description, [more lines]] - the editor's tip shows the label and the syntax, then the
// extra lines (an instruction's flags, clocks and encoding), then the description - or, in sym, [value, description].
// Run it again whenever the P1 pack is refreshed (tools/update-kb.js does).
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const root = path.join(__dirname, '..');
const pack = JSON.parse(zlib.gunzipSync(Buffer.from(fs.readFileSync(path.join(root, 'vendor', 'p1kb.b64'), 'utf8').replace(/\s+/g, ''), 'base64')).toString('utf8'));

// the pages are plain YAML of a few shapes: scalars, folded (>-) and literal (|) blocks, lists, one level of map
function parse(text) {
  const L = text.split('\n'), out = {}; let i = 0;
  const unq = s => { s = s.trim(); return /^'.*'$/.test(s) ? s.slice(1, -1).replace(/''/g, "'") : /^".*"$/.test(s) ? s.slice(1, -1) : s; };
  const ind = l => l.length - l.trimStart().length;
  const block = (min, style) => {                       // the indented lines that follow: folded to one line, or kept
    const rows = []; let base = -1;
    while (i < L.length && (!L[i].trim() || ind(L[i]) >= min)) { if (base < 0 && L[i].trim()) base = ind(L[i]); rows.push(L[i]); i++; }
    while (rows.length && !rows[rows.length - 1].trim()) rows.pop();
    const cut = rows.map(r => r.slice(Math.max(0, base)));
    return style === '|' ? cut.join('\n') : cut.map(r => r.trim()).join(' ').replace(/\s+/g, ' ').trim();
  };
  const value = (rest, min) => /^[>|][-+0-9]*$/.test(rest) ? block(min, rest[0]) : unq(rest);
  while (i < L.length) {
    const m = /^([A-Za-z_]\w*):\s*(.*)$/.exec(L[i]);
    if (!m) { i++; continue; }
    i++;
    if (m[2] !== '') { out[m[1]] = value(m[2], 1); continue; }
    if (i < L.length && /^\s*- /.test(L[i])) {            // a list
      const list = [];
      while (i < L.length && /^\s*- /.test(L[i])) { const at = ind(L[i]), rest = L[i].replace(/^\s*- /, ''); i++; list.push(value(rest.trim(), at + 1)); }
      out[m[1]] = list; continue;
    }
    const map = {};                                       // a map, one level
    while (i < L.length && (ind(L[i]) > 0 || !L[i].trim())) {
      const q = /^\s+([^:]+):\s*(.*)$/.exec(L[i]); i++;
      if (q) map[q[1].trim()] = value(q[2], ind(L[i - 1]) + 1);
    }
    out[m[1]] = map;
  }
  return out;
}
const pages = dir => Object.keys(pack).filter(k => k.startsWith(dir + '/') && k.split('/').length === dir.split('/').length + 1).sort().map(k => parse(pack[k]));
const names = p => (Array.isArray(p.aliases) && p.aliases.length ? p.aliases : String(p.name).split(',')).map(s => String(s).trim()).filter(s => /^[A-Za-z_]\w*$/.test(s)).map(s => s.toLowerCase());
const sentence = s => { s = String(s || '').trim(); return s && !/[.!?]$/.test(s) ? s + '.' : s; };
// the brief, and one sentence more of the description if the two stay short (v226, Chip: "overly verbose ... audit all
// pop-up messages for brevity" - a tip is a reminder; the Knowledge Base page has the rest)
const about = p => {
  const b = sentence(p.brief), first = String(p.description || '').trim().split(/(?<=[.!?])\s+/)[0] || '';
  if (!b) return first.length <= 200 ? first : '';
  return first && (b + ' ' + first).length <= 170 && first.toLowerCase() !== b.toLowerCase() ? b + ' ' + first : b;
};
// a flag's line without its asides: "Z: result is zero"
const flag = t => String(t).replace(/\s*\([^)]*\)/g, '').replace(/^Set if /i, '').replace(/ - the low \d+ bits of D - /, ' ').replace(/^Not meaningful:.*$/i, 'not meaningful').trim();
const spin = {}, pasm = {}, sym = {};
const put = (tbl, name, e) => { if (!tbl[name]) tbl[name] = e; };

for (const p of pages('spin/blocks')) for (const n of names(p)) put(spin, n, ['block', p.syntax || p.name, about(p)]);
for (const p of pages('spin/commands')) {
  const kind = /flow/i.test(p.category || '') ? 'keyword' : 'Spin command';
  for (const n of names(p)) put(spin, n, [`${kind} · ${String(p.category || 'Spin').replace(/^Spin\s+/i, '')}`, p.syntax || p.name, about(p)]);
}
for (const p of pages('spin/operators')) for (const n of names(p)) {
  const extra = [p.precedence_level ? 'precedence level ' + p.precedence_level : '', p.usable_in ? 'usable in ' + p.usable_in : ''].filter(Boolean);
  const U = n.toUpperCase(), unary = /unary|prefix/i.test(p.form || '') && !/binary/i.test(p.form || '');
  put(spin, n, ['operator', unary ? `${U} x` : /=$/.test(p.assignment_form || '') ? `x ${U} y   ·   x ${p.assignment_form} y` : `x ${U} y`, about(p), extra]);
}
for (const p of pages('registers')) for (const n of names(p)) {
  const U = n.toUpperCase(), a = String(p.address || ''), m = new RegExp('(\\$[0-9A-Fa-f]+)\\s*\\(' + U + '\\b([^)]*)\\)').exec(a) || /^(\$[0-9A-Fa-f]+)\s*$/.exec(a);
  put(spin, n, [`register · cog address ${m ? m[1] : a}${m && /reserved/i.test(m[2] || '') ? ' (reserved: the P8X32A has no port B)' : ''}`, '', about(p)]);
}
for (const p of pages('pasm/directives')) for (const n of names(p)) { put(pasm, n, ['PASM directive', p.syntax || p.name, about(p)]); put(spin, n, ['directive', p.syntax || p.name, about(p)]); }
for (const p of pages('pasm/instructions')) {
  const f = p.flags || {}, e = p.encoding || {}, de = p.default_effects || {};
  const extra = [];
  if (f.Z) extra.push('Z: ' + flag(f.Z)); if (f.C) extra.push('C: ' + flag(f.C));
  if (de.writes_result && /^no/i.test(de.writes_result)) extra.push('no result written (WR writes it)');
  else if (de.writes_result && !/^yes$/i.test(de.writes_result)) extra.push('result written: ' + flag(de.writes_result));
  if (p.clocks) extra.push(`${p.clocks} clocks`);
  if (e.bits) extra.push(e.bits);
  for (const n of names(p)) put(pasm, n, [`PASM instruction · ${p.category || ''}`.replace(/ · $/, ''), String(p.syntax || p.name).replace(/^<Label>\s*<Condition>\s*/, ''), about(p), extra]);
}
// the built-in constants: their values (the clock ones from the page's own table), a line about each
const cons = pages('spin/constants'), page = re => cons.find(p => re.test(p.name)) || {};
const clk = page(/_CLKMODE/);
for (const row of String(clk.table || '').split('\n')) { const m = /^\s*([A-Z0-9]+)\s+(\$[0-9A-F_]+)\s+(.*)$/.exec(row); if (m) sym[m[1].toLowerCase()] = [m[2], 'clock mode constant: ' + m[3].trim()]; }
sym.true = ['-1', sentence(page(/TRUE/).brief)]; sym.false = ['0', sentence(page(/TRUE/).brief)];
sym.posx = ['$7FFF_FFFF', sentence(page(/POSX/).brief)]; sym.negx = ['$8000_0000', sentence(page(/POSX/).brief)];
sym.pi = ['3.141593', sentence(page(/^PI/).brief)];
for (const p of [clk, page(/_STACK/)]) for (const n of names(p)) if (n.startsWith('_')) put(spin, n, ['special constant · set in the top object\'s CON block', `${n.toUpperCase()} = value`, about(p)]);

delete spin.precedence; if (spin.case) put(spin, 'other', spin.case);                                  // (the operators' overview page: not a word of the language)
const count = t => Object.keys(t).length;
if (count(pasm) < 80 || count(spin) < 70 || count(sym) < 16) { console.error(`too little came out of the pack: spin ${count(spin)}, pasm ${count(pasm)}, sym ${count(sym)}`); process.exit(1); }
const js = `// Hover help for the P1, generated by tools/gen-docs-p1.js from the P1 Knowledge Base (vendor/p1kb.b64).
// [label, syntax, description, [more lines]] or, in sym, [value, description]
const SPIN1_DOCS = {
  spin: ${JSON.stringify(spin)},
  pasm: ${JSON.stringify(pasm)},
  sym: ${JSON.stringify(sym)},
};
if (typeof module !== 'undefined') module.exports = SPIN1_DOCS;
`;
fs.writeFileSync(path.join(root, 'src', 'docs-p1.js'), js);
console.log(`src/docs-p1.js: spin ${count(spin)}, pasm ${count(pasm)}, sym ${count(sym)} (${(js.length / 1024).toFixed(0)} KB)`);
