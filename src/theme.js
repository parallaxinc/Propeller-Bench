// ─────────────────────────────────────────────────────────────────────────────
//  Spin2 editor theme: how each kind of token is drawn.
//  (The Styles panel edits these at run time; this file is the built-in look.)
//
//  Every style may have:
//    fill     a colour, or a top → bottom list of colours (spread from cap height to the baseline);
//             a stop may pin its position with '@', e.g. '#5fe36e@0.5'
//    weight   100 … 800 (the font is a variable font)
//    slant    degrees: + leans forward (italic), − leans back
//    sweep    true = colours run across the word, 'diag' = corner to corner (default: top to bottom)
//    shimmer  colours slowly drift along the fade; shimmerPeriod = seconds per cycle
//    fringe   glow around each letter: { color, blur (× font size), passes (stacked for a stronger glow) }
//    emboss   raised drop shadow: { light, dark, depth (× font size) }
//    halo     soft light behind the whole word: { color, spread (× line height) }
//    title    heading treatment for declarations: { wash, bar, barHeight, barOffset (× line height), pad, trail (× char width) }
//    badge    3-D key behind the word (blockBadge geometry; shaded from its surface, see badgeShading); sunken: true reverses it
//    chip     background patch behind the word (fills a badge's inner face): { fill }
//
//  Anything not given falls back to the 'text' style.
// ─────────────────────────────────────────────────────────────────────────────

const FIRE       = ['#ff4040', '#ff9a3d', '#ffe14d'];                       // system variables: red → orange → yellow
const FLOW       = ['#ff6cf8', '#ff3048', '#ff8a10'];                       // flow control: hot magenta → red → orange (with a red glow)
const DEBUGGRAD  = ['#f0e6ff', '#a78bfa', '#6d3fe0'];                       // DEBUG
const NUMLIT     = ['#eee8d8', '#c9bfa6'];                                  // numbers (100, $FF …): pale stone
const CONTEXT    = ['#f6b8a8', '#f4e8a0', '#c8f2b8'];                       // constants and CON: pale red → pale yellow → pale green
const VARTEXT    = ['#82e690', '#cbf6ce'];                                  // VAR variables and VAR: light green → pale green
const LOCALTEXT  = ['#78def6', '#c5f2fc'];                                  // PUB/PRI parameters, results, locals: light cyan → pale cyan
const DATTEXT    = ['#eba2e2', '#f8d6f3'];                                  // DAT symbols: light orchid → pale orchid
const DATCOLOR   = ['#ffc8f4', '#ec74d8', '#c24eb0'];                       // DAT keyword: orchid
const METHODNAME = ['#b7f7ff', '#4aeaff', '#3aa8ff', '#5a8cff'];            // method names, PUB, PRI: pale cyan → cornflower blue
const OBJCOLOR   = ['#f3b6e8', '#e9cfa0', '#b9e3b4', '#9fd8e6', '#c3b8f2']; // OBJ and object names: pastel iridescent, shimmering
const SYMBOL     = ['#ffffff', '#8b909a'];                                  // symbols and BYTE/WORD/LONG: white → gray
const LIFT       = { light: 'rgba(0,0,0,0)', dark: 'rgba(0,0,0,0.85)', depth: 0.07 };   // crisp drop shadow under method names

