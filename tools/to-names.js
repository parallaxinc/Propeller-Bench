// (v269-pre6; the interface audit's 42, going on) MOVE RULES OVER TO THE APP'S NAMES, by the book: in every one-line rule of src/style.css whose selector
// matches, a colour that has a name IN THE ROLE OF ITS PROPERTY (tools/app-themes.js ROLE: --fg-* words, --bd-* an edge, --bg-* a surface), one of the
// five text sizes, one of the three corners and the two font lists are written by name. Anything else is left as it is. Then prove the move:
//   cp src/style.css before.css   node tools/to-names.js   node tools/names-same.js before.css src/style.css   (every rule, the four themes)
//   and of the elements a browser has: node tools/look-same.js dist/p2-bench.html before.json   (build)   look-same again, compare.
// node tools/to-names.js 'REGEX' [--dry]      MOVED (below) is what has been moved so far: tests/css-names-checks.js holds that nothing there slips back.
const fs = require('fs'), path = require('path'), { ROLE } = require('./app-themes.js');
// (v269-pre7: THE WHOLE SHEET IS MOVED. It was the chip windows' family, the Scope and the pop-ups in v269-pre6. tests/css-names-checks.js holds that the
// mover finds nothing left anywhere: a new rule that writes a named colour, size, corner or font list as a number fails it - run this tool, it writes the names.)
const MOVED = /./;
// NEVER MOVED (tools/app-themes.js keeps these rules' colours AS WRITTEN in every theme, so a name there would be themed and the colour would change):
// a rule written for a theme (html.app-light ..., html.app-contrast ...: OWN), a picture's rule (the top bar's brain: PICTURE), and the steps of
// @keyframes (from / to / 50%: a picture's are kept as written, and which @keyframes a one-line step belongs to is not told from the line).
const SKIP = /html\.app-(?:light|contrast)|\.tb-brain\b|^\s*(?:from|to|[\d.]+%)(?:\s*,\s*(?:from|to|[\d.]+%))*\s*$/;
function names(css) { const root = (/\n:root \{\n([\s\S]*?)\n\}/.exec(css) || [])[1] || '', byRole = { fg: {}, bd: {}, bg: {} }, fs_ = {}, r = {};
  for (const m of root.matchAll(/(--[\w-]+):\s*([^;]+);/g)) { const n = m[1], v = m[2].trim().toLowerCase(), k = /^--(fg|bd|bg)-/.exec(n); if (k) { byRole[k[1]][v] = n; if (/^#[0-9a-f]{3}$/.test(v)) byRole[k[1]]['#' + [...v.slice(1)].map(c => c + c).join('')] = n; } else if (/^--fs-/.test(n)) fs_[v] = n; else if (/^--r-/.test(n)) r[v] = n; }
  return { byRole, fs: fs_, r }; }
// (v269-pre7: the whole sheet, rule by rule - it was one-line rules only, and 34 colours of rules written over several lines were left as numbers)
// A block with no block inside is a rule: its declarations are written by name when its selector matches and is not one of SKIP. @media's rules are
// rules like any other; nothing inside @keyframes is touched. Comments, strings and url(...) are never read as colours.
function convert(css, re) { const N = names(css); let n = 0;
  const one = (all, prop, sep, val) => { const p = prop.toLowerCase(); if (/^--/.test(p)) return all; let v = val;
    const role = ROLE(p); if (role && N.byRole[role] && !/box-shadow|text-shadow/.test(p)) v = v.replace(/url\([^)]*\)|"[^"]*"|'[^']*'|#[0-9a-fA-F]{3,8}\b/g, h => { if (h[0] !== '#') return h; const k = N.byRole[role][h.toLowerCase()]; return k ? `var(${k})` : h; });
    if (p === 'font-size') v = v.replace(/^\s*(\d+px)\s*$/, (a, s) => N.fs[s] ? `var(${N.fs[s]})` : a);
    if (p === 'border-radius') v = v.replace(/^\s*(\d+px)\s*$/, (a, s) => N.r[s] ? `var(${N.r[s]})` : a);
    if (p === 'font') v = v.replace(/^(\s*(?:\d{3}\s+|bold\s+|italic\s+)*)(\d+px)(\/[\d.]+)?\s+"Bench UI", system-ui, sans-serif\s*$/, (a, pre, s, lh) => N.fs[s] ? `${pre}var(${N.fs[s]})${lh || ''} var(--ui)` : a).replace(/^(\s*(?:\d{3}\s+|bold\s+)*)(\d+px)(\/[\d.]+)?\s+"Spin2Mono", monospace\s*$/, (a, pre, s, lh) => N.fs[s] ? `${pre}var(${N.fs[s]})${lh || ''} var(--mono)` : a);
    if (v !== val) n++; return prop + sep + v; };
  const decls = body => body.split(/(\/\*[\s\S]*?\*\/)/).map((part, k) => k & 1 ? part : part.replace(/([-\w]+)(\s*:\s*)([^;]+)/g, one)).join('');
  function walk(text, frozen) { let o = '', k = 0;
    while (k < text.length) {
      if (text[k] === '/' && text[k + 1] === '*') { const e = text.indexOf('*/', k + 2), end = e < 0 ? text.length : e + 2; o += text.slice(k, end); k = end; continue; }
      const open = text.indexOf('{', k); if (open < 0) { o += text.slice(k); break; }
      const c = text.lastIndexOf('*/', open), headAt = c >= k ? c + 2 : k;          // (a comment before the selector is not the selector)
      const head = text.slice(headAt, open).trim(); o += text.slice(k, open);
      let j = open + 1, depth = 1, inner = false, q = null;
      for (; j < text.length && depth; j++) { const ch = text[j];
        if (q) { if (ch === q && text[j - 1] !== '\\') q = null; continue; }
        if (ch === '"' || ch === "'") q = ch;
        else if (ch === '/' && text[j + 1] === '*') { const e = text.indexOf('*/', j + 2); j = e < 0 ? text.length : e + 1; }
        else if (ch === '{') { depth++; inner = true; } else if (ch === '}') depth--; }
      const body = text.slice(open + 1, j - 1), keep = frozen || /^@keyframes\b/.test(head) || /^:root\b/.test(head) || SKIP.test(head) || !re.test(head);
      o += '{' + (inner ? walk(body, frozen || /^@keyframes\b/.test(head)) : keep ? body : decls(body)) + '}'; k = j; }
    return o; }
  return { css: walk(css, false), n }; }
module.exports = { convert, MOVED, SKIP };
if (require.main === module) { const f = path.join(__dirname, '..', 'src', 'style.css'), css = fs.readFileSync(f, 'utf8'), re = process.argv[2] && process.argv[2] !== '--dry' ? new RegExp(process.argv[2]) : MOVED, r = convert(css, re);
  console.log(r.n + ' declarations written by name'); if (!process.argv.includes('--dry') && r.n) fs.writeFileSync(f, r.css); }
