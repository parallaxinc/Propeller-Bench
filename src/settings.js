// ─────────────────────────────────────────────────────────────────────────────
//  Style settings: every kind of word is put in a group, and each group can be
//  given any of the editor's effects (colours, fade direction, shimmer, weight,
//  slant, glow, raised shadow, underline, key badge, background patch).
//  Changes show live; Save keeps them in this browser / app, Export / Import
//  move them between machines as a .json file.
// ─────────────────────────────────────────────────────────────────────────────

const STYLE_STORE_KEY = 'p2-bench.styles.v1';

const SIZED = places => places.flatMap(p => ['long', 'byte', 'word'].flatMap(s => [`${p}Decl_${s}`, `${p}Ref_${s}`]));

const STYLE_GROUPS = [
  { cat: 'Section keywords', items: [
    { id: 'sec_con', name: 'CON', keys: ['block_con'], bands: ['con'] },
    { id: 'sec_var', name: 'VAR', keys: ['block_var'], bands: ['var'] },
    { id: 'sec_obj', name: 'OBJ', keys: ['block_obj'], bands: ['obj'] },
    { id: 'sec_pub', name: 'PUB', keys: ['block_pub'], bands: ['pub'] },
    { id: 'sec_pri', name: 'PRI', keys: ['block_pri'], bands: ['pri'] },
    { id: 'sec_dat', name: 'DAT', keys: ['block_dat'], bands: ['dat'] },
  ]},
  { cat: 'Methods', items: [
    { id: 'm_decl', name: 'Method names where declared', keys: ['methodDecl'] },
    { id: 'm_call', name: 'Method names where called', keys: ['methodCall'] },
    { id: 'm_builtin', name: 'Built-in methods (COGINIT, PINHIGH …)', keys: ['builtin'] },
  ]},
  { cat: 'Objects', items: [
    { id: 'o_decl', name: 'Object names where declared', keys: ['objDecl'] },
    { id: 'o_ref', name: 'Object names where used', keys: ['objRef'] },
  ]},
  { cat: 'Constants and numbers', items: [
    { id: 'c_user', name: 'Your constants (CON)', keys: ['constDecl', 'constRef'] },
    { id: 'c_builtin', name: 'Built-in constants (POSX, P_ADC …)', keys: ['constant', 'hwconst'] },
    { id: 'c_special', name: 'Special constants (_clkfreq, clkfreq_ …)', keys: ['specialConst'] },
    { id: 'c_num', name: 'Numbers', keys: ['number'] },
  ]},
  { cat: 'Structures', note: '(defined in CON blocks)', items: [
    { id: 'st_kw', name: 'STRUCT keyword', keys: ['structKw'] },
    { id: 'st_type', name: 'STRUCT type names', keys: ['structDecl', 'structType'] },
    { id: 'st_mem', name: 'STRUCT members (x, y; p.x …)', keys: ['structMember'] },
  ]},
  { cat: 'Variables', items: [
    { id: 'v_var', name: 'VAR variables', keys: SIZED(['var']), sized: true },
    { id: 'pv_byte', name: '^BYTE pointers', keys: ['ptr_var_byte'], parent: 'v_var' },
    { id: 'pv_word', name: '^WORD pointers', keys: ['ptr_var_word'], parent: 'v_var' },
    { id: 'pv_long', name: '^LONG pointers', keys: ['ptr_var_long'], parent: 'v_var' },
    { id: 'pv_struct', name: '^Structure pointers', keys: ['ptr_var_struct'], parent: 'v_var' },
    { id: 'v_local', name: 'PUB/PRI parameters, results, locals', keys: SIZED(['local', 'param', 'result']), sized: true },
    { id: 'pl_byte', name: '^BYTE pointers', keys: ['ptr_local_byte'], parent: 'v_local' },
    { id: 'pl_word', name: '^WORD pointers', keys: ['ptr_local_word'], parent: 'v_local' },
    { id: 'pl_long', name: '^LONG pointers', keys: ['ptr_local_long'], parent: 'v_local' },
    { id: 'pl_struct', name: '^Structure pointers', keys: ['ptr_local_struct'], parent: 'v_local' },
    { id: 'v_dat', name: 'DAT symbols', keys: [...SIZED(['dat']), 'label', 'localLabel', 'labelRef'], sized: true },
  ]},
  { cat: 'Keywords', items: [
    { id: 'k_flow', name: 'Flow control (IF, REPEAT, CASE …)', keys: ['flow'] },
    { id: 'k_reg', name: 'Registers (DIRA, OUTB, PTRA …)', keys: ['register'] },
    { id: 'k_sys', name: 'System variables (CLKFREQ …)', keys: ['sysvar'] },
    { id: 'k_size', name: 'BYTE / WORD / LONG / FVAR / FVARS', keys: ['storage_long', 'storage_byte', 'storage_word', 'storage_fvar'], sized: true },
    { id: 'k_pre', name: 'Preprocessor (#define …)', keys: ['preproc'] },
  ]},
  { cat: 'Symbols', items: [
    { id: 's_ops', name: 'Operators and punctuation', keys: ['punct', 'operator', 'continuation', 'opword'] },
    { id: 's_imm', name: 'PASM # and ##', keys: ['pasmImmediate'] },
  ]},
  { cat: 'PASM', items: [
    { id: 'p_instr', name: 'Instructions (with conditions and effects)', keys: ['pasmInstr', 'pasmCond', 'pasmEffect'] },
    { id: 'p_dir', name: 'Directives (ORG, END, FIT, RES, FILE, ALIGN …)', keys: ['pasmDirective', 'storage'] },
  ]},
  { cat: 'Text', items: [
    { id: 't_str', name: 'Strings', keys: ['string'] },
    { id: 't_cmt', name: 'Comments', keys: ['comment'], perSec: true },
    { id: 't_doc', name: 'Doc comments', keys: ['docComment'], perSec: true },
    { id: 't_plain', name: 'Other words', keys: ['text'] },
  ]},
  { cat: 'DEBUG', items: [
    { id: 'd_debug', name: 'DEBUG', keys: ['debug'] },
    { id: 'd_meth', name: 'Debug methods (UDEC …)', keys: ['debugMethod'] },
    { id: 'd_disp', name: 'Debug displays', keys: ['debugDisplay'] },
    { id: 'd_dir', name: 'Debug directives', keys: ['debugDirective'] },
  ]},
];

// ── colour helpers ─────────────────────────────────────────────────────────
const Color = {
  parse(c) {                      // → { hex: '#rrggbb', a: 0..1 }
    c = String(c || '#ffffff').split('@')[0].trim();
    let m = c.match(/^#([0-9a-f]{3})$/i);
    if (m) return { hex: '#' + m[1].split('').map(x => x + x).join('').toLowerCase(), a: 1 };
    m = c.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/i);
    if (m) return { hex: '#' + m[1].toLowerCase(), a: m[2] ? parseInt(m[2], 16) / 255 : 1 };
    m = c.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i);
    if (m) return { hex: '#' + [m[1], m[2], m[3]].map(v => Math.round(+v).toString(16).padStart(2, '0')).join(''), a: m[4] != null ? +m[4] : 1 };
    return { hex: '#ffffff', a: 1 };
  },
  rgba(hex, a) {
    const n = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    return `rgba(${n[0]}, ${n[1]}, ${n[2]}, ${Math.round(a * 1000) / 1000})`;
  },
};

// ── a group's settings ⇄ the editor's style objects ─────────────────────────
function modelFromStyle(st) {
  st = st || {};
  const fill = Array.isArray(st.fill) ? st.fill : [st.fill || '#c8cdd8'];
  const colors = fill.map(c => Color.parse(c).hex);
  const mid = colors[Math.floor(colors.length / 2)];
  const glow = st.fringe ? Color.parse(st.fringe.color) : null;
  const lift = st.emboss ? Color.parse(st.emboss.dark) : null;
  const bar = st.title ? Color.parse(st.title.bar) : null;
  const halo = st.halo ? Color.parse(st.halo.color) : null;
  const chipFill = st.chip ? Color.parse(Array.isArray(st.chip.fill) ? st.chip.fill[0] : st.chip.fill) : null;
  return {
    colors,
    dir: st.sweep === 'diag' ? 'diag' : st.sweep ? 'across' : 'down',
    shimmer: !!st.shimmer,
    shimmerPeriod: st.shimmerPeriod || 7,
    weight: st.weight || 400,
    slant: st.slant || 0,
    glow: { on: !!glow, color: glow ? glow.hex : mid, strength: glow ? glow.a : 0.5, size: st.fringe ? st.fringe.blur : 0.35, layers: st.fringe ? st.fringe.passes || 1 : 1 },
    lift: { on: !!lift, depth: st.emboss ? st.emboss.depth : 0.07, strength: lift ? lift.a : 0.85 },
    underline: { on: !!bar, color: bar ? bar.hex : colors[colors.length - 1] },
    badge: !!st.badge,
    badgeSunken: !!(st.badge && st.badge.sunken),
    halo: { on: !!halo && halo.a > 0, color: halo ? halo.hex : mid, strength: halo && halo.a ? halo.a : 0.25, spread: st.halo ? st.halo.spread : 0.6 },
    patch: { on: !!chipFill, color: chipFill ? chipFill.hex : colors[0], strength: chipFill ? chipFill.a : 0.3 },
    // (v217) glass over the word's box
    gloss: { on: !!(st.glass && st.glass.gloss), strength: st.glass && st.glass.gloss ? st.glass.gloss.strength : 0.5 },
    rim: { on: !!(st.glass && st.glass.rim), strength: st.glass && st.glass.rim ? st.glass.rim.strength : 0.5 },
    glint: { on: !!(st.glass && st.glass.glint), strength: st.glass && st.glass.glint ? st.glass.glint.strength : 0.5, drift: st.glass && st.glass.glint ? st.glass.glint.drift || 0 : 0 },
    tint: { on: !!(st.glass && st.glass.tint), color: st.glass && st.glass.tint ? st.glass.tint.color : '#9fd8ff', strength: st.glass && st.glass.tint ? st.glass.tint.strength : 0.12 },
  };
}

