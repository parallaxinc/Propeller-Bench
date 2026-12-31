// ─────────────────────────────────────────────────────────────────────────────
//  Spin2Editor — a canvas-drawn code editor.
//
//  Every glyph is drawn individually so it can carry its own gradient, weight,
//  slant and size.  Layout is still a character grid: each character's cell is
//  (font advance × its size).  All styles currently use size 1.0, so every
//  line is a plain monospace grid; per-style sizes are still supported.
// ─────────────────────────────────────────────────────────────────────────────

// the Parallax font's diagram characters (tools/parallax-glyphs.py puts them into the editor's font): arrows, box drawing, the two
// triangles, and the private-use ones - bevels, power, ground, transistors, the timing set, the schematic parts
// (16 Dec 2026; Chip: "we need to straighten out what is a diagram character that needs to always be vertical, and what is
// not") THE RULE: what DRAWS is a diagram character - wires and boxes, the schematic parts, the waveform pieces, the bevels,
// the arrows and the two triangles; what is READ is text and leans with its text - letters, digits, Greek and math,
// the superscripts AND THE -1 (U+F016: it was upright beside a leaning 1).
// Then, of the Symbols box (its picture): "only the bottom row should follow the always-upright / one color rule. The rest
// of the symbol characters are normal characters." - so the block (U+2023) and the bullet (U+2022) ARE diagram characters.
const DIAGRAM_CH = /[\u2022\u2023\u2190-\u2193\u2500-\u257F\u25B6\u25C0\uF000-\uF015\uF017-\uF0FF]/;
// (v256-pre11; Chip, 19 Dec 2026: "Let's give special colors to wires, components, and waveforms in Styles, for when they appear
// in comments. I think just a solid color picker is needed for each.") WHAT KIND OF DIAGRAM CHARACTER: 1 a wire, 2 a component,
// 3 a waveform, 4 a box or table (0: none of them - a bullet, a short arrow, a triangle: the comment's own colour).
// A PART'S RECIPE COMES FIRST, the character second (his: "What about the Switch component that is built from a box character on
// its left side?"): the wire tee before 27 is the old switch's left half, 18 / 19 before 27 a push button's - components; alone
// they are a wire and a thick box's walls. The line characters (and the tall arrows, the stopped ends, the in / out ends) are
// WIRES where their drawing is a schematic - the run of lines that holds a part, a ground or a supply, as src/schematic.js reads
// one - and BOXES AND TABLES elsewhere (a table, a flow chart); a level line beside a waveform character is the WAVEFORM's.
const DK_PUA = (() => { const t = new Uint8Array(256), set = (k, L) => { for (const n of L) t[n] = k; };
  set(2, [2, 3, 14, 20, 21, 23, 24, 25, 26, 27, 28, 29, 30, 31, 127, 156, 157, 158, 159, 164, 166, 167, 168, 171, 172, 173, 174, 182, 183, 184, 188, 189, 190]);      // (v258-pre1: the toggle 2 3, the upright diode / LED 156..159, the LDR's light 164)
  for (let n = 128; n <= 143; n++) t[n] = 3;
  set(4, [0, 1, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 16, 17, 18, 19]);
  set(9, [160, 162, 169, 170, 175, 180, 186, 187]);      // (9: a wire in a schematic, a box's elsewhere)
  return t; })();
