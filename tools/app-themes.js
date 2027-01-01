// (v227) THE APP'S THEMES AS REAL COLOURS (View | App theme: Dark, High contrast, Light, Light high contrast).
//
// Chip, 29 Nov 2026, 17:18, of the themes made with CSS filters over the one dark scheme (they cost drawing time, and the
// first of them spoiled the pictures' colours): "Wouldn't it be simpler and safer to just have the actual colors stored
// for each theme, so no filters are needed?"
//
// src/style.css stays as it is written - the Dark scheme, its colours where they are used. THE BUILD (tools/build-web.js)
// passes it through themeCss():
//   1. every colour in a declaration's value (#rgb, #rgba, #rrggbb, #rrggbbaa, rgb(), rgba()) becomes a variable, one
//      per colour AND ROLE - what the colour is used for there:
//        fg  words and line art      color, fill, stroke, caret-color, text-decoration, accent-color ...
//        bd  edges                   border*, outline*
//        bg  surfaces                background* and everything else
//      (box-shadow, text-shadow and filter are left alone: a shadow is a shadow in every theme);
//   2. `:root { ... }` gives each variable the colour style.css had - so Dark is exactly what it was;
//   3. `html.app-contrast`, `html.app-light`, `html.app-light-contrast` give each variable THAT THEME'S COLOUR, worked
//      out here once, at build time, by the rules in THEMES below, and listed in the page as plain colours.
// Nothing is filtered when the page runs: a theme is a class on <html> that changes which colours the variables hold.
// The pictures - the editor, the instruments' screens, an HDMI monitor - are canvases that draw their own colours and
// are not touched by any of this.
//
// TO TUNE ONE COLOUR OF A THEME BY HAND: OVERRIDES below, keyed by role and the Dark colour as style.css writes it
// (lower case), e.g.  light: { 'bg:#121419': '#f6f7f9' }.
// A NEW COLOUR IN style.css needs nothing: the next build gives it its variable and its colour in each theme.

// (v233) the Motor window's SVG surfaces - the plots' ground, the rotor's disc and hub - are fills, which the roles take
// for line art: in the light themes they would come out dark. They are surfaces: light.
const OVERRIDES = { contrast: { 'bg:#ffb400': '#ffb400', 'fg:#1b1401': '#1b1401', 'bd:#ffd76a': '#ffd76a' },   // (v238) the AI OK mark is amber with dark words in every theme
  light: { 'bg:#ffb400': '#ffb400', 'fg:#1b1401': '#1b1401', 'bd:#ffd76a': '#b97f00', 'fg:#0e131a': '#f7f8fa', 'fg:#0e131b': '#eef1f5', 'fg:#1a212b': '#dde2ea' },
  'light-contrast': { 'bg:#ffb400': '#ffb400', 'fg:#1b1401': '#000000', 'bd:#ffd76a': '#7a5400', 'fg:#0e131a': '#ffffff', 'fg:#0e131b': '#f4f6f9', 'fg:#1a212b': '#d8dde6' } };

// ── colours ──
function parse(c) {
  c = c.trim().toLowerCase();
  let m = /^#([0-9a-f]{3,8})$/.exec(c);
  if (m) { let h = m[1]; if (h.length === 3 || h.length === 4) h = h.split('').map(x => x + x).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 }; }
  m = /^rgba?\(\s*([\d.]+)\s*[, ]\s*([\d.]+)\s*[, ]\s*([\d.]+)\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/.exec(c);
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : /%$/.test(m[4]) ? parseFloat(m[4]) / 100 : +m[4] };
  return null;
}
function toHsl({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: Math.min(1, s), l };
}
function fromHsl({ h, s, l }) {
  l = Math.max(0, Math.min(1, l)); s = Math.max(0, Math.min(1, s));
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255) };
}
const hex = ({ r, g, b }, a) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('') + (a < 1 ? Math.round(a * 255).toString(16).padStart(2, '0') : '');

// ── the themes: a Dark colour's lightness (0 black .. 1 white) to the theme's, by role; hue and saturation are kept ──
const up = (l, k) => l + (1 - l) * k;                    // toward white by k
const flip = l => 1 - l;                                 // dark <-> light
const THEMES = {
  // DARK, HIGH CONTRAST: words brighter, surfaces darker, edges plainer
  contrast(role, { h, s, l }) {
    if (role === 'fg') return { h, s, l: l >= 0.3 ? up(l, 0.45) : l };        // (dark words on a bright chip stay dark)
    if (role === 'bd') return { h, s, l: l < 0.6 ? up(l, 0.25) : l };
    return { h, s, l: l < 0.35 ? l * 0.55 : l };
  },
  // LIGHT: every lightness turned over - the dark page pale, the pale words dark; a coloured word kept dark enough to read
  light(role, { h, s, l }) {
    let v = flip(l);
    if (role === 'fg' && s > 0.25) v = Math.min(v, 0.42);
    return { h, s, l: v };
  },
  // LIGHT, HIGH CONTRAST: the same, the words darker, the surfaces whiter, the edges darker
  'light-contrast'(role, { h, s, l }) {
    let v = flip(l);
    if (role === 'fg') v = s > 0.25 ? Math.min(v * 0.75, 0.33) : v <= 0.6 ? v * 0.55 : v;
    else if (role === 'bd') v = v > 0.4 ? v * 0.75 : v;
    else v = v >= 0.65 ? up(v, 0.6) : v;
    return { h, s, l: v };
  },
};