function styleFromModel(m, base, key, ctx) {
  const st = { ...base };
  for (const p of ['fringe', 'emboss', 'title', 'badge', 'chip', 'sweep', 'shimmer', 'shimmerPeriod', 'halo', 'glass']) delete st[p];
  st.fill = m.colors.length === 1 ? m.colors[0] : m.colors.slice();
  st.weight = m.weight;
  const size = (key.match(/_(long|byte|word)$/) || [])[1];
  st.slant = ctx.sized && size ? ctx.sizeSlant[size] : m.slant;
  if (m.dir === 'across') st.sweep = true;
  if (m.dir === 'diag') st.sweep = 'diag';
  if (m.shimmer) { st.shimmer = true; st.shimmerPeriod = m.shimmerPeriod; }
  if (m.glow.on) st.fringe = { color: Color.rgba(m.glow.color, m.glow.strength), blur: m.glow.size, passes: m.glow.layers };
  if (m.lift.on) st.emboss = { light: 'rgba(0,0,0,0)', dark: Color.rgba('#000000', m.lift.strength), depth: m.lift.depth };
  if (m.underline.on) st.title = { wash: Color.rgba(m.underline.color, 0.12), bar: Color.rgba(m.underline.color, 0.8), barHeight: 0.06, barOffset: 0.19, pad: 0.15, trail: 6 };
  if (m.badge) st.badge = m.badgeSunken ? { ...ctx.badge, sunken: true } : ctx.badge;
  if (m.halo && m.halo.on) st.halo = { color: Color.rgba(m.halo.color, m.halo.strength), spread: m.halo.spread };
  if (m.patch.on) st.chip = { fill: Color.rgba(m.patch.color, m.patch.strength) };   // fills the key badge's inner face
  { const g = {};                                                                    // (v217) glass over the word's box
    if (m.gloss && m.gloss.on) g.gloss = { strength: m.gloss.strength };
    if (m.rim && m.rim.on) g.rim = { strength: m.rim.strength };
    if (m.glint && m.glint.on) g.glint = { strength: m.glint.strength, drift: m.glint.drift || 0 };
    if (m.tint && m.tint.on) g.tint = { color: m.tint.color, strength: m.tint.strength };
    if (Object.keys(g).length) st.glass = g; }
  return st;
}

const clone = o => JSON.parse(JSON.stringify(o));

// ── presets: whole looks to start from (the Styles panel's Preset menu) ──────
// Each one is built from the built-in look ('classic') by changing groups, section backgrounds, the editor's
// own colours (chrome) and how keys are shaded (look = theme.badgeShading).
const ALL_GROUPS = STYLE_GROUPS.flatMap(c => c.items.map(g => g.id));
const SEC_NAMES = ['con', 'var', 'obj', 'pub', 'pri', 'dat'];
const SECTIONS = ['sec_con', 'sec_var', 'sec_obj', 'sec_pub', 'sec_pri', 'sec_dat'];
const OFF = { glow: false, lift: false, halo: false, underline: false, patch: false, gloss: false, rim: false, glint: false, tint: false };
function setGroups(m, ids, patch) {
  for (const id of [].concat(ids)) {
    const g = m.groups[id]; if (!g) continue;
    for (const k in patch) {
      const v = patch[k];
      if (k in OFF && typeof v === 'boolean') g[k].on = v;
      else if (v && typeof v === 'object' && !Array.isArray(v) && g[k] && typeof g[k] === 'object') Object.assign(g[k], v);
      else g[k] = Array.isArray(v) ? v.slice() : v;
    }
  }
}
const plainAll = (m, ids = ALL_GROUPS) => setGroups(m, ids, { ...OFF, badge: false, badgeSunken: false, shimmer: false });
const bandsAll = (m, b) => { for (const k in b) m.bands[k] = b[k].slice(); };