const DK_MARK = /[\uF002\uF003\uF00E\uF014\uF015\uF017-\uF01F\uF07F\uF09C-\uF09F\uF0A4\uF0A6-\uF0A8\uF0AB-\uF0AE\uF0B6-\uF0B8\uF0BC-\uF0BE]/;      // a part, a ground or a supply: the drawing is a schematic
const DK_DRAWN = /[\u2500-\u257F\uF000-\uF015\uF017-\uF0FF]/;
class Spin2Editor {
  static MM_W = 96;               // the minimap's width (v233-pre11)
  static PLAIN = { fill: '#ffffff', weight: 400 };
  // tiny colour helpers: [r, g, b, a]
  static rgb(c) {
    c = String(c).trim();
    let m = c.match(/^#([0-9a-f]{6})/i);
    if (m) return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)).concat(1);
    m = c.match(/rgba?\(([^)]*)\)/i);
    if (m) { const v = m[1].split(',').map(Number); return [v[0], v[1], v[2], v[3] ?? 1]; }
    return [0, 0, 0, 1];
  }
  static over(fg, bg) { const a = fg[3]; return [0, 1, 2].map(i => fg[i] * a + bg[i] * (1 - a)).concat(1); }
  static mix(c, to, t) { return [0, 1, 2].map(i => c[i] + (to[i] - c[i]) * t).concat(1); }
  // (v217) GAMMA-CORRECTED FADES (Chip: "apply that to all color blends in Styles"). A canvas gradient runs between its
  // stops by mixing the stored numbers, which between two unlike colours sags toward the darker one. gstops() lays
  // the stops [[position, colour], ...] and, between each two that differ, three more whose colours are mixed as
  // Chip blends: square, mix, square root (gamma 2.0; any transparency is mixed plainly)
  static gmix(a, b, t) { const A = Spin2Editor.rgb(a), B = Spin2Editor.rgb(b), al = A[3] + (B[3] - A[3]) * t, c = [0, 1, 2].map(i => Math.round(Math.sqrt(A[i] * A[i] * (1 - t) + B[i] * B[i] * t)));
    return al >= 1 ? 'rgb(' + c.join(',') + ')' : 'rgba(' + c.join(',') + ',' + +al.toFixed(3) + ')'; }
  static gstops(g, stops) {
    for (let i = 0; i < stops.length; i++) { const [p, c] = stops[i]; g.addColorStop(Math.max(0, Math.min(1, p)), c);
      const n = stops[i + 1]; if (n && n[1] !== c && n[0] > p) for (const t of [0.25, 0.5, 0.75]) g.addColorStop(Math.max(0, Math.min(1, p + (n[0] - p) * t)), Spin2Editor.gmix(c, n[1], t)); }
    return g;
  }
  static toHsl([r, g, b]) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    if (!d) return [0, 0, l];
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, s, l];
  }
  static fromHsl(h, s, l) {
    const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
    const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return [(r + m) * 255, (g + m) * 255, (b + m) * 255, 1];
  }
  // relative luminance (sRGB, linear light): black and white text are equally readable at about 0.18
  static luma(c) {
    const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  }
  static css(c) { return `rgb(${c.slice(0, 3).map(Math.round).join(',')})`; }
  constructor(host, { theme = SPIN2_THEME, keywords = SPIN2_KEYWORDS, fontFamily = 'Spin2Mono' } = {}) {
    this.host = host;
    this.theme = JSON.parse(JSON.stringify(theme));
    this.lexer = new Spin2Lexer(keywords);
    this.chip = 'p2'; this.lexers = { p2: this.lexer, p1: null };       // (v218) a .spin file is read as the P1's Spin: setChip
    this.buf = this.newBuffer('');
    this.fontFamily = fontFamily;
    this._reduceMotion = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.fontSize = 15;              // CSS px for size 1.0
    this.lineHeightFactor = 1.5;
    this.tabSize = 8;
    this.indentUnit = 2;
    // (16 Dec 2026; Chip: "we have too much space in the editor before the first character shows on a line ... Can you pick an
    // optimum amount of space?") ONE CHARACTER (it was 1.6): a key badge reaches 0.45 of a character left of its word, so it
    // stands half a character clear of the gutter's line; at 0.6 it touched the line, at 0.8 it was 3px from it.
    this.padChars = 1.0;                // gap after the gutter line, in character widths (see padLeft)
    this.sel = { anchor: { line: 0, ch: 0 }, head: { line: 0, ch: 0 } };
    this.goalX = null;
    this.lex = [];
    this.tops = new Float64Array(1);
    this._rooms = new Map(); this._roomFor = -1; this._roomRaf = 0; this.roomEase = false;      // (the room under a line for Solve's working line: syncRoom)
    this.findQuery = '';
    this.findCase = false;              // Find: match upper/lower case
    this.findWord = false;              // Find: whole words only (t finds t, not count)
    this.showPipes = true;
    this.diagnostics = [];              // compiler messages: [{ line, message, severity }]
    this.breakpoints = new Set();       // debugger breakpoints (line indices)
    this.bpCogs = new Map();            // (v228-pre2) line -> a mask of the cogs its breakpoint is for (bit n = cog n); no entry = every cog
    this.bpRules = new Map();           // (v228-pre4) line -> { when: a condition's text | '', every: N } (src/bpcond.js); no entry = it stops every time
    this.valuesMode = false; this.valueMarks = null;   // (v227) the Values mode: valueMarks = { lines: Map(line -> [{ s, e, text, t, bits, was, dot }]), dim: Set(line), lamps: Map(line -> { s, e, c, z }) }, from src/values.js
    this.watches = new Set();           // (v226-pre11) watch marks (line indices): Shift+click on a line number, where canWatch(line) allows - a blue ring
    this.aiMarks = new Set();           // (v238) lines an AI's change wrote, until the person keeps or undoes it (src/assistant.js): an amber bar and a tint
    this.canWatch = null;               // line => true, or a text saying why not (set by the real-P1 debugger's page side)
    this.debugLine = null;              // the line the debugger is stopped on, or null
    this.debugCaller = false;           // ... it is a caller's line, looked at from the call path (src/callpath.js)
    this.plain = false;                 // plain white-on-black view: every colour and effect switched off
    this._scopes = null;
    this.symKey = '';
    this.cursorOn = true;
    this.overwrite = false;      // (v253-pre24) overstrike: see typeText
    this.listeners = { cursor: [], change: [], zoom: [], breakpoints: [], diagnostics: [] };
    this.commandHook = null;         // app gets first look at key events
    this.onCtrlClick = null;         // app: Ctrl+click at a position (true = handled)
    this.hover = typeof Spin2Hover !== 'undefined' ? new Spin2Hover(this) : null;

    this._buildDom();
    this._measureFont();
    this.setText('');
    this._startBlink();
  }

  on(evt, fn) { this.listeners[evt].push(fn); }
  _fire(evt, ...a) { for (const fn of this.listeners[evt]) fn(...a); }

  // ── DOM ────────────────────────────────────────────────────────────────────
  _buildDom() {
    const h = this.host;
    h.classList.add('s2e');
    this.canvas = document.createElement('canvas');
    this.canvas.className = 's2e-canvas';
    this.scroller = document.createElement('div');
    this.scroller.className = 's2e-scroller';
    this.spacer = document.createElement('div');
    this.spacer.className = 's2e-spacer';
    this.scroller.appendChild(this.spacer);
    this.ta = document.createElement('textarea');
    this.ta.className = 's2e-input';
    this.ta.setAttribute('autocomplete', 'off');
    this.ta.setAttribute('autocorrect', 'off');
    this.ta.setAttribute('autocapitalize', 'off');
    this.ta.spellcheck = false;
    this.tip = document.createElement('div');
    this.tip.className = 's2e-tip';
    this.tip.hidden = true;
    // (v233-pre11) the minimap (Chip, 3 Dec: "On the right side of the editor window, can you make a condensed display of
    // the source code, like VS Code does?"): a canvas over the right edge, left of the scroll bar - see _drawMinimap
    this.mm = document.createElement('canvas');
    this.mm.className = 's2e-minimap'; this.mm.title = 'The whole file. Press: go there \u00b7 drag: move the view';      /* (lane 2, rule D: it said nothing) */
    this.mm.hidden = true;
    h.append(this.canvas, this.scroller, this.mm, this.ta, this.tip);
    this.ctx = this.canvas.getContext('2d');
    this._mmEvents();

    this.scroller.addEventListener('scroll', () => { this.hideTip(); this.requestDraw();
      // (v256-pre1) the room a right-button drag added to the text's right is given back as the view comes back over it
      if (this.panX && !this.panning) { const sc = this.scroller, nat = Math.max(0, Math.ceil(this._textW()) - sc.clientWidth), keep = Math.max(0, Math.ceil(sc.scrollLeft - nat)); if (keep < this.panX) { this.panX = keep; this._updateSpacer(); } } });
    this.scroller.addEventListener('mousemove', e => { if (!this.liveSchematic || e.buttons) return; const L = this.plain ? null : this.liveSchematic(), at = L && L.hit ? this._cellAt(e) : null;      // (v256-pre12: a hand over a button or switch of the live schematic)
      // (v257-pre14) ... and what is under the mouse says itself: a wire its node and volts, a part its volts and current (the overlay's over())
      const o = L && L.over ? L.over(at ? at.line : -1, at ? at.ch : -1) : null, on = o ? o.pointer : !!(at && L.hit(at.line, at.ch, 'over')), was = this._liveAt;
      this._liveAt = o && o.tip ? at : null; if ((was ? was.line + ',' + was.ch : '') !== (this._liveAt ? at.line + ',' + at.ch : '')) this.requestDraw();
      if (on !== !!this._liveCur) { this._liveCur = on; this._cur(); } });
    this.scroller.addEventListener('mouseleave', () => { if (!this._liveAt) return; this._liveAt = null; const L = this.liveSchematic && !this.plain ? this.liveSchematic() : null; if (L && L.over) L.over(-1, -1); this.requestDraw(); });
    // (lane 2, rule E: THE POINTER TELLS THE TRUTH) where the pointer is over the editor is kept (_mouseAt), and the hand is settled again at every drawing of the
    // boxes (_valPoint): the page moved by the wheel, a box come or gone under a mouse that stands still - the hand stayed over plain code, the I-beam over a box
    // (rule E again, the gutter: THE HAND OVER WHAT IS PRESSED - a line's number is pressed for its breakpoint and had the I-beam of the text.) _cur: one pointer for
    // the three things pressed in the editor - a line's number, a value's box, a part of a live schematic.
    this.scroller.addEventListener('mousemove', e => { const r = this.scroller.getBoundingClientRect(), m = this._mouseAt = { x: e.clientX - r.left, y: e.clientY - r.top };
      this._gutHot = m.x < this.gutterW && m.x < this.scroller.clientWidth && m.y < this.scroller.clientHeight && m.y + this.scroller.scrollTop < this.tops[this.buf.lineCount];
      if (!e.buttons) this._hoverMove(e); if (this.valuesMode) this._valPoint(); else this._cur(); })
    this.scroller.addEventListener('mouseleave', () => { this._mouseAt = null; this._gutHot = false; if (this.valuesMode) this._valPoint(); else this._cur(); });
    this.scroller.addEventListener('mouseleave', () => this.hideTip());
    this.scroller.addEventListener('mousedown', e => this._onMouseDown(e));
    // (v228-pre2) a right-click on a line's number: which cogs its breakpoint stops
    this.scroller.addEventListener('contextmenu', e => { const r = this.scroller.getBoundingClientRect(); if (e.clientX - r.left >= this.gutterW) return;
      e.preventDefault(); this.bpMenu(this.lineAtY(e.clientY - r.top + this.scroller.scrollTop), e.clientX + 6, e.clientY + 6); });
    this.scroller.addEventListener('wheel', e => this._onWheel(e), { passive: false });
    // (v255-pre8; Chip, 18 Dec 2026, 03:22 / 03:27: "When the editor is ... right-click-and-drag ... can you make it pan around? This would
    // be very important for schematic work.") A DRAG WITH THE RIGHT BUTTON PANS THE TEXT, both ways, the place under the pointer staying
    // under it. A right-click that does not move (4 px) is a right-click as before: its menu comes (on Windows at the button's release -
    // after a drag it is held back; where a system shows it at the press there is nothing to drag over).
    { const sc = this.scroller; let pan = null, panned = -1e9;
      const move = e => { if (!pan) return; const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
        if (!pan.on && Math.abs(dx) + Math.abs(dy) < 4) return;
        if (!pan.on) { pan.on = true; pan.cur = sc.style.cursor; sc.style.cursor = 'grabbing'; this.hideTip(); }
        // (v256-pre1; Chip, 18 Dec 2026, 11:13: "What I was hoping for ... was that I could move the source code to the left by having a
        // horizontal scroll bar appear, if necessary ... so that I could get to the area of interest where edits were needed, without being
        // covered by the diagram pane.") THE TEXT GOES LEFT AS FAR AS IT IS DRAGGED, also where its lines are short and there was nothing
        // to scroll: room is added to its right (panX, up to the view's width less a few characters - the text's start can reach the
        // left edge of the view and no further) and the horizontal scroll bar appears for it. Scrolled back, the room is given back.
        const want = pan.sl - dx, nat = Math.max(0, Math.ceil(this._textW()) - sc.clientWidth);
        if (want > nat + (this.panX || 0)) { const most = Math.max(0, sc.clientWidth - this.gutterW - this.mmWidth - 6 * this.adv * this.fontSize); const x = Math.min(most, Math.ceil(want - nat)); if (x > (this.panX || 0)) { this.panX = x; this._updateSpacer(); } }
        this.panning = true; sc.scrollLeft = want; sc.scrollTop = pan.st - dy; this.panning = false; e.preventDefault(); };
      const end = () => { removeEventListener('mousemove', move, true); removeEventListener('mouseup', up, true); if (pan && pan.on) { sc.style.cursor = pan.cur || ''; panned = performance.now(); } pan = null; };
      const up = e => { if (pan && e.button === 2) end(); };
      sc.addEventListener('mousedown', e => { if (e.button !== 2 || pan) return; const r = sc.getBoundingClientRect(); if (e.clientX - r.left < this.gutterW) return;      // (the line numbers: the breakpoint's menu)
        pan = { x: e.clientX, y: e.clientY, sl: sc.scrollLeft, st: sc.scrollTop, on: false, cur: '' }; addEventListener('mousemove', move, true); addEventListener('mouseup', up, true); });
      sc.addEventListener('contextmenu', e => { if ((pan && pan.on) || performance.now() - panned < 400) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
      addEventListener('blur', () => { if (pan) end(); }); }
    this.ta.addEventListener('keydown', e => this._onKeyDown(e));
    this.ta.addEventListener('input', e => this._onInput(e));
    this.ta.addEventListener('compositionend', e => { this.typeText(e.data || ''); this.ta.value = ''; });
    this.ta.addEventListener('copy', e => this._onCopy(e, false));
    this.ta.addEventListener('cut', e => this._onCopy(e, true));
    this.ta.addEventListener('paste', e => this._onPaste(e));
    this.ta.addEventListener('focus', () => { this.focused = true; this._resetBlink(); });
    this.ta.addEventListener('blur', () => { this.focused = false; this.requestDraw(); });
    new ResizeObserver(() => this._resize()).observe(h);
  }

  focus() { this.ta.focus({ preventScroll: true }); }

  _resize() {
    const dpr = window.devicePixelRatio || 1;
    const w = this.host.clientWidth, hgt = this.host.clientHeight;
    this.viewW = w; this.viewH = hgt;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(hgt * dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = hgt + 'px';
    this._updateSpacer();
    this.requestDraw();
  }

  // ── font metrics ───────────────────────────────────────────────────────────
  _measureFont() {
    const c = this.ctx;
    c.font = `400 100px ${this.fontFamily}`;
    const m = c.measureText('0');
    this.adv = m.width / 100;
    this.asc = (m.fontBoundingBoxAscent || 80) / 100;
    this.desc = (m.fontBoundingBoxDescent || 20) / 100;
    this.cap = (c.measureText('H').actualBoundingBoxAscent || 73) / 100;      // the capitals' height (a word's box is centred on them)
    this._gradCache = new Map();
    this._fontCache = new Map();
  }

  // space between the gutter line and the text, measured in character widths so it looks the same at every size
  // (the original 10 px at 15 px text was about 1.1 characters; plus the extra half character)
  get padLeft() { return this.padChars * (this.adv || 0.6) * this.fontSize; }

  style(kind) {
    if (this.plain) return Spin2Editor.PLAIN;
    const s = this.theme.styles;
    return s[kind] || s.text;
  }
  // method variables are styled by role: param… / result… / local… (falls back to local…)
  kindOf(t) {
    if (t.sec) { const k = t.k + '_' + t.sec; if (this.theme.styles[k]) return k; }   // (v217) comments, section by section (set by Styles when a section has colours of its own)
    // pointers have their own styles: ptr_var_byte … ptr_local_struct
    if (t.ptr) {
      const m = /^(var|local)(?:Decl|Ref)_(long|byte|word)$/.exec(t.k);
      if (m) { const k = `ptr_${m[1]}_${t.sptr ? 'struct' : m[2]}`; if (this.theme.styles[k]) return k; }
    }
    if (t.role && t.k.startsWith('local')) {
      const k = t.role + t.k.slice(5);
      if (this.theme.styles[k]) return k;
    }
    return t.k;
  }

  // a style may draw its word larger or smaller: size = 1 is normal
  scaleOf(kind) { const sz = this.style(kind).size; return typeof sz === 'number' ? sz : 1; }

  // ── text in / out ──────────────────────────────────────────────────────────
  get text() { return this.buf.text; }
  setText(text) {
    this.buf.setText(text);
    this.sel = { anchor: { line: 0, ch: 0 }, head: { line: 0, ch: 0 } };
    this.scroller.scrollTop = 0; this.scroller.scrollLeft = 0;
    this._fire('cursor');
  }

  // (v218) which chip's language the shown text is in: 'p1' (Spin and PASM for the Propeller 1 - a .spin file) or 'p2'.
  // The words, the hover text and the constant arithmetic follow it; the theme and the token kinds are the same.
  // relex = false when a useDoc follows at once (it reads everything again itself).
  setChip(chip, relex = true) {
    chip = chip === 'p1' && typeof SPIN1_KEYWORDS !== 'undefined' ? 'p1' : 'p2';
    if (chip === this.chip) return;
    this.chip = chip;
    if (chip === 'p1' && !this.lexers.p1) this.lexers.p1 = new Spin2Lexer(SPIN1_KEYWORDS, { p1: true });
    this.lexer = this.lexers[chip];
    if (this.hover) this.hover.cacheVersion = -1;
    if (!relex || !this.lex) return;
    this.hideTip && this.hideTip();
    this.lexer.symbols = this.lexer.scanSymbols(this.buf.lines);
    this.symKey = Spin2Lexer.symbolsKey(this.lexer.symbols);
    this._relexAll(); this._rebuildTops(); this.requestDraw();
  }

  // ── several documents (the app's tabs): each has its own buffer (text and undo), cursor, scroll and marks ──
  // a buffer for another document; its changes reach the editor only while it is the one shown
  newBuffer(text = '') {
    const b = new TextBuffer(text);
    b.onChange(ch => { if (this.buf === b) this._onBufferChange(ch); else if (b.whileHidden) b.whileHidden(ch); });
    return b;
  }
  // the shown document's state, to keep while another is shown
  docState() {
    return { buf: this.buf, sel: this.sel, scrollTop: this.scroller.scrollTop, scrollLeft: this.scroller.scrollLeft,
      diagnostics: this.diagnostics, breakpoints: this.breakpoints, bpCogs: this.bpCogs, bpRules: this.bpRules, watches: this.watches, debugLine: this.debugLine, profile: this.profile || null, aiMarks: this.aiMarks };
  }
  // show another document (a state from docState(), or { buf } for a new one)
  useDoc(st) {
    this.hideTip && this.hideTip();
    this.buf = st.buf;
    this.sel = st.sel ? { anchor: this.buf.clip(st.sel.anchor), head: this.buf.clip(st.sel.head) } : { anchor: { line: 0, ch: 0 }, head: { line: 0, ch: 0 } };
    this.diagnostics = st.diagnostics || []; this.breakpoints = st.breakpoints || new Set(); this.bpCogs = st.bpCogs || new Map(); this.bpRules = st.bpRules || new Map(); this.watches = st.watches || new Set();
    this.debugLine = st.debugLine ?? null; this.profile = st.profile || null; this.goalX = null; this.aiMarks = st.aiMarks || new Set();
    this.lexer.symbols = this.lexer.scanSymbols(this.buf.lines);
    this.symKey = Spin2Lexer.symbolsKey(this.lexer.symbols);
    this._dropRooms(); this._relexAll(); this._scopes = null; this._rebuildTops(); this.roomEase = false; this.syncRoom();
    this.scroller.scrollTop = st.scrollTop || 0; this.scroller.scrollLeft = st.scrollLeft || 0;
    this._fire('change'); this._fire('cursor'); this._fire('breakpoints');
    this.requestDraw();
  }

  // ── lexing / layout bookkeeping ────────────────────────────────────────────
  _onBufferChange(ch) {
    if (!ch) { this._fire('change'); return; }
    this._dropRooms();                         // (an edit: the stop line, and the room under it for Solve, no longer apply)
    const lines = this.buf.lines;
    // (v249-pre2) THE CARET STAYS IN THE TEXT: a text put in from outside the editor (a tab's file read anew, an AI's
    // bench_open over it, an add-on's edit) may end above the caret - the next draw then asked for a line that is not
    // there and threw (found by tests/addon-editor-checks.js; it was so before add-ons edited files).
    if (this.sel && (this.sel.head.line >= lines.length || this.sel.anchor.line >= lines.length)) { const a2 = this.buf.clip(this.sel.anchor), h2 = this.buf.clip(this.sel.head); this.sel.anchor = a2; this.sel.head = h2; }
    if (this.diagnostics.length) {             // keep compiler marks on their lines; drop the ones being edited
      if (ch.reset) this.diagnostics = [];
      else {
        const end = ch.fromLine + ch.removedLines, shift = ch.addedLines - ch.removedLines;
        this.diagnostics = this.diagnostics.filter(d => d.line < ch.fromLine || d.line >= end)
          .map(d => d.line >= end ? { ...d, line: d.line + shift } : d);
      }
    }
    if (this.aiMarks.size) {                    // (v238) an AI change's marks move with their lines
      if (ch.reset) this.aiMarks.clear();        // (the Set itself stays: src/assistant.js holds it, to clear on Keep / Undo)
      else { const end = ch.fromLine + ch.removedLines, shift = ch.addedLines - ch.removedLines;
        if (shift) { const m = [...this.aiMarks].map(l => l >= end ? l + shift : l); this.aiMarks.clear(); for (const l of m) if (l >= 0) this.aiMarks.add(l); } }
    }
    if (this.breakpoints.size || this.watches.size || this.debugLine !== null) {   // breakpoints (and watch marks) move with their lines
      if (ch.reset) { this.breakpoints = new Set(); this.bpCogs = new Map(); this.bpRules = new Map(); this.watches = new Set(); this.debugLine = null; this._fire('breakpoints'); }
      else {
        const end = ch.fromLine + ch.removedLines, shift = ch.addedLines - ch.removedLines;
        if (shift || ch.removedLines) {
          const moved = new Set();
          for (const l of this.breakpoints) if (l < ch.fromLine) moved.add(l); else if (l >= end) moved.add(l + shift); else if (l === ch.fromLine) moved.add(l);
          const movedW = new Set();
          for (const l of this.watches) if (l < ch.fromLine) movedW.add(l); else if (l >= end) movedW.add(l + shift); else if (l === ch.fromLine) movedW.add(l);
          const changed = moved.size !== this.breakpoints.size || [...moved].some(l => !this.breakpoints.has(l)) || movedW.size !== this.watches.size || [...movedW].some(l => !this.watches.has(l));
          if (this.bpCogs.size) { const mc = new Map(); for (const [l, k] of this.bpCogs) { const n = l < ch.fromLine || l === ch.fromLine ? l : l >= end ? l + shift : -1; if (n >= 0 && moved.has(n)) mc.set(n, k); } this.bpCogs = mc; }
          if (this.bpRules.size) { const mc = new Map(); for (const [l, k] of this.bpRules) { const n = l < ch.fromLine || l === ch.fromLine ? l : l >= end ? l + shift : -1; if (n >= 0 && moved.has(n)) mc.set(n, k); } this.bpRules = mc; }
          this.breakpoints = moved; this.watches = movedW;
          if (changed) this._fire('breakpoints');
        }
        this.debugLine = null;                 // the program changed: the stop line no longer applies
      }
    }
    if (ch.reset) {
      this.lexer.symbols = this.lexer.scanSymbols(lines);
      this.symKey = Spin2Lexer.symbolsKey(this.lexer.symbols);
      this._relexAll();
    } else {
      const fresh = new Array(ch.addedLines).fill(null);
      this.lex.splice(ch.fromLine, ch.removedLines, ...fresh);
      let st = ch.fromLine > 0 ? this.lex[ch.fromLine - 1].end : this.lexer.initialState();
      for (let i = ch.fromLine; i < lines.length; i++) {
        const old = this.lex[i];
        if (old && i >= ch.fromLine + ch.addedLines && Spin2Lexer.sameState(old.start, st)) break;
        this.lex[i] = this._lexOne(i, st);
        st = this.lex[i].end;
      }
      this._scheduleSymbolScan();
    }
    this._scopes = null;
    this._rebuildTops();
    this._fire('change');
    this.requestDraw();
  }

  _lexOne(i, st) {
    this._mmDirty = true;
    const e = this.lexer.lexLine(this.buf.lines[i], st);
    e.start = st;
    e.layout = null;
    e.scale = this._lineScale(e);
    return e;
  }

  _relexAll() {
    this._scopes = null;
    let st = this.lexer.initialState();
    const lines = this.buf.lines;
    this.lex = new Array(lines.length);
    for (let i = 0; i < lines.length; i++) { this.lex[i] = this._lexOne(i, st); st = this.lex[i].end; }
  }

  _relayoutAll() {
    this._mmDirty = true;
    for (const e of this.lex) { e.layout = null; e.scale = this._lineScale(e); }
    this._gradCache = new Map();
    this._rebuildTops();
    this.requestDraw();
  }

  _scheduleSymbolScan() {
    clearTimeout(this._symTimer);
    this._symTimer = setTimeout(() => {
      const sym = this.lexer.scanSymbols(this.buf.lines);
      const key = Spin2Lexer.symbolsKey(sym);
      if (key !== this.symKey) {
        this.symKey = key; this.lexer.symbols = sym;
        this._relexAll(); this._rebuildTops(); this.requestDraw();
      }
    }, 300);
  }

  _lineScale(e) {
    if (e.whole) return this.scaleOf(e.whole);
    if (!e.tokens.length) return 1;
    let s = 0;
    for (const t of e.tokens) s = Math.max(s, this.scaleOf(t.k));
    return s || 1;
  }

  // (16 Dec 2026) the line spacing (Styles > Line spacing): 1.2 .. 1.5 of the text size
  setLineSpacing(f) { f = Math.max(1.2, Math.min(1.5, +f || 1.5)); if (f === this.lineHeightFactor) return; this.lineHeightFactor = f; if (this.lex && this.lex.length) this._relayoutAll(); this._fitDiagrams(); }
  // A LINE IS A WHOLE NUMBER OF PIXELS TALL (round(15 x 1.24) = 19), so the diagram characters are made for the line AS IT
  // IS - 19 / 15 - not for the setting: a wire is exactly as tall as its line, at every setting and text size.
  _fitDiagrams() { if (typeof window !== 'undefined' && window.spin2fontSquish && this.fontSize) window.spin2fontSquish(Math.round(this.fontSize * this.lineHeightFactor) / this.fontSize, this.lineHeightFactor); }
  _lineHeight(i) { return Math.round(this.fontSize * this.lineHeightFactor * this.lex[i].scale) + this._vg + (this._rooms.size ? this._rooms.get(i) || 0 : 0); }
  // the height of line i's own code: without the Values gap over it and the room under it
  _codeH(i) { return this.tops[i + 1] - this.tops[i] - this._vg - (this._rooms.size ? this._rooms.get(i) || 0 : 0); }
  // (v259-pre5; Chip, 21 Dec 2026: "temporarily make the current line, which is shaded, into TWO lines, by pushing every line below down by
  // one line to make room? Then, we are not covering another code line") THE ROOM UNDER A LINE for Solve's working line: _rooms, line -> px.
  // The line itself stands still and what is below moves; from one line to the next the one room closes as the other opens (0.14 s; at
  // once when the step flies or glides, or with less motion asked for). syncRoom is called when the debugger's line is set or goes.
  _roomFull(i) { return Math.round(this.fontSize * this.lineHeightFactor * this.lex[i].scale * 1.3); }
  syncRoom() {
    const sv = this.solveView && !this.plain ? this.solveView() : null, want = sv && sv.line < this.lex.length ? sv.line : -1;
    if (want === this._roomFor) return;
    this._roomFor = want; if (this._roomRaf) { cancelAnimationFrame(this._roomRaf); this._roomRaf = 0; }
    const full = want < 0 ? 0 : this._roomFull(want), from = new Map(this._rooms), ease = this.roomEase && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    const put = k => { const m = new Map(); for (const [l, h] of from) if (l !== want && l < this.lex.length) { const v = Math.round(h * (1 - k)); if (v) m.set(l, v); } if (want >= 0) { const h0 = from.get(want) || 0; m.set(want, Math.round(h0 + (full - h0) * k)); }
      // (what is at the top of the view stays there: a room that opens or closes above it does not move it)
      const sc = this.scroller, st = sc.scrollTop, keep = this.lineAtY(st), off = st - this.tops[keep]; this._rooms = m; this._roomPut = true; this._rebuildTops(); this._roomPut = false; const to = this.tops[keep] + Math.min(off, this._lineHeight(keep) - 1); if (Math.abs(to - sc.scrollTop) >= 1) sc.scrollTop = to; this.requestDraw(); };
    if (!ease) { put(1); return; }
    const t0 = performance.now(), step = () => { const t = Math.min(1, (performance.now() - t0) / 140), k = t * t * (3 - 2 * t); put(k); this._roomRaf = t < 1 ? requestAnimationFrame(step) : 0; };
    put(0); this._roomRaf = requestAnimationFrame(step);
  }
  _dropRooms() { if (this._roomRaf) cancelAnimationFrame(this._roomRaf); this._roomRaf = 0; this._roomFor = -1; if (this._rooms.size) this._rooms = new Map(); }
  // (v227) the Values mode: every line has a gap of _vg px over its code, where the values of its names are drawn
  get _vg() { return this.valuesMode ? Math.round(this.fontSize * 1.15) : 0; }

  _rebuildTops() {
    const n = this.lex.length;
    if (this.tops.length !== n + 1) this.tops = new Float64Array(n + 1);
    if (this._roomFor >= 0 && this._roomFor < n && !this._roomRaf && !this._roomPut) this._rooms = new Map([[this._roomFor, this._roomFull(this._roomFor)]]);      // (another text size: the room goes with it)
    let y = 0, maxLen = 0;
    for (let i = 0; i < n; i++) {
      this.tops[i] = y; y += this._lineHeight(i);
      const L = this.buf.lines[i].length; if (L > maxLen) maxLen = L;
    }
    this.tops[n] = y;
    this.maxLen = maxLen;
    this._updateSpacer();
  }

  get gutterW() {
    const digits = Math.max(3, String(this.lex.length).length);
    return Math.ceil(digits * this.adv * this.fontSize * 0.8 + 22);
  }

  _updateSpacer() {
    if (!this.viewH) return;
    const total = this.tops[this.lex.length] || 0;
    this.spacer.style.height = Math.ceil(total + this.viewH * 0.5) + 'px';
    this.spacer.style.width = Math.ceil(this.panX ? Math.max(this._textW(), this.scroller.clientWidth) + this.panX : this._textW()) + 'px';      // (short lines: the room begins at the view's own width)
  }
  // the width the text itself needs; panX is room added to its right by a right-button drag (below), so the text can go further left
  // (lane 2, stage 6, the style guide's 9) ... and the room a line's Values boxes need past the view's right edge (_valOver, from _drawValues): the page
  // then goes that much further sideways, and the boxes go with it, so that the last cog's value comes out from under the minimap.
  _textW() { const t = this.gutterW + this.padLeft + (this.maxLen + 8) * this.adv * this.fontSize * 1.05 + this.mmWidth; return this.valuesMode && this._valOver ? Math.max(t, this.scroller.clientWidth + this._valOver) : t; }

  layout(i) {
    const e = this.lex[i];
    if (e.layout) return e.layout;
    const text = this.buf.lines[i], n = text.length;
    const sc = new Float32Array(n).fill(1);
    for (const t of e.tokens) { const s = this.scaleOf(t.k); for (let c = t.s; c < t.e; c++) sc[c] = s; }
    const xs = new Float32Array(n + 1);
    const cell = this.adv * this.fontSize, tabW = cell * this.tabSize;
    let x = 0;
    for (let c = 0; c < n; c++) {
      xs[c] = x;
      x = text[c] === '\t' ? (Math.floor(x / tabW + 1e-6) + 1) * tabW : x + cell * sc[c];
    }
    xs[n] = x;
    e.layout = { xs, sc, width: x };
    return e.layout;
  }

  lineAtY(y) {
    const t = this.tops, n = this.lex.length;
    let lo = 0, hi = n - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (t[mid] <= y) lo = mid; else hi = mid - 1; }
    return Math.max(0, Math.min(n - 1, lo));
  }

  posFromXY(x, y) {
    const line = this.lineAtY(y);
    const { xs } = this.layout(line);
    const n = xs.length - 1;
    let ch = n;
    for (let c = 0; c < n; c++) if ((xs[c] + xs[c + 1]) / 2 > x) { ch = c; break; }
    return { line, ch };
  }

  // ── drawing ────────────────────────────────────────────────────────────────
  // ── the minimap (v233-pre11) ──
  // The whole file small, at the right edge of the text, left of the scroll bar: each line 2 px high (less when the file
  // is long), each character a pixel wide, in its word's colour over its section's band - drawn once into a picture of
  // the file when the text, the theme or the size changes, then shown a slice at a time. A lighter box over it is the
  // part of the file on screen; the cursor's line is marked, and so are lines with an error. Press on it: the file goes
  // there (the line under the pointer to the middle of the view), and follows a drag; press on the box: the box is
  // dragged; the wheel scrolls as over the text. setMinimap(on) (View | Minimap, localStorage 'spin2.minimap').
  get mmWidth() { return this.mmOn ? Spin2Editor.MM_W : 0; }
  setMinimap(on) {
    this.mmOn = !!on; this.mm.hidden = !on; this._mmDirty = true;
    this._updateSpacer(); this.requestDraw();
  }
  _mmEvents() {
    const toLine = e => { const r = this.mm.getBoundingClientRect(), g = this._mmGeo; if (!g) return 0; return Math.max(0, Math.min(this.lex.length - 1, Math.floor((e.clientY - r.top + g.off) / g.lh))); };
    this.mm.addEventListener('pointerdown', e => {
      if (e.button !== 0) return; e.preventDefault();
      const g = this._mmGeo, sc = this.scroller, r = this.mm.getBoundingClientRect(), y = e.clientY - r.top;
      const inBox = g && y >= g.y0 && y <= g.y1;
      if (!inBox) sc.scrollTop = Math.max(0, this.tops[toLine(e)] - sc.clientHeight / 2);
      // a drag keeps the line under the pointer where it was in the view
      const grab = this.tops[toLine(e)] - sc.scrollTop;
      this.mm.setPointerCapture(e.pointerId);
      const mv = ev => { sc.scrollTop = Math.max(0, this.tops[toLine(ev)] - grab); };
      const up = () => { this.mm.removeEventListener('pointermove', mv); this.mm.removeEventListener('pointerup', up); this.mm.removeEventListener('pointercancel', up); this.focus(); };
      this.mm.addEventListener('pointermove', mv); this.mm.addEventListener('pointerup', up); this.mm.addEventListener('pointercancel', up);
    });
    this.mm.addEventListener('wheel', e => { e.preventDefault(); this.scroller.scrollTop += e.deltaY * (e.deltaMode === 1 ? this.fontSize * 1.4 : 1); }, { passive: false });
  }
  // (v268-pre13; Chip, 31 Dec 2026: "could you make the color of the bytes that shimmer the same color as the symbol? That would make it way more clear.")
  // THE ONE COLOUR A SYMBOL IS DRAWN IN: of the token at (line, ch) - or, with a name alone, of the token that is that name nearest to line `near`
  // (a local's own method before another's). '' when there is none, or the editor draws plain.
  // (v268: items 9 and 6 of the list of 31 Dec) opts.kind - what the name is ('VAR', 'local', 'parameter', 'result', 'DAT'): of several tokens of that
  // name the one of that kind is taken (a VAR and a local of one name are two colours), then the nearest. opts.text - the text of ANOTHER file of the
  // program, lexed here with its own symbols: a name of a file that is not the open one has its colour too.
  symbolColor(name, line, ch, near, opts) {
    if (this.plain) return '';
    const flat = t => { const st = this.style(this.kindOf(t)); let f = this._flat(st.fill); if (typeof f !== 'string') f = this._mmColor(st); return typeof f === 'string' ? f : ''; };
    const O = opts || {}, foreign = typeof O.text === 'string';
    if (!foreign && Number.isInteger(line) && this.lex[line] && this.lex[line].tokens) { const t = this.lex[line].tokens.find(t => t.s <= ch && ch < t.e); if (t && !/comment|string/i.test(t.k)) return flat(t); }
    const want = String(name || '').toLowerCase(); if (!want) return '';
    const K = String(O.kind || '').toLowerCase(), cls = K === 'var' ? /^var(Decl|Ref)_/ : K === 'dat' ? /^dat(Decl|Ref)_|^labelRef$/ : /^(local|param|result)/.test(K) ? /^local(Decl|Ref)_/ : null, role = /^param/.test(K) ? 'param' : K === 'result' ? 'result' : K === 'local' ? 'local' : '';
    const n0 = Number.isInteger(near) ? near : Number.isInteger(line) ? line : 0; let best = null, bs = -1, bd = Infinity;
    const take = (t, text, i) => { if (t.e - t.s !== want.length || /comment|string/i.test(t.k) || text.slice(t.s, t.e).toLowerCase() !== want) return; const sc = cls ? (cls.test(t.k) ? (role && t.role === role ? 3 : 2) : 0) : 1, d = Math.abs(i - n0); if (sc > bs || (sc === bs && d < bd)) { best = t; bs = sc; bd = d; } };
    if (foreign) { const key = O.text.length + ':' + O.text.slice(0, 64); if (!this._foreign) this._foreign = new Map(); let F = this._foreign.get(key);
      if (!F || F.text !== O.text) { const lines = O.text.split(/\r?\n/), saved = this.lexer.symbols, toks = []; try { this.lexer.symbols = this.lexer.scanSymbols(lines); let st = this.lexer.initialState(); for (let i = 0; i < lines.length; i++) { const e = this.lexer.lexLine(lines[i], st); st = e.end; toks.push(e.tokens); } } catch (e) {} finally { this.lexer.symbols = saved; }
        F = { text: O.text, lines, toks }; if (this._foreign.size > 12) this._foreign.clear(); this._foreign.set(key, F); }
      for (let i = 0; i < F.toks.length; i++) for (const t of F.toks[i] || []) take(t, F.lines[i], i); }
    else for (let i = 0; i < this.buf.lines.length; i++) { const L = this.lex[i]; if (!L || !L.tokens) continue; const text = this.buf.lines[i]; for (const t of L.tokens) take(t, text, i); }
    return best ? flat(best) : '';
  }
  _mmColor(st) {
    let f = st.fill; if (Array.isArray(f)) f = f[0]; if (f && typeof f === 'object') f = f.color || f[0];
    return typeof f === 'string' ? f : '#c9d1d9';
  }
  _mmRender(W, dpr) {
    const n = this.lex.length, lh = Math.max(0.25, Math.min(2, 16000 / Math.max(1, n))), lines = this.buf.lines, th = this.theme;
    const pic = this._mmPic || (this._mmPic = document.createElement('canvas'));
    pic.width = Math.max(1, Math.round(W * dpr)); pic.height = Math.max(1, Math.ceil(n * lh * dpr));
    const c = pic.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = this.plain ? '#000000' : th.background; c.fillRect(0, 0, W, n * lh + 1);
    const x0 = 4, maxc = Math.floor(W - x0 - 2);
    for (let i = 0; i < n; i++) {
      const e = this.lex[i], y = i * lh;
      if (!this.plain) { const band = this._band(e, i); if (band) { c.fillStyle = band; c.fillRect(0, y, W, lh); } }
      const L = lines[i]; if (!L) continue;
      c.globalAlpha = 0.8;
      for (const t of e.tokens) {
        c.fillStyle = this.plain ? '#d0d0d0' : this._mmColor(this.style(this.kindOf(t)));
        let a = -1;
        for (let k = t.s; k <= t.e && k <= maxc; k++) {
          const sp = k === t.e || k === maxc || L.charCodeAt(k) <= 32;
          if (!sp && a < 0) a = k; else if (sp && a >= 0) { c.fillRect(x0 + a, y + lh * 0.15, k - a, Math.max(0.5, lh * 0.7)); a = -1; }
        }
      }
      c.globalAlpha = 1;
    }
    this._mmLh = lh; this._mmDirty = false; this._mmKey = [n, W, dpr, th && th.name, this.plain].join('|'); this._mmTheme = th;
  }
  _drawMinimap() {
    const W = Spin2Editor.MM_W, H = this.viewH, dpr = window.devicePixelRatio || 1, sc = this.scroller;
    if (!H) return;
    const sb = sc.offsetWidth - sc.clientWidth, Hv = H - (sc.offsetHeight - sc.clientHeight);   // (left of the scroll bar, above the other)
    this.mm.style.right = sb + 'px';
    if (this.mm.width !== Math.round(W * dpr) || this.mm.height !== Math.round(Hv * dpr)) { this.mm.width = Math.round(W * dpr); this.mm.height = Math.round(Hv * dpr); this.mm.style.width = W + 'px'; this.mm.style.height = Hv + 'px'; }
    const key = [this.lex.length, W, dpr, this.theme && this.theme.name, this.plain].join('|');
    if (this._mmDirty || key !== this._mmKey || this._mmTheme !== this.theme) this._mmRender(W, dpr);
    const c = this.mm.getContext('2d'), n = this.lex.length, lh = this._mmLh, full = n * lh;
    // (v248-pre10) mmView { top, h }: while the debugger's glide is on, the box shows where the gliding view is and how much of the file it takes in, not where the scroller already stands
    const mv = this.mmView, total = this.tops[n] || 1, sTop = mv ? Math.max(0, Math.min(total, mv.top)) : sc.scrollTop, viewH = sc.clientHeight, boxH = mv ? mv.h : viewH;
    const off = full <= Hv ? 0 : Math.max(0, Math.min(full - Hv, sTop / Math.max(1, total - viewH) * (full - Hv)));
    const bg = this.plain ? '#000000' : this.theme.background;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = bg; c.fillRect(0, 0, this.mm.width, this.mm.height);
    const sy = Math.round(off * dpr), sh = Math.min(this._mmPic.height - sy, this.mm.height);
    if (sh > 0) c.drawImage(this._mmPic, 0, sy, this._mmPic.width, sh, 0, 0, this._mmPic.width, sh);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const dark = Spin2Editor.luma(Spin2Editor.rgb(bg)) < 0.18;
    c.fillStyle = '#e5534b';
    for (const d of (this.diagnostics || [])) { const y = d.line * lh - off; if (y > -2 && y < Hv) c.fillRect(W - 4, y, 4, Math.max(2, lh)); }
    c.fillStyle = dark ? 'rgba(255,255,255,.55)' : 'rgba(0,0,0,.5)'; c.fillRect(0, this.sel.head.line * lh - off, W, Math.max(1, lh));
    const l0 = this.lineAtY(sTop), l1 = this.lineAtY(sTop + boxH) + 1, y0 = l0 * lh - off, y1 = Math.min(full, l1 * lh) - off;
    c.fillStyle = dark ? 'rgba(255,255,255,.10)' : 'rgba(0,0,0,.10)'; c.fillRect(0, y0, W, y1 - y0);
    c.strokeStyle = dark ? 'rgba(255,255,255,.28)' : 'rgba(0,0,0,.28)'; c.lineWidth = 1; c.strokeRect(0.5, y0 + 0.5, W - 1, Math.max(1, y1 - y0 - 1));
    c.fillStyle = dark ? 'rgba(255,255,255,.12)' : 'rgba(0,0,0,.14)'; c.fillRect(0, 0, 1, Hv);         // (its edge against the text)
    this._mmGeo = { lh, off, y0, y1 };
  }

  requestDraw() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => { this._raf = 0; this.draw(); });
  }

  _font(weight, px) {
    const key = weight + '|' + px;
    let f = this._fontCache.get(key);
    if (!f) { f = `${weight} ${px}px ${this.fontFamily}`; this._fontCache.set(key, f); }
    return f;
  }

  // the kind of each diagram character of line i (DK_PUA's account): a Uint8Array as long as the line, or null (none in it).
  // Kept until the text changes.
  _diagKinds(i) {
    const buf = this.buf, L = buf.lines;
    if (!this._dk || this._dk.buf !== buf || this._dk.ver !== buf.version) this._dk = { buf, ver: buf.version, lines: new Map(), sch: new Map() };
    const K = this._dk; let a = K.lines.get(i); if (a !== undefined) return a;
    const text = L[i]; a = null;
    if (DK_DRAWN.test(text)) {
      a = new Uint8Array(text.length); let open = false;
      for (let c = 0; c < text.length; c++) {
        const code = text.charCodeAt(c);
        if (code >= 0xF000 && code <= 0xF0FF) { const n = code - 0xF000; let k = DK_PUA[n]; if ((n === 18 || n === 19) && text.charCodeAt(c + 1) === 0xF01B) k = 2;
          else if ((n === 186 && text.charCodeAt(c - 1) === 0xF0BC) || (n === 187 && text.charCodeAt(c + 1) === 0xF0BC)) k = 2;      // (v257-pre14: a pot - the upright resistor with an output arrow into its side: the arrow is the part's)
          a[c] = k; if (k === 9) open = true; }
        else if (code >= 0x2500 && code <= 0x257F) { const n1 = text.charCodeAt(c + 1);
          if ((code === 0x2524 && n1 === 0xF01B) || (code === 0x2500 && (n1 === 0xF012 || n1 === 0xF00E) && text.charCodeAt(c + 2) === 0xF01B)) a[c] = 2;      // (the old switch's tee; the wire that makes a button a switch worked by it)
          else { a[c] = 9; open = true; } }
      }
      if (open) {
        // a level line in the same unbroken run of drawing characters as a waveform character is the waveform's
        for (let c = 0; c < text.length; c++) { if (!a[c]) continue; let e = c, wave = false; while (e < text.length && a[e]) { if (a[e] === 3) wave = true; e++; }
          if (wave) for (let q = c; q < e; q++) if (a[q] === 9 && text.charCodeAt(q) === 0x2500) a[q] = 3; c = e; }
        let sch = K.sch.get(i);
        if (sch === undefined) { let lo = i, hi = i; while (lo > 0 && i - lo < 400 && DK_DRAWN.test(L[lo - 1])) lo--; while (hi + 1 < L.length && hi - i < 400 && DK_DRAWN.test(L[hi + 1])) hi++;
          sch = false; for (let r = lo; r <= hi && !sch; r++) sch = DK_MARK.test(L[r]); for (let r = lo; r <= hi; r++) K.sch.set(r, sch); }
        for (let c = 0; c < a.length; c++) if (a[c] === 9) a[c] = sch ? 1 : 4;
      }
    }
    K.lines.set(i, a); return a;
  }
  // (v244-pre5; Chip: "When a diagram-type glyph is drawn, we should be able to select from top/middle/bottom color of what it
  // normally does") A DIAGRAM CHARACTER HAS ONE COLOUR: a wire runs from line to line, and a fill that fades down each line would
  // band it. Of a faded fill it takes the top, the middle or the bottom colour (theme.diagramColor; Styles > Diagrams).
  _flat(fill) {
    if (!Array.isArray(fill)) return fill;
    let w = this.theme.diagramColor; w = w === 'top' ? 0 : w === 'bottom' ? 1 : Number.isFinite(w) ? Math.max(0, Math.min(1, w)) : 0.5;      // (a slider: 0 the top colour .. 1 the bottom)
    const key = w + '|' + fill.join(',');
    if (!this._flatCache) this._flatCache = new Map();
    let c = this._flatCache.get(key); if (c) return c;
    const st = fill.map((f, i) => { const [col, at] = String(f).split('@'); return [at !== undefined ? +at : fill.length === 1 ? 0 : i / (fill.length - 1), col]; });
    if (st.length === 1 || w <= st[0][0]) c = st[0][1];
    else if (w >= st[st.length - 1][0]) c = st[st.length - 1][1];
    else {
      const rgb = h => { let x = String(h).trim().replace('#', ''); if (x.length === 3) x = [...x].map(d => d + d).join(''); return /^[0-9a-f]{6}/i.test(x) ? [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16)) : null; };
      let i = 0; while (i < st.length - 2 && st[i + 1][0] < w) i++;
      const [p0, c0] = st[i], [p1, c1] = st[i + 1], a = rgb(c0), b = rgb(c1), f = p1 > p0 ? Math.max(0, Math.min(1, (w - p0) / (p1 - p0))) : 0;
      c = a && b ? '#' + a.map((v, k) => Math.round(v + (b[k] - v) * f).toString(16).padStart(2, '0')).join('') : c0;
    }
    if (this._flatCache.size > 400) this._flatCache.clear();
    this._flatCache.set(key, c); return c;
  }
  _fill(kind, fill, px) {
    if (!Array.isArray(fill)) return fill;
    const key = kind + '|' + px;
    let g = this._gradCache.get(key);
    if (!g) {
      g = this.ctx.createLinearGradient(0, -this.theme.gradientTop * px, 0, this.theme.gradientBottom * px);
      Spin2Editor.gstops(g, fill.map((c, i) => {   // a stop may pin its position: '#rrggbb@0.55'
        const [col, at] = String(c).split('@');
        return [at !== undefined ? +at : fill.length === 1 ? 0 : i / (fill.length - 1), col];
      }));
      this._gradCache.set(key, g);
    }
    return g;
  }

  draw() {
    this._draw0();
    if (this.mmOn) this._drawMinimap();
  }
  _draw0() {
    const ctx = this.ctx, th = this.theme;
    const dpr = window.devicePixelRatio || 1;
    const W = this.viewW, H = this.viewH;
    if (!W || !H) return;
    const sTop = this.scroller.scrollTop, sLeft = this.scroller.scrollLeft;
    const gw = this.gutterW, x0 = gw + this.padLeft - sLeft;
    const F = this.fontSize, lines = this.buf.lines;
    const selFrom = Pos.min(this.sel.anchor, this.sel.head), selTo = Pos.max(this.sel.anchor, this.sel.head);
    const hasSel = !Pos.eq(selFrom, selTo);
    const head = this.sel.head;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = this.plain ? '#000000' : th.background;
    ctx.fillRect(0, 0, W, H);
    // (v228-pre11) the scroll bars' thumb follows THIS background, not the app theme (style.css, .s2e-scroller): it was
    // black on the dark editor in the light app themes - not to be seen
    if (ctx.fillStyle !== this._thumbFor) { this._thumbFor = ctx.fillStyle; const dark = Spin2Editor.luma(Spin2Editor.rgb(ctx.fillStyle)) < 0.18;
      // (v246; JonnyMac, 10 Dec 2026: the scroll bar's thumb "is invisible under the old school color set") THE BARS HAVE A
      // TRACK OF THE PAGE'S OWN COLOUR: the thumb was light for a dark page, and the sections' pale colours ran on under it
      this.host.style.setProperty('--s2e-track', ctx.fillStyle);
      this.host.style.setProperty('--s2e-thumb', dark ? 'rgba(255,255,255,.4)' : 'rgba(0,0,0,.4)'); this.host.style.setProperty('--s2e-thumb-hot', dark ? 'rgba(255,255,255,.58)' : 'rgba(0,0,0,.58)'); }
    ctx.textBaseline = 'alphabetic';
    if ('fontKerning' in ctx) ctx.fontKerning = 'none';

    const first = this.lineAtY(sTop);
    const visible = [];
    for (let i = first; i < lines.length && this.tops[i] < sTop + H; i++) visible.push(i);

    // backgrounds: block bands, current line, find matches, selection
    for (const i of visible) {
      const e = this.lex[i], y = this.tops[i] - sTop, h = this.tops[i + 1] - this.tops[i];
      const bands = th.blockBands[e.block];
      const band = this._band(e, i);
      if (band) {
        // (a fading band: each line runs smoothly from its own shade to the next line's, so there are no steps)
        // ... within its own section only: a section's last line keeps its shade, so the next section starts sharp against it (Chip)
        const e2 = this.lex[i + 1], sameSec = e2 && e2.block === e.block && ((e.block === 'pub' || e.block === 'pri') ? e2.methodIndex === e.methodIndex : e2.blockIndex === e.blockIndex);
        const fd = bands ? bands[2] | 0 : 0, nx = fd > 0 && sameSec ? this._band(e2, i + 1) : fd < 0 ? (sameSec ? this._band(e2, i + 1) : bands[0]) : band;
        if (nx !== band && h > 1) { const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, band); g.addColorStop(0.25, this._fadeHex(band, nx, 0.25)); g.addColorStop(0.5, this._fadeHex(band, nx, 0.5)); g.addColorStop(0.75, this._fadeHex(band, nx, 0.75)); g.addColorStop(1, nx); ctx.fillStyle = g; } else ctx.fillStyle = band;
        ctx.fillRect(gw, y, W - gw, h); }
      if (i === head.line && !hasSel) { ctx.fillStyle = th.currentLine; ctx.fillRect(gw, y, W - gw, h); }
      const { xs } = this.layout(i);
      if (this.findQuery) {
        const q = this.findQuery;
        ctx.fillStyle = th.findMatch;
        for (const p of this._matchesIn(lines[i], q))
          ctx.fillRect(x0 + xs[p], y + 1, xs[p + q.length] - xs[p], h - 2);
      }
      if (hasSel && i >= selFrom.line && i <= selTo.line) {
        const a = i === selFrom.line ? xs[selFrom.ch] : 0;
        const b = i === selTo.line ? xs[selTo.ch] : xs[xs.length - 1] + this.adv * F * 0.6;
        ctx.fillStyle = th.selection;
        ctx.fillRect(x0 + a, y, Math.max(0, b - a), h);
      }
    }

    if (this.showPipes && !this.plain) this._drawPipes(ctx, visible, x0, sTop, gw, W, H);
    this._drawPointerGlows(ctx, visible, x0, sTop, gw, W, H, dpr);
    this._drawBadges(ctx, visible, x0, sTop, gw, W, H);
    this._drawTitles(ctx, visible, x0, sTop, gw, W, H);

    // (v256-pre12; Chip, 19 Dec 2026: "Having the breadboard interactive with drawn schematics would be great" - "Do the live
    // schematic stuff") THE LIVE SCHEMATIC: while the virtual chip runs, the schematic the block names is shown AS THE RUN HAS IT -
    // each wire in its level's colour, its volts in small figures over it, an LED lit, a button or switch as it stands, and a
    // click on one works it. IT IS AN OVERLAY: nothing of the text changes. this.liveSchematic() (src/liveschem.js) gives
    // { lines: Map(line -> { col: Map(ch -> colour), sub: Map(ch -> the character to draw), glow: [{ c, n, color, a }],
    //   labels: [{ c, text, color, side }], lit: Map(ch -> { color: 'r, g, b', a, throb }) }), hit(line, ch, 'over' | 'down' | 'up') } - or nothing.
    // lit (v257-pre4; Chip, of a frame of light drawn round a sub-circuit's box: "Can we achieve selection and awareness by modulating
    // the actual subcircuit box, rather that resorting to special overlays?"): THE CHARACTER ITSELF GLOWS - its own strokes, in that
    // colour, steadily or throbbing - so a box is shown chosen, or choosable, by its own lines.
    const LV = this.liveSchematic && !this.plain ? this.liveSchematic() : null;
    let lvThrob = false;      // (v257-pre2: a glow that throbs - a part of the live schematic that a click works - keeps the editor drawing)
    const beat = this._reduceMotion ? 0.75 : 0.5 + 0.5 * Math.sin(performance.now() / 240);
    if (LV) { ctx.save(); ctx.beginPath(); ctx.rect(gw, 0, W - gw, H); ctx.clip();
      for (const i of visible) { const lv = LV.lines.get(i); if (!lv || !lv.glow.length) continue; const { xs } = this.layout(i), cy = (this.tops[i] + this._vg + this._codeH(i) / 2) - sTop;
        for (const g0 of lv.glow) { const g = g0.throb ? { ...g0, a: g0.a * (0.3 + 0.7 * beat) } : g0; if (g0.throb && !this._reduceMotion) lvThrob = true; const xa = x0 + xs[g.c], xb = x0 + (xs[g.c + g.n] ?? xs[xs.length - 1]), cx = (xa + xb) / 2, R = Math.max(xb - xa, F) * (0.9 + 0.9 * g.a), gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
          gr.addColorStop(0, `rgba(${g.color}, ${(0.55 * g.a).toFixed(3)})`); gr.addColorStop(0.45, `rgba(${g.color}, ${(0.22 * g.a).toFixed(3)})`); gr.addColorStop(1, `rgba(${g.color}, 0)`);
          ctx.fillStyle = gr; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R); } }
      ctx.restore(); }
    // text
    const now = performance.now();
    this._shimmering = lvThrob;
    ctx.save();
    ctx.beginPath(); ctx.rect(gw, 0, W - gw, H); ctx.clip();
    for (const i of visible) {
      const e = this.lex[i], text = lines[i];
      const { xs } = this.layout(i);
      const baseline = this._baseline(i) - sTop;
      const lv = LV ? LV.lines.get(i) : null;
      for (const t of e.tokens) {
        const hid = this.hiddenRanges && this.hiddenRanges.size ? this.hiddenRanges.get(i) : null;      // (v221-pre4) the stretches of this line the Figures have taken: those CHARACTERS are not drawn (it was whole tokens) - a word the Figures have carried off or eaten is simply not drawn - whatever is behind it (bands, the cursor's line, a selection) shows as it is. The text itself is untouched.
        const kind = this.kindOf(t), st = this.style(kind), base = th.styles.text;
        const s = this.scaleOf(t.k), px = Math.round(F * s * 100) / 100;
        const k = -Math.tan(((st.slant || 0) * Math.PI) / 180);
        const pivot = -0.33 * px;
        ctx.font = this._font(st.weight || base.weight || 400, px);
        const ink = st.badge ? this._badgeLook(i, st, kind).ink : null;   // dark ink when the word sits on a bright key
        const fillCols = ink || st.fill;
        const mainFill = ink ? this._fill(kind + '#ink', ink.length > 1 ? ink : ink[0], px) : this._fill(kind, st.fill || base.fill, px);
        ctx.fillStyle = mainFill;
        const emb = st.emboss, ed = emb ? Math.max(0.6, emb.depth * px) : 0;
        if (st.fringe) { ctx.shadowColor = st.fringe.color; ctx.shadowBlur = st.fringe.blur * px * dpr; }
        else if (ctx.shadowBlur) ctx.shadowBlur = 0;
        const glowPasses = (st.fringe && st.fringe.passes) || 1; let litPasses = 1, litFrac = 0;      // (litPasses: a lit character of the live schematic drawn again, so its glow is harder)
        // letters are drawn from the token's own origin (xt), each at its offset along the word:
        // the slant shears only sideways, so this matches drawing each letter at its own place,
        // and a fade laid out across the whole word needs to be built only once per word
        const xt = x0 + xs[t.s];
        if ((st.sweep || st.shimmer) && Array.isArray(fillCols)) ctx.fillStyle = this._wordFade(st, fillCols, xs, t, px, xt, baseline, now);
        // (v244-pre4; Chip, 10 Dec 2026: "We'd have to inhibit tilting any of these drawing characters, so that images would look
        // correct") THE PARALLAX FONT'S DIAGRAM CHARACTERS ARE NEVER SLANTED: a schematic or a timing diagram in a comment (comments
        // lean 12 degrees) is drawn upright, cell to cell, in the comment's own color and weight. Which characters: DIAGRAM_CH.
        const atSlant = (dx, dy) => ctx.setTransform(dpr, 0, k * dpr, dpr, (xt - k * pivot + dx) * dpr, (baseline + dy) * dpr);
        const atUp = (dx, dy) => ctx.setTransform(dpr, 0, 0, dpr, (xt + dx) * dpr, (baseline + dy) * dpr);
        let at = atSlant, diaOn = 0, dkGlow = false; const wordFill = ctx.fillStyle;
        const dkOwn = th.diagramKinds && (t.k === 'comment' || t.k === 'docComment') ? th.diagramKinds : null, dkLine = dkOwn ? this._diagKinds(i) : null;
        // (v247+) THE LETTERS GO TO THE CANVAS IN RUNS, NOT ONE BY ONE: a stretch of plain characters of one token is one
        // fillText from the stretch's own place, under one transform. The font has no ligatures and no kerning and every
        // cell is one advance wide, so the letters land where they did (a run is 32 characters at most: the font's size
        // is rounded to a hundredth of a pixel, and the difference is not let add up). A draw was about 2,400 transforms
        // and 2,400 texts for a screen of code; it is about a fifth of that. A run ends at a tab, at a character outside
        // plain ASCII (its width may be another font's), at a diagram character's edge and at what the Figures have taken.
        let run = '', runAt = 0, runOx = 0;
        const flush = () => {
          if (!run) return;
          if (emb) {                                   // embossed: dark edge below-right, light edge above-left
            const keep = ctx.fillStyle;
            ctx.fillStyle = emb.dark; runAt(ed, ed); ctx.fillText(run, runOx, 0);
            ctx.fillStyle = emb.light; runAt(-ed, -ed); ctx.fillText(run, runOx, 0);
            ctx.fillStyle = keep;
          }
          runAt(0, 0);
          ctx.fillText(run, runOx, 0);
          for (let gp = 1; gp < Math.max(glowPasses, litPasses); gp++) ctx.fillText(run, runOx, 0);
          if (litFrac > 0.01) { const ga = ctx.globalAlpha; ctx.globalAlpha = ga * litFrac; ctx.fillText(run, runOx, 0); ctx.globalAlpha = ga; }      // (a throb's second drawing, as much of it as the beat has: no step)   // stacked halos glow harder
          run = '';
        };
        for (let c = t.s; c < t.e; c++) {
          const lc = lv ? lv.col.get(c) : undefined, ch = (lv && lv.sub.get(c)) || text[c];      // (the live schematic: this cell's colour, and the character it shows - a button as it stands)
          const lg = lv && lv.lit ? lv.lit.get(c) : undefined;
          const dia = DIAGRAM_CH.test(ch), dk0 = lc || (dia ? 1 + (dkOwn && dkLine ? dkLine[c] : 0) : 0), dk = lg ? dk0 + '~' + lg.color + lg.a + (lg.throb ? 't' : '') : dk0;      // (0: not a drawing character; 1: one with no colour of its own; 2..5: a wire, a component, a waveform, a box; a colour: the live schematic's; ~: lit)
          if (dk !== diaOn) { flush(); diaOn = dk; litPasses = 1; litFrac = 0; const own = !lc && dk0 > 1 ? dkOwn[dk0 - 1] : null;
            ctx.fillStyle = lc ? lc : own ? own.color : dia ? this._flat(ink || st.fill || base.fill) : wordFill;
            if (lg) { const k = lg.throb ? beat : 1;      // (v257-pre5; Chip: "The pulsing glow on the unselected box needs to be more pronounced." - a throbbing character's own colour swells toward white with its glow, and the glow is twice as wide)
              ctx.shadowColor = `rgb(${lg.color})`; ctx.shadowBlur = lg.a * (lg.throb ? 0.25 + 0.75 * k : 1) * px * (lg.throb ? 1.15 : 0.85) * dpr; dkGlow = true; litFrac = lg.throb ? k : 0;      // (v257-pre8; Chip: "the transitions seem coarse. Can you just smooth it out a bit so it pulses more gently?" - the glow's second drawing fades in and out with the beat, where whole drawings were added in steps; and the editor draws 40 times a second for a throb)
              if (lg.throb) { if (lg.ink) ctx.fillStyle = `rgb(${lg.ink.split(',').map(v => Math.round(+v + (255 - +v) * 0.38 * k)).join(',')})`; if (!this._reduceMotion) { this._shimmering = true; lvThrob = true; } } }
            else if (own && own.glow) { ctx.shadowColor = own.color; ctx.shadowBlur = own.glow * px * dpr; dkGlow = true; }
            else if (dkGlow) { dkGlow = false; if (st.fringe) { ctx.shadowColor = st.fringe.color; ctx.shadowBlur = st.fringe.blur * px * dpr; } else ctx.shadowBlur = 0; } }
          at = k && dia ? atUp : atSlant;
          if (ch === '\t') { flush(); continue; }
          if (ch === ' ') { if (run) { if (run.length < 32) run += ch; else flush(); } continue; }      // (a space inside a run keeps the run going; none is drawn for it)
          if (hid && hid.some(r => c >= r[0] && c < r[1])) { flush(); continue; }
          const x = x0 + xs[c];
          if (x > W) break;
          if (x + px < gw) { flush(); continue; }
          const code = ch.charCodeAt(0), plain = code > 0x20 && code < 0x7F;
          if (run && (!plain || run.length >= 32 || runAt !== at)) flush();
          if (!run) { runAt = at; runOx = xs[c] - xs[t.s]; }
          run += ch;
          if (!plain) flush();
        }
        flush();
        if (dkGlow) ctx.shadowBlur = 0;
      }
    }
    ctx.restore();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!this.plain) this._drawGlass(ctx, visible, x0, sTop, gw, W, H, now);      /* (v217) the glass effects lie OVER the words */
    if (this.valuesMode) this._drawValues(ctx, visible, x0, sTop, gw, W, H, now);                    /* (v227) the Values mode: each name's value in a white box in the gap over it */
    if (this._shimmering && !this._shimmerTimer)      // keep iridescent words drifting while any are on screen
      this._shimmerTimer = setTimeout(() => { this._shimmerTimer = 0; this.requestDraw(); }, 1000 / (lvThrob ? Math.max(40, th.iridescence.fps || 24) : th.iridescence.fps || 24));

    // profile: each line's share of the clocks, as a heat bar at the gutter's edge and a note after the text
    if (this.profile && !this.plain) {
      ctx.save(); ctx.beginPath(); ctx.rect(gw, 0, W - gw, H); ctx.clip();
      ctx.font = this._font(400, Math.round(F * 0.72)); ctx.textBaseline = 'alphabetic';
      for (const i of visible) {
        const p = this.profile.get(i); if (!p) continue;
        const y = this.tops[i] + this._vg - sTop, h = this._codeH(i), f = Math.min(1, p.pct / 100);
        const hue = 200 - 200 * Math.min(1, Math.sqrt(f * 4));          // blue (cool) → red (hot)
        ctx.fillStyle = `hsla(${hue}, 85%, 55%, ${0.18 + 0.6 * Math.min(1, f * 4)})`;
        ctx.fillRect(gw + 1, y + 2, Math.max(2, 5 * Math.min(1, f * 6)), h - 4);
        const { xs } = this.layout(i), len = this.buf.lines[i].trimEnd().length;
        const x = x0 + (xs[len] ?? xs[xs.length - 1]) + this.adv * F * 2;
        ctx.fillStyle = `hsla(${hue}, 70%, 70%, 0.85)`;
        ctx.fillText(p.label, x, this._baseline(i) - sTop);
        // (v247) the block's total behind the line's own numbers, brighter and in the block's own heat
        if (p.blockLabel) { const fb = Math.min(1, p.block.pct / 100), hb = 200 - 200 * Math.min(1, Math.sqrt(fb * 4)), x2 = x + (p.label ? ctx.measureText(p.label).width + this.adv * F * 2 : 0);
          ctx.font = this._font(700, Math.round(F * 0.72)); ctx.fillStyle = `hsla(${hb}, 80%, 76%, 0.95)`; ctx.fillText(p.blockLabel, x2, this._baseline(i) - sTop); ctx.font = this._font(400, Math.round(F * 0.72)); }
      }
      ctx.restore();
    }
    // (v256-pre8) AN ADD-ON'S NOTES BESIDE LINES (Bench.editor.note; src/addonuse.js): a bar at the gutter's edge and the note's
    // words after the line's text. They are the add-on's, not the text's: nothing of the file changes. this.addonNotes() gives
    // the notes of the file in front - Map(line -> { text, kind: 'note' | 'ok' | 'bad' }) - or nothing.
    { const N = this.addonNotes && !this.plain ? this.addonNotes() : null;
      if (N && N.size) {
        ctx.save(); ctx.beginPath(); ctx.rect(gw, 0, W - gw, H); ctx.clip();
        ctx.font = this._font(400, Math.round(F * 0.78)); ctx.textBaseline = 'alphabetic';
        for (const i of visible) {
          const n = N.get(i); if (!n) continue;
          const y = this.tops[i] + this._vg - sTop, h = this._codeH(i), c = n.kind === 'ok' ? '120, 220, 150' : n.kind === 'bad' ? '255, 120, 110' : '120, 200, 255';
          ctx.fillStyle = `rgba(${c}, 0.9)`; ctx.fillRect(gw + 1, y + 2, 3, h - 4);
          const { xs } = this.layout(i), len = this.buf.lines[i].trimEnd().length, x = x0 + (xs[len] ?? xs[xs.length - 1]) + this.adv * F * 2;
          ctx.fillStyle = `rgba(${c}, 0.92)`; ctx.fillText('\u25C2 ' + n.text, x, this._baseline(i) - sTop);
        }
        ctx.restore();
      } }

    // the live schematic's figures: small, upright, over a wire's line (side 'over') or beside an upright wire (side 'right')
    if (LV) { ctx.save(); ctx.beginPath(); ctx.rect(gw, 0, W - gw, H); ctx.clip(); ctx.textBaseline = 'alphabetic';
      for (const i of visible) { const lv = LV.lines.get(i); if (!lv || !lv.labels.length) continue; const { xs } = this.layout(i), top = this.tops[i] + this._vg - sTop, h = this._codeH(i), px = Math.max(8, Math.min(F * 0.62, h * 0.4));
        ctx.font = this._font(600, Math.round(px * 10) / 10);
        for (const q of lv.labels) { const x = x0 + (xs[q.c] ?? xs[xs.length - 1] + (q.c - (xs.length - 1)) * this.adv * F), w = ctx.measureText(q.text).width, y = q.side === 'over' ? top + h / 2 - Math.max(2, h * 0.09) : q.side === 'under' ? top + h / 2 + px * 0.92 + Math.max(1, h * 0.05) : top + h / 2 + px * 0.36;
          ctx.fillStyle = th.background || '#101418'; ctx.globalAlpha = 0.72; ctx.fillRect(x - 1, y - px * 0.82, w + 2, px * 0.98); ctx.globalAlpha = 1;
          ctx.fillStyle = q.color; ctx.fillText(q.text, x, y); } }
      // (v257-pre14) what is under the mouse: its figures in a small plate over the drawing, just above the cell (nothing moves)
      const ta = this._liveAt, tp = ta && LV.tip && visible.includes(ta.line) ? LV.tip(ta.line, ta.ch) : null;
      if (tp) { const i = ta.line, { xs } = this.layout(i), top = this.tops[i] + this._vg - sTop, h = this._codeH(i), px = Math.max(9, Math.min(F * 0.72, h * 0.46));
        ctx.font = this._font(600, Math.round(px * 10) / 10); const w = ctx.measureText(tp.text).width, bw = w + px * 0.9, bh = px * 1.5;
        let bx = x0 + (xs[ta.ch] ?? 0) + this.adv * F * 0.9, by = top - bh * 0.55; bx = Math.max(gw + 2, Math.min(W - bw - 3, bx)); if (by < 2) by = top + h + 2;
        ctx.fillStyle = th.background || '#101418'; ctx.globalAlpha = 0.94; ctx.fillRect(bx, by, bw, bh); ctx.globalAlpha = 1;
        ctx.strokeStyle = tp.color; ctx.lineWidth = 1; ctx.strokeRect(Math.round(bx) + 0.5, Math.round(by) + 0.5, Math.round(bw) - 1, Math.round(bh) - 1);
        ctx.fillStyle = tp.color; ctx.fillText(tp.text, bx + px * 0.45, by + bh * 0.7); }
      ctx.restore(); }
    // cursor
    if (this.focused && this.cursorOn && visible.includes(head.line)) {
      const { xs } = this.layout(head.line);
      const y = this.tops[head.line] + this._vg - sTop, h = this._codeH(head.line);
      const x = x0 + xs[Math.min(head.ch, xs.length - 1)];
      if (x >= gw && this.overwrite) { const w = head.ch + 1 < xs.length ? xs[head.ch + 1] - xs[head.ch] : this.adv * this.fontSize; ctx.save(); ctx.globalAlpha = 0.45; ctx.fillStyle = th.cursor; ctx.fillRect(Math.round(x), y + 1, Math.max(3, Math.round(w)), h - 2); ctx.restore(); }      // (overstrike: a block over the cell)
      else if (x >= gw) { ctx.fillStyle = th.cursor; ctx.fillRect(Math.round(x) - 1, y + 1, 2, h - 2); }
    }

    // compiler errors: a red wavy underline under the line's text
    if (this.diagnostics.length) {
      ctx.save();
      ctx.beginPath(); ctx.rect(gw, 0, W - gw, H); ctx.clip();
      for (const d of this.diagnostics) {
        if (d.line < first || d.line >= lines.length || this.tops[d.line] > sTop + H) continue;
        const t = lines[d.line], { xs } = this.layout(d.line);
        const a = t.length - t.trimStart().length, b = Math.max(a + 1, t.trimEnd().length);
        const xa = x0 + xs[a], xb = x0 + (xs[b] ?? xs[xs.length - 1] + this.adv * F);
        const y = this.tops[d.line + 1] - sTop - 2.5, amp = Math.max(1.2, F * 0.09), step = Math.max(3, F * 0.25);
        ctx.strokeStyle = d.severity === 'warning' ? th.diagWarning : th.diagError;
        ctx.lineWidth = Math.max(1, F * 0.07);
        ctx.beginPath(); ctx.moveTo(xa, y);
        for (let x = xa, k = 0; x < xb; x += step, k++) ctx.lineTo(Math.min(x + step, xb), y + (k % 2 ? amp : -amp));
        ctx.stroke();
      }
      ctx.restore();
    }

    // (v263) A WATCHED NAME IS UNDERLINED wherever it stands in this file (this.writeNamesOf(): lower case name -> 'stop' | 'log', the page's - src/vp2.js, src/writes.js): solid in the
    // breakpoint's red when its write stops the chip, dotted in the watch mark's blue when it is only logged
    const wn = this.writeNamesOf ? this.writeNamesOf() : null;
    if (wn && wn.size) {
      ctx.save(); ctx.beginPath(); ctx.rect(gw, 0, W - gw, H); ctx.clip(); ctx.lineWidth = Math.max(1.5, F * 0.12);
      for (const ln of visible) { const toks = this.lex[ln] && this.lex[ln].tokens; if (!toks) continue; const t = lines[ln]; let xs = null;
        for (const k of toks) { if (k.e - k.s < 1 || k.e - k.s > 64) continue; const kind = wn.get(t.slice(k.s, k.e).toLowerCase()); if (!kind || /comment|string/i.test(String(k.k || ''))) continue;
          if (!xs) xs = this.layout(ln).xs; const y = Math.round(this.tops[ln] + this._vg + this._codeH(ln) - sTop) + 1.5;
          ctx.strokeStyle = kind === 'stop' ? '#f85149' : '#58a6ff'; ctx.setLineDash(kind === 'stop' ? [] : [2, 3]); ctx.beginPath(); ctx.moveTo(x0 + xs[k.s], y); ctx.lineTo(x0 + xs[k.e], y); ctx.stroke(); } }
      ctx.restore();
    }

    // the debugger's current line: a faint band with an outline
    if (this.debugLine !== null && this.debugLine < lines.length && visible.includes(this.debugLine)) {
      const y = this.tops[this.debugLine] - sTop, h = this.tops[this.debugLine + 1] - this.tops[this.debugLine];
      const cl = this.debugCaller;      // (v259-pre8: a caller's line, looked at from the call path - blue; the stop's own is yellow)
      ctx.fillStyle = cl ? 'rgba(74, 163, 255, 0.15)' : 'rgba(255, 214, 92, 0.13)'; ctx.fillRect(gw, y, W - gw, h);
      ctx.fillStyle = cl ? 'rgba(74, 163, 255, 0.6)' : 'rgba(255, 214, 92, 0.55)'; ctx.fillRect(gw, y, W - gw, 1); ctx.fillRect(gw, y + h - 1, W - gw, 1);
    }

    { const SV = this.solveView && !this.plain ? this.solveView() : null; if (SV && visible.includes(SV.line)) this._drawSolve(ctx, SV, x0, sTop, gw, W, H); }

    // gutter
    // (v228-pre1) gutterInk: { bg, text, active } set by View | App theme for its light themes - the line numbers' column
    // is part of the app's frame then, not of the editor's look (Chip, 30 Nov 09:11); null = the editor theme's own
    const gi = this.gutterInk, gText = gi ? gi.text : th.gutterText, gActive = gi ? gi.active : th.gutterActive;
    ctx.fillStyle = gi ? gi.bg : th.gutterBg;
    ctx.fillRect(0, 0, gw, H);
    ctx.textAlign = 'right';
    for (const i of visible) {
      const e = this.lex[i];
      const px = Math.round(F * 0.78 * Math.max(0.85, e.scale));
      ctx.font = this._font(i === head.line ? 600 : 300, px);
      ctx.fillStyle = i === head.line ? gActive : gText;
      ctx.fillText(String(i + 1), gw - 12, this._baseline(i) - sTop);
      if (this.aiMarks.size && this.aiMarks.has(i)) {   // (v238) an AI's change, not yet kept: amber at the gutter's right edge, a tint over the line
        const y = this.tops[i] - sTop, h = this.tops[i + 1] - this.tops[i];
        ctx.fillStyle = '#ffb400'; ctx.fillRect(gw - 5, y, 4, h);
        ctx.fillStyle = 'rgba(255,180,0,0.16)'; ctx.fillRect(gw, y, W - gw, h);
      }
      const diag = this.diagnostics.length && this.diagnostics.find(d => d.line === i);
      if (diag) {                                    // red marker at the gutter's left edge
        ctx.fillStyle = diag.severity === 'warning' ? th.diagWarning : th.diagError;
        ctx.fillRect(2, this.tops[i] - sTop + 2, 4, this.tops[i + 1] - this.tops[i] - 4);
      }
      const top = this.tops[i] + this._vg - sTop, lh = this._codeH(i), r = Math.min(lh * 0.28, F * 0.36);
      if (this.breakpoints.has(i)) {                 // breakpoint: a red dot
        const km = this.bpCogs.get(i), rule = this.bpRules.get(i);      // (v228-pre4) with a rule - a condition, a count: a white "?" in the dot / after the pill's numbers
        if (!km) { ctx.fillStyle = '#e5484d'; ctx.beginPath(); ctx.arc(4 + r + 2, top + lh / 2, r, 0, 7); ctx.fill();
          if (rule) { const fpx = Math.max(8, Math.round(r * 1.75)); ctx.font = this._font(700, fpx); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffffff'; ctx.fillText('?', 4 + r + 2, top + lh / 2 + 0.5); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'right'; } }
        else {                                       // (v228-pre2) for some cogs only: a pill with their numbers - one cog's in its colour
          const cs = []; for (let c = 0; c < 8; c++) if (km >> c & 1) cs.push(c);
          const txt = (cs.length <= 3 ? cs.join('') : cs[0] + '\u2026' + cs[cs.length - 1]) + (rule ? '?' : ''), fpx = Math.max(8, Math.round(r * 1.7)), rr = Math.max(r, fpx * 0.62);
          ctx.font = this._font(700, fpx); ctx.textAlign = 'left';
          const tw = ctx.measureText(txt).width, w = Math.max(2 * rr, tw + rr), cy = top + lh / 2;
          ctx.fillStyle = cs.length === 1 ? Spin2Editor.COG_INK[cs[0]] : '#e5484d'; ctx.beginPath(); ctx.roundRect(4, cy - rr, w, 2 * rr, rr); ctx.fill();
          ctx.strokeStyle = '#e5484d'; ctx.lineWidth = Math.max(1.5, rr * 0.22); ctx.stroke(); ctx.lineWidth = 1;
          ctx.fillStyle = '#ffffff'; ctx.textBaseline = 'middle'; ctx.fillText(txt, 4 + (w - tw) / 2, cy + 0.5); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'right';
        }
      }
      if (this.watches.has(i)) {                     // watch mark: a blue ring
        ctx.strokeStyle = '#4aa3ff'; ctx.lineWidth = Math.max(1.5, r * 0.42); ctx.beginPath(); ctx.arc(4 + r + 2, top + lh / 2, r - ctx.lineWidth / 2, 0, 7); ctx.stroke(); ctx.lineWidth = 1;
      }
      if (this.debugLine === i) {                    // stopped here: a yellow arrow
        const x = 4, cy = top + lh / 2, a = r * 1.15;
        ctx.fillStyle = this.debugCaller ? '#4aa3ff' : gi ? '#c98a00' : '#ffd65c'; ctx.beginPath(); ctx.moveTo(x, cy - a); ctx.lineTo(x + a * 1.6, cy); ctx.lineTo(x, cy + a); ctx.closePath(); ctx.fill();
      }
      const bands = !this.plain && th.blockBands[e.block];
      if (bands) {                                   // thin gray line at the gutter edge, the colour of the line numbers
        ctx.fillStyle = gText;
        ctx.fillRect(gw - 2, this.tops[i] - sTop, 1, this.tops[i + 1] - this.tops[i]);
      }
    }
    ctx.textAlign = 'left';

    // keep the hidden textarea near the cursor (IME popups appear in the right place)
    const cy = this.tops[head.line] - sTop;
    this.ta.style.top = Math.max(0, Math.min(H - 20, cy)) + 'px';
    this.ta.style.left = Math.max(gw, Math.min(W - 20, x0 + (this.layout(head.line).xs[head.ch] || 0))) + 'px';
  }

  // ── badges: a round-edged box behind words whose style asks for one ──
  // "title" treatment for declared names: a soft wash behind the name and a bar beneath it that fades out to the right
  _drawTitles(ctx, visible, x0, sTop, gw, W, H) {
    const cell = this.adv * this.fontSize;
    ctx.save();
    ctx.beginPath(); ctx.rect(gw, 0, W - gw, H); ctx.clip();
    for (const i of visible) {
      for (const t of this.lex[i].tokens) {
        if (this._taken(i, t)) continue;
        const sty = this.style(this.kindOf(t)), tt = sty.title, chip = sty.chip;
        if (!tt && !chip) continue;
        const { xs } = this.layout(i);
        const top = this.tops[i] + this._vg - sTop, h = this._codeH(i);
        if (chip && !sty.badge) {                        // background patch (with a badge, the badge face takes its colour)
          this._drawPatch(ctx, chip, this._badgeRect(xs[t.s], xs[t.e], x0, top, h, this.theme.patchShape || this.theme.blockBadge, this._wordOn(i, sTop, null)));
        }
        if (!tt) continue;
        const xa = x0 + xs[t.s] - tt.pad * cell, xb = x0 + xs[t.e] + tt.pad * cell;
        if (tt.wash) {                                   // wash: brightest under the name, fading away to the right
          const g = ctx.createLinearGradient(xa, 0, xb + tt.trail * cell, 0);
          g.addColorStop(0, tt.wash); g.addColorStop((xb - xa) / (xb - xa + tt.trail * cell), tt.wash); g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.roundRect(xa, top + h * 0.1, xb - xa + tt.trail * cell, h * 0.8, h * 0.16); ctx.fill();
        }
        if (tt.bar) {                                    // bar: glowing line under the name, trailing off to the right
          // (16 Dec 2026, the review he asked for with the key badges: "review all the other effects for this sort of thing") the
          // bar's distance under the baseline was a share of the LINE's height, so on a tight line it rose into the tails of
          // g, p and the brackets. It goes by the WORD now: what it was on a roomy line (1.5 x the text), at every spacing.
          const hw = this.fontSize * this.lex[i].scale * 1.5;
          const bh = Math.max(1.5, tt.barHeight * hw), y = this._baseline(i) - sTop + tt.barOffset * hw;
          const g = ctx.createLinearGradient(xa, 0, xb + tt.trail * cell, 0);
          g.addColorStop(0, tt.bar); g.addColorStop((xb - xa) / (xb - xa + tt.trail * cell), tt.bar); g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.save();
          ctx.shadowColor = tt.bar; ctx.shadowBlur = h * 0.25;
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.roundRect(xa, y, xb - xa + tt.trail * cell, bh, bh / 2); ctx.fill();
          ctx.restore();
        }
      }
    }
    ctx.restore();
  }

  // a patch: a soft pill of colour behind the word, a little brighter at the top, with a faint edge of the same
  // colour so it reads as a shape rather than a smudge
  _drawPatch(ctx, chip, r) {
    const E = Spin2Editor, cols = (Array.isArray(chip.fill) ? chip.fill : [chip.fill]).map(c => E.rgb(c));
    const c0 = cols[0], c1 = cols[cols.length - 1];
    const rgba = (c, k) => `rgba(${c.slice(0, 3).map(Math.round).join(',')},${Math.min(1, c[3] * k).toFixed(3)})`;
    const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
    g.addColorStop(0, rgba(c0, 1.25)); g.addColorStop(1, rgba(c1, 0.8));
    ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, r.r); ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = rgba(c0, 1.6);
    ctx.beginPath(); ctx.roundRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1, Math.max(0, r.r - 0.5)); ctx.stroke();
  }

  // a fade laid out over a whole word (across or diagonal), or drifting (shimmer), in the word's own coordinates
  _wordFade(st, fillCols, xs, t, px, xt, baseline, now) {
    const th = this.theme, ctx = this.ctx;
    const top = -th.gradientTop * px, tall = (th.gradientTop + th.gradientBottom) * px;
    let ax = 0, ay, vx, vy;
    if (st.sweep === 'diag') { const d = (xs[t.e] - xs[t.s] + tall) / 2; ay = top; vx = d; vy = d; }   // corner to corner
    else if (st.sweep) { ay = 0; vx = xs[t.e] - xs[t.s]; vy = 0; }                                     // left to right
    else { ay = top; vx = 0; vy = tall; }                                                               // top to bottom
    const cols = fillCols.map(f => String(f).split('@')[0]), n = cols.length;
    const ir = th.iridescence;
    let g;
    if (st.shimmer && ir && !this._reduceMotion) {     // shimmer: the colour cycle drifts along the fade
      this._shimmering = true;
      let ph = (now / ((st.shimmerPeriod || ir.period) * 1000) - (xt + baseline) / (ir.wave * px)) % 1;
      if (ph < 0) ph += 1;
      ph = 1 - ph;                                     // so the colours drift forward, toward the end of the fade
      g = ctx.createLinearGradient(ax - ph * vx, ay - ph * vy, ax + (2 - ph) * vx, ay + (2 - ph) * vy);   // two cycles; the word sees one
      Spin2Editor.gstops(g, Array.from({ length: 2 * n + 1 }, (_, j) => [j / (2 * n), cols[j % n]]));
    } else {
      g = ctx.createLinearGradient(ax, ay, ax + vx, ay + vy);
      Spin2Editor.gstops(g, cols.map((col, j) => [n === 1 ? 0 : j / (n - 1), col]));
    }
    return g;
  }

  // the colour a key badge is cut from: its background patch, else (tint 'surface') the section background,
  // or (tint 'word') the word's own colours
  _badgeSurface(i, st) {
    const bgc = Spin2Editor.rgb(this._band(this.lex[i], i) || this.theme.background);
    const chip = st.chip && (Array.isArray(st.chip.fill) ? st.chip.fill[0] : st.chip.fill);
    if (chip) return Spin2Editor.over(Spin2Editor.rgb(chip), bgc);
    if (this.theme.badgeShading.tint === 'word') {
      const f = Array.isArray(st.fill) ? st.fill : [st.fill || '#ffffff'];
      return Spin2Editor.rgb(String(f[Math.floor((f.length - 1) / 2)]).split('@')[0]);
    }
    return bgc;
  }
  // a key's colours, worked out once per surface and cached (the cache is cleared whenever the theme changes):
  // the word's hue, toned down, at a lightness the word reads on (theme.badgeShading keeps the gloss, shadow and outline strengths)
  _badgeLook(i, st, kind) {
    const d = this.theme.badgeShading, sunken = !!st.badge.sunken;
    const band = this._band(this.lex[i], i) || this.theme.background;
    const chip = st.chip && (Array.isArray(st.chip.fill) ? st.chip.fill[0] : st.chip.fill);
    const key = `badge|${band}|${chip || ''}|${sunken}|${kind}|${d.tint}`;
    let look = this._gradCache.get(key);
    if (look) return look;
    // (v217) Chip: "just pick some contrasting-but-similar color for the background, and then leave the foreground
    // colors alone". The face is the WORD's own hue, less saturated, and as far from the word in lightness as it must
    // be for the word to read on it (dark under a light word, light under a dark one); the word is drawn in its own
    // colours, always. (Before: the face was cut from the section's background or the word at a set lightness, and a
    // word that did not stand out on it was re-inked dark or light.)
    const E = Spin2Editor, fill = (Array.isArray(st.fill) ? st.fill : [st.fill || '#ffffff']).map(c => E.rgb(String(c).split('@')[0]));
    // (what the face is built from is the person's choice, Styles > Key badges: the word's colour - its hue at about half
    // its saturation - or the section's background, its own hue and saturation; the lightness is found the same way)
    const fromWord = d.tint !== 'surface', mid = fill[Math.floor((fill.length - 1) / 2)], hw = E.toHsl(fromWord ? mid : this._badgeSurface(i, st)), sat = fromWord ? Math.min(0.5, hw[1] * 0.55 * (d.sat ?? 1)) : Math.min(0.6, hw[1]);
    const cr = (a, b) => { const x = E.luma(a), y = E.luma(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const tone = L => E.fromHsl(hw[0], sat, Math.max(0, Math.min(1, L)));
    // (the word's colours taken together - a fade's darker end need not carry the whole word - and the face never so
    // dark, or so light, that it is lost against the page: 0.22 .. 0.36 under a light word, 0.64 .. 0.78 under a dark one)
    const reads = L => fill.reduce((a, c) => a + cr(c, tone(L)), 0) / fill.length, need = 3.2;
    const lightWord = fill.reduce((a, c) => a + E.luma(c), 0) / fill.length > 0.2;
    let L = lightWord ? 0.36 : 0.64; for (let k = 0; k < 7 && reads(L) < need; k++) L += lightWord ? -0.02 : 0.02;
    const top = tone(L + (sunken ? -0.03 : 0.04)), bot = tone(L + (sunken ? 0.03 : -0.04));
    look = { face: [E.css(top), E.css(bot)], side: E.css(tone(L * 0.5)), rim: E.css(tone(L + 0.24)), ink: null, sunken };
    this._gradCache.set(key, look);
    return look;
  }

  // the key badge's box around a word (the background patch fills its inner face)
  // (16 Dec 2026; Chip, of VAR low in its key: "The badge effect in Styles needs to be applied a little lower than it is now ... It
  // needs to work for both raised and sunken modes ... Being able to squeeze the font vertically has made this latent problem more
  // pronounced.") THE BOX IS PLACED BY THE WORD, NOT BY THE LINE: `on` = { base: the line's baseline, s: its scale, lip: of a
  // raised key }. A RAISED key shows its side below its face (the lip, 12% of it): the box was centred on the line, so the
  // FACE was half a lip high and the capitals sat on its bottom edge - on a tight line there was nothing left under them. Now
  // the face (the box less its lip) is centred on the capitals; a sunken key, a patch and a glass have no lip and are centred
  // on them whole. To the device's pixel, not the CSS one. Without `on` it is as it was (centred on the line).
  _badgeRect(xa, xb, x0, top, h, b = this.theme.blockBadge, on = null) {
    const cell = this.adv * this.fontSize;
    const x = Math.round(x0 + xa - b.padLeft * cell);
    const w = Math.round(xb - xa + (b.padLeft + b.padRight) * cell);
    let y = Math.round(top + b.padY * h); const bh = Math.round(h * (1 - 2 * b.padY));
    const lip = on && on.lip ? Math.max(1, Math.round(bh * on.lip)) : 0;
    if (on) { const dpr = window.devicePixelRatio || 1, mid = on.base - (this.cap || 0.73) * this.fontSize * (on.s || 1) / 2; y = Math.round((mid - (bh - lip) / 2) * dpr) / dpr; }
    return { x, y, w, h: bh, r: Math.min(b.radius * h, bh / 2), bev: Math.max(1, Math.round(h * 0.06)), lip };
  }
  _wordOn(i, sTop, st) { return { base: this._baseline(i) - sTop, s: this.lex[i].scale, lip: st && st.badge && !st.badge.sunken ? (this.theme.badgeShading.lip ?? 0.12) : 0 }; }

  // (v217) GLASS over a word's box (Chip: "What kind of effect could you make that would look like a glass cover?").
  // Four effects, each on its own in a group's Effects list, drawn over the word's box - its key badge if it has one,
  // else the box a background patch would fill - AFTER the word, so the word is behind the glass:
  //   gloss  a soft white highlight over the upper part, ending in a crisp curved edge like a window's reflection
  //   rim    a thin bright line along the top and left edges and a dark one along the bottom and right: thickness
  //   glint  two faint slanted streaks across the pane; drift > 0 makes them cross it slowly
  //   tint   a slight cast of a colour over the pane and a soft shadow inside its top edge: the word sits behind it
  _drawGlass(ctx, visible, x0, sTop, gw, W, H, now) {
    let any = false;
    for (const i of visible) {
      for (const t of this.lex[i].tokens) {
        if (this._taken(i, t)) continue;
        const st = this.style(this.kindOf(t)), G = st.glass; if (!G) continue;
        if (!any) { any = true; ctx.save(); ctx.beginPath(); ctx.rect(gw, 0, W - gw, H); ctx.clip(); }
        const { xs } = this.layout(i), h = this._codeH(i);
        const shape = (st.badge && st.badge.padLeft !== undefined ? st.badge : null) || this.theme.patchShape || this.theme.blockBadge;
        const r = this._badgeRect(xs[t.s], xs[t.e], x0, this.tops[i] + this._vg - sTop, h, shape, this._wordOn(i, sTop, st));
        if (r.x > W || r.x + r.w < gw || r.w < 2 || r.h < 2) continue;
        ctx.save(); ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, r.r); ctx.clip();
        if (G.tint) {
          const c = Spin2Editor.rgb(G.tint.color), a = G.tint.strength;
          ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${a})`; ctx.fillRect(r.x, r.y, r.w, r.h);
          const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h * 0.32); g.addColorStop(0, `rgba(0,0,0,${Math.min(0.7, a * 1.6)})`); g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g; ctx.fillRect(r.x, r.y, r.w, r.h * 0.32);
        }
        if (G.gloss) {
          const a = G.gloss.strength, g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h * 0.55);
          g.addColorStop(0, `rgba(255,255,255,${0.6 * a})`); g.addColorStop(1, `rgba(255,255,255,${0.14 * a})`);
          ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(r.x + r.w / 2, r.y - r.h * 0.42, Math.max(r.w * 0.78, r.h), r.h * 0.95, 0, 0, Math.PI * 2); ctx.fill();
        }
        if (G.glint) {
          const a = G.glint.strength, sl = r.h * 0.55, wd = Math.max(2, r.h * 0.28);
          let px = r.w * 0.3;
          if (G.glint.drift > 0 && !this._reduceMotion) { this._shimmering = true; const span = r.w + r.h * 3, ph = ((now / (9000 / G.glint.drift)) + (r.x + r.y) / 900) % 1; px = -r.h * 1.5 + span * ph; }
          const streak = (off, w2, al) => { ctx.fillStyle = `rgba(255,255,255,${al})`; ctx.beginPath(); const xa = r.x + px + off;
            ctx.moveTo(xa + sl, r.y); ctx.lineTo(xa + sl + w2, r.y); ctx.lineTo(xa + w2, r.y + r.h); ctx.lineTo(xa, r.y + r.h); ctx.closePath(); ctx.fill(); };
          streak(0, wd, 0.26 * a); streak(wd * 1.6, wd * 0.4, 0.16 * a);
        }
        ctx.restore();
        if (G.rim) {
          const a = G.rim.strength, g = ctx.createLinearGradient(r.x, r.y, r.x + Math.min(r.w, r.h * 2), r.y + r.h);
          g.addColorStop(0, `rgba(255,255,255,${0.75 * a})`); g.addColorStop(0.5, `rgba(255,255,255,${0.08 * a})`); g.addColorStop(0.5, `rgba(0,0,0,${0.1 * a})`); g.addColorStop(1, `rgba(0,0,0,${0.8 * a})`);
          ctx.save(); ctx.strokeStyle = g; ctx.lineWidth = 1; ctx.beginPath(); ctx.roundRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1, Math.max(0, r.r - 0.5)); ctx.stroke(); ctx.restore();
        }
      }
    }
    if (any) ctx.restore();
  }

  // a key: a soft shadow under it, its darker side showing below the face, the face lit from above with a thin
  // highlight along its top edge and a fine dark outline (sunken: the face sits below the surface instead,
  // shaded inside its top edge, with a light lip along the bottom)
  // (v221-pre2) a word the Figures have carried off or eaten: none of its trimmings are drawn either - its key, its halo, its
  // title bar or chip, its glass (Chip, of blurred bars and a grey key left on an emptied page: "remnants")
  _taken(i, t) { const h = this.hiddenRanges, r = h && h.size ? h.get(i) : null; return !!r && r.some(q => q[0] < t.e && q[1] > t.s); }      /* (any part of the token gone: its trimmings go) */
  _drawBadges(ctx, visible, x0, sTop, gw, W, H) {
    const d = this.theme.badgeShading;
    ctx.save();
    ctx.beginPath(); ctx.rect(gw, 0, W - gw, H); ctx.clip();
    for (const i of visible) {
      for (const t of this.lex[i].tokens) {
        if (this._taken(i, t)) continue;
        const st = this.style(this.kindOf(t)), b = st.badge;
        if (!b) continue;
        const { xs } = this.layout(i);
        const h = this._codeH(i);
        const { x, y, w, h: bh, r } = this._badgeRect(xs[t.s], xs[t.e], x0, this.tops[i] + this._vg - sTop, h, b, this._wordOn(i, sTop, st));
        const look = this._badgeLook(i, st, this.kindOf(t));
        const box = (dx, dy, ww, hh, rr) => { ctx.beginPath(); ctx.roundRect(x + dx, y + dy, ww, hh, Math.max(0, rr)); };
        const lip = Math.max(1, Math.round(bh * (d.lip ?? 0.12)));
        const grad = (y0, y1, a, b2) => { const g = ctx.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, a); g.addColorStop(1, b2); return g; };
        if (!look.sunken) {
          ctx.save();                                     // shadow and side
          ctx.shadowColor = `rgba(0,0,0,${d.shadow ?? 0.55})`; ctx.shadowBlur = bh * 0.3; ctx.shadowOffsetY = bh * 0.07;
          box(0, 0, w, bh, r); ctx.fillStyle = look.side; ctx.fill();
          ctx.restore();
          box(0, 0, w, bh - lip, r); ctx.fillStyle = grad(y, y + bh - lip, look.face[0], look.face[1]); ctx.fill();
          ctx.save();                                     // gloss on the upper part of the face
          box(0, 0, w, bh - lip, r); ctx.clip();
          ctx.fillStyle = grad(y, y + (bh - lip) * 0.55, `rgba(255,255,255,${d.gloss ?? 0.22})`, 'rgba(255,255,255,0)');
          ctx.fillRect(x, y, w, (bh - lip) * 0.55);
          ctx.fillStyle = look.rim; ctx.globalAlpha = 0.9; ctx.fillRect(x + r * 0.6, y, w - r * 1.2, 1);   // top edge catch-light
          ctx.restore();
        } else {
          box(0, 0, w, bh, r); ctx.fillStyle = grad(y, y + bh, look.face[1], look.face[0]); ctx.fill();
          ctx.save();
          box(0, 0, w, bh, r); ctx.clip();
          ctx.fillStyle = grad(y, y + bh * 0.45, 'rgba(0,0,0,0.5)', 'rgba(0,0,0,0)'); ctx.fillRect(x, y, w, bh * 0.45);
          ctx.fillStyle = look.rim; ctx.globalAlpha = 0.55; ctx.fillRect(x + r * 0.6, y + bh - 1, w - r * 1.2, 1);
          ctx.restore();
        }
        ctx.lineWidth = 1; ctx.strokeStyle = `rgba(0,0,0,${d.outline ?? 0.45})`;   // fine outline, on the half pixel
        ctx.beginPath(); ctx.roundRect(x + 0.5, y + 0.5, w - 1, bh - 1, Math.max(0, r - 0.5)); ctx.stroke();
      }
    }
    ctx.restore();
  }

  // ── pointer glow: a light halo behind pointer variables, fading outward ──
  // soft light behind any word whose style has a halo (pointers have one by default)
  _drawPointerGlows(ctx, visible, x0, sTop, gw, W, H, dpr) {
    const OFF = 100000;                                  // draw the shape off-screen; only its blurred shadow lands here
    ctx.save();
    ctx.beginPath(); ctx.rect(gw, 0, W - gw, H); ctx.clip();
    ctx.fillStyle = '#000';
    ctx.shadowOffsetX = OFF * dpr;
    for (const i of visible) {
      const toks = this.lex[i].tokens;
      let xs = null;
      const y = this.tops[i] + this._vg - sTop, h = this._codeH(i);
      for (const t of toks) {
        if (this._taken(i, t)) continue;
        const g = this.style(this.kindOf(t)).halo;
        if (!g) continue;
        if (!xs) xs = this.layout(i).xs;
        ctx.shadowColor = g.color;
        ctx.shadowBlur = h * g.spread * dpr;
        const x1 = x0 + xs[t.s], x2 = x0 + xs[t.e];
        ctx.fillRect(x1 - OFF, y + h * 0.22, x2 - x1, h * 0.56);
      }
    }
    ctx.restore();
  }

  // ── scope pipes ────────────────────────────────────────────────────────────
  // Pipes show which lines belong to which flow block in PUB/PRI code. The rules:
  //  1. A statement opens a scope when the lines after it are indented further; those lines are its
  //     members, each with a tee off the pipe. The pipe ends with an elbow at the LAST DIRECT member
  //     (a CASE ends at OTHER, not at the code under OTHER). Statements at the top of a method have no pipe.
  //  2. Blank lines, comments, inline PASM (ORG … END) and "..." continuation lines are skipped; they never
  //     end a scope.
  //  3. REPEAT … WHILE/UNTIL: a WHILE or UNTIL line at the REPEAT's own indent is the REPEAT's last member,
  //     so the REPEAT's pipe runs down to it. That line starts in the pipe's own column, so the pipe drops
  //     straight down into it instead of ending in an elbow (scope.drop).
  //  4. CASE items with a statement after the colon ("$00 : x := 1", "other : if x"): the match gets its tee
  //     on the CASE pipe, and its own pipe hangs from under the start of the match value down to the item's
  //     statements on the following lines. A flow keyword after the colon opens its own scope at the keyword's
  //     column, exactly as if it began a line there; lines indented under that keyword belong to it.
  //  All indents are measured in screen columns, so tabs, spaces and mixes behave the same.
  _computeScopes() {
    const lines = this.buf.lines, lex = this.lex, tab = this.tabSize;
    const colAt = (t, ch) => { let c = 0; for (let k = 0; k < ch; k++) c = t[k] === '\t' ? (Math.floor(c / tab) + 1) * tab : c + 1; return c; };
    const flowKind = w => w === 'repeat' ? 'repeat' : /^(if|ifnot|elseif|elseifnot|else)$/.test(w) ? 'if' : /^(case|case_fast)$/.test(w) ? 'case' : null;
    const isComment = tk => tk.k === 'comment' || tk.k === 'docComment';
    const scopes = [], stack = [];   // stack entries: { line, indent (column), ch (char index the pipe hangs from), kind, kids }

    // close every open scope indented at or past `indent`; one with members becomes a pipe (rule 1)
    const closeTo = indent => {
      while (stack.length && stack[stack.length - 1].indent >= indent) {
        const o = stack.pop();
        if (!o.kids.length) continue;
        const end = o.kids[o.kids.length - 1], et = lines[end];
        const drop = colAt(et, et.length - et.trimStart().length) <= colAt(lines[o.line], o.ch);   // rule 3
        scopes.push({ open: o.line, end, ch: o.ch, kind: o.kind, kids: o.kids.slice(0, -1), drop });
      }
    };
    // the token after a CASE item's top-level colon, if the item has a statement on the same line (rule 4)
    const afterColon = (e, t) => {
      let depth = 0;
      for (let k = 0; k < e.tokens.length; k++) {
        const tk = e.tokens[k], tx = t.slice(tk.s, tk.e);
        if (isComment(tk)) return null;
        if (tx === '(' || tx === '[') depth++;
        else if (tx === ')' || tx === ']') depth--;
        else if (tx === ':' && depth === 0) { const nx = e.tokens[k + 1]; return nx && !isComment(nx) ? nx : null; }
      }
      return null;
    };

    for (let i = 0; i < lines.length; i++) {
      const e = lex[i], t = lines[i];
      if (e.block !== 'pub' && e.block !== 'pri') { closeTo(-1); continue; }
      if (e.whole || !e.tokens.length || e.start.pasm || e.start.cont || isComment(e.tokens[0])) continue;   // rule 2
      const first = e.tokens[0];
      if (first.k.startsWith('block_')) { closeTo(-1); continue; }                                   // a new method
      const ch = t.length - t.trimStart().length, col = colAt(t, ch);
      const w = t.slice(first.s, first.e).toLowerCase();
      const top = () => stack[stack.length - 1];

      if (w === 'while' || w === 'until') {                                                          // rule 3
        closeTo(col + 1);
        if (top() && top().kind === 'repeat' && top().indent === col) { top().kids.push(i); closeTo(col); continue; }
      }
      closeTo(col);
      if (top()) top().kids.push(i);                                                                  // a member of the scope above

      const next = top() && top().kind === 'case' ? afterColon(e, t) : null;
      if (next) {                                                                                      // rule 4
        stack.push({ line: i, indent: col, ch, kind: 'item', kids: [] });
        const nk = flowKind(t.slice(next.s, next.e).toLowerCase());
        if (nk && !/^else/.test(t.slice(next.s, next.e).toLowerCase())) stack.push({ line: i, indent: colAt(t, next.s), ch: next.s, kind: nk, kids: [] });
        continue;
      }
      stack.push({ line: i, indent: col, ch, kind: flowKind(w) || 'item', kids: [] });
    }
    closeTo(-1);
    return scopes;
  }


  _drawPipes(ctx, visible, x0, sTop, gw, W, H) {
    if (!visible.length) return;
    if (!this._scopes) this._scopes = this._computeScopes();
    const p = this.theme.pipes, first = visible[0], last = visible[visible.length - 1];
    const cell = this.adv * this.fontSize;
    ctx.save();
    ctx.beginPath(); ctx.rect(gw, 0, W - gw, H); ctx.clip();
    const lw = Math.max(2, Math.round(this.fontSize * p.width));
    for (const s of this._scopes) {
      if (s.open > last || s.end < first) continue;
      const xs = this.layout(s.open).xs;
      const x = Math.round(x0 + xs[s.ch] + cell * 0.4) + (lw % 2 ? 0.5 : 0);   // centre of the bar (edges land on whole pixels)
      const yTop = this.tops[s.open] + this._vg - sTop + this._codeH(s.open) * 0.84;
      let yEnd = Math.round(((this.tops[s.end] + this._vg + this._codeH(s.end) / 2)) - sTop) + (lw % 2 ? 0.5 : 0);
      const endT = this.buf.lines[s.end];
      const endCh = endT.length - endT.trimStart().length;
      // the last line starts in the pipe's own column (REPEAT … WHILE/UNTIL): no foot to run right,
      // so the shaft drops straight down and points into the top of that line
      const drop = s.drop;
      if (drop) yEnd = Math.round(this.tops[s.end] + this._vg - sTop + this._codeH(s.end) * 0.14);
      const xTip = Math.max(x + lw * 3, x0 + this.layout(s.end).xs[endCh] - cell * 0.25);
      const xL = x - lw / 2, xR = x + lw / 2;
      const notch = lw * 0.67;                    // depth of the V cut into the start
      const point = lw * 0.6;                     // length of the sharpened tip
      const e = this.lex[s.open], bands = this.theme.blockBands[e.block];
      ctx.fillStyle = this._mix(this._band(e, s.open) || this.theme.background, '#ffffff', p.tint);
      ctx.beginPath();
      ctx.moveTo(xL, yTop);                       // start: the bar end with a V notch cut out
      ctx.lineTo(x, yTop + notch);
      ctx.lineTo(xR, yTop);
      if (drop) {
        ctx.lineTo(xR, yEnd - point);             // straight down, ending in a downward point
        ctx.lineTo(x, yEnd);
        ctx.lineTo(xL, yEnd - point);
      } else {
        ctx.lineTo(xR, yEnd - lw / 2);            // down the shaft, along the foot
        ctx.lineTo(xTip - point, yEnd - lw / 2);
        ctx.lineTo(xTip, yEnd);                   // sharpened point
        ctx.lineTo(xTip - point, yEnd + lw / 2);
        ctx.lineTo(xL, yEnd + lw / 2);
      }
      ctx.closePath();
      const runs = drop ? [] : [[xTip - point, yEnd]];   // horizontal runs (end x, y) for the chevrons
      const tees = [];
      // a tee off the shaft to every other statement directly in this scope
      for (const k of s.kids) {
        if (k < first || k > last) continue;
        const kt = this.buf.lines[k];
        const kx = Math.max(x + lw * 3, x0 + this.layout(k).xs[kt.length - kt.trimStart().length] - cell * 0.25);
        const ky = Math.round(((this.tops[k] + this._vg + this._codeH(k) / 2)) - sTop) + (lw % 2 ? 0.5 : 0);
        ctx.moveTo(xR - 0.5, ky - lw / 2);
        ctx.lineTo(kx - point, ky - lw / 2);
        ctx.lineTo(kx, ky);
        ctx.lineTo(kx - point, ky + lw / 2);
        ctx.lineTo(xR - 0.5, ky + lw / 2);
        ctx.closePath();
        runs.push([kx - point, ky]);
        tees.push([kx, ky]);
      }
      ctx.fill('nonzero');

      // tubular shading, clipped to the pipe: bright along the middle, dimmer at the edges.
      // Joints are mitred at 45°: the elbow's shading divides along the diagonal, and each
      // tee's shading meets the shaft in a 45° "V" pointing into the shaft's centre line.
      const sh = p.shade;
      if (sh) {
        ctx.save();
        ctx.clip('nonzero');
        const stops = g => { g.addColorStop(0, sh.edge); g.addColorStop(0.5, sh.light); g.addColorStop(1, sh.edge); return g; };
        const yb = yEnd + lw / 2, yi = yEnd - lw / 2;
        // shaft, down to the elbow's diagonal (or all the way to a dropped point)
        ctx.beginPath();
        if (drop) { ctx.moveTo(xL, yTop - 1); ctx.lineTo(xR, yTop - 1); ctx.lineTo(xR, yEnd + 1); ctx.lineTo(xL, yEnd + 1); }
        else { ctx.moveTo(xL, yTop - 1); ctx.lineTo(xR, yTop - 1); ctx.lineTo(xR, yi); ctx.lineTo(xL, yb); }
        ctx.closePath();
        ctx.fillStyle = stops(ctx.createLinearGradient(xL, 0, xR, 0)); ctx.fill();
        // foot, from the elbow's diagonal to the tip
        if (!drop) {
          ctx.beginPath();
          ctx.moveTo(xL, yb); ctx.lineTo(xR, yi); ctx.lineTo(xTip + 1, yi); ctx.lineTo(xTip + 1, yb); ctx.closePath();
          ctx.fillStyle = stops(ctx.createLinearGradient(0, yi, 0, yb)); ctx.fill();
        }
        // tees, each ending in a 45° V that reaches the shaft's centre line
        for (const [kx, ky] of tees) {
          ctx.beginPath();
          ctx.moveTo(x, ky); ctx.lineTo(xR, ky - lw / 2); ctx.lineTo(kx + 1, ky - lw / 2);
          ctx.lineTo(kx + 1, ky + lw / 2); ctx.lineTo(xR, ky + lw / 2); ctx.closePath();
          ctx.fillStyle = stops(ctx.createLinearGradient(0, ky - lw / 2, 0, ky + lw / 2)); ctx.fill();
        }
        ctx.restore();
      }

      // chevrons inside the bar: "v" down the shaft, ">" along each horizontal run
      const cv = p.chevron;
      if (cv) {
        ctx.save();
        ctx.clip('nonzero');
        ctx.strokeStyle = this._mix(this._band(e) || this.theme.background, '#ffffff', cv.tint);
        ctx.lineWidth = Math.max(1, lw * cv.width);
        ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
        const step = Math.max(4, lw * cv.spacing), depth = lw * cv.depth;
        // evenly pitched positions from a to b inclusive (one at each end), close to `step` apart
        const even = (a, b) => {
          if (b - a < depth * 1.5) return [(a + b) / 2];
          const n = Math.max(1, Math.round((b - a) / step));
          return Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
        };
        ctx.beginPath();
        // chevrons echo the ends exactly: the first "v" traces the notch at the very start,
        // the last ">" traces each sharpened tip; the rest are evenly pitched in between
        const off = ctx.lineWidth * 0.75, inset = lw * 0.35;
        const endsOnly = cv.mode === 'ends';
        const ys = endsOnly ? [yTop + off] : even(yTop + off, yEnd - lw / 2 - notch - inset);
        for (const y of ys) {
          if (y < -step || y > H + step) continue;
          ctx.moveTo(xL, y); ctx.lineTo(x, y + notch); ctx.lineTo(xR, y);
        }
        if (drop && !(yEnd < -lw || yEnd > H + lw)) {      // a "v" tracing the dropped point
          const yv = yEnd - point - off;
          ctx.moveTo(xL, yv); ctx.lineTo(x, yv + point); ctx.lineTo(xR, yv);
        }
        for (const [xBase, yy] of runs) {
          if (yy < -lw || yy > H + lw) continue;
          const tip = xBase + point;
          for (const cx of endsOnly ? [tip - off - point] : even(xR + inset, tip - off - point)) {
            ctx.moveTo(cx, yy - lw / 2); ctx.lineTo(cx + point, yy); ctx.lineTo(cx, yy + lw / 2);
          }
        }
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  _mix(a, b, t) {
    const key = a + b + t;
    this._mixCache = this._mixCache || new Map();
    let c = this._mixCache.get(key);
    if (!c) {
      const pa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16));
      const pb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16));
      c = 'rgb(' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t)).join(',') + ')';
      this._mixCache.set(key, c);
    }
    return c;
  }

  // plain view: white text on black, no colours, effects, bands or pipes — so it's clear all of it comes from the text
  // compiler messages to mark in the text ([{ line (0-based), message, severity }])
  toggleBreakpoint(line) {
    if (this.watches.has(line)) this.watches.delete(line);      // (a line has one mark: the breakpoint takes the watch's place)
    if (this.breakpoints.has(line)) { this.breakpoints.delete(line); this.bpCogs.delete(line); this.bpRules.delete(line); } else this.breakpoints.add(line);
    this._fire('breakpoints'); this.requestDraw();
  }
  // (v228-pre2) BREAKPOINTS PER COG (Chip, 30 Nov: "we might need a way to set breakpoints on a per-cog basis"). A breakpoint is
  // for every cog unless it has a mask here: bit n = it stops cog n. breakpointCogs(line) -> the mask ($FF = every cog; 0 = no
  // breakpoint on the line); setBreakpointCogs(line, mask) sets the breakpoint if the line has none (mask 0 or $FF = every cog).
  breakpointCogs(line) { return this.breakpoints.has(line) ? (this.bpCogs.get(line) || 0xFF) : 0; }
  setBreakpointCogs(line, mask) {
    if (line < 0 || line >= this.buf.lineCount) return 0;
    mask &= 0xFF; this.watches.delete(line); this.breakpoints.add(line);
    if (!mask || mask === 0xFF) this.bpCogs.delete(line); else this.bpCogs.set(line, mask);
    this._fire('breakpoints'); this.requestDraw(); return this.breakpointCogs(line);
  }
  // (v228-pre4) A BREAKPOINT'S RULE (src/bpcond.js): when - a condition over the names that can be hovered at the line; every - of
  // the passes that count (for this cog, the condition true) each Nth stops. breakpointRule(line) -> { when, every } ('' and 1:
  // none); setBreakpointRule(line, { when, every }) sets the breakpoint if the line has none and -> the rule now, or a TEXT:
  // what is wrong with the condition (nothing is changed then).
  breakpointRule(line) { const r = this.breakpoints.has(line) && this.bpRules.get(line); return { when: r ? r.when : '', every: r ? r.every : 1 }; }
  setBreakpointRule(line, rule) {
    if (line < 0 || line >= this.buf.lineCount) return 'no such line';
    const r = BpCond.rule(rule); if (r && r.when) { const bad = BpCond.check(r.when); if (bad) return bad; }
    this.watches.delete(line); this.breakpoints.add(line);
    if (r) this.bpRules.set(line, r); else this.bpRules.delete(line);
    this._fire('breakpoints'); this.requestDraw(); return this.breakpointRule(line);
  }
  // one breakpoint as the chips' lists carry it: [file, line] - then the cogs' mask (v228-pre2; 0 = every cog when a rule
  // follows), then (v228-pre4) every and when. st: an editor or a tab's kept state.
  static bpEntry(file, line, st) { const k = st.bpCogs && st.bpCogs.get(line), r = st.bpRules && st.bpRules.get(line); return r ? [file, line + 1, k || 0, r.every, r.when] : k ? [file, line + 1, k] : [file, line + 1]; }
  // the chooser: a right-click on a line's number - eight chips in the cogs' colours and "Any cog"; a chip's click turns that
  // cog on or off for the line's breakpoint (which is set if the line had none); the last one turned off = every cog again.
  // (v228-pre4) Under them: "only when" - a condition - and "every [N] passes"; Enter or leaving a box sets it.
  bpMenu(line, x, y) {
    this.closeBpMenu();
    if (line < 0 || line >= this.buf.lineCount) return null;
    const el = document.createElement('div'); el.className = 'bp-cogs'; el.dataset.line = line + 1;
    const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    el.innerHTML = '<div class="bp-row" data-row="cogs"></div>' +
      `<div class="bp-row"><label title="The cog stops here only when this is true. Names as at this line: a local or a parameter of its method, a VAR, a DAT name, a register - what a hover over the name shows. For example: k > 100   idx == 3 and flag   buf[2] <> $FF">only when <input type="text" data-when spellcheck="false" autocomplete="off" placeholder="always   (for example: k > 100)"></label>` +
      `<label title="Of the passes that count - for the chosen cogs, the condition true - every Nth stops: 1 = each one; 100 = the 100th, the 200th ...">every <input type="number" data-every min="1" max="999999999" step="1"> pass</label></div><div class="bp-note" data-note hidden></div>`;
    const row = el.querySelector('[data-row]'), when = el.querySelector('[data-when]'), every = el.querySelector('[data-every]'), note = el.querySelector('[data-note]');
    const fill = () => { const m = this.breakpointCogs(line), all = m === 0xFF || !m;
      row.innerHTML = `<b>Line ${line + 1}: the breakpoint stops</b><span>` + [0, 1, 2, 3, 4, 5, 6, 7].map(c => `<i role="button" tabindex="0" data-cog="${c}" class="${!all && (m >> c & 1) ? 'on' : ''}" style="--cog:${Spin2Editor.COG_INK[c]}" title="${all ? 'Cog ' + c + ': press, and the breakpoint stops this cog only' : (m >> c & 1) ? 'Cog ' + c + ' is stopped here: press to leave it out' : 'Cog ' + c + ': press, and the breakpoint stops it too'}">${c}</i>`).join('') + `</span><button type="button" data-all class="${all && m ? 'on' : ''}" title="Whichever cog comes to this line is stopped - usually the one cog that runs this code. A numbered chip instead stops only that cog.">Any cog</button>` + (m ? '<button type="button" data-off title="Take the breakpoint off this line, with its cogs and its rule">Remove</button>' : ''); };
    const fillRule = () => { const r = this.breakpointRule(line); when.value = r.when; every.value = r.every; };
    const say = (t, bad) => { note.hidden = !t; note.textContent = t || ''; note.classList.toggle('bad', !!bad); };
    const setRule = () => { const cur = this.breakpointRule(line), want = { when: when.value.trim(), every: Math.max(1, Math.floor(+every.value || 1)) };
      if (want.when === cur.when && want.every === cur.every) { if (!want.when || !BpCond.check(want.when)) say(''); return true; }
      if (!this.breakpoints.has(line) && !want.when && want.every === 1) return true;
      const r = this.setBreakpointRule(line, want);
      if (typeof r === 'string') { say(r, true); return false; }
      say(BpCond.say(r) ? 'Stops ' + BpCond.say(r) + '.' : ''); fill(); every.value = r.every; return true; };
    fill(); fillRule();
    el.addEventListener('mousedown', e => { if (!e.target.closest('input')) e.preventDefault(); });
    el.addEventListener('click', e => { const c = e.target.closest('[data-cog]'), m = this.breakpointCogs(line);
      if (c) { const bit = 1 << +c.dataset.cog, cur = m === 0xFF || !m ? 0 : m; this.setBreakpointCogs(line, cur ^ bit); fill(); }
      else if (e.target.closest('[data-all]')) { this.setBreakpointCogs(line, 0xFF); fill(); }
      else if (e.target.closest('[data-off]')) { if (this.breakpoints.has(line)) this.toggleBreakpoint(line); this.closeBpMenu(); } });
    el.addEventListener('change', e => { if (e.target === when || e.target === every) setRule(); });
    el.addEventListener('input', e => { if (e.target === when) { const bad = when.value.trim() ? BpCond.check(when.value) : null; when.classList.toggle('bad', !!bad); } });
    el.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.target === when || e.target === every)) { e.preventDefault(); if (setRule()) this.closeBpMenu(); } e.stopPropagation(); if (e.key === 'Escape') this.closeBpMenu();
      // (lane 2, rule J: a cog's chip had a tab stop and no key) Enter or the space bar on a chip is a press on it; the keyboard stays on that chip
      const chip = (e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('[data-cog]'); if (chip) { e.preventDefault(); const n = chip.dataset.cog; chip.click(); const again = el.querySelector(`[data-cog="${n}"]`); if (again) again.focus(); } });
    document.body.appendChild(el);
    const r = el.getBoundingClientRect(); el.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + 'px'; el.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px';
    // (lane 2, stage 7; his word of 24 Dec on the text fields' menu) the right-click menu of this menu's own typing boxes (the condition, every Nth: the app's Cut /
    // Copy / Paste menu, in the shape of .bench-menu, lane 6's) is not "elsewhere": a press on it, or Esc while the keyboard is in it, is that menu's and leaves this one
    const fieldMenu = t => !!(t && t.closest && t.closest('.bench-menu')) && !el.contains(t);
    const away = e => { if (fieldMenu(e.target)) return; if (e.type === 'keydown' ? e.key === 'Escape' : !el.contains(e.target)) { if (e.type !== 'keydown' && this._bpMenu === el && document.activeElement && el.contains(document.activeElement)) setRule(); this.closeBpMenu(); } };
    setTimeout(() => { if (this._bpMenu === el) { document.addEventListener('mousedown', away, true); document.addEventListener('keydown', away, true); } }, 0);
    this._bpMenu = el; this._bpAway = away; addEventListener('resize', this._bpSized = () => this.closeBpMenu());      // (lane 2: the page's size changed - the menu is no longer by its line; it shuts, as at a press elsewhere)
    return el;
  }
  closeBpMenu() { if (!this._bpMenu) return; const had = this._bpMenu.contains(document.activeElement); this._bpMenu.remove(); if (had) this.focus();      /* (lane 2, rule J: the keyboard was in the menu - it goes back to the code) */ removeEventListener('resize', this._bpSized); document.removeEventListener('mousedown', this._bpAway, true); document.removeEventListener('keydown', this._bpAway, true); this._bpMenu = null; }
  // (v226-pre11) a watch mark on a line, or off it -> true if the line now has one; a text = it cannot have one (why)
  toggleWatch(line) {
    if (this.watches.has(line)) { this.watches.delete(line); this._fire('breakpoints'); this.requestDraw(); return false; }
    const ok = this.canWatch ? this.canWatch(line) : 'There is nothing to watch on this line.';
    if (ok !== true) return ok || 'There is nothing to watch on this line.';
    this.breakpoints.delete(line); this.bpCogs.delete(line); this.bpRules.delete(line); this.watches.add(line);
    this._fire('breakpoints'); this.requestDraw(); return true;
  }
  // profile: Map line (0-based) -> { pct, label } (null clears)
  // (lane 2, rule G: IT STAYS STILL - the run gives its profile some 30 times a second, also with the profiler off: the whole editor and its minimap were drawn anew
  // each time, 318 drawings in ten seconds of a running program with nothing on screen changing.) Drawn only when what the profile says has changed.
  setProfile(map) { const p = map && map.size ? map : null; let sig = ''; if (p) for (const [l, v] of p) sig += l + ':' + (v && v.pct) + ':' + (v && v.label) + '|';
    const same = sig === (this._profSig || '') && !!p === !!this.profile; this.profile = p; this._profSig = sig; if (!same) this.requestDraw(); }
  setDebugLine(line) {
    this.debugLine = line; this.syncRoom();
    if (line !== null && line < this.buf.lineCount) this.scrollIntoView({ line, ch: 0 });
    this.requestDraw();
  }
  setAiMarks(set) { this.aiMarks = set || new Set(); this.requestDraw(); }
  setDiagnostics(list) { this.diagnostics = (list || []).slice(); this.requestDraw(); this._fire('diagnostics'); }   // (v227) the event: the status bar shows the cursor line's message, and must drop it when a compile clears it (dgately, 29 Nov 2026: "Error text from previous unsuccessful compiles remains after solving & successfully compiling")
  diagnosticAt(line) { return this.diagnostics.find(d => d.line === line); }
  togglePlain(on = !this.plain) { this.plain = on; this._gradCache.clear(); this.requestDraw(); this._fire('zoom'); }
  // ── (v227) the Values mode (Chip, 29 Nov 2026: "every hoverable variable/register on the screen ... shown at all times") ──
  // ITS LOOK IS CHIP'S OF 16:13, after a morning of trying a 2x faint code with the numbers behind it: "Your initial
  // instincts were better than mine about how to arrange things, with same-sized fonts, but space between lines. Let's go
  // back to that. No dimming, though. Just lines spread further apart. Let's put all values in rounded-corned white
  // boxes, just above the variable names. When the values increase, make them green. Make them red on decrease. No
  // change, they are blue."
  // So: a gap of _vg over each line's code (nothing else changes - the code keeps its size, columns and brightness), and
  // in it, over each name, src/values.js's marks: the value in a white rounded box, its digits green (dir 1: it went up),
  // red (dir -1: down) or gray (0: no change); a GRAY box with a dash for a name that cannot be read now; C and Z as lamps over a line's WC / WZ.
  // The one thing still dimmed is a conditional PASM line that the flags say will not run, at a stop (the flags on the code).
  // (v264) the line at the middle of the editor, and how far down it the middle is: call what this returns after the lines' places or the editor's height
  // have changed, and it gives the scrollTop that puts that line's same place at the middle again.
  holdCentre() { const sc = this.scroller, mid = sc.scrollTop + sc.clientHeight / 2, c = Math.max(0, Math.min(this.buf.lineCount - 1, this.lex.length - 1 /* (v264: asked in the moment after a new text, before its lines are laid out - a pane opening for a compile's error: "reading 'scale'") */, this.lineAtY(mid))), f = Math.max(0, Math.min(1, (mid - this.tops[c]) / Math.max(1, this._lineHeight(c))));
    return () => Math.max(0, Math.round(this.tops[c] + f * this._lineHeight(c) - this.scroller.clientHeight / 2)); }
  setValuesMode(on = !this.valuesMode, centred = false) {
    on = !!on; if (on === this.valuesMode) return;
    // (v232-pre1) THE LINE THE CURSOR IS ON STAYS WHERE IT IS ON THE SCREEN when the lines spread or close, if it is in view (Chip, 2 Dec 15:19, of a
    // paste with Values on: "It is working, but it throws me to somewhere else in the editor" - an edit closes the lines, for the run is no longer of
    // that text, and what was kept in place was the TOP line: the line being typed in, 9 lines down, jumped up 150 px). Its code stands at the bottom
    // of its line's space, so that bottom is what is kept. With the cursor out of view: the top line, as before.
    const st0 = this.scroller.scrollTop, cl = Math.min(this.sel.head.line, this.buf.lineCount - 1), cb = this.tops[cl] + this._lineHeight(cl) - st0, byCursor = cb > 0 && cb <= this.scroller.clientHeight;
    const keep = this.lineAtY(st0), off = st0 - this.tops[keep];
    const centre = this.holdCentre();
    const dL0 = this.debugLine !== null && this.debugLine !== undefined ? Math.max(0, Math.min(this.debugLine, this.buf.lineCount - 1)) : -1, stopSeen = dL0 >= 0 && this.tops[dL0] + this._lineHeight(dL0) > st0 && this.tops[dL0] < st0 + this.scroller.clientHeight;      // (stage 13: the stopped line is in sight now - the person is reading the stop)
    this.valuesMode = on; if (!on) { this.valueMarks = null; this._valRects = []; this._valHot = false; this._valOver = 0; this._cur(); }
    this._rebuildTops();
    // (lane 2, stage 10; the newcomer's h09: "With Values on, a stop or a step scrolls the code so that its first line or two are out of sight, though the file is
    // five lines and the editor has room") AT THE VERY TOP OF THE FILE THE TOP STAYS: the page stood at its first line, and the cursor's line is still in sight
    // with the boxes' room over the lines - nothing is scrolled (it went 17 px up to hold the cursor's line still, and took line 1 half out of sight).
    // (stage 13; the newcomer's p04, the Virtual P1: "with Values on, a stop scrolls the code so its first lines are out of sight - lines 1 and 2 are gone, with
    // half the editor empty below") ... and at a STOP the line that must stay in sight is the stopped one, not the cursor's: the cursor stood on the file's last
    // line, which the boxes' room pushed under the bottom panel - and the page went 164 px up to hold THAT line still.
    const dl = on && this.debugLine !== null && this.debugLine !== undefined ? Math.max(0, Math.min(this.debugLine, this.buf.lineCount - 1)) : cl;
    const atTop = st0 <= 0 && this.tops[dl] + this._lineHeight(dl) <= this.scroller.clientHeight;
    // (the same stage) not at the top, AT A STOP: the page's top line keeps its place, not the cursor's line - where the cursor was left is not where a stopped
    // program is read (the page went on from 28 px, where the call path's bar had put it, to 164 to hold the cursor's line; by its top line it goes to 45)
    const stopped = on && dl !== cl && stopSeen;      // (the stopped line out of sight, the cursor's in sight: the person is elsewhere in the file - the cursor's line holds, as before)
    // (v264; Chip, 27 Dec 2026: "When Values start or ends, some effort needs to be made to keep the editor contents vertically centered in the same place.
    // This way, we don't wildly lose our source position when toggling between modes. Just have keep the center line in the center.") THE LINE AT THE
    // MIDDLE OF THE EDITOR STAYS AT THE MIDDLE - when the person presses Values. The top of the file still stays
    // (atTop, the newcomer's h09 / p04): a short file is not scrolled at all.
    // ONLY WHEN THE PERSON SWITCHED Values (centred): lines that close under an edit keep the line being typed in where it was (v232, his own complaint), and
    // a stop keeps the page's top line (stage 13), as before.
    this.scroller.scrollTop = atTop ? 0 : centred ? centre() : byCursor && !stopped ? Math.max(0, this.tops[cl] + this._lineHeight(cl) - cb) : this.tops[keep] + Math.min(off, this._lineHeight(keep) - 1);
    this.hideTip(); this.requestDraw(); this._fire('zoom');
  }
  // (lane 2, rule G) THE BOXES ARE DRAWN WHEN THEY SAY SOMETHING NEW: a reading that says what the last one said (a paused program: six a second; a real P1 held:
  // fourteen) only hands its marks to the boxes already drawn (a press on a box must find the reading's own mark), and nothing is drawn.
  _valSig(m) { if (!m) return ''; let t = (m.note || '') + '~' + (m.running ? 1 : 0) + (m.chip || '') + '~' + (m.dim ? [...m.dim].join(',') : '') + '~';
    if (m.lines) for (const [l, list] of m.lines) { t += l + '['; for (const k of list) t += k.s + ',' + k.e + ',' + (k.dot ? '.' : '') + (k.dir || 0) + ',' + (k.wide ? 'w' : '') + (k.tag || '') + (k.long ? 'l' : '') + (k.arr ? 'a' + (k.arr.open ? 1 : 0) : '') + (k.key ? 'k' : '') + ':' + (k.parts && k.parts.length ? k.parts.map(q => q.cog + '=' + q.text + '/' + (q.dir || 0)).join(';') : k.text) + '|'; t += ']'; }
    if (m.lamps) for (const [l, list] of m.lamps) { t += l + '{'; for (const k of list) t += k.s + ',' + k.c + ',' + k.z + '|'; t += '}'; }
    return t; }
  setValueMarks(m) { const sig = this._valSig(m), same = sig === this._valSigNow && !!m === !!this.valueMarks; this.valueMarks = m || null; this._valSigNow = sig; if (!same) { this.requestDraw(); return; }
    if (m && m.lines && this._valRects) for (const q of this._valRects) { const list = m.lines.get(q.line), k = list && list.find(o => o.s === q.k.s && !o.dot); if (k) q.k = k; } }
  // the value's box at a place in the editor's view (Values mode), or null
  // (lane 2, rule B: A TARGET IS AT LEAST 20 PX HIGH AND WIDE - a box is 15 px high at the usual size, and a one-digit value's 15 px wide.) The box as drawn first;
  // then the room about it (hx0..hy1: what it lacks of 20 px, taken from the empty gap over it and beside it - never past its own line's space, so no code is
  // covered), the nearest box winning where two boxes' rooms meet. What is drawn is as it was.
  _valueAt(x, y) { if (!this.valuesMode || !this._valRects || x < this.gutterW) return null; let best = null, bd = 1e9;      // (x < gutterW: a box gone sideways under the gutter is not there to press)
    for (const q of this._valRects) { if (x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h) return q;
      if (q.hx1 !== undefined && x >= q.hx0 && x < q.hx1 && y >= q.hy0 && y < q.hy1) { const d = Math.max(q.x - x, x - (q.x + q.w), 0); if (d < bd) { bd = d; best = q; } } }
    return best; }
  // the hand over a box (and its tip, kept true): called at every move of the mouse and every drawing of the boxes
  _cur() { const sc = this.scroller, want = this._liveCur || this._valHot || this._gutHot ? 'pointer' : ''; if (sc.style.cursor !== want && sc.style.cursor !== 'grabbing') sc.style.cursor = want; }
  _valPoint() { const m = this._mouseAt, v = m && this.valuesMode && !this._gutHot ? this._valueAt(m.x, m.y) : null; this._valHot = !!v; this._cur();
    if (this._boxTip) { if (!v || !m || this._boxKey(v, m.x) !== this._tipKey) { if (!v && this._tipKey.slice(0, 2) === 'v:') { this._tipKey = ''; } this._boxTip = false; if (!this.tip.hidden) this.tip.hidden = true; } else this._showBoxTip(v, m.x, true); }
    return v; }
  // (lane 2, rule D: A HOVER SAYS WHAT A PRESS WILL DO) A BOX HAS ITS OWN TIP: its name and whole value (of the cog the pointer is on), and what a click, a double click
  // and a right click do there - src/values.js gives the words (valueTip). It had the tip of whatever word of the code stood under the pointer, or none.
  _boxKey(q, x) { let j = 0; if (q.pxs && q.pxs.length > 1) for (let i = 1; i < q.pxs.length; i++) if (x >= q.pxs[i]) j = i; return 'v:' + q.line + ':' + q.k.s + ':' + j + (q.cx && x < q.cx ? 'n' : ''); }
  _showGutterTip(line) {
    if (line < 0 || line >= this.buf.lineCount) return; const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const bp = this.breakpoints.has(line), w = this.watches.has(line), m = this.breakpointCogs(line), r = this.breakpointRule(line), cogs = []; for (let c = 0; c < 8; c++) if (m >> c & 1) cogs.push(c);
    const rule = bp && typeof BpCond !== 'undefined' && BpCond.say ? BpCond.say(r) : '', what = bp ? 'a breakpoint' + (m && m !== 0xFF ? ' \u00b7 cog ' + cogs.join(', ') + ' only' : '') : w ? 'a watch mark' : '';
    // (lane 2, stage 11; lane 8: "the gutter's hover in a P2 program offers what cannot be done: on every line it says Shift+click: a watch mark, and Shift+click
    // there sets nothing") THE WATCH MARK IS OFFERED WHERE IT CAN BE SET (canWatch: a line of PASM in a P1 program); elsewhere in a P1 program the hover says where;
    // in a P2 program it is not named at all
    const cw = this.canWatch ? this.canWatch(line) === true : false, p1 = document.body.dataset.chip === 'p1';
    const shift = w ? ' \u00b7 Shift+click: take the watch mark off' : cw ? ' \u00b7 Shift+click: a watch mark' : p1 ? ' \u00b7 Shift+click on a PASM line: a watch mark' : '';
    this.tip.style.minWidth = ''; this.tip.innerHTML = `<div class="s2e-tip-title">Line ${line + 1}${what ? ': ' + esc(what) : ''}</div>` + (rule ? `<div class="s2e-tip-detail">stops ${esc(rule)}</div>` : '') +
      `<div class="s2e-tip-note">${bp ? 'Click: take it off' : 'Click: a breakpoint here'}${shift} \u00b7 right click: its cogs and rule</div>` +
      `<div class="s2e-tip-note">Ctrl+B: the breakpoint of the cursor's line</div>`;      // (his word of 24 Dec 20:58: the key is Ctrl+B, and a hover names it)
    this.tip.hidden = false; const th = this.tip.offsetHeight; let ty = this.tops[line] - this.scroller.scrollTop + this._lineHeight(line) + 2; if (ty + th > this.viewH - 8) ty = this.tops[line] - this.scroller.scrollTop - th - 2;
    this.tip.style.left = Math.round(this.gutterW + 6) + 'px'; this.tip.style.top = Math.round(ty) + 'px';
  }
  _showBoxTip(q, x, again) {
    let info = null; try { info = this.valueTip ? this.valueTip(q, x) : null; } catch (err) { console.warn(err); } if (!info) { if (again) { this._boxTip = false; this.tip.hidden = true; } return; }
    const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const html = `<div class="s2e-tip-title">${esc(info.title)}</div>` + (info.detail || []).filter(Boolean).map(d => `<div class="s2e-tip-detail">${esc(d)}</div>`).join('') + (info.note ? `<div class="s2e-tip-note">${esc(info.note)}</div>` : '');
    if (again && this._boxHtml === html && !this.tip.hidden) return; this._boxHtml = html;
    const wasUp = again && !this.tip.hidden; this.tip.style.minWidth = wasUp ? this.tip.offsetWidth + 'px' : ''; this.tip.innerHTML = html; this.tip.hidden = false; this._boxTip = true; if (wasUp) return;      // (kept where it is while its value changes)
    let j = 0; if (q.pxs && q.pxs.length > 1) for (let i = 1; i < q.pxs.length; i++) if (x >= q.pxs[i]) j = i;
    const tw = this.tip.offsetWidth, th = this.tip.offsetHeight; let tx = q.pxs && q.pxs.length > 1 ? q.pxs[j] : q.x, ty = this.tops[q.line + 1] - this.scroller.scrollTop + 4;      // (under the box's own line, as a name's tip)
    if (tx + tw > this.viewW - 8) tx = Math.max(this.gutterW, this.viewW - 8 - tw); if (ty + th > this.viewH - 8) ty = q.y - th - 6;
    this.tip.style.left = Math.round(tx) + 'px'; this.tip.style.top = Math.round(ty) + 'px';
  }
  // (v227-pre29) a cog's own colour, for the tag before a value that is that cog's (and the chips by the Values button)
  static COG_INK = ['#2f6fdc', '#c2620a', '#8a4fd0', '#0f8f8f', '#b8368f', '#7a6a00', '#55606e', '#a0522d'];
  static VAL_INK = { '1': '#0b8a2e', '-1': '#d11a1a', '0': '#5d6673' };       // went up: green; went down: red; no change: gray (Chip, 16:56: "For values that don't change, instead of blue, let's make them gray")
  _drawValues(ctx, visible, x0, sTop, gw, W, H, now) {
    const vg = this._vg, F = this.fontSize, m = this.valueMarks, bg = this.plain ? '#000000' : this.theme.background;
    this._valRects = [];                                // where each value's box is, for a click on it (decimal <-> hex)
    if (!m) { if (this._valOver) { this._valOver = 0; this._valOverM = null; this._updateSpacer(); } this._valPoint(); return; }
    ctx.save(); ctx.beginPath(); ctx.rect(gw, 0, W - gw, H); ctx.clip();
    ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
    const px = Math.round(F * 0.8 * 100) / 100, cw = this.adv * px, bh = Math.round(px * 1.22), pad = Math.round(px * 0.3), r = Math.round(px * 0.3);
    if (m.note) { ctx.font = this._font(500, px); ctx.textBaseline = 'alphabetic'; const w = m.note.length * cw + 16, nx = this.scroller.clientWidth - this.mmWidth - w - 10;      /* (lane 2, stage 10: left of the minimap - it was measured from the canvas's own edge and lay half under it) */ ctx.fillStyle = 'rgba(20, 24, 32, 0.85)'; ctx.beginPath(); ctx.roundRect(nx, 8, w, px * 1.9, 5); ctx.fill(); ctx.fillStyle = '#9fb3c8'; ctx.fillText(m.note, nx + 8, 8 + px * 1.28); }
    // (how wide a thing over a name is: the sums the drawing below makes, here to know a line's right end before it is drawn)
    const boxW = k => { if (k.kind === 'dot') return Math.round(cw + pad * 2); if (k.kind === 'lamp') { const n = [k.c, k.z].filter(v => v !== null && v !== undefined).length, w1 = Math.round(cw + pad * 2); return n * w1 + (n - 1) * 3; }
      const lim = k.arr ? 72 : k.tag || k.long ? 52 : 16, len = t => (t.length > lim && !k.wide ? lim : t.length), ps = k.parts && k.parts.length ? k.parts : [{ cog: null, text: k.text }];
      let w = pad * 2; ps.forEach((q, n) => { w += len(String(q.text)) * cw + (q.cog !== null && q.cog !== undefined ? Math.round(cw + pad * 1.2) + Math.round(pad * 0.7) : 0) + (n ? Math.round(cw * 0.9) : 0); }); return Math.round(w); };
    const sL = this.scroller.scrollLeft, edge = this.scroller.clientWidth - this.mmWidth - 4; let overMax = 0;      // (clientWidth: the canvas is as wide as the page's own bar too)
    for (const i of visible) {
      const top = this.tops[i] - sTop, rowTop = top + vg, rowH = this._codeH(i);
      if (m.dim && m.dim.has(i)) { ctx.globalAlpha = 0.62; ctx.fillStyle = bg; ctx.fillRect(gw, rowTop, W - gw, rowH); ctx.globalAlpha = 1; }   // a line the flags say will not run
      const marks = m.lines && m.lines.get(i), lamps = m.lamps && m.lamps.get(i);
      if (!marks && !lamps) continue;
      const { xs } = this.layout(i), last = xs.length - 1;
      // the boxes sit just over the code's own tops: the code is centred in its row, so the row's slack is taken up too
      const slack = Math.max(0, (rowH - F * this.lex[i].scale * (this.asc + this.desc)) / 2), by = Math.round(rowTop + slack - bh - 1), mid = by + bh / 2;
      ctx.textBaseline = 'middle';
      const all = (marks || []).map(k => ({ ...k, kind: k.dot ? 'dot' : 'text' })).concat((lamps || []).map(k => ({ ...k, kind: 'lamp' }))).sort((a, b) => a.s - b.s);
      // (lane 2, stage 6, the style guide's 9; lane 3: "the Values box with eight cogs in one method is the whole line wide") A LINE'S BOXES THAT PASS THE
      // VIEW'S RIGHT EDGE. Measured: eight cogs' values of ten digits and a sign are a box of 804 px; two such names on a line (a parameter and a local)
      // are 1035 px from the gutter, the room at 1280 px is 1004 - the last cog's value lay under the minimap, and no bar reached it, for the boxes hold
      // on to the gutter while the code goes sideways. Now the page goes sideways by what is over (_textW), and the line's boxes go with it that far.
      const endAt = from => { let mx = from, end = from; for (const k of all) { const cx = x0 + ((xs[Math.min(k.s, last)] || 0) + (xs[Math.min(k.e, last)] || 0)) / 2, w = boxW(k); end = Math.max(mx, Math.round(k.kind === 'text' && k.wide ? x0 + (xs[Math.min(k.s, last)] || 0) : cx - w / 2)) + w; mx = end + (k.kind === 'lamp' ? 5 : 3); } return end; };
      const over = Math.max(0, Math.ceil(endAt(gw + 2 - sL) + sL - edge)); if (over > overMax) overMax = over;
      let minX = gw + 2 - Math.min(sL, over);
      for (let n = 0; n < all.length; n++) {
        const k = all[n], a = x0 + (xs[Math.min(k.s, last)] || 0), b = x0 + (xs[Math.min(k.e, last)] || 0), cx = (a + b) / 2;
        if (k.kind === 'dot') {
          // A NAME THAT CANNOT BE READ NOW (a local of a method no cog is in): a GRAY box with a single dash in dark gray.
          // (Chip, 18:02, of the dim dots this was: "These dots look ambiguous. Let's put gray rounded boxes (as opposed to
          // the normal white ones) with the word 'inactive' in dark gray"; the word did not fit over one-letter locals side
          // by side, where a dash stood in for it, and at 18:05: "I like your idea of a single dash. Let's go with that.")
          const t = '–', w = Math.round(t.length * cw + pad * 2), x = Math.max(minX, Math.round(cx - w / 2));
          ctx.fillStyle = '#8b929d'; ctx.beginPath(); ctx.roundRect(x, by, w, bh, r); ctx.fill();
          ctx.font = this._font(700, px); ctx.fillStyle = '#2c3138'; ctx.fillText(t, x + pad, mid + 1);
          minX = x + w + 3; continue;
        }
        if (k.kind === 'lamp') {                       // C and Z: lit = the flag is 1 now
          const ls = [['C', k.c], ['Z', k.z]].filter(x => x[1] !== null && x[1] !== undefined), w = Math.round(cw + pad * 2), gap = 3;
          let lx = Math.max(minX, Math.round(cx - (ls.length * w + (ls.length - 1) * gap) / 2));
          ctx.font = this._font(700, px);
          for (const [name, v] of ls) {
            ctx.beginPath(); ctx.roundRect(lx, by, w, bh, bh / 2);
            if (v) { ctx.fillStyle = '#ffd65c'; ctx.fill(); ctx.fillStyle = '#1a1405'; }
            else { ctx.strokeStyle = 'rgba(150, 165, 190, 0.6)'; ctx.lineWidth = 1; ctx.stroke(); ctx.fillStyle = 'rgba(150, 165, 190, 0.75)'; }
            ctx.fillText(name, lx + pad, mid + 1); lx += w + gap;
          }
          minX = lx + 2; continue;
        }
        // a value: centred over its name; one wider than its name pushes the next one along; more than 16 characters are cut (whole in the hover)
        // (v227-pre29) PARTS: a value that is ONE COG'S (a method's local, a PASM cog's register, OUTA ...) has that cog's
        // number before it on a small tag of the cog's colour; when several cogs have their own, they stand side by side in
        // the one box (Chip, 30 Nov 02:04: "We need to show the cog numbers and values together, so they can be differentiated")
        const lim = k.arr ? 72 : k.tag || k.long ? 52 : 16;      // ((v231-pre1) an array's first four elements, whole)      // ((v228-pre10) and a structure's members, a pointer's address and value)      // (v228-pre7: a name tagged in the source - a string, 32 bits of binary - is shown whole, to 48 characters)
        const cut = t0 => (t0.length > lim && !k.wide ? t0.slice(0, lim - 1) + '…' : t0);
        const parts = (k.parts && k.parts.length ? k.parts : [{ cog: null, text: k.text, dir: k.dir }]).map(q => ({ ...q, t: cut(String(q.text)) }));
        const tagW = Math.round(cw + pad * 1.2), sep = Math.round(cw * 0.9);
        let w = pad * 2; parts.forEach((q, n2) => { w += q.t.length * cw + (q.cog !== null && q.cog !== undefined ? tagW + Math.round(pad * 0.7) : 0) + (n2 ? sep : 0); }); w = Math.round(w);
        const x = Math.max(minX, Math.round(k.wide ? a : cx - w / 2));   /* (a RES's row of registers starts at its element and runs to the right) */
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.roundRect(x, by, w, bh, r); ctx.fill();
        // (v231-pre1) AN ARRAY'S [N] IS A BUTTON OF ITS OWN: a click on it opens (or shuts) the array's pane (src/values.js); on its numbers, the base as before
        const nN = k.arr && !(k.parts && k.parts.length) ? (/^\[\d+\]/.exec(parts[0].t) || [''])[0].length : 0, nx = nN ? x + pad + nN * cw + cw / 2 : 0;
        const vrect = { x, y: by, w, h: bh, k, line: i, cx: nx, txs: [], pxs: [], font: this._font(700, px), cw };
        { const needH = Math.max(0, 20 - bh), down = Math.min(2, needH), up = Math.max(0, Math.min(needH - down, by - top)), needW = Math.max(0, 20 - w) / 2;      // (lane 2, rule B: _valueAt)
          vrect.hx0 = Math.max(gw, x - needW); vrect.hx1 = x + w + needW; vrect.hy0 = by - up; vrect.hy1 = by + bh + down; }      // (pxs - v260-pre39: where each part begins, its cog's tag included: which cog's value the pointer is on)      // (txs, font, cw - v260-pre9: where each part's digits begin and what they are drawn in, for the field a write opens over them)
        if (k.key) this._valRects.push(vrect);
        if (nN) { ctx.fillStyle = k.arr.open ? '#1f5fd0' : '#dbe6fb'; ctx.beginPath(); ctx.roundRect(x + 1, by + 1, Math.round(pad + nN * cw + cw * 0.35), bh - 2, Math.max(2, r - 1)); ctx.fill(); }
        let px2 = x + pad;
        parts.forEach((q, n2) => {
          if (n2) px2 += sep;
          vrect.pxs.push(px2 - (n2 ? sep / 2 : pad));
          if (q.cog !== null && q.cog !== undefined) {
            ctx.fillStyle = Spin2Editor.COG_INK[q.cog & 7]; ctx.beginPath(); ctx.roundRect(Math.round(px2), by + 2, tagW, bh - 4, Math.max(2, r - 1)); ctx.fill();
            ctx.font = this._font(700, px * 0.86); ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.fillText(String(q.cog), Math.round(px2) + tagW / 2, mid + 1); ctx.textAlign = 'left';
            px2 += tagW + Math.round(pad * 0.7);
          }
          ctx.font = this._font(700, px); vrect.txs.push(px2 + (nN && !n2 ? nN * cw + cw : 0));
          if (nN && !n2) { ctx.fillStyle = k.arr.open ? '#ffffff' : '#1f4fae'; ctx.fillText(q.t.slice(0, nN), px2, mid + 1); ctx.fillStyle = Spin2Editor.VAL_INK[q.dir || 0]; ctx.fillText(q.t.slice(nN), px2 + nN * cw, mid + 1); }
          else { ctx.fillStyle = Spin2Editor.VAL_INK[q.dir || 0]; ctx.fillText(q.t, px2, mid + 1); }
          px2 += q.t.length * cw;
        });
        minX = x + w + 3;
      }
    }
    ctx.restore(); ctx.textBaseline = 'alphabetic';
    // the most that is over, of the lines in view; while the same values stand it only grows (a bar that came and went as the page went up and down would
    // make the page jump), with new values or a new width it is measured afresh
    const was = this._valOver || 0, vw = this.scroller.clientWidth, fresh = this._valOverM !== m || this._valOverW !== vw; this._valOverM = m; this._valOverW = vw;
    const now2 = fresh ? overMax : Math.max(was, overMax); if (now2 !== was) { this._valOver = now2; this._updateSpacer(); }
    this._valPoint();
  }

  togglePipes(on = !this.showPipes) { this.showPipes = on; this.requestDraw(); this._fire('zoom'); }

  // background band for a line: PUB/PRI alternate method by method; other blocks by block
  // (v217) or FADE: a band with a third entry. 1..8 = fade at the top: every section starts at its first shade and reaches
  // its second over that many text lines, staying there. -1..-8 = fade at the bottom, mirrored: the SECOND shade, and over the
  // section's last lines to the FIRST (Chip). `i` is the line; without it a fading band gives its first shade
  _band(e, i) {
    if (this.plain) return null;
    const b = this.theme.blockBands[e.block];
    if (!b) return null;
    const meth = e.block === 'pub' || e.block === 'pri', n = meth ? e.methodIndex - 1 : e.blockIndex, fade = b[2] | 0;
    if (fade > 0) {                                  // fade at the top: the first shade, reaching the second over `fade` lines
      if (i === undefined) return b[0];
      let d = 0; for (; d < fade; d++) { const p = this.lex[i - d - 1]; if (!p || p.block !== e.block || (meth ? p.methodIndex - 1 : p.blockIndex) !== n) break; }
      return this._fadeHex(b[0], b[1], d / fade);
    }
    if (fade < 0) {                                  // fade at the bottom (a negative count), the shades the other way round (Chip):
      if (i === undefined) return b[1];              // the SECOND shade until the section's last lines, which fade to the FIRST - a mirror of the fade at the top
      const m = -fade; let d = 0; for (; d < m; d++) { const p = this.lex[i + d + 1]; if (!p || p.block !== e.block || (meth ? p.methodIndex - 1 : p.blockIndex) !== n) break; }
      return this._fadeHex(b[1], b[0], Math.max(0, 1 - (d + 1) / m));     // (its shade at the line's TOP; the last line ends on the first shade)
    }
    return b[((n % 2) + 2) % 2];
  }
  _fadeHex(a, b, t) {
    if (t <= 0) return a; if (t >= 1) return b;
    const key = a + b + t; this._fadeCache = this._fadeCache || new Map(); let c = this._fadeCache.get(key);
    // gamma-corrected, as Chip does alpha blending (square, mix, square root - gamma 2.0), not a mix of the stored numbers: between two dark shades a plain mix of the numbers stays
    // near the darker one for most of the way and then jumps ("it does nothing, then goes too fast" - Chip, on a
    // near-black to dark-teal fade); this way the first lines show the change and the last do not rush
    if (!c) { c = '#' + [1, 3, 5].map(k => { const x = parseInt(a.slice(k, k + 2), 16), y = parseInt(b.slice(k, k + 2), 16); return Math.round(Math.sqrt(x * x * (1 - t) + y * y * t)).toString(16).padStart(2, '0'); }).join(''); if (this._fadeCache.size > 4000) this._fadeCache.clear(); this._fadeCache.set(key, c); }
    return c;
  }


  // (v259-pre4) SOLVE's WORKING LINE (src/solveview.js): under the line the debugger stands on, in the room made for it (syncRoom), the same
  // line with each piece that is worked out as its value on a tile as wide as the text it came from, a bracket reaching up to that text;
  // the operation to come is boxed, in the line itself too. The text does not change. A value too wide for its text pushes what follows along.
  _drawSolve(ctx, SV, x0, sTop, gw, W, H) {
    const i = SV.line, room = this._rooms.get(i) || 0; if (room < 4) return;
    const th = this.theme, F = this.fontSize, { xs } = this.layout(i), cell = this.adv * F, n = this.buf.lines[i].length;
    const top = this.tops[i] - sTop + this._vg, h = this._codeH(i), y = top + h, lum = Spin2Editor.luma(Spin2Editor.rgb(th.background || '#101418')), dark = lum < 0.18;
    const C = dark ? { row: 'rgba(0,0,0,.34)', raw: '#c3c9d6', op: '#8fb8e6', read: '#f0c674', value: '#d9c2ff', final: '#a5eaad', tile: 'rgba(150,110,235,.20)', tileF: 'rgba(80,200,110,.18)', line: 'rgba(190,155,255,.75)', lineF: 'rgba(130,225,145,.8)', box: 'rgba(160,115,245,.42)', boxEdge: '#cfadff' }
      : { row: 'rgba(255,255,255,.55)', raw: '#2c3340', op: '#1f5fa8', read: '#8a5200', value: '#5b22ad', final: '#176b27', tile: 'rgba(125,75,215,.13)', tileF: 'rgba(30,150,60,.14)', line: 'rgba(110,60,200,.65)', lineF: 'rgba(25,130,50,.7)', box: 'rgba(130,80,220,.24)', boxEdge: '#7a45cc' };
    const X = c => c <= n ? xs[Math.max(0, c)] : xs[n] + (c - n) * cell;      // (a continued line's later words stand after its first line's)
    // where each piece stands: its own column, and what the wide values before it have pushed it by
    let push = 0; const at = [];
    for (const p of SV.pieces) { const w0 = X(p.c1) - X(p.c0), need = p.kind === 'raw' ? w0 : Math.max(w0, (p.text.length + (p.kind === 'read' ? 0 : 0.7)) * cell); at.push({ ...p, x: X(p.c0) + push, w: need }); push += need - w0; }
    if (!at.length) return;
    const edge = (c, end) => { for (const p of at) if (end ? c > p.c0 && c <= p.c1 : c >= p.c0 && c < p.c1) return p.kind === 'raw' ? p.x + X(c) - X(p.c0) : end ? p.x + p.w : p.x; return null; };
    const rr = (x, y, w, h, r) => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); };
    ctx.save(); ctx.beginPath(); ctx.rect(gw, Math.max(0, top), W - gw, h + room - 1); ctx.clip();
    // what is worked out, paler in the line itself; the operation to come, outlined there
    ctx.fillStyle = th.background || '#101418'; ctx.globalAlpha = 0.5; for (const [a, b] of SV.dim) if (a < n) ctx.fillRect(x0 + X(a), top + 1, X(Math.min(b, n)) - X(a), h - 2); ctx.globalAlpha = 1;
    ctx.fillStyle = C.row; ctx.fillRect(gw, y, W - gw, room - 1);
    const ty = y + Math.round(room * 0.2), t2 = y + room - Math.max(3, Math.round(room * 0.1)), hh = t2 - ty, base = ty + hh / 2 + F * (this.asc - this.desc) / 2 - F * 0.02, rad = Math.min(5, F * 0.3);
    for (const p of at) { if (p.kind !== 'value' && p.kind !== 'final') continue; const f = p.kind === 'final', a = x0 + p.x + 0.5, w = p.w - 1;
      ctx.fillStyle = f ? C.tileF : C.tile; rr(a, ty, w, hh, rad); ctx.fill();
      // the bracket: from the text's two ends down to the tile (straight down, or leaning where the tile was pushed along)
      const s1 = x0 + X(p.c0) + 1, s2 = x0 + X(p.c1) - 1, yb = y + 1.5; ctx.strokeStyle = f ? C.lineF : C.line; ctx.lineWidth = 1.25; ctx.beginPath(); ctx.moveTo(s1, yb - 3); ctx.lineTo(s1, yb); ctx.lineTo(s2, yb); ctx.lineTo(s2, yb - 3); ctx.moveTo((s1 + s2) / 2, yb); ctx.lineTo(a + w / 2, ty); ctx.stroke(); }
    if (SV.box) { const a = edge(SV.box.c0, false), b = edge(SV.box.c1, true);
      if (a !== null && b !== null) { ctx.fillStyle = C.box; ctx.strokeStyle = C.boxEdge; ctx.lineWidth = 1.25; rr(x0 + a - 2, ty - 0.5, b - a + 4, hh + 1, rad); ctx.fill(); ctx.stroke(); }
      if (SV.box.c0 < n) { ctx.strokeStyle = C.boxEdge; ctx.globalAlpha = 0.75; ctx.lineWidth = 1; rr(x0 + X(SV.box.c0) - 2, top + 1.5, X(Math.min(SV.box.c1, n)) - X(SV.box.c0) + 4, h - 3, rad); ctx.stroke(); ctx.globalAlpha = 1; } }
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    for (const p of at) {
      if (p.kind === 'raw') { ctx.font = this._font(400, F); for (let k = 0; k < p.text.length; k++) { const ch = p.text[k]; if (ch === ' ' || ch === '\t') continue; ctx.fillStyle = /[A-Za-z0-9_$%."\[\]]/.test(ch) ? C.raw : C.op; ctx.fillText(ch, x0 + p.x + X(p.c0 + k) - X(p.c0), base); } continue; }
      ctx.font = this._font(p.kind === 'read' ? 500 : 600, F); ctx.fillStyle = C[p.kind]; ctx.fillText(p.text, x0 + p.x + (p.w - p.text.length * cell) / 2, base);
    }
    // (v259-pre13) what the line has changed so far, behind it: "y is now 4"
    if (SV.now) { const p = at[at.length - 1]; ctx.font = this._font(500, F * 0.9); ctx.fillStyle = C.read; ctx.fillText('\u2190 ' + SV.now, x0 + p.x + p.w + 3 * cell, base); }
    ctx.restore();
  }
  _baseline(i) {
    const s = this.lex[i].scale, F = this.fontSize;
    const h = this._codeH(i);
    const content = F * s * (this.asc + this.desc);
    return this.tops[i] + this._vg + (h - content) / 2 + F * s * this.asc;
  }

  // ── cursor blink ───────────────────────────────────────────────────────────
  _startBlink() {
    setInterval(() => { this.cursorOn = !this.cursorOn; if (this.focused) this.requestDraw(); }, 530);
  }
  _resetBlink() { this.cursorOn = true; this.requestDraw(); }

  // ── selection helpers ──────────────────────────────────────────────────────
  get selectionText() { return this.buf.getRange(this.sel.anchor, this.sel.head); }
  get hasSelection() { return !Pos.eq(this.sel.anchor, this.sel.head); }

  setSelection(anchor, head = anchor, keepGoal = false) {
    this.sel = { anchor: this.buf.clip(anchor), head: this.buf.clip(head) };
    if (!keepGoal) this.goalX = null;
    this.scrollIntoView();
    this._resetBlink();
    this._fire('cursor');
  }

  // (lane 2) the cursor put at a place that is in sight, the page not moved: a right press (the menu comes at the pointer - the text must not move under it)
  placeCursor(pos) { this.sel = { anchor: this.buf.clip(pos), head: this.buf.clip(pos) }; this.goalX = null; this._resetBlink(); this._fire('cursor'); this.requestDraw(); }

  scrollIntoView(pos = this.sel.head) {
    const sc = this.scroller;
    const top = this.tops[pos.line], bot = this.tops[pos.line + 1];
    const viewH = sc.clientHeight, viewW = sc.clientWidth;
    const margin = this.fontSize * 2;
    if (top < sc.scrollTop + 4) sc.scrollTop = Math.max(0, top - margin);
    else if (bot > sc.scrollTop + viewH - 4) sc.scrollTop = bot - viewH + margin;
    const x = this.layout(pos.line).xs[pos.ch] + this.padLeft;
    const textW = viewW - this.gutterW - this.mmWidth;
    if (x < sc.scrollLeft + this.padLeft) sc.scrollLeft = Math.max(0, x - this.fontSize * 4);
    else if (x > sc.scrollLeft + textW - this.fontSize * 2) sc.scrollLeft = x - textW + this.fontSize * 6;
    this.requestDraw();
  }

  // ── editing primitives ─────────────────────────────────────────────────────
  insertText(text, group = 'type') {
    if (!text) return;
    text = text.replace(/\r\n?/g, '\n');
    const from = Pos.min(this.sel.anchor, this.sel.head), to = Pos.max(this.sel.anchor, this.sel.head);
    const end = this.buf.replace(from, to, text, { ...this.sel }, Pos.eq(from, to) && text.length === 1 ? group : null);
    this.setSelection(end);
  }

  // (v253-pre24; Chip, 16 Dec 2026: "We need overstrike as well as insert mode. This is usually toggled by the Ins key.")
  // OVERSTRIKE: what is typed takes the place of the characters under and after the caret, to the end of the line (past
  // it, it is added), so nothing on the line moves - a label typed into a drawing. Backspace then steps back and
  // leaves a blank where the character was (at the line's end it takes the character away). With a selection, a new
  // line, a paste or Tab, typing is as ever.
  setOverwrite(on) { this.overwrite = !!on; this._resetBlink(); this._fire('cursor'); }
  typeText(text) {
    if (!text) return;
    if (!this.overwrite || this.hasSelection || /[\r\n]/.test(text)) return this.insertText(text);
    const h = this.buf.clip(this.sel.head), len = this.buf.lines[h.line].length, to = { line: h.line, ch: Math.min(len, h.ch + text.length) };
    this.setSelection(this.buf.replace(h, to, text, { ...this.sel }, text.length === 1 ? 'type' : null));
  }

  deleteRange(from, to) {
    if (Pos.eq(from, to)) return;
    const a = Pos.min(from, to), b = Pos.max(from, to);
    this.buf.replace(a, b, '', { ...this.sel }, null);
    this.setSelection(a);
  }

  undo() { const s = this.buf.undo(); if (s) this.setSelection(s.anchor, s.head); }
  redo() { const s = this.buf.redo(); if (s) this.setSelection(s.anchor, s.head); }
  selectAll() {
    const last = this.buf.lineCount - 1;
    this.setSelection({ line: 0, ch: 0 }, { line: last, ch: this.buf.lines[last].length });
  }

  // ── movement ───────────────────────────────────────────────────────────────
  _wordAt(pos) {
    const t = this.buf.lines[pos.line];
    const isW = c => /[A-Za-z0-9_]/.test(c);
    let a = pos.ch, b = pos.ch;
    if (!isW(t[a] || '') && a > 0 && isW(t[a - 1])) a--, b--;
    if (!isW(t[a] || '')) return { from: pos, to: { line: pos.line, ch: Math.min(t.length, pos.ch + 1) } };
    while (a > 0 && isW(t[a - 1])) a--;
    while (b < t.length && isW(t[b])) b++;
    return { from: { line: pos.line, ch: a }, to: { line: pos.line, ch: b } };
  }

  _moveH(pos, dir, byWord) {
    const lines = this.buf.lines;
    let { line, ch } = pos;
    if (!byWord) {
      ch += dir;
      if (ch < 0) { if (line > 0) { line--; ch = lines[line].length; } else ch = 0; }
      else if (ch > lines[line].length) { if (line < lines.length - 1) { line++; ch = 0; } else ch = lines[line].length; }
      return { line, ch };
    }
    const t = lines[line];
    const cls = c => (c === undefined ? -1 : /\s/.test(c) ? 0 : /[A-Za-z0-9_]/.test(c) ? 1 : 2);
    if (dir < 0) {
      if (ch === 0) return line > 0 ? { line: line - 1, ch: lines[line - 1].length } : pos;
      while (ch > 0 && cls(t[ch - 1]) === 0) ch--;
      const k = cls(t[ch - 1]);
      while (ch > 0 && cls(t[ch - 1]) === k) ch--;
    } else {
      if (ch === t.length) return line < lines.length - 1 ? { line: line + 1, ch: 0 } : pos;
      const k = cls(t[ch]);
      while (ch < t.length && cls(t[ch]) === k) ch++;
      while (ch < t.length && cls(t[ch]) === 0) ch++;
    }
    return { line, ch };
  }

  _moveV(pos, dLines) {
    const xs0 = this.layout(pos.line).xs;
    if (this.goalX == null) this.goalX = xs0[pos.ch];
    const line = Math.max(0, Math.min(this.buf.lineCount - 1, pos.line + dLines));
    if (line === pos.line) return dLines < 0 ? { line, ch: 0 } : { line, ch: this.buf.lines[line].length };
    const xs = this.layout(line).xs;
    let ch = xs.length - 1;
    for (let c = 0; c < xs.length - 1; c++) if ((xs[c] + xs[c + 1]) / 2 > this.goalX) { ch = c; break; }
    return { line, ch };
  }

  _move(newHead, extend, keepGoal = false) {
    this.setSelection(extend ? this.sel.anchor : newHead, newHead, keepGoal);
  }

  // ── indentation ────────────────────────────────────────────────────────────
  _selectedLineRange() {
    const a = Pos.min(this.sel.anchor, this.sel.head), b = Pos.max(this.sel.anchor, this.sel.head);
    let last = b.line;
    if (b.ch === 0 && b.line > a.line) last--;
    return [a.line, last];
  }

  indentLines(dir) {
    const [l0, l1] = this._selectedLineRange();
    const edits = [];
    const unit = ' '.repeat(this.indentUnit);
    for (let l = l0; l <= l1; l++) {
      const t = this.buf.lines[l];
      if (dir > 0) { if (t.length) edits.push({ from: { line: l, ch: 0 }, to: { line: l, ch: 0 }, text: unit }); }
      else {
        const m = /^( {1,2}|\t)/.exec(t);
        if (m) edits.push({ from: { line: l, ch: 0 }, to: { line: l, ch: m[0].length }, text: '' });
      }
    }
    if (!edits.length) return;
    const before = { ...this.sel };
    const shift = (p) => {
      const e = edits.find(e => e.from.line === p.line);
      if (!e) return p;
      const delta = dir > 0 ? this.indentUnit : -(e.to.ch);
      return { line: p.line, ch: Math.max(0, p.ch + delta) };
    };
    const after = { anchor: shift(this.sel.anchor), head: shift(this.sel.head) };
    this.buf.replaceMany(edits, before, after);
    this.setSelection(after.anchor, after.head);
  }

  _newline() {
    const head = Pos.min(this.sel.anchor, this.sel.head);
    const t = this.buf.lines[head.line];
    let indent = /^[ \t]*/.exec(t)[0];
    if (indent.length > head.ch) indent = indent.slice(0, head.ch);
    const first = (/^\s*([A-Za-z_]+)/.exec(t.slice(0, head.ch)) || [])[1]?.toLowerCase();
    const opens = ['if', 'ifnot', 'elseif', 'elseifnot', 'else', 'repeat', 'case', 'case_fast'];
    if (first && opens.includes(first) && head.ch >= t.trimEnd().length) indent += ' '.repeat(this.indentUnit);
    if (first && /^(pub|pri)$/.test(first) && /^(pub|pri)\b/i.test(t)) indent = ' '.repeat(this.indentUnit);
    this.insertText('\n' + indent, null);
  }

  // ── find ───────────────────────────────────────────────────────────────────
  setFindQuery(q) { this.findQuery = q; this.requestDraw(); }
  setFindCase(on) { this.findCase = !!on; this.requestDraw(); }
  setFindWord(on) { this.findWord = !!on; this.requestDraw(); }
  _fold(t) { return this.findCase ? t : t.toLowerCase(); }
  // start columns of every non-overlapping match of q in one line, honoring
  // match case and whole word (a word match has no letter, digit or _ touching it)
  _matchesIn(line, q) {
    const out = [];
    if (!q) return out;
    const t = this._fold(line), ql = this._fold(q), w = /[A-Za-z0-9_]/;
    for (let p = t.indexOf(ql); p >= 0; ) {
      if (!this.findWord || (!w.test(line[p - 1] || '') && !w.test(line[p + q.length] || ''))) { out.push(p); p = t.indexOf(ql, p + ql.length); }
      else p = t.indexOf(ql, p + 1);
    }
    return out;
  }
  // every match of q: [{ line, ch }] in document order, non-overlapping
  findAll(q = this.findQuery) {
    const out = [];
    if (!q) return out;
    this.buf.lines.forEach((l, li) => { for (const p of this._matchesIn(l, q)) out.push({ line: li, ch: p }); });
    return out;
  }
  findNext(q = this.findQuery, backwards = false) {
    if (!q) return false;
    this.findQuery = q;
    const lines = this.buf.lines, n = lines.length;
    const start = backwards ? Pos.min(this.sel.anchor, this.sel.head) : Pos.max(this.sel.anchor, this.sel.head);
    for (let k = 0; k <= n; k++) {
      const li = backwards ? (start.line - k + n * 2) % n : (start.line + k) % n;
      const ms = this._matchesIn(lines[li], q);
      let p;
      if (!backwards) p = k === 0 ? ms.find(m => m >= start.ch) : (k === n ? ms.find(m => m < start.ch) : ms[0]);
      else p = k === 0 ? ms.filter(m => m < start.ch).pop() : (k === n ? ms.filter(m => m >= start.ch).pop() : ms[ms.length - 1]);
      if (p !== undefined) {
        this.setSelection({ line: li, ch: p }, { line: li, ch: p + q.length });
        return true;
      }
    }
    return false;
  }
  // replace the selected match (if the selection is one) and move on to the next
  replaceNext(q, r) {
    if (!q) return false;
    const a = Pos.min(this.sel.anchor, this.sel.head), b = Pos.max(this.sel.anchor, this.sel.head);
    if (a.line === b.line && b.ch - a.ch === q.length && this._matchesIn(this.buf.lines[a.line], q).includes(a.ch)) {
      const end = this.buf.replace(a, b, r, { ...this.sel }, null);
      this.setSelection(end);
    }
    return this.findNext(q);
  }
  // replace every match as one undo step; returns how many
  replaceAll(q, r) {
    const hits = this.findAll(q);
    if (!hits.length) return 0;
    const edits = hits.map(h => ({ from: h, to: { line: h.line, ch: h.ch + q.length }, text: r }));
    const first = hits[0], after = { line: first.line, ch: first.ch + r.length };
    this.buf.replaceMany(edits, { ...this.sel }, { anchor: after, head: after });
    this.setSelection(after);
    return hits.length;
  }

  // ── zoom ───────────────────────────────────────────────────────────────────
  setFontSize(px) {
    const keep = this.lineAtY(this.scroller.scrollTop);
    this.fontSize = Math.max(7, Math.min(48, Math.round(px * 2) / 2));
    this._measureFont(); this._relayoutAll();
    this._fitDiagrams();
    this.scroller.scrollTop = this.tops[keep];
    this._fire('zoom');
  }
  zoom(delta) { this.setFontSize(this.fontSize + delta); }

  // ── input handlers ─────────────────────────────────────────────────────────
  _onInput(e) {
    if (e.isComposing) return;
    const v = this.ta.value;
    this.ta.value = '';
    if (v) this.typeText(v);
  }

  // (lane 2: the code's own menu - src/values.js - cuts and copies as the keys do) WHAT Ctrl+C TAKES: the selected text, or with nothing selected the cursor's whole
  // line (copyText); and the taking of it out for Ctrl+X (cutCopied)
  copyText() { const text = this.selectionText; return text ? { text, lineMode: false } : { text: this.buf.lines[this.sel.head.line] + '\n', lineMode: true }; }
  cutCopied(t) {
    if (t.lineMode) {
      const l = this.sel.head.line, n = this.buf.lineCount;
      const from = l < n - 1 ? { line: l, ch: 0 } : { line: Math.max(0, l - 1), ch: l > 0 ? this.buf.lines[l - 1].length : 0 };
      const to = l < n - 1 ? { line: l + 1, ch: 0 } : { line: l, ch: this.buf.lines[l].length };
      this.deleteRange(from, to);
    } else this.deleteRange(this.sel.anchor, this.sel.head);
  }
  _onCopy(e, cut) {
    e.preventDefault();
    const t = this.copyText();
    e.clipboardData.setData('text/plain', t.text);
    if (cut) this.cutCopied(t);
  }

  _onPaste(e) {
    e.preventDefault();
    const t = e.clipboardData.getData('text/plain');
    if (t) this.insertText(t, null);
  }

  _onKeyDown(e) {
    this.hideTip();
    if (e.isComposing) return;
    if (this.commandHook && this.commandHook(e)) { e.preventDefault(); return; }
    const ctrl = e.ctrlKey || e.metaKey, shift = e.shiftKey;
    const head = this.sel.head;
    const lines = this.buf.lines;
    let handled = true;

    switch (e.key) {
      case 'ArrowLeft':
        if (this.hasSelection && !shift && !ctrl) this._move(Pos.min(this.sel.anchor, head), false);
        else this._move(this._moveH(head, -1, ctrl || e.altKey), shift);
        break;
      case 'ArrowRight':
        if (this.hasSelection && !shift && !ctrl) this._move(Pos.max(this.sel.anchor, head), false);
        else this._move(this._moveH(head, 1, ctrl || e.altKey), shift);
        break;
      case 'ArrowUp':
        if (ctrl) { this.scroller.scrollTop -= this._lineHeight(head.line); break; }
        this._move(this._moveV(head, -1), shift, true); break;
      case 'ArrowDown':
        if (ctrl) { this.scroller.scrollTop += this._lineHeight(head.line); break; }
        this._move(this._moveV(head, 1), shift, true); break;
      case 'PageUp': case 'PageDown': {
        const dir = e.key === 'PageUp' ? -1 : 1;
        const h = this.scroller.clientHeight * 0.9;
        const y = this.tops[head.line] + dir * h;
        if (this.goalX == null) this.goalX = this.layout(head.line).xs[head.ch];
        const line = this.lineAtY(Math.max(0, y));
        this.scroller.scrollTop += dir * h;
        const goal = this.goalX;
        const p = this.posFromXY(goal, this.tops[line] + 1);
        this.goalX = goal;
        this._move(p, shift, true);
        break;
      }
      case 'Home': {
        if (ctrl) { this._move({ line: 0, ch: 0 }, shift); break; }
        const ind = /^[ \t]*/.exec(lines[head.line])[0].length;
        this._move({ line: head.line, ch: head.ch === ind ? 0 : ind }, shift); break;
      }
      case 'End':
        if (ctrl) { const l = lines.length - 1; this._move({ line: l, ch: lines[l].length }, shift); break; }
        this._move({ line: head.line, ch: lines[head.line].length }, shift); break;
      case 'Insert':
        if (shift || ctrl || e.altKey) { handled = false; break; }
        this.setOverwrite(!this.overwrite); break;
      case 'Backspace':
        if (this.overwrite && !this.hasSelection && !ctrl && !e.altKey && head.ch > 0 && head.ch < lines[head.line].length) { this.setSelection(this.buf.replace({ line: head.line, ch: head.ch - 1 }, head, ' ', { ...this.sel }, null)); this._move({ line: head.line, ch: head.ch - 1 }, false); break; }
        if (this.hasSelection) this.deleteRange(this.sel.anchor, head);
        else this.deleteRange(this._moveH(head, -1, ctrl || e.altKey), head);
        break;
      case 'Delete':
        if (this.hasSelection) this.deleteRange(this.sel.anchor, head);
        else this.deleteRange(head, this._moveH(head, 1, ctrl || e.altKey));
        break;
      case 'Enter': this._newline(); break;
      case 'Tab':
        if (shift) this.indentLines(-1);
        else if (this.hasSelection && this.sel.anchor.line !== head.line) this.indentLines(1);
        else {
          const from = Pos.min(this.sel.anchor, head);
          const col = from.ch;
          this.insertText(' '.repeat(this.indentUnit - (col % this.indentUnit)), null);
        }
        break;
      default:
        handled = false;
    }

    if (!handled && ctrl && !e.altKey) {
      handled = true;
      const k = e.key.toLowerCase();
      if (k === 'a') this.selectAll();
      else if (k === 'z' && !shift) this.undo();
      else if ((k === 'z' && shift) || k === 'y') this.redo();
      else if (e.code === 'Equal' || e.code === 'NumpadAdd') this.zoom(1);
      else if (e.code === 'Minus' || e.code === 'NumpadSubtract') this.zoom(-1);
      else if (e.code === 'Digit0' || e.code === 'Numpad0') this.setFontSize(15);
      else handled = false;     // let copy/cut/paste reach the textarea
    }
    if (handled) e.preventDefault();
  }

  _onWheel(e) {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const up = e.deltaY < 0;
    this.zoom(up ? 0.5 : -0.5);
  }

  // the colour a kind of diagram character has in a comment (1 a wire, 2 a component, 3 a waveform, 4 a box): its own of Styles, or the comment's
  diagramInk(kind, doc) { const th = this.theme, own = th.diagramKinds && th.diagramKinds[kind]; if (own) return own.color; const st = th.styles[doc ? 'docComment' : 'comment'] || th.styles.text; return this._flat(st.fill || th.styles.text.fill); }
  // the cell under the mouse - { line, ch } - or null where there is no character (past a line's end, under the last line)
  _cellAt(e) {
    const r = this.scroller.getBoundingClientRect(), x = e.clientX - r.left + this.scroller.scrollLeft - this.gutterW - this.padLeft, y = e.clientY - r.top + this.scroller.scrollTop;
    if (x < 0 || y < 0 || e.clientX - r.left < this.gutterW || y >= this.tops[this.buf.lineCount]) return null;
    const line = this.lineAtY(y); if (line < 0 || line >= this.buf.lineCount) return null;
    const { xs } = this.layout(line); for (let c = 0; c < xs.length - 1; c++) if (x >= xs[c] && x < xs[c + 1]) return { line, ch: c };
    return null;
  }
  _mousePos(e) {
    const r = this.scroller.getBoundingClientRect();
    const x = e.clientX - r.left + this.scroller.scrollLeft - this.gutterW - this.padLeft;
    const y = e.clientY - r.top + this.scroller.scrollTop;
    return this.posFromXY(x, Math.max(0, y));
  }

  // ── hover tooltips ─────────────────────────────────────────────────────────
  tokenAt(x, y) {
    if (y < 0 || y >= this.tops[this.lex.length]) return null;
    const line = this.lineAtY(y);
    const { xs } = this.layout(line);
    let c = -1;
    for (let i = 0; i < xs.length - 1; i++) if (x >= xs[i] && x < xs[i + 1]) { c = i; break; }
    if (c < 0) return null;
    const tok = this.lex[line].tokens.find(t => c >= t.s && c < t.e);
    return tok ? { line, tok, ch: c } : null;
  }

  _hoverMove(e) {
    if (!this.hover) return;
    const r = this.scroller.getBoundingClientRect();
    // (lane 2, rule D: A HOVER SAYS WHAT A PRESS WILL DO - the gutter said nothing: that a press on a line's number is its breakpoint, Shift a watch mark, the
    // right button its cogs and rule, was known from the guide only.) The gutter's tip: what the line has, and what each press does there.
    if (this._gutHot) { const line = this.lineAtY(e.clientY - r.top + this.scroller.scrollTop), key = 'g:' + line + ':' + (this.breakpoints.has(line) ? 'b' : this.watches.has(line) ? 'w' : ''); if (key === this._tipKey) return; this._tipKey = key; this.hideTip(true); clearTimeout(this._tipTimer);
      this._tipTimer = setTimeout(() => { if (this._gutHot && this._tipKey === key && !this._bpMenu) this._showGutterTip(line); }, 380); return; }
    if (this.valuesMode) { const bx = e.clientX - r.left, q = this._valueAt(bx, e.clientY - r.top);      // (lane 2) a value's box: its own tip
      if (q) { const key = this._boxKey(q, bx); if (key === this._tipKey) return; this._tipKey = key; this.hideTip(true); this._boxTip = false; clearTimeout(this._tipTimer);
        this._tipTimer = setTimeout(() => { const m = this._mouseAt, q2 = m && this._valueAt(m.x, m.y); if (q2 && this._boxKey(q2, m.x) === key) this._showBoxTip(q2, m.x); }, 380); return; }
      this._boxTip = false; }
    const x = e.clientX - r.left + this.scroller.scrollLeft - this.gutterW - this.padLeft;
    const y = e.clientY - r.top + this.scroller.scrollTop;
    const hit = this.tokenAt(x, y);
    const key = hit ? hit.line + ':' + hit.tok.s + (hit.tok.k === 'string' ? ':' + hit.ch : '') : '';   // inside a string, each character is its own hover
    if (key === this._tipKey) return;
    this._tipKey = key;
    this.hideTip(true);
    if (!hit || hit.tok.k === 'comment' || hit.tok.k === 'docComment' || hit.tok.k === 'punct' || hit.tok.k === 'operator') return;
    clearTimeout(this._tipTimer);
    this._tipTimer = setTimeout(() => this._showTip(hit), 380);
  }

  _showTip(hit) {
    const { line, tok, ch } = hit;
    let info;
    // while the program runs in the simulator (or is stopped), a name's current value comes first; it may
    // arrive a moment later (a Promise), and is dropped if the mouse has moved on by then
    try { info = this.debugValue && this.debugValue(line, this.buf.lines[line].slice(tok.s, tok.e), { ch: ch ?? tok.s, s: tok.s, e: tok.e, kind: tok.k, instr: (this.lex[line].tokens || []).some(t => t.k === 'pasmInstr') }); } catch (err) { console.warn(err); info = null; }
    if (info && typeof info.then === 'function') {
      const key = this._tipKey, text = this.text;
      // a live value (the program is running): ask again about ten times a second while the tip stays up
      const poll = p => p.then(v => {
        if (this._tipKey !== key || this.text !== text) return;
        this._placeTip(hit, v || this._staticTip(line, tok), true);
        if (v && v.live) { clearTimeout(this._tipPoll); this._tipPoll = setTimeout(() => {
          if (this._tipKey !== key || this.tip.hidden) return;
          let next; try { next = this.debugValue(line, this.buf.lines[line].slice(tok.s, tok.e), { ch: ch ?? tok.s, s: tok.s, e: tok.e, kind: tok.k, instr: (this.lex[line].tokens || []).some(t => t.k === 'pasmInstr') }); } catch (err) { return; }
          if (next && typeof next.then === 'function') poll(next);
        }, 100); }
      }, () => { if (this._tipKey === key) this._placeTip(hit, this._staticTip(line, tok)); });
      poll(info);
      return;
    }
    this._placeTip(hit, info || this._staticTip(line, tok));
  }

  _staticTip(line, tok) {
    try { return this.hover.info(line, tok); } catch (err) { console.warn(err); return null; }
  }

  _placeTip({ line, tok }, info, again) {
    if (!info) return;
    // a refreshed live value keeps the tip where it is, and never lets it shrink (so it doesn't jitter)
    const wasUp = again && !this.tip.hidden, oldL = this.tip.style.left, oldW = wasUp ? this.tip.offsetWidth : 0;
    this.tip.style.minWidth = oldW ? oldW + 'px' : '';
    const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const st = this.style(this.kindOf(tok)), f = st.fill || this.theme.styles.text.fill;
    const color = String(Array.isArray(f) ? f[Math.floor((f.length - 1) / 2)] : f).split('@')[0];
    this.tip.innerHTML = `<div class="s2e-tip-title" style="color:${color}">${esc(info.title)}</div>` +
      (info.detail || []).filter(Boolean).map(d => `<div class="s2e-tip-detail">${esc(d)}</div>`).join('') +
      (info.note ? `<div class="s2e-tip-note">${esc(info.note)}</div>` : '');
    this.tip.hidden = false;
    // place just below the word, kept inside the editor
    const sTop = this.scroller.scrollTop, sLeft = this.scroller.scrollLeft;
    const xs = this.layout(line).xs;
    let x = this.gutterW + this.padLeft - sLeft + xs[tok.s];
    let y = this.tops[line + 1] - sTop + 4;
    const tw = this.tip.offsetWidth, th = this.tip.offsetHeight;
    if (x + tw > this.viewW - 8) x = Math.max(this.gutterW, this.viewW - 8 - tw);
    if (y + th > this.viewH - 8) y = this.tops[line] - sTop - th - 4;
    this.tip.style.left = wasUp && parseFloat(oldL) + tw <= this.viewW - 8 ? oldL : Math.round(x) + 'px';
    this.tip.style.top = Math.round(y) + 'px';
  }

  hideTip(keepKey = false) {
    clearTimeout(this._tipTimer); clearTimeout(this._tipPoll);
    if (!keepKey) this._tipKey = '';
    this._boxTip = false;
    if (!this.tip.hidden) this.tip.hidden = true;
  }

  _onMouseDown(e) {
    this.hideTip();
    if (e.button !== 0) return;
    // clicks on the scrollbars should scroll, not move the cursor
    const r = this.scroller.getBoundingClientRect();
    if (e.clientX - r.left >= this.scroller.clientWidth || e.clientY - r.top >= this.scroller.clientHeight) return;
    e.preventDefault();
    { const v = this._valueAt(e.clientX - r.left, e.clientY - r.top); if (v) { if (this.onValueClick) this.onValueClick(v.k, v.cx && e.clientX - r.left < v.cx ? 'count' : null, { x: e.clientX, y: e.clientY }); return; } }      // (v227) a click on a value's box in the Values mode: decimal <-> hex
    // (lane 2, rules C and F: ONE GESTURE MEANS ONE THING - only the first press of a quick two was the breakpoint's; the second fell through to the code and
    // selected a word of that line, the third the whole line.) EVERY PRESS IN THE GUTTER IS THE BREAKPOINT'S: two quick presses set it and take it off again.
    if (e.clientX - r.left < this.gutterW) {     // gutter: toggle a breakpoint
      const line = this.lineAtY(e.clientY - r.top + this.scroller.scrollTop);
      if (line >= 0 && line < this.buf.lineCount) { if (e.shiftKey) { const r = this.toggleWatch(line); if (typeof r === 'string' && this.onWatchRefused) this.onWatchRefused(r); } else this.toggleBreakpoint(line); }      // (Shift: a watch mark)
      return;
    }
    // (v256-pre12) the live schematic: a press on a button or a switch drawn in it works the part, and moves no cursor
    { const L = this.liveSchematic && !this.plain ? this.liveSchematic() : null, at = L && L.hit ? this._cellAt(e) : null;
      if (at && L.hit(at.line, at.ch, 'down', e)) { const mv = ev => { const L3 = this.liveSchematic && this.liveSchematic(); if (L3 && L3.drag) L3.drag(ev); };      // (v257-pre14: a drawn pot is turned by a drag)
        window.addEventListener('mousemove', mv, true);
        const up = () => { window.removeEventListener('mouseup', up, true); window.removeEventListener('mousemove', mv, true); const L2 = this.liveSchematic && this.liveSchematic(); if (L2 && L2.hit) L2.hit(at.line, at.ch, 'up'); else if (L.hit) L.hit(at.line, at.ch, 'up'); };
        window.addEventListener('mouseup', up, true); return; } }
    this.focus();
    const pos = this._mousePos(e);
    if ((e.ctrlKey || e.metaKey) && e.detail === 1 && !e.shiftKey && this.onCtrlClick && this.onCtrlClick(pos)) return;   // (the app opens objects)
    let anchorRange = null;
    if (e.detail === 2) {
      const w = this._wordAt(pos); anchorRange = w;
      this.setSelection(w.from, w.to);
    } else if (e.detail >= 3) {
      const from = { line: pos.line, ch: 0 }, to = pos.line + 1 < this.buf.lineCount ? { line: pos.line + 1, ch: 0 } : { line: pos.line, ch: this.buf.lines[pos.line].length };
      anchorRange = { from, to };
      this.setSelection(from, to);
    } else if (e.shiftKey) this.setSelection(this.sel.anchor, pos);
    else this.setSelection(pos);

    const move = ev => {
      const sc = this.scroller, rr = sc.getBoundingClientRect();
      if (ev.clientY < rr.top) sc.scrollTop -= (rr.top - ev.clientY);
      else if (ev.clientY > rr.bottom) sc.scrollTop += (ev.clientY - rr.bottom);
      const p = this._mousePos(ev);
      if (anchorRange) {
        if (Pos.cmp(p, anchorRange.from) < 0) this.setSelection(anchorRange.to, p);
        else this.setSelection(anchorRange.from, Pos.max(p, anchorRange.to));
      } else this.setSelection(this.sel.anchor, p);
    };
    const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  }
}