const ROLE = prop => /^(?:color|fill|stroke|caret-color|-webkit-text-fill-color|-webkit-text-stroke(?:-color)?|text-decoration(?:-color)?|text-emphasis-color|accent-color|column-rule(?:-color)?)$/.test(prop) ? 'fg'
  : /^(?:border|outline)/.test(prop) ? 'bd' : /^(?:box-shadow|text-shadow|filter|backdrop-filter)$/.test(prop) ? null : 'bg';
const COLOR = /#[0-9a-fA-F]{3,8}\b|rgba?\([^()]*\)/g;
// (v245; Chip, 11 Dec 2026: "Yes, option C for the brain!") A PICTURE KEEPS ITS COLOURS IN EVERY THEME: the rules and
// @keyframes of the top bar's brain. Turned over with the words' colours, the pink brain was maroon in the light
// themes and its white-hot pulse went black. (The book and the help ball are pictures already: their colours are in
// their SVG.) A rule is a picture's when its selector names one of these.
const PICTURE = /\.tb-brain\b|@keyframes\s+tb-brain-/;
// (v260-pre22; the interface audit, finding 39) A RULE WRITTEN FOR A THEME IS THAT THEME'S ALREADY: `html.app-light .x { ... }`
// gives the light colours as they are to be. Turned over like the rest they came out dark again - Share run, its dialog, the
// Diagram window and the status line's buttons were near-black in the light theme.
const OWN = /html\.app-(?:light|contrast)/;

function themeCss(css) {
  const vars = new Map();                                // 'role:colour' -> { name, role, src, rgba }
  const use = (role, text) => {
    const c = parse(text); if (!c) return text;
    const key = role + ':' + text.toLowerCase().replace(/\s+/g, '');
    let v = vars.get(key);
    if (!v) { v = { name: '--a' + { fg: 'f', bg: 'b', bd: 'e' }[role] + vars.size.toString(36), role, key, c }; vars.set(key, v); }
    return 'var(' + v.name + ')';
  };
  // the declarations of one block: "prop: value; prop: value"
  const decls = body => body.replace(/(^|[;{\s])([-\w]+)(\s*:\s*)([^;{}]*)/g, (all, lead, prop, colon, value) => {
    // (v269; the interface audit's 42: "Name about a dozen colours ... as variables") A NAMED COLOUR SAYS ITS ROLE IN ITS NAME: --fg-* is words and line
    // art, --bd-* an edge, --bg-* a surface. Its value is themed by that role, so `color: var(--fg-text)` is in every theme exactly what `color: #d6dbe5`
    // was. Any other custom property is left as written, as before. A NAME IS USED ONLY IN PROPERTIES OF ITS ROLE (tests/css-names-checks.js holds it).
    const named = /^--(fg|bd|bg)-/.exec(prop);
    const role = named ? named[1] : ROLE(prop.toLowerCase()); if (!role || (!named && /^--/.test(prop))) return all;
    return lead + prop + colon + value.replace(/url\([^)]*\)|"[^"]*"|'[^']*'|#[0-9a-fA-F]{3,8}\b|rgba?\([^()]*\)/g, t => (/^(?:url|"|')/.test(t) ? t : use(role, t)));
  });
  // walk the sheet: comments and strings kept; a block with no block inside is declarations
  function themeWalk(text, pic) {                        // a run of rules (the sheet, or the inside of @media / @keyframes)
    let o = '', k = 0;
    while (k < text.length) {
      if (text[k] === '/' && text[k + 1] === '*') { const e = text.indexOf('*/', k + 2), end = e < 0 ? text.length : e + 2; o += text.slice(k, end); k = end; continue; }
      const open = text.indexOf('{', k); if (open < 0) { o += text.slice(k); break; }
      o += text.slice(k, open);                          // the selector / the at-rule's head: never touched
      // (v269-pre7: the head WITHOUT ITS COMMENTS. A comment standing between two rules is part of the text before the next "{", and one that
      // named `html.app-light` made the rule after it a theme's own: the names' block was kept as written and every name was dark in all four themes.)
      const head = text.slice(k, open).replace(/\/\*[\s\S]*?\*\//g, ''), keep = pic || PICTURE.test(head) || OWN.test(head);   // (a picture's rule: its colours are the same in every theme)
      let j = open + 1, depth = 1, inner = false, q = null;
      for (; j < text.length && depth; j++) { const ch = text[j];
        if (q) { if (ch === q && text[j - 1] !== '\\') q = null; continue; }
        if (ch === '"' || ch === "'") q = ch;
        else if (ch === '/' && text[j + 1] === '*') { const e = text.indexOf('*/', j + 2); j = e < 0 ? text.length : e + 1; }
        else if (ch === '{') { depth++; inner = true; } else if (ch === '}') depth--; }
      const body = text.slice(open + 1, j - 1);
      o += '{' + (inner ? themeWalk(body, keep) : keep ? body : decls(body)) + '}';
      k = j;
    }
    return o;
  }
  const out = themeWalk(css);
  const list = [...vars.values()];
  const root = ':root{' + list.map(v => v.name + ':' + hex(v.c, v.c.a)).join(';') + '}';
  const themes = Object.keys(THEMES).map(id => 'html.app-' + id + '{' + list.map(v => {
    const o = OVERRIDES[id] && OVERRIDES[id][v.key];
    return v.name + ':' + (o || hex(fromHsl(THEMES[id](v.role, toHsl(v.c))), v.c.a));
  }).join(';') + '}');
  return { css: '/* the app\'s colours as variables, and each theme\'s (tools/app-themes.js) */\n' + root + '\n' + themes.join('\n') + '\n' + out, count: list.length };
}

module.exports = { themeCss, parse, toHsl, fromHsl, THEMES, ROLE };