const STYLE_PRESETS = [
  { id: 'classic', name: 'Classic', desc: 'The built-in look: rich gradients, raised section keys, neon flow keywords.', make() {} },

  // (v227) for a screen where the built-in look is too dim (JonnyMac, 29 Nov 2026): everything of Classic kept - the
  // gradients, the keys, the glows - with every word's colours lifted toward white, comments and line numbers plainly
  // readable, and the page and its section shades taken nearly to black
  { id: 'contrast', name: 'High contrast', desc: 'Classic, brighter: every colour lifted toward white on a near-black page, comments and line numbers easy to read.', make(m) {
    const mix = (c, to, t) => { const h = x => parseInt(x, 16), a = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(c), b = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(to); if (!a) return c;
      return '#' + [1, 2, 3].map(k => Math.round(h(a[k]) + (h(b[k]) - h(a[k])) * t).toString(16).padStart(2, '0')).join(''); };
    for (const id of ALL_GROUPS) { const g = m.groups[id]; if (g && Array.isArray(g.colors)) g.colors = g.colors.map(c => mix(c, '#ffffff', 0.3)); }
    setGroups(m, 't_cmt', { colors: ['#c3ccd6'], weight: 400 });
    setGroups(m, 't_plain', { colors: ['#ffffff'] });
    for (const b in m.bands) m.bands[b] = m.bands[b].map(c => mix(c, '#000000', 0.55));
    Object.assign(m.chrome, { background: '#000000', gutterBg: '#000000', gutterText: '#a4adbc', gutterActive: '#ffffff', currentLine: 'rgba(255,255,255,0.09)' });
  } },

  { id: 'keycap', name: 'Keycap', desc: 'Section keywords on bright keys in their own colours, over calmer section shades.', make(m) {
    Object.assign(m.look, { tint: 'word', sat: 0.9, face: [0.62, 0.48], faceSunken: [0.36, 0.46], light: 0.86, dark: 0.28, gloss: 0.26, shadow: 0.6 });
    bandsAll(m, { con: ['#17160f', '#1b1a12'], var: ['#0b190d', '#0e1e10'], obj: ['#0f0f12', '#0f0f12'],
      pub: ['#07181b', '#091d20'], pri: ['#07181b', '#091d20'], dat: ['#11190f', '#141d12'] });
    setGroups(m, 'sec_obj', { colors: ['#9fd8e6', '#c3b8f2'], shimmer: false });
  } },

  { id: 'neon', name: 'Neon', desc: 'Near-black page; section keywords, method names and flow keywords glow in their own colours.', make(m) {
    Object.assign(m.chrome, { background: '#08080d', gutterBg: '#06060a', gutterText: '#3a3f4f', currentLine: 'rgba(255,255,255,0.05)' });
    bandsAll(m, { con: ['#110f08', '#13110a'], var: ['#06110a', '#07140c'], obj: ['#0b0b10', '#0b0b10'],
      pub: ['#050f19', '#06121e'], pri: ['#050f19', '#06121e'], dat: ['#0f0913', '#120b17'] });
    setGroups(m, SECTIONS, { badge: false, weight: 800 });
    for (const id of SECTIONS) setGroups(m, id, { glow: { on: true, color: m.groups[id].colors[Math.floor(m.groups[id].colors.length / 2)], strength: 1, size: 0.7, layers: 3 } });
    setGroups(m, 'm_decl', { lift: false, glow: { on: true, color: '#2ec8ff', strength: 0.9, size: 0.6, layers: 2 } });
    setGroups(m, 'm_call', { lift: false, glow: { on: true, color: '#2ec8ff', strength: 0.6, size: 0.45, layers: 1 } });
    setGroups(m, 'm_builtin', { lift: false, glow: { on: true, color: '#3aa8ff', strength: 0.6, size: 0.45, layers: 1 } });
    setGroups(m, 'k_sys', { glow: { on: true, color: '#ff7a1a', strength: 0.6, size: 0.45, layers: 1 } });
    setGroups(m, 'd_debug', { glow: { on: true, color: '#8b5cf6', strength: 0.7, size: 0.5, layers: 1 } });
    setGroups(m, 't_str', { glow: { on: true, color: '#ffb347', strength: 0.3, size: 0.4, layers: 1 } });
    setGroups(m, 't_cmt', { colors: ['#59677a'] });
  } },

  { id: 'glass', name: 'Glass', desc: 'Soft tinted patches instead of keys: section keywords, flow, DEBUG and system variables sit on light washes of colour.', make(m) {
    setGroups(m, SECTIONS, { badge: false });
    for (const id of SECTIONS) setGroups(m, id, { patch: { on: true, color: m.groups[id].colors[0], strength: 0.28 } });
    setGroups(m, 'k_flow', { glow: false, colors: ['#ff8fa0', '#ff5c74'], patch: { on: true, color: '#ff3048', strength: 0.15 } });
    setGroups(m, 'k_sys', { patch: { on: true, color: '#ff9a3d', strength: 0.14 } });
    setGroups(m, 'd_debug', { patch: { on: true, color: '#8b5cf6', strength: 0.2 } });
    setGroups(m, ['m_decl', 'm_call', 'm_builtin'], { lift: false });
    setGroups(m, 'm_decl', { patch: { on: true, color: '#2ec8ff', strength: 0.12 } });
    bandsAll(m, { con: ['#16161a', '#19191e'], var: ['#16161a', '#19191e'], obj: ['#16161a', '#19191e'],
      pub: ['#141820', '#171c25'], pri: ['#141820', '#171c25'], dat: ['#16161a', '#19191e'] });
    Object.assign(m.chrome, { background: '#131419' });
  } },

  { id: 'minimal', name: 'Minimal', desc: 'Flat colours on one quiet background, no effects: a calm, familiar code-editor look.', make(m) {
    plainAll(m);
    const C = (ids, c, w, sl) => setGroups(m, ids, { colors: [c], dir: 'down', ...(w ? { weight: w } : {}), ...(sl !== undefined ? { slant: sl } : {}) });
    C(SECTIONS, '#c678dd', 700); C('k_flow', '#c678dd', 600); C(['k_reg', 'k_sys'], '#e06c75', 500);
    C(['m_decl', 'm_call'], '#61afef', 500); C('m_builtin', '#56b6c2', 500, 0);
    C(['o_decl', 'o_ref'], '#e5c07b', 500);
    C(['c_user', 'c_builtin', 'c_special', 'c_num'], '#d19a66', 400);
    C(['st_kw'], '#c678dd', 600); C(['st_type'], '#e5c07b', 500); C(['st_mem'], '#abb2bf', 400);
    C(['v_var', 'pv_byte', 'pv_word', 'pv_long', 'pv_struct'], '#e5c07b', 400);
    C(['v_local', 'pl_byte', 'pl_word', 'pl_long', 'pl_struct'], '#e06c75', 400);
    C('v_dat', '#56b6c2', 400); C('k_size', '#c678dd', 500); C('k_pre', '#7f848e', 500);
    C(['s_ops', 's_imm'], '#abb2bf', 500); C(['p_instr'], '#61afef', 400); C(['p_dir'], '#c678dd', 600);
    C('t_str', '#98c379', 400, 0); C('t_cmt', '#5c6370', 400); C('t_doc', '#7a8a7a', 400); C('t_plain', '#abb2bf', 400);
    C(['d_debug', 'd_meth', 'd_disp', 'd_dir'], '#b294f0', 500);
    Object.assign(m.chrome, { background: '#1e2127', gutterBg: '#1b1e23', gutterText: '#4b5263', currentLine: 'rgba(255,255,255,0.04)', cursor: '#528bff' });
    bandsAll(m, Object.fromEntries(['con', 'var', 'obj', 'pub', 'pri', 'dat'].map(b => [b, ['#1e2127', '#21252b']])));
  } },

  { id: 'phosphor', name: 'Phosphor', desc: 'A green-screen terminal: one glowing colour in brighter and dimmer shades, keys pressed into the glass.', make(m) {
    plainAll(m);
    const G = (ids, c, extra = {}) => setGroups(m, ids, { colors: [].concat(c), dir: 'down', ...extra });
    G(ALL_GROUPS, ['#9dffb4', '#4ce17a']);
    G(SECTIONS, ['#e4ffe9', '#7dff9e'], { weight: 800, badge: true, badgeSunken: true });
    G(['k_flow', 'm_decl', 'd_debug'], ['#e4ffe9', '#7dff9e'], { glow: { on: true, color: '#33ff66', strength: 0.55, size: 0.5, layers: 1 } });
    G(['m_call', 'm_builtin', 'k_sys', 'k_reg'], ['#c8ffd4', '#62f08c']);
    G(['t_cmt', 't_doc'], ['#2f8a4a']); G(['s_ops', 's_imm'], ['#7fdc98']); G('t_str', ['#b6ffc8', '#7df0a0']);
    G(['c_num'], ['#8af5a8']);
    Object.assign(m.look, { tint: 'word', sat: 0.8, faceSunken: [0.12, 0.2], light: 0.45, dark: 0.08, outline: 0.6 });
    Object.assign(m.chrome, { background: '#040906', gutterBg: '#030704', gutterText: '#1f5a30', gutterActive: '#7dff9e', cursor: '#7dff9e',
      selection: 'rgba(60, 255, 120, 0.22)', currentLine: 'rgba(80, 255, 140, 0.05)' });
    bandsAll(m, Object.fromEntries(['con', 'var', 'obj', 'pub', 'pri', 'dat'].map(b => [b, ['#05100a', '#06130b']])));
  } },

  { id: 'maui', name: 'Maui', desc: 'A deep blue sea: section keys and sea-blue words scintillate, the code grows in emerald greens, and the method names bloom like orchids in pink, red and white.', make(m) {
    plainAll(m);
    const S = (ids, c, extra = {}) => setGroups(m, ids, { colors: [].concat(c), dir: 'down', ...extra });
    const glow = (color, strength = 0.6, size = 0.5, layers = 1) => ({ glow: { on: true, color, strength, size, layers } });
    // the sea: blues that shimmer (each at its own pace, so the surface sparkles rather than pulses)
    S(SECTIONS, ['#e6fbff', '#5fd4f5', '#1a78d0'], { weight: 800, badge: true, dir: 'diag', shimmer: true, shimmerPeriod: 6, ...glow('#38c8ff', 0.7, 0.55, 2) });
    setGroups(m, ['sec_var', 'sec_pri'], { shimmerPeriod: 8 }); setGroups(m, ['sec_obj', 'sec_dat'], { shimmerPeriod: 5 });
    S('m_call', ['#a6f0ff', '#3cbcec'], { weight: 500, dir: 'across', shimmer: true, shimmerPeriod: 9 });
    S('m_builtin', ['#9fd0ff', '#4a98f5'], { weight: 500 });
    S('p_instr', ['#a8e6ff', '#3fa6ea'], { dir: 'across', shimmer: true, shimmerPeriod: 11 });
    S(['k_size', 's_imm'], ['#6cd6f5', '#2fa0dc'], { weight: 600 });
    S('v_dat', ['#8fe0f5', '#3fb0dd']);
    // the plants: emerald greens, from bright new leaves to deep jungle
    S('k_flow', ['#c8ffe0', '#3ee08a', '#0c9a55'], { weight: 700, ...glow('#1fd47a', 0.55, 0.45) });
    S(['k_reg', 'k_sys'], ['#8ff5d0', '#22c494'], { weight: 600 });
    S(['v_var', 'pv_byte', 'pv_word', 'pv_long', 'pv_struct'], ['#a6f5b8', '#3fcf72']);
    S(['v_local', 'pl_byte', 'pl_word', 'pl_long', 'pl_struct'], ['#d0fadc', '#79e6a2']);
    S(['c_user', 'c_builtin'], ['#c9f59c', '#5ccf62']);
    S(['st_kw', 'p_dir'], ['#7ff2b4', '#20b86a'], { weight: 700 });
    S('st_type', ['#c9f59c', '#5ccf62'], { weight: 600 }); S('st_mem', ['#b8f0cc']);
    // the orchids: a bright splash of pink / red and white, here and there
    S('m_decl', ['#ffffff', '#ffa6d2', '#ff3d8e'], { weight: 800, ...glow('#ff4fa0', 0.75, 0.55, 2) });
    S('c_special', ['#ffd0dc', '#ff4a6e'], { weight: 600 });
    S('d_debug', ['#ffffff', '#ff6f96'], { weight: 700, ...glow('#ff3d7a', 0.5, 0.45) });
    S(['d_meth', 'd_disp', 'd_dir'], ['#ffc2d8', '#ff85b0']);
    S(['o_decl', 'o_ref'], ['#ffffff', '#d6ecff'], { weight: 600 });
    S('c_num', ['#f4fbff', '#d2ecf8']);
    S('t_str', ['#ffffff', '#c6f7e8']);
    // the rest: quiet, like water over sand
    S(['s_ops'], ['#9cc4d8']); S('k_pre', ['#7f9fb8'], { weight: 500 });
    S('t_cmt', ['#4f8798']); S('t_doc', ['#5fa08f']); S('t_plain', ['#cde2ec']);
    Object.assign(m.look, { tint: 'word', sat: 1, face: [0.6, 0.42], light: 0.8, dark: 0.3, gloss: 0.32, shadow: 0.6 });
    Object.assign(m.chrome, { background: '#061424', gutterBg: '#05101d', gutterText: '#2c5878', gutterActive: '#7fe8ff', cursor: '#5fe0ff',
      selection: 'rgba(56, 180, 255, 0.26)', currentLine: 'rgba(90, 200, 255, 0.06)' });
    bandsAll(m, { con: ['#07192c', '#081c31'], var: ['#061d22', '#072126'], obj: ['#0a1628', '#0b192c'],
      pub: ['#061a30', '#071d36'], pri: ['#071a2a', '#081d2f'], dat: ['#071f1e', '#082322'] });
  } },
];
const CHROME_KEYS = ['background', 'gutterBg', 'gutterText', 'gutterActive', 'cursor', 'selection', 'currentLine'];

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ── the panel ──────────────────────────────────────────────────────────────
class StyleSettings {
  constructor(editor, panel) {
    this.ed = editor;
    this.panel = panel;
    const th = editor.theme;
    this.baseStyles = clone(th.styles);                 // built-in look, before any saved settings
    this.groups = STYLE_GROUPS.flatMap(c => c.items.map(g => ({ ...g, cat: c.cat })));
    this.byId = Object.fromEntries(this.groups.map(g => [g.id, g]));
    this.keyToGroup = {};
    for (const g of this.groups) for (const k of g.keys) this.keyToGroup[k] = g;
    this.defaults = this._capture();                    // { groups, sizeSlant, bands }
    this.current = clone(this.defaults);
    this.saved = clone(this.defaults);
    this.open = null;                                   // id of the expanded group
    const stored = this._readStore();
    if (stored) { this._load(stored); this.saved = clone(this.current); this.applyAll(); }
    this._build();
    editor.on('cursor', () => this._updateUnderCursor());
  }