const SPIN2_THEME = {
  name: 'Spin2 Dark',

  // editor chrome
  background:   '#121419',
  gutterBg:     '#0e1014',
  gutterText:   '#5c6477',              // (v227: a little brighter - JonnyMac, 29 Nov 2026: "dark gray text on black background difficult to read"; Chip: "a (very?) slight contrast increase")
  gutterActive: '#c8cdd8',
  cursor:       '#ffcc33',
  selection:    'rgba(90, 140, 255, 0.32)',
  currentLine:  'rgba(255, 255, 255, 0.045)',
  findMatch:    'rgba(255, 200, 0, 0.30)',
  diagError:    '#ff4d5e',              // compiler error: wavy underline and gutter marker
  diagWarning:  '#ffb02e',

  // scope "pipes" in PUB/PRI: a quiet bar from each flow keyword down through
  // its body.  Coloured as a slightly lighter shade of the block's own band,
  // so it reads as structure, not as content (like the Propeller Tool).
  pipes: {
    tint:  0.12,     // how far the bar is lightened from the band colour (0 = invisible, 1 = white)
    width: 0.24,     // bar thickness, as a fraction of the font size
    // arrow pattern inside the bars: "v" shapes down the shaft, ">" along tees
    // tubular 3-D look: bright along the middle of each bar, dimmer at its edges
    shade: { light: 'rgba(255, 255, 255, 0.22)', edge: 'rgba(0, 0, 0, 0.10)' },
    // mode 'ends': only at the very start and the tips;  'all': also evenly pitched along every run
    chevron: { mode: 'ends', tint: 0.18, width: 0.30, spacing: 3.6, depth: 0.55 },   // width/spacing/depth × bar thickness
  },

  // background band per section type: two shades that alternate section by section
  // (PUB and PRI alternate method by method, counting together, so neighbouring methods differ)
  blockBands: {
    con: ['#1c1b13', '#201f15'],
    var: ['#0c200f', '#0f2713'],   // dark green, like VAR variables
    obj: ['#101010', '#101010'],   // neutral near-black
    pub: ['#001c1c', '#002020'],
    pri: ['#001c1c', '#002020'],
    dat: ['#131e14', '#162217'],
  },

  // Variables: WHERE a variable lives sets its colour, its SIZE sets its slant.
  // Every variable gets a style named  <place>Decl_<size> / <place>Ref_<size>,
  // e.g. varDecl_byte, localRef_word, datRef_long  (built by expandVariableStyles).
  variables: {
    slant: { long: 0, byte: 12, word: -12 },
    var:    { fill: VARTEXT,   declWeight: 500, refWeight: 500 },   // VAR variables
    dat:    { fill: DATTEXT,   declWeight: 500, refWeight: 500 },   // DAT data (DAT labels share this look)
    param:  { fill: LOCALTEXT, declWeight: 500, refWeight: 500 },   // PUB/PRI parameters, results, locals
    result: { fill: LOCALTEXT, declWeight: 500, refWeight: 500 },
    local:  { fill: LOCALTEXT, declWeight: 500, refWeight: 500 },
  },

  // every solid colour becomes a slight top-to-bottom fade: a little brighter
  // at the top, a little darker at the bottom (0 = keep it flat)
  solidShade: { lighten: 0.20, darken: 0.20 },

  // 3-D key behind the section keywords (CON VAR OBJ PUB PRI DAT): its shape
  blockBadge: {
    padLeft: 0.45, padRight: 0.46,         // × character width
    padY: 0.08, radius: 0.16,              // × line height
  },

  // key shading, from the surface under it (its background patch, or else the section background):
  // the surface's hue and saturation are kept and only its lightness (0 black … 1 white) is set
  //   tint: 'surface' (cut from the section background) or 'word' (the word's own colours); sat scales saturation;
  //   face: top/bottom lightness of the face; light: the catch-light along its top; dark: the key's side;
  //   lip: how much side shows below the face (× key height); gloss, shadow, outline: strengths (0 … 1).
  //   A word that doesn't stand out enough on the face (contrast below 'contrast') is drawn in dark ink
  //   (darkText.lightness) or light ink (lightText) in its own hue, whichever reads better.
  badgeShading: { tint: 'word', sat: 1, face: [0.46, 0.36], faceSunken: [0.30, 0.38], light: 0.68, dark: 0.22,
    lip: 0.12, gloss: 0.22, shadow: 0.55, outline: 0.45, contrast: 3.2,
    darkText: { above: 0.18, lightness: 0.14 }, lightText: 0.93 },
  // the shape of a background patch (as blockBadge)
  patchShape: { padLeft: 0.3, padRight: 0.3, padY: 0.1, radius: 0.22 },

  // starting soft light behind pointers (^BYTE p …) and STRUCT pointers (^point p)
  pointerGlow: { color: 'rgba(255, 255, 255, 0.25)', spread: 0.6 },   // spread: blur size, × line height
  structPointerGlow: { color: 'rgba(255, 176, 64, 0.32)', spread: 0.6 },

  // vertical extent of gradients, in ems above/below the baseline
  diagramKinds: null,  // (v256-pre11) the diagram characters' own colours in comments: null, or [, wires, components, waveforms, boxes] each null (the comment's colour) or { color, glow }
  diagramColor: 0.5,   // (v244-pre6) the one colour of a diagram character where its style fades: 0 = the fade's top colour .. 1 = its bottom colour
  gradientTop: 0.74,
  gradientBottom: 0.04,
  iridescence: { period: 7, wave: 40, fps: 24 },   // shimmer: seconds per cycle, ripple length (em), frame rate

  styles: {
    text:          { fill: '#dde2ea', weight: 400 },
    punct:         { fill: SYMBOL, weight: 760 },             // ( ) [ ] ,
    operator:      { fill: SYMBOL, weight: 760 },             // + - := << @ . etc.
    continuation:  { fill: SYMBOL, weight: 760 },             // ... (line continues on the next line)
    opword:        { fill: SYMBOL, weight: 760 },             // AND, OR, NOT, SQRT, ENCOD … (same as symbol operators)
    number:        { fill: NUMLIT, weight: 500 },             // 100, $FF, %0101 …
    string:        { fill: ['#fff0a8', '#f5b25b'], weight: 420, slant: 9 },

    comment:       { fill: '#8d99a6', weight: 330, slant: 12 },   // (v227: was #7e8a96 at 300 - a little brighter and less thin)
    docComment:    { fill: ['#b4ece0', '#5fa8a0'], weight: 330, slant: -14 },

    // block headers
    block_con:     { fill: CONTEXT, weight: 800 },            // like constants
    block_var:     { fill: VARTEXT, weight: 800 },            // same as VAR variables
    block_obj:     { fill: OBJCOLOR, sweep: 'diag', shimmer: true, weight: 800 },           // iridescent, like object names
    block_pub:     { fill: METHODNAME, weight: 800 },         // same as method names
    block_pri:     { fill: METHODNAME, weight: 800 },         // same as PUB (method names)
    block_dat:     { fill: DATCOLOR, weight: 800 },           // orchid, like DAT symbols

    // user-defined symbols
    methodDecl:    { fill: METHODNAME, weight: 800, emboss: LIFT,   // method name where declared: raised, with an underline glow
                     title: { wash: 'rgba(40,160,255,0.12)', bar: 'rgba(46,200,255,0.8)', barHeight: 0.06, barOffset: 0.19, pad: 0.15, trail: 6 } },
    methodCall:    { fill: METHODNAME, weight: 640, emboss: LIFT },         // method name where called
    objDecl:       { fill: OBJCOLOR, sweep: 'diag', shimmer: true, weight: 600 },           // object name where declared in OBJ
    objRef:        { fill: OBJCOLOR, sweep: 'diag', shimmer: true, weight: 500 },           // object name where used (ser.start …)
    constDecl:     { fill: CONTEXT, weight: 500 },             // CON constants
    constRef:      { fill: CONTEXT, weight: 500 },
    label:         { fill: DATTEXT, weight: 500 },   // DAT code labels: same as DAT data (the compiler treats them alike)
    localLabel:    { fill: DATTEXT, weight: 500 },   // .local labels
    labelRef:      { fill: DATTEXT, weight: 500 },
    structDecl:    { fill: ['#b9a8ff', '#e6deff'], weight: 600 },   // STRUCT type name where defined: lavender
    structType:    { fill: ['#b9a8ff', '#e6deff'], weight: 500 },   // STRUCT type name where used (point p …)
    structMember:  { fill: ['#a9a3c4', '#d8d4ea'], weight: 500 },   // STRUCT members (x, y; p.x …): soft lavender-gray

    // Spin2 reserved words
    flow:          { fill: FLOW, weight: 760, fringe: { color: 'rgba(255,30,60,0.75)', blur: 0.5, passes: 2 } },   // neon
    builtin:       { fill: METHODNAME, weight: 680, slant: -12, emboss: LIFT }, // built-in methods: reverse italic
    register:      { fill: ['#ffffff', '#e040d8'], weight: 500 },        // DIRA, OUTB, INA, PTRA … white → magenta, medium
    sysvar:        { fill: FIRE, weight: 560 },
    constant:      { fill: CONTEXT, weight: 500, slant: -12 }, // built-in constants (POSX, NEWCOG …): reverse italic
    hwconst:       { fill: CONTEXT, weight: 500, slant: -12 }, // smart-pin, event, streamer constants: reverse italic
    specialConst:  { fill: CONTEXT, weight: 500, slant: 12 },  // _clkfreq, _xtlfreq, clkfreq_, debug_baud …: italic
    storage:       { fill: ['#d4ffc4', '#6fcf57', '#278f35'], weight: 800 },   // RES, FILE, ALIGNW/L: same as PASM directives (BYTE/WORD/LONG: see variables)
    structKw:      { fill: ['#c8f0ff', '#5cc4f2'], weight: 720 },   // the STRUCT keyword
    preproc:       { fill: '#94a3b8', weight: 700, slant: -6 },

    // PASM2
    pasmInstr:     { fill: '#93c9ff', weight: 540 },   // all PASM2 mnemonics
    pasmDirective: { fill: ['#d4ffc4', '#6fcf57', '#278f35'], weight: 800 },   // ORG, ORGH, ORGF, END, FIT, DITTO
    pasmCond:      { fill: '#93c9ff', weight: 540 },   // _RET_, IF_C …  (same as mnemonics)
    pasmEffect:    { fill: '#93c9ff', weight: 540 },   // WC, WZ, WCZ, ANDC … (same as mnemonics)
    pasmImmediate: { fill: SYMBOL, weight: 760 },             // # and ##

    // DEBUG
    debug:         { fill: DEBUGGRAD, weight: 760 },
    debugMethod:   { fill: '#c4b5fd', weight: 560, slant: 6 },
    debugDisplay:  { fill: '#c4b5fd', weight: 700 },
    debugDirective:{ fill: '#b3a6e8', weight: 460 },
  },
};

