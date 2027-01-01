// (v269-pre7; the interface audit's 42, going on) THE WHOLE PROOF THAT A MOVE TO THE NAMES CHANGES NOTHING, FROM THE SHEET ITSELF: both sheets go
// through the theme maker (tools/app-themes.js), then every var() is written out as what it is in each of the four themes - the maker's own colours,
// the names, the sizes, the corners, the font lists - and the two sheets must then be the same text, rule for rule. tools/look-same.js asks the browser
// the same of the elements that exist on one page; this one covers every rule, also of windows that page never opens.
//   node tools/names-same.js BEFORE.css AFTER.css        (exit 1 and the first differences when they are not the same)
const fs = require('fs'), { themeCss, THEMES } = require('./app-themes.js');
function resolved(css) { const t = themeCss(css).css, out = {};
  const block = sel => { const i = t.indexOf(sel + '{'); if (i < 0) return {}; const e = t.indexOf('}', i), o = {}; for (const d of t.slice(i + sel.length + 1, e).split(';')) { const k = d.indexOf(':'); if (k > 0) o[d.slice(0, k).trim()] = d.slice(k + 1).trim(); } return o; };
  const base = block(':root');                                            // the maker's colours, dark
  const named = {}; const r = /\n:root \{\n([\s\S]*?)\n\}/.exec(t);      // the names' block, as the maker left it (its colours are var(--a..) now)
  if (r) for (const m of r[1].matchAll(/(--[\w-]+):\s*([^;]+);/g)) named[m[1]] = m[2].trim();
  for (const id of ['dark', ...Object.keys(THEMES)]) { const v = Object.assign({}, base, id === 'dark' ? {} : block('html.app-' + id), named);
    const val = (n, d) => { if (d > 8 || !(n in v)) return 'var(' + n + ')'; return v[n].replace(/var\((--[\w-]+)\)/g, (a, k) => val(k, d + 1)); };
    out[id] = t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/var\((--[\w-]+)\)/g, (a, n) => val(n, 0)).toLowerCase().split('\n').map(l => l.trimEnd()).filter(l => l && !/^(:root\{|html\.app-[\w-]+\{)/.test(l)); }     // (comments are not rules: a move may reword them)
  return out; }
if (require.main === module) { const a = resolved(fs.readFileSync(process.argv[2], 'utf8')), b = resolved(fs.readFileSync(process.argv[3], 'utf8')); let bad = 0;
  for (const id of Object.keys(a)) { let n = 0; if (a[id].length !== b[id].length) { console.log(id + ': ' + a[id].length + ' lines against ' + b[id].length); bad++; continue; }
    for (let i = 0; i < a[id].length; i++) if (a[id][i] !== b[id][i]) { if (n++ < 4) console.log(id + ' line ' + (i + 1) + '\n  was ' + a[id][i].slice(0, 300) + '\n  is  ' + b[id][i].slice(0, 300)); }
    console.log(id + ': ' + a[id].length + ' lines, ' + (n ? n + ' DIFFERENT' : 'the same')); bad += n; }
  process.exit(bad ? 1 : 0); }
module.exports = { resolved };