  _capture() {
    const th = this.ed.theme, groups = {};
    for (const g of this.groups) groups[g.id] = modelFromStyle(this.baseStyles[g.keys[0]]);
    const bands = {};
    for (const b in th.blockBands) bands[b] = th.blockBands[b].slice(0, 2).map(c => Color.parse(c).hex);   // (a third entry, v217: lines to fade over; the defaults alternate and have none)
    const chrome = {}; for (const k of CHROME_KEYS) chrome[k] = th[k];
    return { groups, sizeSlant: { ...th.variables.slant }, bands, chrome, look: clone(th.badgeShading), preset: 'classic', bandMode: 'alt', bandLines: 4, diagramColor: 50, diagram: clone(DIAGRAM_DEFAULT), lineSpacing: 150, flyTime: 10 };   // (bandMode: alt | none | top | bottom, for every section; bandLines 1..8)
  }
  // a preset's whole look (unsaved until Save)
  usePreset(id) {
    const p = STYLE_PRESETS.find(x => x.id === id); if (!p) return;
    const m = clone(this.defaults); p.make(m); m.preset = id;
    this.current = m; this.applyAll(); this._rebuildList(); this._refreshPreset();
    this._flash(p.name + ' — Save to keep it');
  }
  // (v227) View | Theme: a whole look chosen in the menu is applied AND kept (there is no Save there). false = the person
  // has changes of their own in Styles and would not give them up.
  get theme() { return this.current.preset || 'classic'; }
  get themes() { return STYLE_PRESETS.map(p => ({ id: p.id, name: p.name, desc: p.desc })); }
  hasOwnChanges() {                                       // (whatever the order of the keys: a look read back from the store has them in another)
    const eq = (a, b) => { if (a === b) return true; if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
      const ka = Object.keys(a), kb = Object.keys(b); return ka.length === kb.length && ka.every(k => eq(a[k], b[k])); };
    return !eq(this.current, this._base());
  }
  // what choosing this theme would ask first ('' = nothing: no changes of the person's own to lose). The page asks it
  // itself (window.benchAsk) and then calls chooseTheme(id, () => true): the browser's confirm() is refused, unseen, in the claude.ai pane
  themeAsks(id) { const p = STYLE_PRESETS.find(x => x.id === id); return p && this.hasOwnChanges() ? 'Your own changes in Styles will be replaced by the ' + p.name + ' theme. (Styles has Export, to keep them in a file first.) Go on?' : ''; }
  chooseTheme(id, ask = () => false) {      // (v240-pre4: with no ask given, own changes are NOT replaced - it was window.confirm)
    const p = STYLE_PRESETS.find(x => x.id === id); if (!p) return false;
    if (this.hasOwnChanges() && !ask(this.themeAsks(id))) return false;
    const m = clone(this.defaults); p.make(m); m.preset = id;
    this.current = m; this._baseCache = null; this.applyAll(); if (this.list) this._rebuildList(); this._refreshPreset();
    this.save();
    for (const fn of this.onTheme || []) fn(id);
    return true;
  }
  _refreshPreset() {
    for (const fn of this.onTheme || []) fn(this.theme);
    if (!this.presetSel) return;
    const p = STYLE_PRESETS.find(x => x.id === this.current.preset) || STYLE_PRESETS[0];
    this.presetSel.value = p.id;
    if (this.badgeSel) this.badgeSel.value = this.current.look.tint === 'surface' ? 'surface' : 'word';
    if (this.flySel) { const r = this.flySel.querySelector('input'), v = this.current.flyTime; if (+r.value !== v) { r.value = v; this.flySel.querySelector('.sp-val').textContent = flyFmt(v); } }
    if (this.lineSel) { const r = this.lineSel.querySelector('input'), v = this.current.lineSpacing; if (+r.value !== v) { r.value = v; this.lineSel.querySelector('.sp-val').textContent = lineFmt(v, this.ed); } }
    if (this.diagSel) { const r = this.diagSel.querySelector('input'), v = this.current.diagramColor; if (+r.value !== v) { r.value = v; this.diagSel.querySelector('.sp-val').textContent = diagFmt(v); } }
    if (this.bandSel) { this.bandSel.value = this.current.bandMode; const f = this.current.bandMode === 'top' || this.current.bandMode === 'bottom'; this.bandLen.hidden = !f;
      const r = this.bandLen.querySelector('input'); r.value = this.current.bandLines; this.bandLen.querySelector('.sp-val').textContent = this.current.bandLines + (this.current.bandLines === 1 ? ' line' : ' lines'); }
    const m = this._base();
    const edited = !same({ ...this.current, preset: 0 }, { ...m, preset: 0 });
    this.presetDesc.textContent = p.desc + (edited ? ' (changed since you chose it)' : '');
  }