// Build the per-place, per-size variable styles from SPIN2_THEME.variables.
function expandVariableStyles(theme) {
  const v = theme.variables;
  for (const place of ['var', 'dat', 'local', 'param', 'result'])
    for (const size of ['long', 'byte', 'word']) {
      const p = v[place], slant = v.slant[size];
      theme.styles[`${place}Decl_${size}`] = { fill: p.fill, weight: p.declWeight, slant };
      theme.styles[`${place}Ref_${size}`]  = { fill: p.fill, weight: p.refWeight, slant };
    }
  // pointers: VAR and method (param / result / local) × BYTE / WORD / LONG / STRUCT.
  // Each starts as its variable's look plus a soft halo, and can be styled on its own.
  for (const place of ['var', 'local'])
    for (const size of ['byte', 'word', 'long', 'struct']) {
      const base = theme.styles[`${place}Ref_${size === 'struct' ? 'long' : size}`];
      const g = size === 'struct' ? theme.structPointerGlow : theme.pointerGlow;
      theme.styles[`ptr_${place}_${size}`] = { ...base, halo: { color: g.color, spread: g.spread } };
    }
  // the BYTE / WORD / LONG keywords themselves: quiet like symbols, slanted by size
  for (const size of ['long', 'byte', 'word'])
    theme.styles[`storage_${size}`] = { fill: SYMBOL, weight: 760, slant: v.slant[size] };
  theme.styles.storage_fvar = { fill: SYMBOL, weight: 760, slant: 0 };   // FVAR / FVARS: variable length, so upright
  return theme;
}
expandVariableStyles(SPIN2_THEME);
for (const b of ['con', 'var', 'obj', 'pub', 'pri', 'dat']) SPIN2_THEME.styles['block_' + b].badge = SPIN2_THEME.blockBadge;

// Turn each solid fill into a gentle brighter → darker vertical fade.
function shadeSolidStyles(theme) {
  const { lighten = 0, darken = 0 } = theme.solidShade || {};
  if (!lighten && !darken) return theme;
  const mix = (hex, to, t) => {
    const a = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    return '#' + a.map(v => Math.round(v + (to - v) * t).toString(16).padStart(2, '0')).join('');
  };
  for (const k in theme.styles) {
    const st = theme.styles[k];
    if (typeof st.fill === 'string' && /^#[0-9a-f]{6}$/i.test(st.fill))
      st.fill = [mix(st.fill, 255, lighten), mix(st.fill, 0, darken)];
  }
  return theme;
}
shadeSolidStyles(SPIN2_THEME);
