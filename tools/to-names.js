// (v269-pre6; the interface audit's 42, going on) MOVE RULES OVER TO THE APP'S NAMES, by the book: in every one-line rule of src/style.css whose selector
// matches, a colour that has a name IN THE ROLE OF ITS PROPERTY (tools/app-themes.js ROLE: --fg-* words, --bd-* an edge, --bg-* a surface), one of the
// five text sizes, one of the three corners and the two font lists are written by name. Anything else is left as it is. Then prove the move:
//   node tools/look-same.js dist/p2-bench.html before.json   (build)   node tools/to-names.js 'REGEX'   (build)   look-same again, compare.
// node tools/to-names.js 'REGEX' [--dry]      MOVED (below) is what has been moved so far: tests/css-names-checks.js holds that nothing there slips back.
const fs = require('fs'), path = require('path'), { ROLE } = require('./app-themes.js');
// (the chip windows' whole family: the frame, the title bar, the state chips, the tables, the Scope, the pop-ups under the Tools buttons)
const MOVED = /^(:where\(\.sc-win, \.vp2-analog, \.vp2-pop\)|#vp2-clock-n\b|#sc-win\b|\.(sc|sy|xs|ps|fq|fl)-[\w-]+|\.vp2-analog\b|\.vp2-analog-head\b|\.vp2-pop\b|\.vp2-pop-h\b)/;
function names(css) { const root = (/\n:root \{\n([\s\S]*?)\n\}/.exec(css) || [])[1] || '', byRole = { fg: {}, bd: {}, bg: {} }, fs_ = {}, r = {};
  for (const m of root.matchAll(/(--[\w-]+):\s*([^;]+);/g)) { const n = m[1], v = m[2].trim().toLowerCase(), k = /^--(fg|bd|bg)-/.exec(n); if (k) { byRole[k[1]][v] = n; if (/^#[0-9a-f]{3}$/.test(v)) byRole[k[1]]['#' + [...v.slice(1)].map(c => c + c).join('')] = n; } else if (/^--fs-/.test(n)) fs_[v] = n; else if (/^--r-/.test(n)) r[v] = n; }
  return { byRole, fs: fs_, r }; }
function convert(css, re) { const N = names(css); let n = 0;
  const out = css.split('\n').map(line => { const m = /^([^{}\/@][^{}]*?)\s*\{([^{}]*)\}(.*)$/.exec(line); if (!m || !re.test(m[1].trim()) || /^:root/.test(m[1])) return line;
    const body = m[2].replace(/([-\w]+)(\s*:\s*)([^;]+)/g, (all, prop, sep, val) => { const p = prop.toLowerCase(); if (/^--/.test(p)) return all; let v = val;
      const role = ROLE(p); if (role && N.byRole[role] && !/box-shadow|text-shadow/.test(p)) v = v.replace(/#[0-9a-fA-F]{3,8}\b/g, h => { const k = N.byRole[role][h.toLowerCase()]; return k ? `var(${k})` : h; });
      if (p === 'font-size') v = v.replace(/^\s*(\d+px)\s*$/, (a, s) => N.fs[s] ? `var(${N.fs[s]})` : a);
      if (p === 'border-radius') v = v.replace(/^\s*(\d+px)\s*$/, (a, s) => N.r[s] ? `var(${N.r[s]})` : a);
      if (p === 'font') v = v.replace(/^(\s*(?:\d{3}\s+|bold\s+|italic\s+)*)(\d+px)(\/[\d.]+)?\s+"Bench UI", system-ui, sans-serif\s*$/, (a, pre, s, lh) => N.fs[s] ? `${pre}var(${N.fs[s]})${lh || ''} var(--ui)` : a).replace(/^(\s*(?:\d{3}\s+|bold\s+)*)(\d+px)(\/[\d.]+)?\s+"Spin2Mono", monospace\s*$/, (a, pre, s, lh) => N.fs[s] ? `${pre}var(${N.fs[s]})${lh || ''} var(--mono)` : a);
      if (v !== val) n++; return prop + sep + v; });
    return `${m[1]} {${body}}${m[3]}`; }).join('\n');
  return { css: out, n }; }
module.exports = { convert, MOVED };
if (require.main === module) { const f = path.join(__dirname, '..', 'src', 'style.css'), css = fs.readFileSync(f, 'utf8'), re = process.argv[2] && process.argv[2] !== '--dry' ? new RegExp(process.argv[2]) : MOVED, r = convert(css, re);
  console.log(r.n + ' declarations written by name'); if (!process.argv.includes('--dry') && r.n) fs.writeFileSync(f, r.css); }