  // settings to keep: only what differs from the built-in look
  _diff() {
    const out = { version: 1, groups: {} };
    for (const id in this.current.groups) if (!same(this.current.groups[id], this.defaults.groups[id])) out.groups[id] = this.current.groups[id];
    if (!same(this.current.sizeSlant, this.defaults.sizeSlant)) out.sizeSlant = this.current.sizeSlant;
    for (const b in this.current.bands) if (!same(this.current.bands[b], this.defaults.bands[b])) (out.bands = out.bands || {})[b] = this.current.bands[b];
    for (const k of ['chrome', 'look']) for (const f in this.current[k]) if (!same(this.current[k][f], this.defaults[k][f])) (out[k] = out[k] || {})[f] = this.current[k][f];
    if (this.current.bandMode !== 'alt') { out.bandMode = this.current.bandMode; out.bandLines = this.current.bandLines; }
    if (this.current.diagramColor !== 50) out.diagramColor = this.current.diagramColor;
    for (const k in this.current.diagram) if (!same(this.current.diagram[k], this.defaults.diagram[k])) (out.diagram = out.diagram || {})[k] = this.current.diagram[k];
    if (this.current.lineSpacing !== 150) out.lineSpacing = this.current.lineSpacing;
    if (this.current.flyTime !== 10) out.flyTime = this.current.flyTime;
    if (this.current.preset !== 'classic') out.preset = this.current.preset;
    return out;
  }
  _load(data) {
    this.current = clone(this.defaults);
    if (!data || typeof data !== 'object') return;
    for (const id in data.groups || {}) if (this.current.groups[id]) this.current.groups[id] = { ...this.current.groups[id], ...data.groups[id] };
    if (data.sizeSlant) Object.assign(this.current.sizeSlant, data.sizeSlant);
    for (const b in data.bands || {}) if (this.current.bands[b]) this.current.bands[b] = data.bands[b].slice(0, 2);
    if (Number.isFinite(data.diagramColor)) this.current.diagramColor = Math.max(0, Math.min(100, Math.round(data.diagramColor)));
    for (const k in data.diagram || {}) { const d = data.diagram[k], c = this.current.diagram[k]; if (!c || !d || typeof d !== 'object') continue;
      c.own = !!d.own; if (/^#[0-9a-f]{6}$/i.test(d.color)) c.color = d.color; if (Number.isFinite(d.glow)) c.glow = Math.max(0, Math.min(100, Math.round(d.glow))); }
    if (Number.isFinite(data.lineSpacing)) this.current.lineSpacing = Math.max(120, Math.min(150, Math.round(data.lineSpacing)));
    if (Number.isFinite(data.flyTime)) this.current.flyTime = Math.max(5, Math.min(20, Math.round(data.flyTime)));
    if (['none', 'top', 'bottom'].includes(data.bandMode)) { this.current.bandMode = data.bandMode; this.current.bandLines = Math.max(1, Math.min(8, data.bandLines | 0 || 4)); }
    for (const k of ['chrome', 'look']) for (const f in data[k] || {}) if (f in this.current[k]) this.current[k][f] = clone(data[k][f]);
    if (data.preset && STYLE_PRESETS.some(p => p.id === data.preset)) this.current.preset = data.preset;
  }
  _readStore() {
    try { const s = localStorage.getItem(STYLE_STORE_KEY); return s ? JSON.parse(s) : null; } catch { return null; }
  }

  // ── pushing settings into the editor ──
  applyGroup(id) {
    const g = this.byId[id], th = this.ed.theme;
    const ctx = { sized: g.sized, sizeSlant: this.current.sizeSlant, badge: th.blockBadge };
    for (const k of g.keys) th.styles[k] = styleFromModel(this.current.groups[id], this.baseStyles[k] || {}, k, ctx);
    // (v217, Chip) comments have colours, fade and shimmer of their own in each kind of section (m.sec.con ... m.sec.dat,
    // made when one is first changed); weight, slant and effects are the group's, the same in every section.
    // The editor looks for comment_con ... (src/editor.js kindOf) and falls back to comment.
    if (g.perSec) { const m = this.current.groups[id];
      for (const k of g.keys) for (const s of SEC_NAMES) { if (m.sec && m.sec[s]) th.styles[k + '_' + s] = styleFromModel({ ...m, ...m.sec[s] }, this.baseStyles[k] || {}, k, ctx); else delete th.styles[k + '_' + s]; } }
    for (const b of g.bands || []) th.blockBands[b] = this._bandFor(b);
  }
  // a section kind's band as the editor wants it (src/editor.js _band): its two shades as the Backgrounds choice uses them
  _bandFor(b) { const c = this.current.bands[b], m = this.current.bandMode, n = this.current.bandLines;
    return m === 'none' ? [c[0], c[0]] : m === 'top' ? [c[0], c[1], n] : m === 'bottom' ? [c[0], c[1], -n] : [c[0], c[1]]; }
  applyAll() {
    const th = this.ed.theme;
    for (const k of CHROME_KEYS) th[k] = this.current.chrome[k];
    th.badgeShading = clone(this.current.look);
    th.diagramColor = this.current.diagramColor / 100;
    { const D = this.current.diagram, K = DIAGRAM_KINDS.map(k => D[k.id].own ? { color: D[k.id].color, glow: D[k.id].glow / 100 * 0.9 } : null); th.diagramKinds = K.some(Boolean) ? [null, ...K] : null; }
    // (16 Dec 2026; Chip: "Let's do #2. That will be best.") LINE SPACING: 1.50 (roomy, as it was) down to 1.20, where a cell is the
    // Parallax font's own 1 x 2 and a drawing has its true proportions. The editor's lines, and the diagram characters' shapes
    // with them (the font's second axis: window.spin2fontSquish in app.js), so wires still meet from line to line.
    th.lineSpacing = this.current.lineSpacing / 100;
    th.flyTime = this.current.flyTime / 10;      // (17 Dec 2026; Chip: "Add a fly-time slider in Style that goes from 0.5 seconds to 2 seconds, with 1 second being the default") seconds; src/project.js flySec()
    if (this.ed.setLineSpacing) this.ed.setLineSpacing(th.lineSpacing);
    for (const g of this.groups) this.applyGroup(g.id);
    this._redraw();
  }
  _redraw() { this.ed._gradCache.clear(); this.ed.requestDraw(); }

  _changed(id) {
    if (id === '*sized') { for (const g of this.groups) if (g.sized) this.applyGroup(g.id); }
    else this.applyGroup(id);
    this._redraw();
    this._refreshSwatch(id);
    this._refreshState();
  }

  // ── commands ──
  save() {
    try {
      localStorage.setItem(STYLE_STORE_KEY, JSON.stringify(this._diff()));
      this.saved = clone(this.current);
      this._flash('Saved');
    } catch { this._flash('This browser won’t keep settings here — use Export'); }
    this._refreshState();
  }
  // (lane 2, rule H: WHAT CANNOT BE TAKEN BACK ASKS FIRST - Revert, Defaults and Import each threw away the changes made since the last Save at one press, with no
  // way back; Revert stands beside Save.) With unsaved changes the button asks in the app's own box (window.benchAsk); with none it acts at once, as before -
  // Defaults and Import can then be taken back by Revert. The methods themselves ask nothing (revert(), resetAll(): the tools' and the tests').
  _sure(yes, text, go) { if (same(this.current, this.saved) || typeof window.benchAsk !== 'function') { go(); return; } window.benchAsk('Styles', text, yes).then(ok => { if (ok) go(); }, () => {}); }
  revert() { this.current = clone(this.saved); this.applyAll(); this._rebuildList(); this._flash('Back to your saved settings'); }
  resetAll() { this.current = clone(this.defaults); this.applyAll(); this._rebuildList(); this._flash('Built-in look restored (not saved yet)'); }
  resetGroup(id) {
    const g = this.byId[id];
    const base = this._base();
    this.current.groups[id] = clone(base.groups[id]);
    for (const b of g.bands || []) this.current.bands[b] = clone(base.bands[b]);
    this._changed(id); this._rebuildList();
  }
  // copy / paste a whole look between groups, to build similar schemes quickly
  copyLook(id) {
    this.clip = { from: id, model: clone(this.current.groups[id]) };
    this._flash('Copied the look of ' + this.byId[id].name + ' — open another group and Paste');
    this._rebuildList();
  }
  pasteLook(id) {
    if (!this.clip) return;
    this.current.groups[id] = clone(this.clip.model);
    this._changed(id); this._rebuildList();
    this._flash('Pasted the look of ' + this.byId[this.clip.from].name + ' into ' + this.byId[id].name);
  }

  // copy another group's look, but keep this group's soft light (pointers)
  matchGroup(id, from) {
    const m = clone(this.current.groups[from]), size = (this.byId[id].keys[0].match(/_(byte|word|long)$/) || [])[1];
    m.halo = clone(this.current.groups[id].halo);
    m.slant = size ? this.current.sizeSlant[size] : this.current.sizeSlant.long;
    this.current.groups[id] = m;
    this._changed(id); this._rebuildList();
  }
  exportFile() {
    const blob = new Blob([JSON.stringify(this._diff(), null, 2)], { type: 'application/json' });
    if (window.claude && window.claude.use) {               // the claude.ai viewer blocks plain download links
      window.claude.use('downloads').then(d => { if (d) d.save({ filename: 'p2-bench-styles.json', data: blob }).catch(() => {}); else this._plainDownload(blob); }, () => this._plainDownload(blob));
      return;
    }
    this._plainDownload(blob);
  }
  _plainDownload(blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'p2-bench-styles.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  importFile() {
    const inp = window.pickerInput({ accept: '.json,application/json' });
    inp.onchange = async () => {
      const f = inp.files[0]; inp.remove(); if (!f) return;
      let data; try { data = JSON.parse(await f.text()); if (!data || typeof data !== 'object' || Array.isArray(data)) throw 0; } catch { this._flash('That file isn’t a style settings file'); return; }
      this._sure('Import', 'The changes made since the last Save will be replaced by those of ' + f.name + '. Go on?', () => {
        try { this._load(data); this.applyAll(); this._rebuildList(); this._flash(`Loaded ${f.name} — Save to keep it`); } catch { this._flash('That file isn’t a style settings file'); } });
    };
    inp.click();
  }
  // (lane 2, rules A and J: THE KEYBOARD WORKS ALONE; ESC LEAVES - Ctrl+, opened the panel and left the keyboard in the code, where Tab indents: nothing in the panel
  // could be reached without the mouse; and Esc did nothing in it.) Opened, the panel has the keyboard (itself, not a control: an arrow key changes nothing; Tab
  // goes to Preset); Esc in it shuts it, and the keyboard is in the code again. A press in the code takes the keyboard there as before, the panel staying.
  toggle(force) {
    const show = force ?? this.panel.hidden, was = !this.panel.hidden;
    this.panel.hidden = !show;
    if (show) { this._updateUnderCursor(); if (!was) { this.panel.tabIndex = -1; try { this.panel.focus({ preventScroll: true }); } catch (e) {} }
      if (!this._keys) { this._keys = true; this.panel.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); this.toggle(false); return; }
        const h = (e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('sp-rowhead') ? e.target : null; if (h) { e.preventDefault(); h.click(); } }); } }      // (a kind's row by the keyboard: _rowKeys)
    else this.ed.focus();
  }
  // (lane 2, rule J) A KIND'S ROW IS A BUTTON TO THE KEYBOARD TOO: a tab stop, Enter or the space bar opens and shuts it (toggle's key handler) - and since a press
  // on a row builds the whole list anew, the keyboard is put back on the row it was on (it was dropped on the page's body)
  _rowKeys(at) { for (const h of this.list.querySelectorAll('.sp-rowhead')) { const open = h.parentNode.classList.contains('open'); h.tabIndex = 0; h.setAttribute('role', 'button'); h.setAttribute('aria-expanded', open ? 'true' : 'false');
      h.title = open ? 'Press to shut this kind\'s settings' : 'Press to open this kind\'s settings: its colour, weight and look'; }      // (lane 2, stage 10, rule D; the robot's batch 7: a kind's row had no hover)
    if (at) { const h = [...this.list.querySelectorAll('.sp-rowhead')].find(h => this._rowId(h) === at); if (h) { try { h.focus({ preventScroll: true }); } catch (e) {} } } }
  _rowId(h) { const n = h && h.querySelector('.sp-name'); return h ? (h.parentNode.classList.contains('sp-child') ? 'c:' : 'r:') + (n ? n.textContent : '') : ''; }

  // ── building the panel ──
  _build() {
    const p = this.panel;
    p.innerHTML = '';
    p.append(
      el('div', { class: 'sp-head' }, [
        el('span', { class: 'sp-title' }, 'Styles'),
        el('span', { class: 'grow' }),
        el('button', { class: 'sp-x', title: 'Close', onclick: () => this.toggle(false) }, '✕'),
      ]),
      el('div', { class: 'sp-preset' }, [
        el('label', {}, 'Preset'),
        this.presetSel = el('select', { onchange: () => this.usePreset(this.presetSel.value), title: 'Start from a whole look; adjust any group afterwards' },
          STYLE_PRESETS.map(p => el('option', { value: p.id }, p.name))),
        this.presetDesc = el('div', { class: 'sp-presetdesc' }),
        // (v217) what a key badge's face is built from (theme.badgeShading.tint); the word on it keeps its own colours
        // (v217) how every section's two background shades are used; the shades themselves are in each section's group
        el('label', {}, 'Backgrounds'),
        el('div', { class: 'sp-bandmode' }, [
          this.bandSel = el('select', { onchange: () => { this.current.bandMode = this.bandSel.value; this.applyAll(); this._rebuildList(); this._refreshPreset(); this._refreshState(); },
            title: 'How each section\'s two background shades are used. Alternate: they take turns, section by section. No alternation: one shade for every section. Fade at top: every section starts at the first shade and fades to the second over a number of text lines. Fade at bottom: the mirror of that - the second shade, fading to the first over the section\'s last lines' },
            [el('option', { value: 'alt' }, 'Alternate'), el('option', { value: 'none' }, 'No alternation'), el('option', { value: 'top' }, 'Fade at top'), el('option', { value: 'bottom' }, 'Fade at bottom')]),
          this.bandLen = slider(1, 8, 1, this.current.bandLines, v => { this.current.bandLines = v; this.applyAll(); this._rebuildList(); this._refreshPreset(); this._refreshState(); }, v => v + (v === 1 ? ' line' : ' lines')),
        ]),
        el('label', {}, 'Key badges'),
        this.badgeSel = el('select', { onchange: () => { this.current.look.tint = this.badgeSel.value; this.applyAll(); this._refreshState(); }, title: 'What a key badge (the key behind PUB, DAT ... or any group with Key badge on) takes its colour from. The word on it always keeps its own colours' },
          [el('option', { value: 'word' }, 'From the word\'s colour'), el('option', { value: 'surface' }, 'From the section\'s background')]),
        // (v244-pre5; Chip, 10 Dec 2026: "When a diagram-type glyph is drawn, we should be able to select from top/middle/bottom color
        // of what it normally does") a schematic's wires run from line to line, so a colour that fades down each line would band them
        el('label', {}, 'Diagrams'),
        // (the same hour: "Actually, we should have a slider to select the color, from top color to bottom color")
        this.diagSel = (() => { const sl = slider(0, 100, 1, this.current.diagramColor, v => { this.current.diagramColor = v; this.applyAll(); this._refreshPreset(); this._refreshState(); }, diagFmt);
          sl.title = 'Schematic and timing-diagram characters are drawn in ONE colour, so that wires match from line to line. Where the text around them fades from one colour to another, this picks the colour: from the fade\'s top colour (left) to its bottom colour (right)'; return sl; })(),
        el('label', {}, 'Line spacing'),
        this.lineSel = (() => { const sl = slider(120, 150, 1, this.current.lineSpacing, v => { this.current.lineSpacing = v; this.applyAll(); this._refreshPreset(); this._refreshState(); }, v => lineFmt(v, this.ed));
          sl.title = 'How far apart the editor\'s lines are, as a multiple of the text size: 1.50 is roomy; 1.20 is tight, and there a schematic or a timing diagram has the proportions it has in the Propeller Tool. Drawings join from line to line at every setting. A line is a whole number of pixels tall, so at a small text size only a few settings differ: the number after = is the line\'s height'; return sl; })(),
        el('label', {}, 'Fly time'),
        this.flySel = (() => { const sl = slider(5, 20, 1, this.current.flyTime, v => { this.current.flyTime = v; this.applyAll(); this._refreshPreset(); this._refreshState(); }, flyFmt);
          sl.title = 'How long a flight takes when a step in the debugger goes to another file or to a far line of the same file (the Fly box beside the step buttons turns the flights on and off): 0.5 to 2 seconds'; return sl; })(),
      ]),
      this.cursorRow = el('div', { class: 'sp-cursor' }),
      this.list = el('div', { class: 'sp-list' }),
      el('div', { class: 'sp-foot' }, [
        this.stateEl = el('div', { class: 'sp-state' }),
        el('div', { class: 'sp-btns' }, [
          el('button', { class: 'sp-primary', onclick: () => this.save(), title: 'Keep these settings in this browser: they are the look at the next visit, and what Revert goes back to' }, 'Save'),
          el('button', { onclick: () => this._sure('Revert', 'The changes made since the last Save will be lost. Go on?', () => this.revert()), title: 'Undo changes since the last Save' }, 'Revert'),
          el('button', { onclick: () => this._sure('Defaults', 'The changes made since the last Save will be lost: the built-in look takes their place. Go on?', () => this.resetAll()), title: 'Go back to the built-in look' }, 'Defaults'),
          el('span', { class: 'grow' }),
          el('button', { onclick: () => this.exportFile(), title: 'Save settings to a .json file' }, 'Export'),
          el('button', { onclick: () => this.importFile(), title: 'Load settings from a .json file' }, 'Import'),
        ]),
      ]),
    );
    this._rebuildList();
  }

  _rebuildList() {
    const L = this.list, fa = document.activeElement, at = fa && L.contains(fa) && fa.classList.contains('sp-rowhead') ? this._rowId(fa) : '';
    L.innerHTML = '';
    this.rows = {};
    for (const c of STYLE_GROUPS) {
      L.append(el('div', { class: 'sp-cat' }, c.note ? [c.cat + ' ', el('span', { class: 'sp-catnote' }, c.note)] : c.cat));
      for (const g of c.items) if (!g.parent) L.append(this._row(g, this.open === g.id, () => { this.open = this.open === g.id ? null : g.id; this.openChild = null; this._rebuildList(); }));
    }
    // (v256-pre11; Chip, 19 Dec 2026: "special colors to wires, components, and waveforms in Styles, for when they appear in comments.
    // I think just a solid color picker is needed for each. Certainly, 'badges' wouldn't apply.") THE DIAGRAM CHARACTERS' OWN COLOURS
    L.append(el('div', { class: 'sp-cat' }, ['Diagrams in comments ', el('span', { class: 'sp-catnote' }, 'schematics, waveforms, tables')]));
    for (const k of DIAGRAM_KINDS) L.append(this._diagRow(k));
    this._refreshState();
    const focus = this.rows[this.openChild] || this.rows[this.open];
    if (focus) focus.scrollIntoView({ block: 'nearest' });
    this._rowKeys(at);
  }

  // one expandable row: swatch, name, changed-dot; its controls when open
  _row(g, isOpen, toggle) {
    const row = el('div', { class: 'sp-row' + (isOpen ? ' open' : '') + (g.parent ? ' sp-child' : '') });
    row.append(el('div', { class: 'sp-rowhead', onclick: toggle }, [
      this._swatch(g.id),
      el('span', { class: 'sp-name' }, g.name),
      el('span', { class: 'sp-mod', title: 'Changed from the preset' }, this._isModified(g.id) ? '●' : ''),
      el('span', { class: 'sp-caret' }, isOpen ? '▾' : '▸'),
    ]));
    if (isOpen) row.append(this._controls(g));
    this.rows[g.id] = row;
    return row;
  }
  _children(id) { return this.groups.filter(g => g.parent === id); }
  // a row of DIAGRAMS IN COMMENTS: the comment's colour, or one solid colour of its own, and a glow
  _diagRow(k) {
    const id = 'dg:' + k.id, isOpen = this.open === id, d = this.current.diagram[k.id], base = () => this._base().diagram[k.id];
    const row = el('div', { class: 'sp-row' + (isOpen ? ' open' : '') }), sw = el('span', { class: 'sp-swatch' }), mod = el('span', { class: 'sp-mod', title: 'Changed from the preset' });
    const paint = () => { sw.style.background = d.own ? d.color : this._swatchCss('t_cmt'); sw.title = d.own ? '' : 'The comment\'s colour'; mod.textContent = same(d, base()) ? '' : '●'; };
    paint();
    row.append(el('div', { class: 'sp-rowhead', onclick: () => { this.open = isOpen ? null : id; this.openChild = null; this._rebuildList(); } }, [sw, el('span', { class: 'sp-name' }, k.name), mod, el('span', { class: 'sp-caret' }, isOpen ? '▾' : '▸')]));
    if (isOpen) {
      const ch = () => { this.applyAll(); paint(); this._refreshState(); };
      const pick = el('input', { type: 'color', value: d.color, title: 'The one colour of ' + k.what + ' in comments' }); pick.disabled = !d.own;
      pick.addEventListener('input', () => { d.color = pick.value; ch(); });
      const glow = slider(0, 100, 1, d.glow, v => { d.glow = v; ch(); }, v => v ? v + '%' : 'none'); glow.title = 'A soft light of the same colour around ' + k.what; glow.querySelector('input').disabled = !d.own;
      const use = checkbox('Use the comment\'s colour', !d.own, v => { d.own = !v; pick.disabled = glow.querySelector('input').disabled = v; ch(); });
      use.title = 'Ticked: ' + k.what + ' are drawn in the colour of the comment they are in (the Diagrams slider above picks it where that colour fades). Not ticked: in the one colour chosen here, in every comment';
      row.append(el('div', { class: 'sp-body' }, [
        el('div', { class: 'sp-note' }, k.note),
        field('Colour', [use, pick]), field('Glow', [glow]),
        el('div', { class: 'sp-rowbtns' }, [el('button', { class: 'sp-small', title: 'Put this group back to the look the chosen preset gives it', onclick: () => { Object.assign(d, clone(base())); this.applyAll(); this._rebuildList(); } }, 'Reset this group')]),
      ]));
    }
    this.rows[id] = row;
    return row;
  }

  // the look the current preset gives (what 'changed' dots and Reset this group compare with)
  _base() {
    const id = this.current.preset || 'classic';
    if (!this._baseCache || this._baseCache.id !== id) {
      const p = STYLE_PRESETS.find(x => x.id === id) || STYLE_PRESETS[0], m = clone(this.defaults);
      p.make(m); m.preset = p.id; this._baseCache = { id, m };
    }
    return this._baseCache.m;
  }
  _isModified(id) {
    const g = this.byId[id], base = this._base();
    if (this._children(id).some(c => this._isModified(c.id))) return true;
    if ((g.bands || []).some(b => !same(this.current.bands[b], base.bands[b]))) return true;
    return !same(this.current.groups[id], base.groups[id]) || (g.sized && !same(this.current.sizeSlant, base.sizeSlant));
  }

  _swatchCss(id) {
    const g = this.byId[id];
    // (v217) Comments / Doc comments: the swatch shows the section being edited, when that section has colours of its own
    const m0 = this.current.groups[id], m = g.perSec && m0.sec && m0.sec[this.cmtSec || 'con'] ? { ...m0, ...m0.sec[this.cmtSec || 'con'] } : m0, cs = m.colors.length > 1 ? m.colors : [m.colors[0], m.colors[0]];
    const angle = m.dir === 'across' ? '90deg' : m.dir === 'diag' ? '135deg' : '180deg';
    // (v217) gamma-corrected like the editor's own fades: three mixed colours between each two (Spin2Editor.gmix)
    const all = []; cs.forEach((c, i) => { all.push(c); const n = cs[i + 1]; if (n && n !== c && typeof Spin2Editor !== 'undefined') for (const t of [0.25, 0.5, 0.75]) all.push(Spin2Editor.gmix(c, n, t)); });
    return `linear-gradient(${angle}, ${all.join(', ')})`;
  }
  _swatch(id) {
    const s = el('span', { class: 'sp-swatch' });
    s.style.background = this._swatchCss(id);
    s.dataset.id = id;
    return s;
  }
  _refreshSwatch(id) {
    const ids = id === '*sized' ? this.groups.filter(g => g.sized).map(g => g.id) : [id];
    if (this.byId[id] && this.byId[id].parent) ids.push(this.byId[id].parent);   // its parent's changed-dot
    for (const i of ids) {
      const row = this.rows && this.rows[i]; if (!row) continue;
      const s = row.querySelector('.sp-swatch'); if (s) s.style.background = this._swatchCss(i);
      const mod = row.querySelector('.sp-mod'); if (mod) mod.textContent = this._isModified(i) ? '●' : '';
      const strip = row.querySelector('.sp-strip'); if (strip) strip.style.background = this._swatchCss(i);
    }
  }
  _refreshState() {
    this._refreshPreset();
    if (!this.stateEl) return;
    const unsaved = !same(this.current, this.saved);
    this.stateEl.textContent = unsaved ? 'Unsaved changes' : 'All changes saved';
    this.stateEl.classList.toggle('dirty', unsaved);
  }
  _flash(msg) {
    if (!this.stateEl) return;
    this.stateEl.textContent = msg;
    clearTimeout(this._flashT);
    this._flashT = setTimeout(() => this._refreshState(), 2600);
  }

  // which group the word at the cursor belongs to
  _updateUnderCursor() {
    if (this.panel.hidden || !this.cursorRow) return;
    const ed = this.ed, h = ed.sel.head, e = ed.lex[h.line];
    let tok = null;
    if (e) for (const t of e.tokens) if (t.s <= h.ch && h.ch < t.e) { tok = t; break; }
    if (!tok && e) for (const t of e.tokens) if (t.e === h.ch) tok = t;
    const g = tok && this.keyToGroup[ed.kindOf(tok)];
    this.cursorRow.innerHTML = '';
    if (!g) { this.cursorRow.append(el('span', { class: 'sp-dim' }, 'Put the cursor on a word to find its group')); return; }
    this.cursorRow.append(
      el('span', { class: 'sp-dim' }, 'At cursor: '),
      el('button', { class: 'sp-link', title: 'The kind of the word the cursor is on: open its settings in the list below', onclick: () => { this.open = g.parent || g.id; this.openChild = g.parent ? g.id : null; this._rebuildList(); } },
        [this._swatch(g.id), ` ${g.parent ? this.byId[g.parent].name + ' › ' : ''}${g.name}`]),
    );
  }

  // ── the controls for one group ──
  _controls(g) {
    const id = g.id, m = this.current.groups[id];
    // (v217, Chip) the six section keywords each have their own colours, background, fade and shimmer, but ONE weight,
    // slant and set of effects between them: whichever of those is changed here is changed in the other five as well.
    // Only the setting that moved is carried over, so a preset that gives each keyword a glow of its own colour keeps
    // those colours until the glow's colour itself is picked.
    const common = SECTIONS.includes(id), COMMON = ['weight', 'slant', 'glow', 'lift', 'halo', 'underline', 'patch', 'gloss', 'rim', 'glint', 'tint', 'badge', 'badgeSunken'];
    const snapOf = () => JSON.parse(JSON.stringify(Object.fromEntries(COMMON.map(k => [k, m[k]]))));
    let snap = common ? snapOf() : null;
    const ch = () => {
      if (common) {
        const now = snapOf(), others = SECTIONS.filter(x => x !== id && this.current.groups[x]);
        let moved = false;
        for (const k of COMMON) {
          const a = snap[k], b = now[k];
          if (b && typeof b === 'object') {
            for (const f in b) if (!a || typeof a !== 'object' || a[f] !== b[f]) { moved = true;
              for (const x of others) { const o = this.current.groups[x]; if (!o[k] || typeof o[k] !== 'object') o[k] = { ...b }; else o[k][f] = b[f]; } }
          } else if (a !== b) { moved = true; for (const x of others) this.current.groups[x][k] = b; }
        }
        snap = now;
        if (moved) for (const x of others) { this.applyGroup(x); this._refreshSwatch(x); }
      }
      this._changed(id);
    };
    const box = el('div', { class: 'sp-body' });
    // (v217) comments: which section's colours, fade and shimmer these are
    const perSec = !!g.perSec, sec = this.cmtSec || 'con';
    const pm = perSec ? clone((m.sec && m.sec[sec]) || { colors: m.colors, dir: m.dir, shimmer: m.shimmer, shimmerPeriod: m.shimmerPeriod }) : m;
    const chp = perSec ? () => { (m.sec = m.sec || {})[sec] = pm; ch(); } : ch;
    if (perSec) box.append(field('Section', [segmented(SEC_NAMES.map(s => [s, s.toUpperCase(), 'The colours, fade and shimmer of these in ' + s.toUpperCase() + ' sections']), sec, v => { this.cmtSec = v; this._rebuildList(); })]),
      el('div', { class: 'sp-note' }, 'Colours, fade and shimmer are for ' + g.name.toLowerCase() + ' in ' + sec.toUpperCase() + ' sections: pick another section to give it its own. Weight, slant and effects further down are the same in every section.'));

    // colours
    const stops = el('div', { class: 'sp-stops' });
    const drawStops = () => {
      stops.innerHTML = '';
      pm.colors.forEach((c, i) => {
        const inp = el('input', { type: 'color', value: c, title: i === 0 ? 'Top / start' : i === pm.colors.length - 1 ? 'Bottom / end' : 'Middle' });
        inp.addEventListener('input', () => { pm.colors[i] = inp.value; chp(); });
        const cell = el('span', { class: 'sp-stop' }, [inp]);
        if (pm.colors.length > 1) cell.append(el('button', { class: 'sp-mini', title: 'Remove this colour', onclick: () => { pm.colors.splice(i, 1); drawStops(); chp(); } }, '−'));
        stops.append(cell);
      });
      if (pm.colors.length < 7) stops.append(el('button', { class: 'sp-mini add', title: 'Add a colour', onclick: () => { pm.colors.push(pm.colors[pm.colors.length - 1]); drawStops(); chp(); } }, '+'));
    };
    drawStops();
    const strip = el('div', { class: 'sp-strip' }); strip.style.background = this._swatchCss(id);
    box.append(
      field('Colours', [stops, el('button', { class: 'sp-small', title: 'Flip the order of the colours', onclick: () => { pm.colors.reverse(); drawStops(); chp(); } }, '⇅ Reverse')]),
      strip,
    );

    // section background: two shades. HOW they are used - alternating section by section, one shade only, or fading at
    // the top or the bottom of every section - is one choice for all sections, at the top of the panel (v217: Backgrounds)
    if (g.bands) {
      const bands = this.current.bands[g.bands[0]], chb = () => { for (const b of g.bands.slice(1)) this.current.bands[b] = bands.slice(); chp(); };
      const meth = g.bands[0] === 'pub' || g.bands[0] === 'pri', what = meth ? 'method' : g.name + ' section', md = this.current.bandMode, k = this.current.bandLines, ln = k === 1 ? ' text line' : ' text lines';
      const pick = i => { const c = el('input', { type: 'color', value: bands[i], title: md === 'top' ? (i ? 'From line ' + (k + 1) + ' of every ' + what + ' on' : 'The top of every ' + what)
          : md === 'bottom' ? (i ? 'Every ' + what + ', down to its last ' + k + ln : 'The bottom edge of every ' + what) : md === 'none' ? 'Every ' + what : i ? 'Every second ' + what : 'First ' + what });
        c.addEventListener('input', () => { bands[i] = c.value; chb(); }); return c; };
      const p0 = pick(0), p1 = pick(1);
      // (Fade at bottom runs from the second shade to the first, so its swatches are shown in that order - Chip)
      box.append(field('Background', md === 'none' ? [p0] : md === 'bottom' ? [p1, el('span', { class: 'sp-dim' }, 'to'), p0] : [p0, el('span', { class: 'sp-dim' }, md === 'alt' ? 'then' : 'to'), p1]));
      box.append(el('div', { class: 'sp-note' }, md === 'top' ? 'Every ' + what + ' starts at the first shade and fades to the second over ' + k + ln + ', then keeps the second.'
        : md === 'bottom' ? 'Every ' + what + ' is the shade on the left and fades to the one on the right over its last ' + k + ln + '. (They are the same two shades as for Fade at top, shown the other way round.)'
        : md === 'none' ? 'Every ' + what + ' has this one shade.'
        : meth ? 'Methods alternate shades one after another (PUB and PRI count together), so neighbouring methods always differ.' : 'The code area behind each ' + g.name + ' section alternates between these two shades.'));
    }

    // direction + shimmer
    box.append(field('Fade', [segmented([['down', '↓ Top to bottom', 'The colours run from the top of the letters to their bottom'], ['across', '→ Across the word', 'The colours run from the word\'s first letter to its last'], ['diag', '↘ Diagonal', 'The colours run from the word\'s top left to its bottom right']], pm.dir, v => { pm.dir = v; chp(); })]));
    const speed = field('Cycle', [slider(2, 20, 0.5, pm.shimmerPeriod, v => { pm.shimmerPeriod = v; chp(); }, v => v + ' s per cycle')]);
    speed.classList.add('sp-indent');
    const showSpeed = () => { speed.style.display = pm.shimmer ? '' : 'none'; };
    box.append(checkbox('Shimmer (colours slowly drift along the fade)', pm.shimmer, v => { pm.shimmer = v; showSpeed(); chp(); }), speed);
    showSpeed();

    // weight, slant
    if (perSec) box.append(el('div', { class: 'sp-sub' }, 'All sections'));
    if (common) box.append(el('div', { class: 'sp-sub' }, 'All section keywords'),
      el('div', { class: 'sp-note' }, 'Weight, slant and effects below are shared by CON, VAR, OBJ, PUB, PRI and DAT: change one here and all six change. Colours, background, fade and shimmer above are this keyword\'s own.'));
    box.append(field('Weight', [slider(100, 800, 10, m.weight, v => { m.weight = v; ch(); }, v => weightName(v))]));
    if (g.sized) {
      const ss = this.current.sizeSlant, chs = () => this._changed('*sized');
      box.append(
        field('Slant LONG', [slider(-20, 20, 1, ss.long, v => { ss.long = v; chs(); }, v => v + '°')]),
        field('Slant BYTE', [slider(-20, 20, 1, ss.byte, v => { ss.byte = v; chs(); }, v => v + '°')]),
        field('Slant WORD', [slider(-20, 20, 1, ss.word, v => { ss.word = v; chs(); }, v => v + '°')]),
        el('div', { class: 'sp-note' }, 'Size slants are shared by every word that has a size: variables and BYTE / WORD / LONG. Names without a size (such as DAT code labels) stay upright.'),
      );
    } else {
      box.append(field('Slant', [slider(-20, 20, 1, m.slant, v => { m.slant = v; ch(); }, v => (v > 0 ? 'forward ' : v < 0 ? 'back ' : '') + Math.abs(v) + '°')]));
    }

    // effects
    box.append(el('div', { class: 'sp-sub' }, common ? 'Effects (all section keywords)' : 'Effects'));
    box.append(effect('Glow', m.glow, ch, [
      ['color', 'Colour'],
      ['strength', 'Strength', 0.05, 1, 0.05, v => Math.round(v * 100) + '%'],
      ['size', 'Size', 0.1, 1.2, 0.05, v => v.toFixed(2)],
      ['layers', 'Layers', 1, 4, 1, v => '×' + v],
    ]));
    box.append(effect('Raised shadow', m.lift, ch, [
      ['depth', 'Depth', 0.02, 0.15, 0.01, v => v.toFixed(2)],
      ['strength', 'Darkness', 0.1, 1, 0.05, v => Math.round(v * 100) + '%'],
    ]));
    box.append(effect('Soft light behind the word', m.halo, ch, [
      ['color', 'Colour'],
      ['strength', 'Strength', 0.05, 0.8, 0.05, v => Math.round(v * 100) + '%'],
      ['spread', 'Spread', 0.2, 1.5, 0.05, v => v.toFixed(2)],
    ]));
    box.append(effect('Underline glow', m.underline, ch, [['color', 'Colour']]));
    box.append(effect('Background patch', m.patch, ch, [
      ['color', 'Colour'],
      ['strength', 'Strength', 0.05, 0.8, 0.05, v => Math.round(v * 100) + '%'],
    ]));
    // (v217) glass over the word's box (its key badge, or the box a background patch fills), drawn over the word
    for (const k of ['gloss', 'rim', 'glint', 'tint']) if (!m[k] || typeof m[k] !== 'object') m[k] = { on: false, strength: k === 'tint' ? 0.12 : 0.5, ...(k === 'glint' ? { drift: 0 } : {}), ...(k === 'tint' ? { color: '#9fd8ff' } : {}) };
    const pc = v => Math.round(v * 100) + '%';
    box.append(effect('Glass gloss', m.gloss, ch, [['strength', 'Strength', 0.1, 1, 0.05, pc]]));
    box.append(effect('Glass rim', m.rim, ch, [['strength', 'Strength', 0.1, 1, 0.05, pc]]));
    box.append(effect('Glass glint', m.glint, ch, [['strength', 'Strength', 0.1, 1, 0.05, pc], ['drift', 'Drift', 0, 3, 0.5, v => v ? 'x' + v : 'still']]));
    box.append(effect('Glass tint', m.tint, ch, [['color', 'Colour'], ['strength', 'Strength', 0.04, 0.5, 0.02, pc]]));
    {
      const sub = el('div', { class: 'sp-effect-body' }, [field('Edge', [segmented([['raised', '▲ Raised (embossed)', 'Lit from above: the letters stand out of the page'], ['sunken', '▼ Sunken (in relief)', 'Lit from above: the letters are pressed into the page']],
        m.badgeSunken ? 'sunken' : 'raised', v => { m.badgeSunken = v === 'sunken'; ch(); })])]);
      const show = () => { sub.style.display = m.badge ? '' : 'none'; };
      box.append(el('div', { class: 'sp-effect' }, [checkbox('Key badge (box behind the word)', m.badge, v => { m.badge = v; show(); ch(); }), sub]));
      show();
    }

    const btns = [
      el('button', { class: 'sp-small', title: 'Copy this look (colours, fade, weight, slant and effects)', onclick: () => this.copyLook(id) }, '⧉ Copy'),
      el('button', { class: 'sp-small', title: this.clip ? 'Give this group the look copied from ' + this.byId[this.clip.from].name : 'Copy a look first',
        disabled: this.clip ? null : 'disabled', onclick: () => this.pasteLook(id) }, '⎘ Paste' + (this.clip ? ' (' + this.byId[this.clip.from].name + ')' : '')),
      el('button', { class: 'sp-small', title: 'Put this group back to the look the chosen preset gives it', onclick: () => this.resetGroup(id) }, 'Reset this group'),
    ];
    if (g.parent) btns.push(el('button', { class: 'sp-small', title: 'Take the look of ' + this.byId[g.parent].name + ', keeping the pointer’s soft light',
      onclick: () => this.matchGroup(id, g.parent) }, 'Same as ' + this.byId[g.parent].name));
    box.append(el('div', { class: 'sp-rowbtns' }, btns));
    // pointers of this kind of variable, each with its own full set of effects
    const kids = this._children(id);
    if (kids.length) {
      box.append(el('div', { class: 'sp-sub' }, 'Pointers'));
      box.append(el('div', { class: 'sp-note' }, 'Each kind of pointer can have its own look. They start as the variables above, plus a soft light.'));
      const list = el('div', { class: 'sp-kids' });
      for (const k of kids) list.append(this._row(k, this.openChild === k.id, () => { this.openChild = this.openChild === k.id ? null : k.id; this._rebuildList(); }));
      box.append(list);
    }
    return box;
  }

}

// ── tiny DOM helpers ───────────────────────────────────────────────────────
function el(tag, attrs = {}, kids = []) {
  const n = document.createElement(tag);
  for (const k in attrs) {
    if (k.startsWith('on')) n.addEventListener(k.slice(2), attrs[k]);
    else if (k === 'class') n.className = attrs[k];
    else if (attrs[k] != null) n.setAttribute(k, attrs[k]);
  }
  for (const c of [].concat(kids)) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return n;
}
// (v256-pre11) the four kinds of diagram character that can have a colour of their own in comments (src/editor.js _diagKinds says
// which character is which: a part's recipe first, then the character)
const DIAGRAM_KINDS = [
  { id: 'wire', name: 'Wires', what: 'a schematic\'s wires', color: '#8fd0ff', note: 'The wires of a schematic: lines, corners, joined dots, the ends and arrows of a wire. (In a drawing with no part, ground or supply the same characters are a box or a table.)' },
  { id: 'part', name: 'Components', what: 'a schematic\'s components', color: '#ffd27a', note: 'Resistors, capacitors, inductors, diodes, LEDs, transistors, switches, buttons, the crystal, ground and supply. A part of two or three characters is one colour.' },
  { id: 'wave', name: 'Waveforms', what: 'waveforms', color: '#7ee8a0', note: 'A timing diagram\'s characters: low, high, bus and float levels, their edges, and the level lines between them.' },
  { id: 'box', name: 'Boxes and tables', what: 'boxes and tables', color: '#c4b5ff', note: 'Boxes, tables and flow charts: line characters where the drawing is not a schematic, and the thick box\'s pieces.' },
];
const DIAGRAM_DEFAULT = Object.fromEntries(DIAGRAM_KINDS.map(k => [k.id, { own: false, color: k.color, glow: 0 }]));
function field(label, kids) { return el('div', { class: 'sp-field' }, [el('label', {}, label), el('div', { class: 'sp-ctl' }, kids)]); }
// (Chip, of the slider: "It looks like there are 6 discrete steps." - a line is a whole number of pixels tall: at 15px text, 18 to 23.
// So the slider says the pixels too.)
const flyFmt = v => (v / 10).toFixed(1) + ' s';
const lineFmt = (v, ed) => (v / 100).toFixed(2) + (ed && ed.fontSize ? ' = ' + Math.round(ed.fontSize * v / 100) + 'px' : '');
const diagFmt = v => v === 0 ? 'top' : v === 100 ? 'bottom' : v === 50 ? 'middle' : v + '%';
function slider(min, max, step, value, set, fmt) {
  const out = el('span', { class: 'sp-val' }, fmt(value));
  const r = el('input', { type: 'range', min, max, step, value });
  r.addEventListener('input', () => { const v = +r.value; out.textContent = fmt(v); set(v); });
  return el('span', { class: 'sp-slider' }, [r, out]);
}
function checkbox(label, value, set) {
  const c = el('input', { type: 'checkbox' }); c.checked = value;
  c.addEventListener('change', () => set(c.checked));
  return el('label', { class: 'sp-check' }, [c, ' ' + label]);
}
function segmented(opts, value, set) {
  const wrap = el('span', { class: 'sp-seg' });
  for (const [v, label, title] of opts) {
    const b = el('button', { class: v === value ? 'on' : '', title: title || null }, label);
    b.addEventListener('click', () => { wrap.querySelectorAll('button').forEach(x => x.classList.remove('on')); b.classList.add('on'); set(v); });
    wrap.append(b);
  }
  return wrap;
}
// an on/off effect with its own controls, shown only while it's on
function effect(label, obj, ch, parts) {
  const sub = el('div', { class: 'sp-effect-body' });
  for (const [key, name, min, max, step, fmt] of parts) {
    if (key === 'color') {
      const c = el('input', { type: 'color', value: obj.color });
      c.addEventListener('input', () => { obj.color = c.value; ch(); });
      sub.append(field(name, [c]));
    } else sub.append(field(name, [slider(min, max, step, obj[key], v => { obj[key] = v; ch(); }, fmt)]));
  }
  const show = () => { sub.style.display = obj.on ? '' : 'none'; };
  const head = checkbox(label, obj.on, v => { obj.on = v; show(); ch(); });
  show();
  return el('div', { class: 'sp-effect' }, [head, sub]);
}
function weightName(v) {
  const n = [[150, 'thin'], [250, 'extra light'], [350, 'light'], [450, 'regular'], [550, 'medium'], [650, 'semibold'], [750, 'bold'], [900, 'extra bold']];
  return v + ' · ' + n.find(([lim]) => v < lim)[1];
}
