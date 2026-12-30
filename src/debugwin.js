// ─────────────────────────────────────────────────────────────────────────────
//  DEBUG display windows: lines that start with a backtick (from a real P2 via
//  the Terminal, or from the Virtual P2) create and feed floating windows that
//  follow PNut v55's DebugDisplayUnit behaviour. Window types live in
//  DebugDisplays.types (TERM, SCOPE, PLOT so far); the rest show a placeholder.
// ─────────────────────────────────────────────────────────────────────────────
class DebugDisplays {
  // label: whose windows these are ("P2" for the board, "Virtual P2" for the simulator), shown AFTER each title (it was before: titleOf, below).
  static titleOf(label, title) { return title + (label ? ' \u00b7 ' + label : ''); }
  // Each P2 has its own set, so a window name - "debugger 0" above all - can't be taken by the other P2 (v140:
  // a breakpoint in cog 0 on both used ONE debugger window, answering whichever P2 broke first, and each P2's Stop
  // closed the other's windows). Sets made with the same `shared` float in one layer: one stacking order, one
  // placement of new windows, the layer hidden only when every set is empty.
  constructor(layer, { label = '', shared = null } = {}) {
    this.layer = layer;                       // positioned element the windows float in
    this.wins = new Map();                    // lower-case name -> window
    this.label = label;
    this.shared = shared || { z: 10, cascade: 0, place: null, sets: [] };
    this.shared.sets.push(this);
  }

  // one complete received line (without CR/LF); returns true if it was a display command
  line(text) {
    const at = text.indexOf('`');
    if (at < 0) return false;
    const els = DebugDisplays.tokenize(text.slice(at + 1));
    if (!els.length) return true;
    const first = els[0];
    if (first.t === 'word' && DebugDisplays.ALL_TYPES.includes(first.v.toUpperCase()) && els[1] && els[1].t === 'word') {
      this.create(first.v.toUpperCase(), els[1].v, els.slice(2));
      return true;
    }
    // (v244-pre10; Chip, 10 Dec 2026: "Would it be possible to make the "mon" terminal window not actually appear, but be able
    // to receive the values?") TWO NAMES NEED NO WINDOW: AIWAIT and AIPOLL. A program asks them for a key without opening
    // anything - debug(`aiwait `pc_key(@v)) - and nothing appears on the screen. AIWAIT is HELD until an AI has an answer queued;
    // AIPOLL is answered at once, with the AI's next answer or 0. (A window a program opens under one of these names is an
    // ordinary window, and is asked as before.)
    if (first.t === 'word' && /^(aiwait|aipoll)$/i.test(first.v) && !this.wins.has(first.v.toLowerCase())) {
      const le = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255], held = /^aiwait$/i.test(first.v);
      const stub = { name: first.v, pcReply: (kind, set) => { if (set.aiKeys && set.aiKeys.length) { set.aiAnswered = (set.aiAnswered || 0) + 1; return le(set.aiKeys.shift() >>> 0); } return le(0); } };
      for (const e of els.slice(1)) { if (e.t !== 'word' || e.v.toUpperCase() !== 'PC_KEY') continue;
        if (held && !(this.aiKeys && this.aiKeys.length)) { (this.aiHeld || (this.aiHeld = [])).push(stub); continue; }
        const b = stub.pcReply('PC_KEY', this); if (this.reply) try { this.reply(b); } catch (err) { console.warn('DEBUG PC reply', err); } }
      return true;
    }
    // one or more window names, then the data for all of them
    const targets = [];
    let i = 0;
    while (i < els.length && els[i].t === 'word' && this.wins.has(els[i].v.toLowerCase())) targets.push(this.wins.get(els[i++].v.toLowerCase()));
    const rest = els.slice(i);
    let close = false;
    const pc = [];                            // (PC_KEY / PC_MOUSE in the line, in order: each window named answers each, v155)
    const data = rest.filter(e => { if (e.t !== 'word') return true; const u = e.v.toUpperCase(); if (u === 'CLOSE') { close = true; return false; } if (u === 'PC_KEY' || u === 'PC_MOUSE') { pc.push(u); return false; } return true; });
    for (const w of targets) {
      try { w.update(new DebugDisplays.Reader(data)); } catch (e) { console.warn('DEBUG window', w.name, e); }
      w.dirty();
      for (const u of pc) {
        // (v244-pre8; Chip, 10 Dec 2026: "You should respond. No need for a timeout and carry on.") A HELD REQUEST: PC_KEY asked of a
        // window named AIWAIT is answered only when an AI has an answer queued (real_board type) - the debugger waits for its
        // four bytes with no timeout, so the program stands at that line, asking ONCE, until the AI answers. (It asked again and
        // again before, 570 lines a second, for want of a way to wait.) Any other window is answered at once, as ever.
        if (u === 'PC_KEY' && w.name && String(w.name).toLowerCase() === 'aiwait' && !(this.aiKeys && this.aiKeys.length)) { (this.aiHeld || (this.aiHeld = [])).push(w); continue; }
        const b = w.pcReply(u, this); if (this.reply) try { this.reply(b); } catch (e) { console.warn('DEBUG PC reply', e); }
      }
      if (close) this.close(w);
    }
    return true;
  }

  create(type, name, els) {
    const key = name.toLowerCase();
    if (this.wins.has(key) || this.wins.size >= 32) return;         // PNut drops these
    const Cls = DebugDisplays.types[type] || DebugDisplays.Placeholder;
    const w = new Cls(this, type, name);
    w.configure(new DebugDisplays.Reader(els));
    this.wins.set(key, w);
    this.mount(w);
    w.dirty();
  }

  mount(w) {
    const el = document.createElement('div');
    el.className = 'dbgwin';
    el.innerHTML = `<div class="dbgwin-title"><span></span><button title="Close">✕</button></div>`;
    // (lane 4; his word of 24 Dec 23:21: "I understand now. Make the change.") THE NAME FIRST: "myplot - PLOT · Virtual P2", as PNut's own "MyScope - SCOPE"
    // begins - whose display it is comes after. A narrow display cuts its title at the end: what was cut was the name, and five displays all began alike.
    el.querySelector('span').textContent = DebugDisplays.titleOf(this.label, w.title || `${w.type} ${w.name}`);
    el.querySelector('span').title = el.querySelector('span').textContent;      // (v260-pre40: a narrow display cuts its title with dots - the whole of it under the pointer)
    // (lane 4, STYLE-GUIDE 11 D and M) ... and under the pointer ANYWHERE ON THE BAR: a display as narrow as its picture (60 px) has no room for its title
    // at all beside the three buttons - there was nothing to point at, and with five displays open two of them had no name to be told by
    el.querySelector('.dbgwin-title').title = el.querySelector('span').textContent;
    el.appendChild(w.canvas);
    w.el = el;
    const lw = this.layer.clientWidth || innerWidth, lh = this.layer.clientHeight || innerHeight;
    const ww = w.w + 2, wh = w.h + 26;
    let x, y;
    if (w.pos) [x, y] = [DebugDisplays.BASE[0] + w.pos[0], DebugDisplays.BASE[1] + w.pos[1]];   // POS counts from the same corner as unplaced windows
    else {
      // side by side from the top right, wrapping to a new row when the screen is full
      const sh = this.shared, p = sh.place || (sh.place = { x: DebugDisplays.BASE[0], y: DebugDisplays.BASE[1], row: 0 });
      // a window that nearly fits beside the last one goes against the right edge, overlapping it a little, rather
      // than to a row of its own (two 984-pixel debugger windows - the board's and the Virtual P2's - on a 1920
      // screen: side by side, 84 pixels shared, v141)
      const right = lw - 16 - ww;
      if (p.x + ww > lw - 16 && p.x > DebugDisplays.BASE[0] && right >= DebugDisplays.BASE[0] && p.x - right <= ww / 3) p.x = right;
      else if (p.x + ww > lw - 16 && p.x > DebugDisplays.BASE[0]) { p.x = DebugDisplays.BASE[0]; p.y += p.row + 12; p.row = 0; }
      // a row that would run off the bottom: cascade from the top left, each one 32 pixels on (it used to start at
      // an offset of 0 - right on the first window)
      if (p.y + wh > lh) { const k = (sh.cascade++ % 8) + 1; p.x = DebugDisplays.BASE[0] + k * 32; p.y = DebugDisplays.BASE[1] + k * 32; p.row = 0; }
      x = p.x; y = p.y;
      // never exactly on an open window (of either P2): step on by 32 until the corner is free
      const taken = (x, y) => sh.sets.some(d => [...d.wins.values()].some(o => o.el && Math.abs(o.el.offsetLeft - x) < 16 && Math.abs(o.el.offsetTop - y) < 16));
      for (let i = 0; i < 8 && taken(x, y); i++) { x += 32; y += 32; }
      p.x = x + ww + 12; p.y = y; p.row = Math.max(p.row, wh);
    }
    x = Math.max(0, Math.min(x, lw - 120)); y = Math.max(0, Math.min(y, lh - 60));
    el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.zIndex = ++this.shared.z;
    el.addEventListener('pointerdown', () => { el.style.zIndex = ++this.shared.z; });
    el.querySelector('button').addEventListener('click', () => this.close(w));
    // drag by the title bar
    el.querySelector('.dbgwin-title').addEventListener('pointerdown', e => {
      if (e.target.tagName === 'BUTTON') return;
      e.preventDefault();
      const x0 = e.clientX - el.offsetLeft, y0 = e.clientY - el.offsetTop;
      const move = ev => { el.style.left = Math.max(0, ev.clientX - x0) + 'px'; el.style.top = Math.max(0, ev.clientY - y0) + 'px'; };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    });
    this.layer.appendChild(el);
    this.layer.hidden = false;
  }

  close(w) {
    if (w.dbg) { try { w.dbg.reset(); } catch {} }      // a debugger window: stop its timers
    if (w.el) w.el.remove();
    this.wins.delete(w.name.toLowerCase());
    if (this.shared.sets.every(d => !d.wins.size)) this.layer.hidden = true;
  }
  // this set's windows only (the other P2's stay); placement starts over once no set has a window
  // the held requests an AI's queued answers can now meet, oldest first (real_board type calls this)
  answerHeld() { let n = 0; while (this.aiHeld && this.aiHeld.length && this.aiKeys && this.aiKeys.length) { const w = this.aiHeld.shift(), b = w.pcReply('PC_KEY', this); n++; if (this.reply) try { this.reply(b); } catch (e) { console.warn('DEBUG PC reply', e); } } return n; }
  closeAll() { this.aiHeld = []; for (const w of [...this.wins.values()]) this.close(w); if (this.shared.sets.every(d => !d.wins.size)) { this.shared.cascade = 0; this.shared.place = null; } }
}

// show text from a LineSplitter in a <pre>, with the window commands hidden or dimmed
// other pins' serial lines are kept between \x03 and \x04 the same way
DebugDisplays.render = function (el, text, showCommands, showOthers = false) {
  const a = text.indexOf('\x01'), b = text.indexOf('\x02');
  if (b >= 0 && (a < 0 || b < a)) text = text.slice(b + 1);            // a command cut off at the front
  if (!showOthers) text = text.replace(/(?<=^|\n)\x03[^\x04]*\x04\n/g, '');
  if (!showCommands) text = text.replace(/(?<=^|\n)\x01[^\x02]*\x02\n/g, '').replace(/\x01[^\x02]*\x02/g, '');
  // (v250-pre5; owed since v244) A RUN OF THE SAME REQUEST IS ONE LINE: a program that asks a window for a key every loop sends
  // `mon PC_KEY twenty times a second and more, and with the commands shown they pushed its own lines off the pane. A line that
  // is only a window's PC_KEY / PC_MOUSE request, repeated, shows once with its count. Only what is SHOWN: the text is whole.
  if (showCommands && text.includes('PC_')) text = text.replace(DebugDisplays.REQ_RUN, (m, one) => one.slice(0, -2) + '  \u00D7' + Math.round(m.length / one.length) + '\x02\n');
  if (!/[\x01\x03]/.test(text)) { el.textContent = text; return; }
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  el.innerHTML = esc(text).replace(/\x01([^\x02]*)\x02/g, '<span class="dbg-cmd">$1</span>').replace(/\x03([^\x04]*)\x04/g, '<span class="dbg-pin">$1</span>');
};
DebugDisplays.REQ_RUN = /((?<=^|\n)\x01`[\w.]+(?:[ ,]+PC_(?:KEY|MOUSE))+ *\x02\n)\1+/g;
DebugDisplays.showOthers = false;
// A pane's text kept in the page PIECE BY PIECE (v230). render() above gives the element the whole text at every call:
// with 320,000 characters in the Terminal that was 127 ms a frame - the page's thread full, the serial bytes late, Values
// at a fifth of its rate (the QuickStart, 1 Dec 2026; Chip: "That needs to be cut to near zero, somehow."). Here the text
// lies in blocks of whole lines - some 4,000 characters each - and ONLY THE LAST, OPEN ONE is written when text comes;
// a closed block is never touched again, the browser lays out and paints only those near the view (content-visibility), and
// text leaving the front takes whole blocks with it. The cost of a frame is the open block's, whatever the pane holds.
//   update(text, showCommands, showOthers, keep)   text: ALL the pane's text. keep: how many of its first characters are as
//                                                  they were at the last call (left out: found by comparing)
//   dropFront(n, text)                             the first n characters have gone; text is what is left
//   clear()
// far: false - no block is let go of (a small pane; and innerText leaves out what the browser has let go of: textContent does not).
// A block ends at a line's end; a line of 16,000 characters and more with no end is cut there (the cut shows as a line
// end), but never inside a window command or another pin's line.
DebugDisplays.TermView = class {
  constructor(el, { piece = 4096, far = true } = {}) { this.el = el; this.piece = piece; this.hard = piece * 4; this.far = far; this.clear(); }
  clear() { this.el.textContent = ''; this.parts = []; this.frozen = 0; this.tail = null; this.tailAt = 0; this.len = 0; this.text = ''; this.key = ''; }
  get whole() { return !this.tail || this.el.lastChild !== this.tail || this.el.childNodes.length !== this.parts.length + 1; }      // (somebody else wrote the element: begin again)
  _div() { const d = document.createElement('div'); d.className = 'term-part'; return d; }
  update(text, showCommands, showOthers = false, keep) {
    const key = (showCommands ? '+' : '-') + (showOthers ? '+' : '-'), el = this.el;
    if (keep === undefined) keep = text.length >= this.len && text.startsWith(this.text) ? this.len : 0;
    if (key !== this.key || this.whole || keep < this.tailAt || keep > this.len || keep > text.length) {
      el.textContent = ''; this.parts = []; this.frozen = 0; this.tailAt = 0; this.tail = el.appendChild(this._div());
    }
    // a closed block two and more back from the open one is frozen: its height as it stands (read before anything is written,
    // while the layout is still good) is what the browser takes for it while it is out of view - so nothing moves when it lets go of it
    if (this.far) for (let i = this.frozen; i < this.parts.length - 2; i++) { const d = this.parts[i].el; d.style.containIntrinsicSize = 'auto ' + d.offsetHeight + 'px'; d.className = 'term-part far'; this.frozen = i + 1; }
    let from = this.tailAt;
    while (text.length - from > this.piece) {
      let cut = text.lastIndexOf('\n', from + this.piece - 1) + 1;                       // the last whole line within a piece
      if (cut <= from) { cut = text.indexOf('\n', from + this.piece) + 1; if (cut > from + this.hard) cut = 0; }   // or the line that runs past it
      if (cut <= from) {                                                                 // no line's end in reach
        if (text.length - from < this.hard || /[\x01\x03]/.test(text.slice(from, from + this.hard))) break;
        cut = from + this.hard;
      }
      DebugDisplays.render(this.tail, text.slice(from, cut), showCommands, showOthers);
      this.parts.push({ el: this.tail, len: cut - from });
      this.tail = el.appendChild(this._div());
      from = cut;
    }
    this.tailAt = from;
    DebugDisplays.render(this.tail, text.slice(from), showCommands, showOthers);
    this.len = text.length; this.text = text; this.key = key;
  }
  dropFront(n, text) {
    if (n <= 0) return;
    if (this.whole || n > this.tailAt) { this.update(text, this.key[0] === '+', this.key[1] === '+', 0); return; }
    let k = 0;
    while (k < this.parts.length && n >= this.parts[k].len) { n -= this.parts[k].len; this.tailAt -= this.parts[k].len; this.parts[k].el.remove(); k++; }
    if (k) { this.parts.splice(0, k); this.frozen = Math.max(0, this.frozen - k); }
    if (n) { const p = this.parts[0]; p.len -= n; this.tailAt -= n; DebugDisplays.render(p.el, text.slice(0, p.len), this.key[0] === '+', this.key[1] === '+'); }
    this.len = text.length; this.text = text;
  }
};
// ── the Parallax Serial Terminal's control codes (v243) ──────────────────────────────────────────────────────────────
// A P1 program written for the Parallax Serial Terminal moves the cursor with bytes below 32: 0 and 16 clear the
// screen, 1 home, 2 position (x, y follow), 3 4 5 6 left right up down, 7 beep, 8 backspace, 9 tab (to the next
// eighth column), 10 line feed, 11 clear to the end of the line, 12 clear the lines below, 13 new line, 14 and 15
// position x and y (one byte follows). Until v243 the Bench's terminals dropped all but 8, 9, 10 and 13, so a
// program that goes home and prints over its numbers ran them across the page instead.
//   code(bytes)  the bytes as text: a line end is \n (CR, LF and CR LF are each one), a control code is  + code,
//                a position's number  + n. (The DEBUG window splitter passes these through.)
//   apply(text, s)  the pane's text with s put in at the cursor; this.keep: how much of its front is as it was;
//                this.wiped: the characters a clear took away (0 if none)
//   start(at)    a new run: its screen begins at character `at` of the text (home goes there)
//   cut(n)       n characters have left the front of the text
DebugDisplays.Pst = class {
  constructor() { this.start(0); }
  start(at) { this.o = at || 0; this.end = true; this.x = 0; this.y = 0; this.need = 0; this.cmd = 0; this.args = []; this.cr = false; this.keep = 0; this.wiped = 0; this.n = 0; }
  cut(n) { this.o = Math.max(0, this.o - n); }
  code(bytes) {
    let s = '';
    for (const c of bytes) {
      if (this.need) { s += String.fromCharCode(0xE100 + c); this.need--; this.cr = false; continue; }
      if (c === 13) { s += '\n'; this.cr = true; continue; }
      if (c === 10) { if (!this.cr) s += '\n'; this.cr = false; continue; }
      this.cr = false;
      if (c >= 32) { s += String.fromCharCode(c); continue; }
      if (c > 16) continue;
      s += String.fromCharCode(0xE000 + c);
      this.need = c === 2 ? 2 : c === 14 || c === 15 ? 1 : 0;
    }
    return s;
  }
  apply(text, s) {
    this.wiped = 0; this.keep = text.length;
    if (!s) return text;
    this.n++;
    if (this.o > text.length) this.o = text.length;
    let rows = null, dirty = 0, i = 0;
    const LIM = 1000;
    const open = () => {                       // the screen as rows, the cursor in them
      rows = text.slice(this.o).split('\n'); dirty = rows.length;
      if (this.end) { this.y = rows.length - 1; this.x = rows[this.y].length; }
      if (this.y >= rows.length) this.y = rows.length - 1;
    };
    const row = () => { while (rows.length <= this.y) rows.push(''); if (this.y < dirty) dirty = this.y; };
    if (!this.end || this.cmd) open();          // the cursor is somewhere in the text
    for (; i < s.length; i++) {
      const ch = s[i], c = ch.charCodeAt(0);
      if (!rows) {
        // the cursor is at the end of the text: plain text, line ends and tabs only add to it
        if (c < 0xE000 || c > 0xE1FF) { if (ch !== '\b') { text += ch; continue; } }
        else if (c === 0xE009) { const col = text.length - Math.max(this.o, text.lastIndexOf('\n') + 1); text += ' '.repeat(8 - col % 8); continue; }
        else if (c === 0xE007) continue;
        open();
      }
      if (this.cmd) {                          // a position's numbers
        this.args.push(c >= 0xE100 && c <= 0xE1FF ? c - 0xE100 : 0);
        if (this.args.length < (this.cmd === 2 ? 2 : 1)) continue;
        if (this.cmd === 2) { this.x = this.args[0]; this.y = this.args[1]; } else if (this.cmd === 14) this.x = this.args[0]; else this.y = this.args[0];
        this.cmd = 0; this.args = []; row(); dirty = Math.min(dirty, this.y);
        continue;
      }
      if (ch === '\n') { this.y++; this.x = 0; if (this.y >= rows.length) rows.push(''); continue; }
      if (ch === '\b' || c === 0xE008) { row(); const r = rows[this.y]; if (this.x > 0) { this.x--; rows[this.y] = this.x >= r.length - 1 ? r.slice(0, this.x) : r.slice(0, this.x) + ' ' + r.slice(this.x + 1); } continue; }
      if (c < 0xE000 || c > 0xE1FF) {            // a character goes in at the cursor, over what is there
        if (this.x >= LIM) continue;
        row(); let r = rows[this.y]; if (r.length < this.x) r += ' '.repeat(this.x - r.length);
        rows[this.y] = r.slice(0, this.x) + ch + r.slice(this.x + 1); this.x++;
        continue;
      }
      switch (c - 0xE000) {
        case 0: case 16: this.wiped += text.length; text = ''; this.o = 0; rows = ['']; dirty = 0; this.x = 0; this.y = 0; break;
        case 1: this.x = 0; this.y = 0; break;
        case 2: case 14: case 15: this.cmd = c - 0xE000; this.args = []; break;
        case 3: if (this.x > 0) this.x--; break;
        case 4: if (this.x < LIM) this.x++; break;
        case 5: if (this.y > 0) this.y--; break;
        case 6: if (this.y < LIM) this.y++; row(); break;
        case 9: this.x = Math.min(LIM, (this.x >> 3) * 8 + 8); break;
        case 11: row(); rows[this.y] = rows[this.y].slice(0, this.x); break;
        case 12: row(); rows[this.y] = rows[this.y].slice(0, this.x); rows.length = this.y + 1; break;
      }
    }
    if (!rows) return text;
    if (this.y > LIM) this.y = LIM;
    let keep = this.o; for (let k = 0; k < dirty && k < rows.length; k++) keep += rows[k].length + 1;
    const head = text.slice(0, this.o);
    text = head + rows.join('\n');
    this.keep = this.wiped ? 0 : Math.min(keep, text.length);
    this.end = this.y === rows.length - 1 && this.x === rows[this.y].length;
    return text;
  }
};
// keep a pane's text under max characters: the oldest window commands go first (they're only
// kept so they can be shown on request); ordinary DEBUG text is dropped only if it alone is too long
DebugDisplays.trim = function (text, max, keepRecent = max / 4) {
  if (text.length <= max) return text;
  const cut = Math.max(0, text.length - keepRecent);
  let head = text.slice(0, cut);
  const nl = head.lastIndexOf('\n');                         // only split between lines
  head = text.slice(0, nl + 1);
  text = head.replace(/\x01[^\x02]*\x02\n?/g, '').replace(/\x03[^\x04]*\x04\n?/g, '') + text.slice(nl + 1);
  if (text.length > max) { const from = text.indexOf('\n', text.length - Math.floor(max * 0.75)); text = text.slice(from + 1); }
  return text;
};
DebugDisplays.showCommands = (() => { try { return localStorage.getItem('spin2.hideBacktick') === '0'; } catch { return false; } })();

DebugDisplays.BASE = [16, 12];          // where windows start, and what POS is measured from
DebugDisplays.ALL_TYPES = ['LOGIC', 'SCOPE', 'SCOPE_XY', 'FFT', 'SPECTRO', 'PLOT', 'TERM', 'BITMAP', 'MIDI'];
DebugDisplays.types = {};

// split a display command into elements: numbers, 'strings', words (keywords / names)
DebugDisplays.tokenize = function (s) {
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === ' ' || c === ',' || c === '\t') { i++; continue; }
    if (c === "'") {                                         // 'string' (to the next quote or end of line)
      const j = s.indexOf("'", i + 1);
      out.push({ t: 'str', v: s.slice(i + 1, j < 0 ? s.length : j) });
      i = j < 0 ? s.length : j + 1;
      continue;
    }
    let j = i;
    while (j < s.length && !' ,\t\''.includes(s[j])) j++;
    const tok = s.slice(i, j);
    i = j;
    const n = DebugDisplays.number(tok);
    if (n !== null) out.push({ t: 'num', v: n });
    else if (/^true$/i.test(tok)) out.push({ t: 'num', v: -1 });
    else if (/^false$/i.test(tok)) out.push({ t: 'num', v: 0 });
    else out.push({ t: 'word', v: tok });
  }
  return out;
};
// numbers as the debugger prints them: 123, -45, $1F, %1010, %%0123, with _ separators; floats as 1.5e+00
DebugDisplays.number = function (t) {
  const s = t.replace(/_/g, '');
  let m;
  if ((m = /^(-?)\$([0-9a-f]+)$/i.exec(s))) return (m[1] ? -1 : 1) * parseInt(m[2], 16) | 0;
  if ((m = /^(-?)%%([0-3]+)$/.exec(s))) return (m[1] ? -1 : 1) * parseInt(m[2], 4) | 0;
  if ((m = /^(-?)%([01]+)$/.exec(s))) return (m[1] ? -1 : 1) * parseInt(m[2], 2) | 0;
  if (/^[-+]?\d+$/.test(s)) { const v = Number(s); return v > 0x7FFFFFFF ? v | 0 : v; }
  if (/^[-+]?\d*\.\d+(e[-+]?\d+)?$/i.test(s) || /^[-+]?\d+e[-+]?\d+$/i.test(s)) return Number(s);
  return null;
};

// walks a message's elements (like PNut's NextKey / NextNum / NextStr)
DebugDisplays.Reader = class {
  constructor(els) { this.e = els; this.i = 0; }
  get done() { return this.i >= this.e.length; }
  peek() { return this.e[this.i]; }
  next() { return this.e[this.i++]; }
  isKey() { const e = this.peek(); return e && e.t === 'word'; }
  key() { const e = this.peek(); if (e && e.t === 'word') { this.i++; return e.v.toUpperCase(); } return null; }
  isNum() { const e = this.peek(); return e && e.t === 'num'; }
  num(def) { const e = this.peek(); if (e && e.t === 'num') { this.i++; return e.v; } return def; }
  isStr() { const e = this.peek(); return e && e.t === 'str'; }
  str(def) { const e = this.peek(); if (e && e.t === 'str') { this.i++; return e.v; } return def; }
};

// common window base
DebugDisplays.Window = class {
  constructor(host, type, name) {
    this.host = host; this.type = type; this.name = name;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'dbgwin-canvas';
    this.pos = null; this.title = null; this.hidexy = false;
    this._raf = 0;
  }
  // TITLE / POS / HIDEXY are common to every window; returns true if the key was one of them
  common(key, r) {
    if (key === 'TITLE') { this.title = r.str(this.title);      // (lane 4: a title given after the window is up keeps whose display it is, and its hover says the new title - the old one stayed in the hover)
      if (this.el) { const t = DebugDisplays.titleOf(this.host && this.host.label, this.title), sp = this.el.querySelector('span'); sp.textContent = t; sp.title = t; this.el.querySelector('.dbgwin-title').title = t; } return true; }
    if (key === 'POS') { this.pos = [r.num(0), r.num(0)]; return true; }
    if (key === 'HIDEXY') { this.hidexy = true; return true; }
    return false;
  }
  setSize(w, h) {
    const dpr = window.devicePixelRatio || 1;
    this.w = w; this.h = h;
    this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px';
    this.ctx = this.canvas.getContext('2d');
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  dirty() { if (!this._raf) this._raf = requestAnimationFrame(() => { this._raf = 0; this.draw(); }); }
  // ── PC_KEY / PC_MOUSE (v155): the host's keyboard and mouse fed back to the P2, as PNut's DebugDisplayUnit does.
  // A DEBUG line `name PC_KEY makes the P2 wait on its RX pin for one long: the last key pressed in this window (then
  // cleared; 0 = none) - arrows 1..4, Home 5, End 6, Delete 7, Backspace 8, Tab 9, Insert 10, PgUp 11, PgDn 12,
  // Enter 13, Esc 27, else the character's code. `name PC_MOUSE: two longs - the position (X bits 12..0, Y bits
  // 25..13, the wheel's -1 / 0 / +1 in bits 27..26, cleared once sent, left / middle / right buttons bits 28..30) and
  // the $00RRGGBB pixel under the mouse; with the mouse outside the window $03FFFFFF and $FFFFFFFF. The P2's DEBUG
  // code spreads them over its 7 longs. Input is watched from the first PC_KEY / PC_MOUSE on (PNut enables it then)
  pcInit() {
    if (this.pc) return; const pc = this.pc = { key: 0, x: -1, y: -1, b: 0, wheel: 0 };
    const cv = this.canvas; cv.tabIndex = 0; cv.style.outline = 'none';
    const at = e => { const r = cv.getBoundingClientRect(); pc.x = Math.floor((e.clientX - r.left) * (this.w / Math.max(1, r.width))); pc.y = Math.floor((e.clientY - r.top) * (this.h / Math.max(1, r.height))); };
    const btn = e => { pc.b = (e.buttons & 1 ? 1 : 0) | (e.buttons & 4 ? 2 : 0) | (e.buttons & 2 ? 4 : 0); };
    cv.addEventListener('mousemove', e => { at(e); btn(e); });
    cv.addEventListener('mousedown', e => { at(e); btn(e); cv.focus(); if (e.button === 1) e.preventDefault(); });
    cv.addEventListener('mouseup', e => { at(e); btn(e); });
    cv.addEventListener('mouseleave', () => { pc.x = pc.y = -1; pc.b = 0; });
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('wheel', e => { e.preventDefault(); if (e.deltaY) pc.wheel = e.deltaY < 0 ? 1 : -1; }, { passive: false });
    const KEYS = { ArrowLeft: 1, ArrowRight: 2, ArrowUp: 3, ArrowDown: 4, Home: 5, End: 6, Delete: 7, Backspace: 8, Tab: 9, Insert: 10, PageUp: 11, PageDown: 12, Enter: 13, Escape: 27 };
    cv.addEventListener('keydown', e => {
      const k = KEYS[e.key] || (e.key.length === 1 && !e.ctrlKey && !e.metaKey ? e.key.charCodeAt(0) : 0);
      if (k) { pc.key = k; e.preventDefault(); e.stopPropagation(); }
    });
  }
  // the client pixel as the P2 gets it: raw pixels (LOGIC, SCOPE, SCOPE_XY, FFT, MIDI); PLOT / BITMAP / SPECTRO and TERM override
  pcXY(x, y) { return [x, y]; }
  pcDots(x, y, dirX, dirY, dx, dy) { if (dirX) x = this.w - x; if (!dirY) y = this.h - y; return [Math.floor(x / Math.max(1, dx)), Math.floor(y / Math.max(1, dy))]; }
  pcReply(kind, set) {
    this.pcInit(); const pc = this.pc, le = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
    // (v243-pre23; Chip: "How well could you use PC_KEY to improve your capabilities?") AN AI'S ANSWERS: longs it has queued for
    // this set of windows (set.aiKeys) answer the PC_KEY requests in turn, each a whole 32-bit value; with none waiting the
    // person's keyboard answers, as before
    if (kind === 'PC_KEY' && set && set.aiKeys && set.aiKeys.length) { set.aiAnswered = (set.aiAnswered || 0) + 1; return le(set.aiKeys.shift() >>> 0); }
    if (kind === 'PC_KEY') { const k = pc.key; pc.key = 0; return le(k); }
    if (pc.x < 0 || pc.y < 0 || pc.x >= this.w || pc.y >= this.h) return [...le(0x03FFFFFF), ...le(0xFFFFFFFF)];
    const [x, y] = this.pcXY(pc.x, pc.y);
    const pos = ((x & 0x1FFF) | ((y & 0x1FFF) << 13) | ((pc.wheel & 3) << 26) | (pc.b << 28)) >>> 0; pc.wheel = 0;
    let col = 0;
    try { const dpr = this.canvas.width / Math.max(1, this.w), d = this.canvas.getContext('2d').getImageData(Math.floor(pc.x * dpr), Math.floor(pc.y * dpr), 1, 1).data; col = (d[0] << 16) | (d[1] << 8) | d[2]; } catch {}
    return [...le(pos), ...le(col)];
  }
  configure(r) {}
  update(r) {}
  draw() {}
};

DebugDisplays.Placeholder = class extends DebugDisplays.Window {
  configure(r) { while (!r.done) { const k = r.key(); if (k === null) break; this.common(k, r); } this.setSize(260, 60); }
  draw() {
    const c = this.ctx; c.fillStyle = '#000'; c.fillRect(0, 0, this.w, this.h);
    c.fillStyle = '#8b93a3'; c.font = '12px Bench UI, system-ui'; c.fillText(`${this.type} windows aren't supported yet.`, 12, 34);
  }
};

// assembles incoming bytes into lines, sends display lines to the windows and returns the other text
DebugDisplays.LineSplitter = class {
  constructor(displays) { this.d = displays; this.buf = ''; this.cr = false; }
  // returns the text that is not part of a display command (lines end in \n)
  feed(text) {
    let out = '';
    for (const ch of text) {
      if (ch === '\n' && this.cr) { this.cr = false; continue; }      // CR LF is one line end
      this.cr = ch === '\r';
      if (ch !== '\r' && ch !== '\n') { this.buf += ch; continue; }
      const line = this.buf, at = line.indexOf('`');
      this.buf = '';
      if (at < 0) { out += line + '\n'; continue; }
      // the command stays in the text between \x01 and \x02, for the panes to hide or show dimmed
      out += line.slice(0, at) + '\x01' + line.slice(at).replace(/[\x01\x02]/g, '') + '\x02\n';
      this.d.line(line.slice(at));
    }
    // a partial line can be shown at once unless it holds a display command
    if (this.buf && !this.buf.includes('`')) { out += this.buf; this.buf = ''; }
    if (this.buf.length > 100000) this.buf = '';
    return out;
  }
};

// ── colours ─────────────────────────────────────────────────────────────────
DebugDisplays.HUES = ['ORANGE', 'BLUE', 'GREEN', 'CYAN', 'RED', 'MAGENTA', 'YELLOW', 'GRAY'];
// PNut's RGBI8X translation of a named hue at brightness 0..15
DebugDisplays.rgbi8x = function (h, bri) {
  const pin = (h << 5) | ((bri & 15) << 1), v = h;
  let p = ((pin & 0x1F) << 3) | ((pin & 0x1C) >> 2);
  const w = v !== 7 && p >= 0x80;
  if (v !== 7) p = p >= 0x80 ? ((~p & 0x7F) << 1) : (p << 1);
  if (w) {
    if (v === 0) return ((((p << 7) & 0x7F00) | p) ^ 0xFFFFFF);
    const vv = v ^ 7;
    return (((vv >> 2) & 1) * p << 16 | ((vv >> 1) & 1) * p << 8 | (vv & 1) * p) ^ 0xFFFFFF;
  }
  if (v === 0) return (p << 16) | ((p << 7) & 0x7F00);
  return ((v >> 2) & 1) * p << 16 | ((v >> 1) & 1) * p << 8 | (v & 1) * p;
};
// a colour parameter: BLACK, WHITE, a hue with optional brightness, or a number (RGB24); null if none
DebugDisplays.Reader.prototype.color = function () {
  const e = this.peek();
  if (!e) return null;
  if (e.t === 'num') { this.i++; return e.v & 0xFFFFFF; }
  if (e.t !== 'word') return null;
  const k = e.v.toUpperCase();
  if (k === 'BLACK') { this.i++; return 0; }
  if (k === 'WHITE') { this.i++; return 0xFFFFFF; }
  const h = DebugDisplays.HUES.indexOf(k);
  if (h < 0) return null;
  this.i++;
  return DebugDisplays.rgbi8x(h, this.isNum() ? this.num() : 8);
};
DebugDisplays.isColorKey = k => k === 'BLACK' || k === 'WHITE' || DebugDisplays.HUES.includes(k);
DebugDisplays.css = c => '#' + (c & 0xFFFFFF).toString(16).padStart(6, '0');
DebugDisplays.FONT = "Consolas, Spin2Mono, 'Courier New', monospace";

// ── TERM ────────────────────────────────────────────────────────────────────
DebugDisplays.types.TERM = class extends DebugDisplays.Window {
  pcXY(x, y) { return [Math.max(0, Math.min(this.cols - 1, Math.floor((x - this.margin) / this.chrW))), Math.max(0, Math.min(this.rows - 1, Math.floor((y - this.margin) / this.chrH)))]; }   // (the character cell)
  configure(r) {
    this.cols = 40; this.rows = 20; this.textSize = 10; this.backColor = 0; this.updateMode = false;
    this.color = [0xFF7F00, 0, 0, 0xFF7F00, 0x00FF00, 0, 0, 0x00FF00];
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v | 0));
    while (!r.done) {
      const k = r.key();
      if (k === null) break;
      if (this.common(k, r)) continue;
      if (k === 'SIZE') { if (r.isNum()) this.cols = clamp(r.num(), 1, 256); if (r.isNum()) this.rows = clamp(r.num(), 1, 256); }
      else if (k === 'TEXTSIZE') { if (r.isNum()) this.textSize = clamp(r.num(), 6, 200); }
      else if (k === 'COLOR') { for (let i = 0; i < 8; i++) { const c = r.color(); if (c === null) break; this.color[i] = c; } }
      else if (k === 'BACKCOLOR') { const c = r.color(); if (c !== null) this.backColor = c; }
      else if (k === 'UPDATE') this.updateMode = true;
    }
    this.title = this.title || `${this.name} - TERM`;
    this.textColor = this.color[0]; this.textBackColor = this.color[1];
    this.col = 0; this.row = 0;
    // measure the character cell
    const px = Math.round(this.textSize * 96 / 72);
    this.font = `${px}px ${DebugDisplays.FONT}`;
    const m = document.createElement('canvas').getContext('2d');
    m.font = this.font;
    const mx = m.measureText('X');
    this.chrW = Math.max(1, Math.round(mx.width));
    this.chrH = Math.max(1, Math.round((mx.fontBoundingBoxAscent || px * 0.8) + (mx.fontBoundingBoxDescent || px * 0.25)));
    this.margin = Math.floor(this.chrW / 2);
    this.setSize(this.cols * this.chrW + 2 * this.margin, this.rows * this.chrH + 2 * this.margin);
    // the offscreen bitmap holds the text; the visible canvas is a copy
    this.off = document.createElement('canvas');
    this.off.width = this.w; this.off.height = this.h;
    this.oc = this.off.getContext('2d');
    this.oc.font = this.font; this.oc.textBaseline = 'top';
    this.front = document.createElement('canvas');
    this.front.width = this.w; this.front.height = this.h;
    this.clear();
    this.present();
  }
  clear() { this.oc.fillStyle = DebugDisplays.css(this.backColor); this.oc.fillRect(0, 0, this.w, this.h); this.col = this.row = 0; }
  chr(c) {
    if (c === 13) {
      if (this.row !== this.rows - 1) this.row++;
      else this.scroll();
      this.col = 0;
      return;
    }
    if (this.col === this.cols) this.chr(13);
    const o = this.oc, x = this.margin + this.col * this.chrW, y = this.margin + this.row * this.chrH;
    o.save(); o.beginPath(); o.rect(x, y, this.chrW, this.chrH); o.clip();
    o.fillStyle = DebugDisplays.css(this.textBackColor); o.fillRect(x, y, this.chrW, this.chrH);
    o.fillStyle = DebugDisplays.css(this.textColor);
    o.fillText(String.fromCharCode(c), x, y);
    o.restore();
    this.col++;
  }
  scroll() {
    const L = this.margin, W = this.cols * this.chrW, H = (this.rows - 1) * this.chrH;
    if (H > 0) this.oc.drawImage(this.off, L, L + this.chrH, W, H, L, L, W, H);
    this.oc.fillStyle = DebugDisplays.css(this.backColor);
    this.oc.fillRect(L, L + H, W, this.chrH);
  }
  update(r) {
    const e = r.e;
    while (!r.done) {
      const el = r.peek();
      if (el.t === 'str') { r.next(); for (const ch of el.v) this.chr(ch.charCodeAt(0) & 0xFF); continue; }
      if (el.t === 'word') {
        const k = r.key();
        if (DebugDisplays.isColorKey(k)) {
          r.i--; this.textColor = r.color();
          const b = r.color(); if (b !== null) this.textBackColor = b;
        }
        else if (k === 'BACKCOLOR') { const c = r.color(); if (c !== null) this.textBackColor = c; }
        else if (k === 'CLEAR') this.clear();
        else if (k === 'UPDATE') this.present();
        else if (k === 'SAVE') this.save(r);
        continue;
      }
      const v = r.num();
      if (v === 0) this.clear();
      else if (v === 1) this.col = this.row = 0;
      else if (v === 2) { if (r.isNum()) this.col = Math.max(0, Math.min(this.cols - 1, r.num())); }
      else if (v === 3) { if (r.isNum()) this.row = Math.max(0, Math.min(this.rows - 1, r.num())); }
      else if (v >= 4 && v <= 7) { this.textColor = this.color[(v - 4) * 2]; this.textBackColor = this.color[(v - 4) * 2 + 1]; }
      else if (v === 8) { if (this.col || this.row) { if (--this.col < 0) { this.col = this.cols - 1; this.row--; } } }
      else if (v === 9) { this.chr(32); for (let n = 1; n < 8 && (this.col & 7) && this.col < this.cols; n++) this.chr(32); }
      else if (v === 10) this.chr(13);
      else if (v === 13) { this.chr(13); const n = r.peek(); if (n && n.t === 'num' && n.v === 10) r.next(); }
      else if (v >= 32 && v <= 255) this.chr(v);
    }
    if (!this.updateMode) this.present();
  }
  present() { this.front.getContext('2d').drawImage(this.off, 0, 0); this.show = true; }
  save(r) {
    while (!r.done && !r.isStr()) r.next();
    const n = r.str(null);
    if (n !== null) DebugDisplays.dataURLSave(this.front, n);
  }
  draw() {
    if (!this.show) return;
    this.show = false;
    this.ctx.drawImage(this.front, 0, 0, this.w, this.h);
  }
};

// shared helpers for the graphical windows
DebugDisplays.measure = function (pt) {
  const px = Math.round(pt * 96 / 72), font = `${px}px ${DebugDisplays.FONT}`;
  const m = document.createElement('canvas').getContext('2d');
  m.font = font;
  const x = m.measureText('X');
  return { font, px, chrW: Math.max(1, Math.round(x.width)),
    chrH: Math.max(1, Math.round((x.fontBoundingBoxAscent || px * 0.8) + (x.fontBoundingBoxDescent || px * 0.25))) };
};
DebugDisplays.blend = (a, b, f) => {          // f/255 of a over b
  let r = 0;
  for (let s = 0; s < 24; s += 8) r |= Math.floor((((a >> s) & 255) * f + ((b >> s) & 255) * (255 - f)) / 255) << s;
  return r;
};
// a packed-data mode key (LONGS_1BIT … BYTES_4BIT {ALT} {SIGNED}); returns true if it was one
DebugDisplays.PACK = { LONGS_1BIT: [32, 1], LONGS_2BIT: [16, 2], LONGS_4BIT: [8, 4], LONGS_8BIT: [4, 8], LONGS_16BIT: [2, 16],
  WORDS_1BIT: [16, 1], WORDS_2BIT: [8, 2], WORDS_4BIT: [4, 4], WORDS_8BIT: [2, 8], BYTES_1BIT: [8, 1], BYTES_2BIT: [4, 2], BYTES_4BIT: [2, 4] };
DebugDisplays.packKey = function (k, r, win) {
  const p = DebugDisplays.PACK[k];
  if (!p) return false;
  win.pack = { count: p[0], bits: p[1], alt: false, signed: false };
  if (r.isKey() && r.peek().v.toUpperCase() === 'ALT') { r.next(); win.pack.alt = true; }
  if (r.isKey() && r.peek().v.toUpperCase() === 'SIGNED') { r.next(); win.pack.signed = true; }
  return true;
};
// the samples in one numeric element under a packing mode
DebugDisplays.unpack = function (v, pack) {
  if (!pack) return [v | 0];
  const { count, bits, alt, signed } = pack;
  if (alt && bits <= 1) v = ((v >>> 1) & 0x55555555) | ((v << 1) & 0xAAAAAAAA);
  if (alt && bits <= 2) v = ((v >>> 2) & 0x33333333) | ((v << 2) & 0xCCCCCCCC);
  if (alt && bits <= 4) v = ((v >>> 4) & 0x0F0F0F0F) | ((v << 4) & 0xF0F0F0F0);
  const out = [], mask = bits === 32 ? -1 : (1 << bits) - 1;
  for (let i = 0; i < count; i++) {
    let f = (v >>> (i * bits)) & mask;
    if (signed && (f >> (bits - 1)) & 1) f -= 1 << bits;
    out.push(f);
  }
  return out;
};
DebugDisplays.dataURLSave = function (canvas, name) {
  const a = document.createElement('a');
  a.download = name + '.png'; a.href = canvas.toDataURL('image/png'); a.click();
};

// ── SCOPE ───────────────────────────────────────────────────────────────────
DebugDisplays.types.SCOPE = class extends DebugDisplays.Window {
  configure(r) {
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v | 0));
    this.W = 256; this.H = 256; this.samples = 256; this.rate = 1; this.dotSize = 0; this.lineSize = 3; this.textSize = 10;
    this.back = 0; this.gridColor = 0x404040; this.pack = null;
    while (!r.done) {
      const k = r.key();
      if (k === null) break;
      if (this.common(k, r) || DebugDisplays.packKey(k, r, this)) continue;
      if (k === 'SIZE') { if (r.isNum()) this.W = clamp(r.num(), 32, 2048); if (r.isNum()) this.H = clamp(r.num(), 32, 2048); }
      else if (k === 'SAMPLES') { if (r.isNum()) this.samples = clamp(r.num(), 16, 2048); }
      else if (k === 'RATE') { if (r.isNum()) this.rate = clamp(r.num(), 1, 2048); }
      else if (k === 'DOTSIZE') { if (r.isNum()) this.dotSize = clamp(r.num(), 0, 32); }
      else if (k === 'LINESIZE') { if (r.isNum()) this.lineSize = clamp(r.num(), 0, 32); }
      else if (k === 'TEXTSIZE') { if (r.isNum()) this.textSize = clamp(r.num(), 6, 200); }
      else if (k === 'COLOR') { const b = r.color(); if (b !== null) { this.back = b; const g = r.color(); if (g !== null) this.gridColor = g; } }
    }
    if (!this.dotSize && !this.lineSize) this.dotSize = 1;
    this.title = this.title || `${this.name} - SCOPE`;
    this.nCh = 0;
    this.label = Array(8).fill(''); this.auto = Array(8).fill(false);
    this.low = Array(8).fill(-0x80000000); this.high = Array(8).fill(0x7FFFFFFF);
    this.tall = Array(8).fill(this.H); this.base = Array(8).fill(0); this.grid = Array(8).fill(0);
    this.color = [0x00FF00, 0xFF0000, 0x00FFFF, 0xFFFF00, 0xFF00FF, 0x7F7FFF, 0xFF7F00, 0x7F7F00];
    this.trigCh = -1; this.trigAuto = false; this.trigArm = -1; this.trigFire = 0;
    this.trigOffset = this.samples >> 1; this.holdOff = this.samples; this.holdOffCount = 0;
    this.armed = false; this.triggered = false; this.toggle = false;
    this.buf = new Int32Array(2048 * 8); this.ptr = 0; this.pop = 0; this.rateCount = 0;
    const m = DebugDisplays.measure(this.textSize);
    Object.assign(this, { font: m.font, chrW: m.chrW, chrH: m.chrH });
    this.ML = m.chrW; this.MT = m.chrH * 2; this.MR = m.chrW; this.MB = m.chrW;
    this.setSize(this.ML + this.W + this.MR, this.MT + this.H + this.MB);
    this.render();
  }
  at(k, j) { return this.buf[((this.ptr - k - 1) & 2047) * 8 + j]; }
  range(j) { let lo = 0x7FFFFFFF, hi = -0x80000000; for (let k = 0; k < this.pop; k++) { const v = this.at(k, j); if (v < lo) lo = v; if (v > hi) hi = v; } return [lo, hi]; }
  update(r) {
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v | 0));
    let ch = 0;
    const samp = new Int32Array(8);
    while (!r.done) {
      const el = r.peek();
      if (el.t === 'str') {
        r.next();
        if (this.nCh !== 8) this.nCh++;
        const c = this.nCh - 1;
        this.label[c] = el.v;
        if (r.isKey() && r.peek().v.toUpperCase() === 'AUTO') { r.next(); this.auto[c] = true; }
        else { if (!r.isNum()) continue; this.low[c] = r.num(); if (!r.isNum()) continue; this.high[c] = r.num(); }
        if (!r.isNum()) continue; this.tall[c] = r.num();
        if (!r.isNum()) continue; this.base[c] = r.num();
        if (!r.isNum()) continue; this.grid[c] = r.num();
        const col = r.color(); if (col !== null) this.color[c] = col;
        this.render();
        continue;
      }
      if (el.t === 'word') {
        const k = r.key();
        if (k === 'TRIGGER') {
          this.armed = false;
          if (!r.isNum()) continue;
          this.trigCh = clamp(r.num(), -1, 7);
          if (r.isKey() && r.peek().v.toUpperCase() === 'AUTO') { r.next(); this.trigAuto = true; }
          else { this.trigAuto = false; if (!r.isNum()) continue; this.trigArm = r.num(); if (!r.isNum()) continue; this.trigFire = r.num(); }
          if (r.isNum()) this.trigOffset = clamp(r.num(), 0, this.samples - 1);
        }
        else if (k === 'HOLDOFF') { if (r.isNum()) { this.holdOff = clamp(r.num(), 2, 2048); this.holdOffCount = 0; } }
        else if (k === 'CLEAR') { this.triggered = false; this.pop = 0; this.rateCount = 0; this.render(); }
        else if (k === 'SAVE') { while (!r.done && !r.isStr()) r.next(); const n = r.str(null); if (n !== null) DebugDisplays.dataURLSave(this.canvas, n); }
        else if (DebugDisplays.packKey(k, r, this)) {}
        continue;
      }
      for (const v of DebugDisplays.unpack(r.num(), this.pack)) {
        samp[ch++] = v;
        if (ch === this.nCh) { ch = 0; this.addSet(samp); }
      }
    }
  }
  addSet(samp) {
    this.buf.set(samp, this.ptr * 8);
    this.ptr = (this.ptr + 1) & 2047;
    if (this.pop < this.samples) this.pop++;
    this.triggered = false;
    if (this.trigCh >= 0) {
      if (this.pop !== this.samples) return;
      if (this.trigAuto) {
        const [lo, hi] = this.range(this.trigCh);
        this.trigArm = lo + Math.trunc((hi - lo) / 3); this.trigFire = lo + Math.trunc((hi - lo) / 2);
      }
      const t = this.at(this.trigOffset, this.trigCh), rising = this.trigFire >= this.trigArm;
      if (this.armed) { if (rising ? t >= this.trigFire : t <= this.trigFire) { this.triggered = true; this.armed = false; } }
      else if (rising ? t <= this.trigArm : t >= this.trigArm) this.armed = true;
      if (this.holdOffCount > 0) this.holdOffCount--;
      if (!this.triggered || this.holdOffCount > 0) return;
      this.holdOffCount = this.holdOff;
    }
    if (++this.rateCount !== this.rate) return;
    this.rateCount = 0;
    // a triggered frame must show the buffer as it is now; free-running frames can wait for the next paint
    if (this.trigCh >= 0) { this.wantDraw = false; this.drawTrig = true; this.render(true); this.drawTrig = false; }
    else { this.wantDraw = true; }
  }
  // the frame is rendered when the browser next paints (one per animation frame at most)
  draw() { if (this.wantDraw) { this.wantDraw = false; this.render(true); } }
  render(trace) {
    const c = this.ctx, { ML, MT, W, H } = this, css = DebugDisplays.css;
    for (let j = this.nCh - 1; j >= 0; j--) if (this.auto[j] && this.pop) [this.low[j], this.high[j]] = this.range(j);
    c.fillStyle = css(this.back); c.fillRect(0, 0, this.w, this.h);
    c.lineWidth = 1; c.strokeStyle = css(this.gridColor); c.setLineDash([]);
    c.strokeRect(ML - 0.5, MT - 0.5, W + 1, H + 1);
    c.font = this.font; c.textBaseline = 'top';
    for (let i = 0; i < this.nCh; i++) {
      if (!this.grid[i]) continue;
      const gc = css(DebugDisplays.blend(this.color[i], this.back, 0x40));
      const yb = MT + H - 1 - this.base[i], yt = MT + H - this.base[i] - this.tall[i];
      c.strokeStyle = gc; c.setLineDash([1, 1]);
      for (const [bit, y] of [[1, yb], [2, yt]]) if (this.grid[i] & bit) { c.beginPath(); c.moveTo(ML, y + 0.5); c.lineTo(ML + W, y + 0.5); c.stroke(); }
      c.setLineDash([]);
      for (const [bit, y, v] of [[4, yb, Math.min(this.low[i], this.high[i])], [8, yt, Math.max(this.low[i], this.high[i])]]) {
        if (!(this.grid[i] & bit)) continue;
        const s = (v >= 0 ? '+' : '') + v, tw = c.measureText(s).width;
        c.fillStyle = css(this.back); c.fillRect(ML, y - 1, tw + this.chrW, 3);
        c.fillStyle = gc; c.fillText(s, ML + (this.chrW >> 1), y - (this.chrH >> 1));
      }
    }
    if (trace && this.drawTrig && this.trigCh >= 0) {
      this.toggle = !this.toggle;
      const x = ML + W - Math.round((this.trigOffset + 1) / this.samples * W) + 0.5;
      c.strokeStyle = css(this.toggle ? this.gridColor : this.back); c.setLineDash([1, 1]);
      c.beginPath(); c.moveTo(x, MT + 1); c.lineTo(x, MT + H); c.stroke(); c.setLineDash([]);
    }
    let lx = ML;
    c.font = 'italic ' + this.font;
    for (let i = 0; i < this.nCh; i++) {
      if (!this.label[i]) continue;
      c.fillStyle = css(this.color[i]); c.fillText(this.label[i], lx, this.chrH >> 1);
      lx += c.measureText(this.label[i]).width + this.chrW * 2;
    }
    if (!trace) return;
    c.save(); c.beginPath(); c.rect(0, 0, this.w, this.h); c.clip();
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (let j = this.nCh - 1; j >= 0; j--) {
      const span = Math.abs(this.high[j] - this.low[j]), scale = span === 0 ? 0 : (this.tall[j] - 1) / span;
      const off = Math.min(this.low[j], this.high[j]), col = css(this.color[j]);
      const pts = [];
      for (let k = this.pop - 1; k >= 0; k--)
        pts.push([ML + W - 1 - k / this.samples * W + 0.5, MT + H - 1 - this.base[j] - (this.at(k, j) - off) * scale + 0.5]);
      if (this.lineSize > 0 && pts.length > 1) {
        c.strokeStyle = col; c.lineWidth = this.lineSize;
        c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
        c.stroke();
      }
      if (this.dotSize > 0) {
        c.fillStyle = col;
        const rr = Math.max(0.5, this.dotSize / 2);
        for (const [x, y] of pts) { c.beginPath(); c.arc(x, y, rr, 0, 7); c.fill(); }
      }
    }
    c.restore();
  }
};

// ── colour modes (TranslateColor) ───────────────────────────────────────────
DebugDisplays.MODES = ['LUT1', 'LUT2', 'LUT4', 'LUT8', 'LUMA8', 'LUMA8W', 'LUMA8X', 'HSV8', 'HSV8W', 'HSV8X', 'RGBI8', 'RGBI8W', 'RGBI8X', 'RGB8', 'HSV16', 'HSV16W', 'HSV16X', 'RGB16', 'RGB24'];
DebugDisplays.polarColors = (() => {
  const t = [];
  for (let i = 0; i < 256; i++) {
    const v = [0, 0, 0];
    for (let j = 0; j < 3; j++) {
      let k = i - 7.2 + j * 256 / 3; if (k >= 256) k -= 256;
      v[j] = k < 256 * 2 / 6 ? 0 : k < 256 * 3 / 6 ? Math.round((k - 256 * 2 / 6) / (256 / 6) * 255) : k < 256 * 5 / 6 ? 255 : Math.round((256 - k) / (256 / 6) * 255);
    }
    t.push(v[2] << 16 | v[1] << 8 | v[0]);
  }
  return t;
})();
// win supplies colorMode, colorTune and lut
DebugDisplays.translate = function (p, win) {
  const mode = (win && win.colorMode) || 'RGB24', tune = (win && win.colorTune) || 0;
  if (mode === 'RGB24') return p & 0xFFFFFF;
  if (mode.startsWith('LUT')) return ((win.lut || [])[p & { LUT1: 1, LUT2: 3, LUT4: 15, LUT8: 255 }[mode]] || 0) & 0xFFFFFF;
  const isW = mode.endsWith('W'), isX = mode.endsWith('X');
  if (mode.startsWith('LUMA') || mode.startsWith('RGBI')) {
    let v;
    if (mode.startsWith('LUMA')) { v = tune & 7; p &= 255; } else { v = (p >> 5) & 7; p = ((p & 31) << 3) | ((p & 28) >> 2); }
    const w = isW || (isX && v !== 7 && p >= 128);
    if (isX && v !== 7) p = p >= 128 ? ((~p) & 127) << 1 : p << 1;
    if (w) {
      if (v === 0) return ((((p << 7) & 0x7F00) | p) ^ 0xFFFFFF);
      if (v !== 7) v ^= 7;
      return ((((v >> 2) & 1) * p) << 16 | (((v >> 1) & 1) * p) << 8 | (v & 1) * p) ^ 0xFFFFFF;
    }
    return v === 0 ? (p << 16) | ((p << 7) & 0x7F00) : (((v >> 2) & 1) * p) << 16 | (((v >> 1) & 1) * p) << 8 | (v & 1) * p;
  }
  if (mode.startsWith('HSV')) {
    if (mode.startsWith('HSV8')) p = ((p & 0xF0) * 0x110) | ((p & 0x0F) * 0x11);
    let v = DebugDisplays.polarColors[((p >> 8) + tune) & 255]; p &= 255;
    const w = isW || (isX && p >= 128);
    if (isX) p = p >= 128 ? ((p & 127) << 1) ^ 0xFE : p << 1;
    if (w) v ^= 0xFFFFFF;
    let o = 0;
    for (let s = 0; s < 24; s += 8) o |= ((((v >> s) & 255) * p + 255) >> 8) << s;
    return w ? o ^ 0xFFFFFF : o;
  }
  if (mode === 'RGB8') return ((p & 0xE0) * 0x1236E & 0xFF0000) | ((p & 0x1C) * 0x91C & 0xFF00) | ((p & 3) * 0x55 & 0xFF);
  if (mode === 'RGB16') return ((p & 0xF800) << 8) | ((p & 0xE000) << 3) | ((p & 0x7E0) << 5) | ((p & 0x600) >> 1) | ((p & 0x1F) << 3) | ((p & 0x1C) >> 2);
  return p & 0xFFFFFF;
};
// numeric colours go through the window's colour mode
DebugDisplays.Reader.prototype.colorIn = function (win) {
  if (this.isNum()) return DebugDisplays.translate(this.num(), win);
  return this.color();
};
// a colour-mode key with its optional tune; returns true if it was one
DebugDisplays.modeKey = function (k, r, win) {
  if (!DebugDisplays.MODES.includes(k)) return false;
  win.colorMode = k; win.colorTune = 0;
  if (k.startsWith('LUMA')) {
    if (r.isKey() && DebugDisplays.HUES.includes(r.peek().v.toUpperCase())) win.colorTune = DebugDisplays.HUES.indexOf(r.key());
    else if (r.isNum()) win.colorTune = r.num();
  } else if (k.startsWith('HSV') && r.isNum()) win.colorTune = r.num();
  return true;
};

// ── PLOT ────────────────────────────────────────────────────────────────────
DebugDisplays.types.PLOT = class extends DebugDisplays.Window {
  pcXY(x, y) { return this.pcDots(x, y, this.dirX, this.dirY, this.dotX, this.dotY); }   // (PNut: Y from the bottom unless DIRY, / DOTSIZE)
  configure(r) {
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v | 0));
    this.W = 256; this.H = 256; this.dotX = 1; this.dotY = 1; this.backColor = 0; this.updateMode = false;
    this.colorMode = 'RGB24'; this.colorTune = 0; this.lut = new Array(256).fill(0);
    while (!r.done) {
      const k = r.key();
      if (k === null) break;
      if (this.common(k, r) || DebugDisplays.modeKey(k, r, this)) continue;
      if (k === 'SIZE') { if (r.isNum()) this.W = clamp(r.num(), 32, 2048); if (r.isNum()) this.H = clamp(r.num(), 32, 2048); }
      else if (k === 'DOTSIZE') { if (r.isNum()) { this.dotX = this.dotY = clamp(r.num(), 1, 256); if (r.isNum()) this.dotY = clamp(r.num(), 1, 256); } }
      else if (k === 'LUTCOLORS') this.lutColors(r);
      else if (k === 'BACKCOLOR') { const c = r.colorIn(this); if (c !== null) this.backColor = c; }
      else if (k === 'UPDATE') this.updateMode = true;
    }
    this.title = this.title || `${this.name} - PLOT`;
    Object.assign(this, { pixelX: 0, pixelY: 0, offsetX: 0, offsetY: 0, dirX: false, dirY: false, plotColor: 0x00FFFF, textColor: 0xFFFFFF,
      opacity: 255, precise: 8, lineSize: 1, textSize: 10, textStyle: 1, textAngle: 0, polar: false, twoPi: 2 ** 32, theta: 0 });
    this.sprites = [];
    this.setSize(this.W * this.dotX, this.H * this.dotY);
    // B0 is drawn into at logical resolution; the visible canvas shows it scaled by DOTSIZE
    this.b0 = document.createElement('canvas'); this.b0.width = this.W; this.b0.height = this.H;
    this.c0 = this.b0.getContext('2d');
    this.c0.fillStyle = DebugDisplays.css(this.backColor); this.c0.fillRect(0, 0, this.W, this.H);
    this.b1 = document.createElement('canvas'); this.b1.width = this.W; this.b1.height = this.H;
    this.present();
  }
  lutColors(r) { for (let i = 0; i < 256; i++) { const c = r.colorIn(this); if (c === null) break; this.lut[i] = c; } }
  // integer screen position (shapes, text, sprites)
  xy() {
    return [this.dirX ? this.W - 1 - this.offsetX - this.pixelX : this.offsetX + this.pixelX,
      this.dirY ? this.offsetY + this.pixelY : this.H - 1 - this.offsetY - this.pixelY];
  }
  // sub-pixel position for DOT and LINE (pixel centres at integers)
  fxy(u, v) {
    const sx = (this.dirX ? ((this.W - 1 - this.offsetX) * 256) - u * 2 ** this.precise : this.offsetX * 256 + u * 2 ** this.precise) / 256;
    const sy = (this.dirY ? this.offsetY * 256 + v * 2 ** this.precise : (this.H - 1 - this.offsetY) * 256 - v * 2 ** this.precise) / 256;
    return [sx + 0.5, sy + 0.5];
  }
  polarXY(rho, t) {
    const a = (t + this.theta) / this.twoPi * 2 * Math.PI;
    return [Math.round(rho * Math.cos(a)), Math.round(rho * Math.sin(a))];
  }
  textAngleOf(n) { return this.polar ? Math.round((n % this.twoPi) / this.twoPi * 3600) : (n % 360) * 10; }
  update(r) {
    const c = this.c0, css = DebugDisplays.css, clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v | 0));
    const alpha = o => { c.globalAlpha = (o & 255) / 255; };
    parse: while (!r.done) {
      const k = r.key();
      if (k === null) break;
      if (k === 'COLOR' || DebugDisplays.isColorKey(k)) {
        if (k !== 'COLOR') r.i--;
        const col = r.colorIn(this);
        if (col !== null) { this.plotColor = col; if (r.isKey() && r.peek().v.toUpperCase() === 'TEXT') this.textColor = col; }
        continue;
      }
      if (DebugDisplays.modeKey(k, r, this)) continue;
      switch (k) {
        case 'BACKCOLOR': { const col = r.colorIn(this); if (col !== null) this.backColor = col; break; }
        case 'LUTCOLORS': this.lutColors(r); break;
        case 'PRECISE': this.precise ^= 8; break;
        case 'ORIGIN':
          if (r.isNum()) { this.offsetX = r.num(); if (r.isNum()) this.offsetY = r.num(); }
          else { this.offsetX = this.pixelX; this.offsetY = this.pixelY; }
          break;
        case 'SET': {
          if (!r.isNum()) break parse; let a = r.num();
          if (!r.isNum()) break parse; let b = r.num();
          if (this.polar) [a, b] = this.polarXY(a, b);
          this.pixelX = a; this.pixelY = b; break;
        }
        case 'POLAR':
          this.polar = true; this.twoPi = 2 ** 32; this.theta = 0;
          if (r.isNum()) { const n = r.num(); this.twoPi = n === -1 ? -(2 ** 32) : n === 0 ? 2 ** 32 : n; if (r.isNum()) this.theta = r.num(); }
          break;
        case 'CARTESIAN':
          this.polar = false;
          if (r.isNum()) { this.dirY = r.num() !== 0; if (r.isNum()) this.dirX = r.num() !== 0; }
          break;
        case 'DOT': {
          let s = this.lineSize, o = this.opacity;
          if (r.isNum()) { s = r.num(); if (r.isNum()) o = r.num(); }
          const [x, y] = this.fxy(this.pixelX, this.pixelY), rad = Math.max(0.5, s * 2 ** this.precise / 512);
          alpha(o); c.fillStyle = css(this.plotColor); c.beginPath(); c.arc(x, y, rad, 0, 7); c.fill(); c.globalAlpha = 1;
          break;
        }
        case 'LINE': {
          if (!r.isNum()) break parse; let a = r.num();
          if (!r.isNum()) break parse; let b = r.num();
          let s = this.lineSize, o = this.opacity;
          if (r.isNum()) { s = r.num(); if (r.isNum()) o = r.num(); }
          if (this.polar) [a, b] = this.polarXY(a, b);
          const [x0, y0] = this.fxy(this.pixelX, this.pixelY), [x1, y1] = this.fxy(a, b);
          alpha(o); c.strokeStyle = css(this.plotColor); c.lineCap = 'round';
          c.lineWidth = Math.max(1, s * 2 ** this.precise / 256);
          c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); c.globalAlpha = 1;
          this.pixelX = a; this.pixelY = b;
          break;
        }
        case 'CIRCLE': case 'OVAL': case 'BOX': case 'OBOX': {
          const [cx, cy] = this.xy();
          const need = { CIRCLE: 1, OVAL: 2, BOX: 2, OBOX: 4 }[k], a = [];
          for (let i = 0; i < need; i++) { if (!r.isNum()) break parse; a.push(r.num()); }
          let thick = 0, o = this.opacity;
          if (r.isNum()) { thick = r.num(); if (r.isNum()) o = r.num(); }
          const [xs, ys, rx, ry] = k === 'CIRCLE' ? [a[0], a[0], a[0] >> 1, a[0] >> 1] : k === 'OVAL' ? [a[0], a[1], a[0] >> 1, a[1] >> 1] : k === 'BOX' ? [a[0], a[1], 0, 0] : a;
          this.shape(cx, cy, xs, ys, rx, ry, thick, this.plotColor, o);
          break;
        }
        case 'TEXT': {
          const a = [this.textSize, this.textStyle, this.textAngle];
          for (let i = 0; i < 3; i++) { if (!r.isNum()) break; a[i] = r.num(); if (i === 2) a[2] = this.textAngleOf(a[2]); }
          if (!r.isStr()) break parse;
          this.text(r.str(), a[0], a[1], a[2]);
          break;
        }
        case 'OPACITY': if (r.isNum()) this.opacity = r.num() & 255; break;
        case 'LINESIZE': if (r.isNum()) this.lineSize = r.num(); break;
        case 'TEXTSIZE': if (r.isNum()) this.textSize = clamp(r.num(), 6, 200); break;
        case 'TEXTSTYLE': if (r.isNum()) this.textStyle = r.num(); break;
        case 'TEXTANGLE': if (r.isNum()) this.textAngle = this.textAngleOf(r.num()); break;
        case 'CLEAR': c.fillStyle = css(this.backColor); c.fillRect(0, 0, this.W, this.H); break;
        case 'UPDATE': this.present(); break;
        case 'SAVE': { while (!r.done && !r.isStr()) r.next(); const n = r.str(null); if (n !== null) DebugDisplays.dataURLSave(this.b1, n); break; }
        case 'SPRITEDEF': {
          if (!r.isNum()) break parse;
          const id = clamp(r.num(), 0, 255); if (!r.isNum()) break parse;
          const xs = clamp(r.num(), 1, 32); if (!r.isNum()) break parse;
          const ys = clamp(r.num(), 1, 32);
          const sp = { xs, ys, pix: new Uint8Array(xs * ys), pal: new Uint32Array(256) };
          let i = 0;
          for (; i < xs * ys && r.isNum(); i++) sp.pix[i] = r.num();
          if (i === xs * ys) for (let j = 0; j < 256 && r.isNum(); j++) sp.pal[j] = r.num() >>> 0;
          this.sprites[id] = sp;
          break;
        }
        case 'SPRITE': {
          if (!r.isNum()) break parse;
          const sp = this.sprites[clamp(r.num(), 0, 255)];
          let orient = 0, scale = 1, opa = this.opacity;
          if (r.isNum()) { orient = clamp(r.num(), 0, 7); if (r.isNum()) { scale = clamp(r.num(), 1, 64); if (r.isNum()) opa = clamp(r.num(), 0, 255); } }
          if (sp) this.sprite(sp, orient, scale, opa);
          break;
        }
        default: break;                         // LAYER / CROP / PC_KEY / PC_MOUSE: not supported here
      }
    }
    c.globalAlpha = 1;
    if (!this.updateMode) this.present();
  }
  present() { this.b1.getContext('2d').drawImage(this.b0, 0, 0); this.show = true; }
  shape(xc, yc, xs, ys, xro, yro, thick, col, opa) {
    if (xs < 1 || xs > 2048 || ys < 1 || ys > 2048 || xro < 0 || xro > 1024 || yro < 0 || yro > 1024 || thick < 0) return;
    const c = this.c0, solid = thick === 0 || 2 * thick >= xs || 2 * thick >= ys;
    const xl = xc - (xs >> 1), yt = yc - (ys >> 1);
    c.globalAlpha = (opa & 255) / 255; c.fillStyle = DebugDisplays.css(col);
    if (xro === 0 || yro === 0) {
      if (solid) c.fillRect(xl, yt, xs, ys);
      else { c.fillRect(xl, yt, xs, thick); c.fillRect(xl, yt + ys - thick, xs, thick); c.fillRect(xl, yt + thick, thick, ys - 2 * thick); c.fillRect(xl + xs - thick, yt + thick, thick, ys - 2 * thick); }
    } else {
      xro = Math.min(xro, xs >> 1); yro = Math.min(yro, ys >> 1);
      const path = (x, y, w, h, rx, ry) => {
        c.moveTo(x + rx, y);
        c.lineTo(x + w - rx, y); c.ellipse(x + w - rx, y + ry, rx, ry, 0, -Math.PI / 2, 0);
        c.lineTo(x + w, y + h - ry); c.ellipse(x + w - rx, y + h - ry, rx, ry, 0, 0, Math.PI / 2);
        c.lineTo(x + rx, y + h); c.ellipse(x + rx, y + h - ry, rx, ry, 0, Math.PI / 2, Math.PI);
        c.lineTo(x, y + ry); c.ellipse(x + rx, y + ry, rx, ry, 0, Math.PI, Math.PI * 1.5);
        c.closePath();
      };
      c.beginPath();
      path(xl, yt, xs, ys, xro, yro);
      const ix = xro - thick, iy = yro - thick;
      if (!solid && ix > 0 && iy > 0) { path(xl + thick, yt + thick, xs - 2 * thick, ys - 2 * thick, ix, iy); c.fill('evenodd'); }
      else if (!solid) { c.rect(xl + thick, yt + thick, xs - 2 * thick, ys - 2 * thick); c.fill('evenodd'); }
      else c.fill();
    }
    c.globalAlpha = 1;
  }
  text(s, size, style, angle) {
    const c = this.c0, [x, y] = this.xy();
    const wt = [100, 400, 700, 900][style & 3], px = size * 96 / 72;
    c.save();
    c.font = `${style & 4 ? 'italic ' : ''}${wt} ${px}px ${DebugDisplays.FONT}`;
    c.textBaseline = 'top'; c.textAlign = 'left';
    const m = c.measureText(s), w = m.width, h = (m.fontBoundingBoxAscent || px * 0.8) + (m.fontBoundingBoxDescent || px * 0.25);
    const tx = [-w / 2, -w / 2, 0, -w][(style >> 4) & 3], ty = [h / 2, h / 2, h, 0][(style >> 6) & 3];
    const th = angle / 3600 * 2 * Math.PI;
    const rx = Math.round(tx * Math.cos(th) - ty * Math.sin(th)), ry = Math.round(tx * Math.sin(th) + ty * Math.cos(th));
    c.translate(x + rx, y - ry); c.rotate(-th);
    c.fillStyle = DebugDisplays.css(this.textColor);
    c.fillText(s, 0, 0);
    if (style & 8) c.fillRect(0, h - Math.max(1, px / 14) * 2, w, Math.max(1, px / 14));
    c.restore();
  }
  sprite(sp, orient, scale, opa) {
    let [x, y] = this.xy();
    x += scale >> 1; y += scale >> 1;
    const { xs, ys } = sp;
    for (let yy = 1; yy <= ys; yy++) for (let xx = 1; xx <= xs; xx++) {
      const col = sp.pal[sp.pix[(yy - 1) * xs + xx - 1]], a = (((col >>> 24) * opa + 255) >> 8);
      if (!a) continue;
      const [dx, dy] = [[xx - 1, yy - 1], [xs - xx, yy - 1], [xx - 1, ys - yy], [xs - xx, ys - yy],
        [yy - 1, xx - 1], [yy - 1, xs - xx], [ys - yy, xx - 1], [ys - yy, xs - xx]][orient];
      this.shape(x + dx * scale, y + dy * scale, scale, scale, 0, 0, 0, col & 0xFFFFFF, a);
    }
  }
  draw() {
    if (!this.show) return;
    this.show = false;
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.drawImage(this.b1, 0, 0, this.w, this.h);
  }
};

// ── SCOPE_XY ────────────────────────────────────────────────────────────────
DebugDisplays.types.SCOPE_XY = class extends DebugDisplays.Window {
  configure(r) {
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v | 0));
    Object.assign(this, { width: 256, range: 0x7FFFFFFF, samples: 256, rate: 1, dotSize: 6, textSize: 10, back: 0, gridColor: 0x404040,
      polar: false, twoPi: 2 ** 32, theta: 0, logScale: false, pack: null, nTraces: 0 });
    this.labels = Array(8).fill(''); this.colors = [0x00FF00, 0xFF0000, 0x00FFFF, 0xFFFF00, 0xFF00FF, 0x7F7FFF, 0xFF7F00, 0x7F7F00];
    while (!r.done) {
      if (r.isStr()) { this.channel(r); continue; }
      const k = r.key();
      if (k === null) break;                    // a stray number ends the configuration (PNut would hang)
      if (this.common(k, r) || DebugDisplays.packKey(k, r, this)) continue;
      if (k === 'SIZE') { if (r.isNum()) this.width = clamp(r.num() * 2, 32, 2048); }
      else if (k === 'RANGE') { if (r.isNum()) this.range = clamp(r.num(), 1, 0x7FFFFFFF); }
      else if (k === 'SAMPLES') { if (r.isNum()) this.samples = clamp(r.num(), 0, 2048); }
      else if (k === 'RATE') { if (r.isNum()) this.rate = clamp(r.num(), 1, 2048); }
      else if (k === 'DOTSIZE') { if (r.isNum()) this.dotSize = clamp(r.num(), 2, 20); }
      else if (k === 'TEXTSIZE') { if (r.isNum()) this.textSize = clamp(r.num(), 6, 200); }
      else if (k === 'COLOR') { const b = r.color(); if (b !== null) { this.back = b; const g = r.color(); if (g !== null) this.gridColor = g; } }
      else if (k === 'POLAR') {
        this.polar = true; this.twoPi = 2 ** 32; this.theta = 0;
        if (r.isNum()) { const n = r.num(); this.twoPi = n === -1 ? -(2 ** 32) : n === 0 ? 2 ** 32 : n; if (r.isNum()) this.theta = r.num(); }
      }
      else if (k === 'LOGSCALE') this.logScale = true;
    }
    this.title = this.title || `${this.name} - SCOPE_XY`;
    this.scale = this.width / 2 / this.range;
    const m = DebugDisplays.measure(this.textSize);
    Object.assign(this, { font: m.font, chrW: m.chrW, chrH: m.chrH });
    this.m = m.chrH * 2;
    this.setSize(this.width + 4 * m.chrH, this.width + 4 * m.chrH);
    this.off = document.createElement('canvas'); this.off.width = this.w; this.off.height = this.h;
    this.oc = this.off.getContext('2d');
    this.buf = new Int32Array(2048 * 16); this.ptr = 0; this.pop = 0; this.rateCount = 0;
    this.grid(); this.present();
  }
  channel(r) {
    const s = r.str();
    if (this.nTraces !== 8) this.nTraces++;
    this.labels[this.nTraces - 1] = s;
    const c = r.color(); if (c !== null) this.colors[this.nTraces - 1] = c;
  }
  grid() {
    const c = this.oc, css = DebugDisplays.css, W = this.w, cx = this.m + (this.width >> 1);
    c.globalAlpha = 1;
    c.fillStyle = css(this.back); c.fillRect(0, 0, W, W);
    c.strokeStyle = css(this.gridColor); c.lineWidth = 1;
    c.beginPath(); c.arc(cx + 0.5, cx + 0.5, this.width / 2, 0, 2 * Math.PI); c.stroke();
    c.fillStyle = css(this.gridColor); c.fillRect(cx, 0, 1, W); c.fillRect(0, cx, W, 1);
    c.font = this.font; c.textBaseline = 'top';
    c.fillText('r=' + this.range + (this.logScale ? ' logscale' : ''), (W >> 1) + this.chrW * 2, this.chrH >> 1);
    c.font = 'italic bold ' + this.font;
    for (let i = 0; i < 8; i++) {
      if (!this.labels[i]) continue;
      const tw = c.measureText(this.labels[i]).width;
      const x = (i & 2) === 0 ? this.chrW : W - this.chrW - tw;
      let y = i < 4 ? this.chrW : W - this.chrW - this.chrH * 2;
      if (i & 1) y += this.chrH;
      c.fillStyle = css(this.colors[i]); c.fillText(this.labels[i], x, y);
    }
  }
  point(a, b) {
    const R = this.width >> 1;
    let fx, fy;
    if (!this.polar) {
      if (!this.logScale) { fx = a * this.scale; fy = b * this.scale; }
      else { const h = Math.hypot(a, b), Rf = Math.log2(h + 1) / Math.log2(this.range + 1) * R; fx = h ? Rf * a / h : 0; fy = h ? Rf * b / h : 0; }
    } else {
      let Rf;
      if (this.logScale) { if (a < 0 || this.range === 1) return null; Rf = a ? Math.log2(a) / Math.log2(this.range) * R : 0; }
      else Rf = a * this.scale;
      const phi = (b + this.theta) / this.twoPi * 2 * Math.PI;
      fx = Rf * Math.cos(phi); fy = Rf * Math.sin(phi);
    }
    if (!isFinite(fx) || !isFinite(fy)) return null;
    return [this.w / 2 + fx + 0.5, this.h / 2 - fy + 0.5];
  }
  dot(a, b, col, opa) {
    const p = this.point(a, b);
    if (!p) return;
    const c = this.oc;
    c.globalAlpha = opa / 255; c.fillStyle = DebugDisplays.css(col);
    c.beginPath(); c.arc(p[0], p[1], Math.max(0.5, this.dotSize / 4), 0, 7); c.fill();
  }
  update(r) {
    let ch = 0;
    const samp = new Int32Array(16);
    while (!r.done) {
      if (r.isStr()) break;
      if (r.isKey()) {
        const k = r.key();
        if (k === 'CLEAR') { this.grid(); this.present(); this.pop = 0; this.rateCount = 0; }
        else if (k === 'SAVE') { while (!r.done && !r.isStr()) r.next(); const n = r.str(null); if (n !== null) DebugDisplays.dataURLSave(this.front, n); }
        continue;
      }
      for (const v of DebugDisplays.unpack(r.num(), this.pack)) {
        if (!this.nTraces) continue;
        samp[ch++] = v;
        if (ch === 2 * this.nTraces) { ch = 0; this.addSet(samp); }
      }
    }
  }
  addSet(samp) {
    if (this.samples === 0) {
      for (let j = this.nTraces - 1; j >= 0; j--) this.dot(samp[2 * j], samp[2 * j + 1], this.colors[j], 255);
      this.oc.globalAlpha = 1;
      if (++this.rateCount === this.rate) { this.rateCount = 0; this.present(); }
      return;
    }
    this.buf.set(samp, this.ptr * 16); this.ptr = (this.ptr + 1) & 2047;
    if (this.pop < this.samples) this.pop++;
    if (++this.rateCount !== this.rate) return;
    this.rateCount = 0;
    this.want = true;                          // the trail is redrawn when the browser next paints
  }
  render() {
    this.grid();
    for (let j = this.nTraces - 1; j >= 0; j--)
      for (let k = this.pop - 1; k >= 0; k--) {
        const p = ((this.ptr - k - 1) & 2047) * 16 + 2 * j;
        this.dot(this.buf[p], this.buf[p + 1], this.colors[j], 255 - Math.floor(k * 255 / this.samples));
      }
    this.oc.globalAlpha = 1;
    this.present();
  }
  present() {
    if (!this.front) { this.front = document.createElement('canvas'); this.front.width = this.w; this.front.height = this.h; }
    this.front.getContext('2d').drawImage(this.off, 0, 0); this.show = true;
  }
  draw() {
    if (this.want) { this.want = false; this.render(); }
    if (!this.show) return;
    this.show = false;
    this.ctx.drawImage(this.front, 0, 0, this.w, this.h);
  }
};

// ── LOGIC ───────────────────────────────────────────────────────────────────
DebugDisplays.SCOPE_COLORS = [0x00FF00, 0xFF0000, 0x00FFFF, 0xFFFF00, 0xFF00FF, 0x7F7FFF, 0xFF7F00, 0x7F7F00];
DebugDisplays.types.LOGIC = class extends DebugDisplays.Window {
  configure(r) {
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v | 0));
    Object.assign(this, { samples: 32, spacing: 8, rate: 1, dotSize: 0, lineSize: 3, textSize: 10, back: 0, gridColor: 0x404040, pack: null, n: 0 });
    this.label = []; this.color = []; this.bits = [];
    while (!r.done) {
      if (r.isNum()) break;
      if (r.isStr()) { this.channel(r); continue; }
      const k = r.key();
      if (this.common(k, r) || DebugDisplays.packKey(k, r, this)) continue;
      if (k === 'SAMPLES') { if (r.isNum()) this.samples = clamp(r.num(), 4, 2047); }
      else if (k === 'SPACING') { if (r.isNum()) this.spacing = clamp(r.num(), 1, 32); }
      else if (k === 'RATE') { if (r.isNum()) this.rate = clamp(r.num(), 1, 2048); }
      else if (k === 'DOTSIZE') { if (r.isNum()) this.dotSize = clamp(r.num(), 0, 32); }
      else if (k === 'LINESIZE') { if (r.isNum()) this.lineSize = clamp(r.num(), 1, 32); }
      else if (k === 'TEXTSIZE') { if (r.isNum()) this.textSize = clamp(r.num(), 6, 200); }
      else if (k === 'COLOR') { const b = r.color(); if (b !== null) { this.back = b; const g = r.color(); if (g !== null) this.gridColor = g; } }
    }
    if (!this.n) { for (let i = 0; i < 32; i++) { this.label[i] = String(i); this.color[i] = 0x00FF00; this.bits[i] = 1; } this.n = 32; }
    this.title = this.title || `${this.name} - LOGIC`;
    this.trigMask = 0; this.trigMatch = 1; this.trigOffset = this.samples >> 1; this.holdOff = this.samples; this.holdOffCount = 0;
    this.armed = false; this.triggered = false; this.toggle = false;
    this.buf = new Int32Array(2048); this.ptr = 0; this.pop = 0; this.rateCount = 0;
    let cols = 0;
    for (let i = 0; i < this.n; i++) cols = Math.max(cols, this.label[i].length + 2);
    const m = DebugDisplays.measure(this.textSize);
    Object.assign(this, { font: m.font, chrW: m.chrW, chrH: m.chrH });
    this.vW = this.samples * this.spacing; this.vH = this.n * m.chrH;
    this.mL = cols * m.chrW; this.mT = m.chrH; this.mR = m.chrH; this.mB = m.chrH;
    this.setSize(this.mL + this.vW + this.mR, this.mT + this.vH + this.mB);
    this.render();
  }
  channel(r) {
    const s = r.str();
    if (this.n >= 32) return;
    const j = this.n;
    this.label[j] = s;
    let v = r.isNum() ? Math.max(1, Math.min(32, r.num())) : 1;
    v = Math.min(v, 32 - j);
    let isRange = false;
    if (r.isKey() && r.peek().v.toUpperCase() === 'RANGE') { r.next(); isRange = true; }
    let c = r.color(); if (c === null) c = DebugDisplays.SCOPE_COLORS[j % 8];
    for (let i = 0; i < v; i++) {
      this.color[j + i] = c;
      if (isRange) {
        this.bits[j + i] = v;
        if (i === 1) { this.label[j + 1] = String(v); this.color[j + 1] = (c >>> 2) & 0x3F3F3F; }
        if (i > 1) this.label[j + i] = '';
      } else {
        this.bits[j + i] = 1;
        if (v > 1) this.label[j + i] = i === 0 ? s + ' 0' : String(i);
      }
    }
    this.n += v;
  }
  update(r) {
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v | 0));
    while (!r.done) {
      if (r.isStr()) break;
      if (r.isKey()) {
        const k = r.key();
        if (k === 'TRIGGER') {
          this.armed = false;
          if (!r.isNum()) continue; this.trigMask = r.num();
          if (!r.isNum()) continue; this.trigMatch = r.num();
          if (r.isNum()) this.trigOffset = clamp(r.num(), 0, this.samples - 1);
        }
        else if (k === 'HOLDOFF') { if (r.isNum()) { this.holdOff = clamp(r.num(), 2, 2048); this.holdOffCount = 0; } }
        else if (k === 'CLEAR') { this.triggered = false; this.pop = 0; this.rateCount = 0; this.render(false); }
        else if (k === 'SAVE') { while (!r.done && !r.isStr()) r.next(); const n = r.str(null); if (n !== null) DebugDisplays.dataURLSave(this.canvas, n); }
        continue;
      }
      for (const w of DebugDisplays.unpack(r.num(), this.pack)) this.add(w);
    }
  }
  add(w) {
    this.buf[this.ptr] = w | 0;
    this.ptr = (this.ptr + 1) & 2047;
    if (this.pop < this.samples) this.pop++;
    this.triggered = false;
    if (this.trigMask !== 0) {
      if (this.pop !== this.samples) return;
      const t = this.buf[(this.ptr - this.trigOffset) & 2047];
      const hit = ((t ^ this.trigMatch) & this.trigMask) === 0;
      if (this.armed) { if (hit) { this.triggered = true; this.armed = false; } }
      else if (!hit) this.armed = true;
      if (this.holdOffCount > 0) this.holdOffCount--;
      if (!this.triggered || this.holdOffCount > 0) return;
      this.holdOffCount = this.holdOff;
      if (++this.rateCount === this.rate) { this.rateCount = 0; this.render(true); }   // triggered frames show this moment
    } else if (++this.rateCount === this.rate) { this.rateCount = 0; this.want = true; }
  }
  draw() { if (this.want) { this.want = false; this.render(true); } }
  render(trace) {
    const c = this.ctx, css = DebugDisplays.css, { mL, mT, vW, vH, chrH, chrW } = this;
    c.globalAlpha = 1;
    c.fillStyle = css(this.back); c.fillRect(0, 0, this.w, this.h);
    c.strokeStyle = css(this.gridColor); c.lineWidth = 1; c.setLineDash([]);
    c.strokeRect(mL - 0.5, mT - 0.5, vW + 1, vH + 1);
    c.font = 'italic bold ' + this.font; c.textBaseline = 'top';
    for (let i = 0, y = mT + vH - chrH; i < this.n; i++, y -= chrH) { c.fillStyle = css(this.color[i]); c.fillText(this.label[i], chrW, y); }
    if (this.triggered) {
      this.toggle = !this.toggle;
      const x = mL + vW - this.trigOffset * this.spacing + 0.5;
      c.strokeStyle = css(this.toggle ? this.back : this.gridColor);
      c.beginPath(); c.moveTo(x, mT + 1); c.lineTo(x, mT + vH); c.stroke();
      c.strokeStyle = css(this.toggle ? this.gridColor : this.back); c.setLineDash([3, 3]);
      c.beginPath(); c.moveTo(x, mT + 1); c.lineTo(x, mT + vH); c.stroke(); c.setLineDash([]);
    }
    if (!trace) return;
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (let j = 0; j < this.n;) {
      const b = this.bits[j], col = css(this.color[j]);
      const bot = mT + vH - chrH * j - ((chrH * 3) >> 4), top = mT + vH - chrH * (j + b - 1) - ((chrH * 13) >> 4);
      const mask = b === 32 ? 4294967295 : 2 ** b - 1;
      if (b > 1) {
        c.strokeStyle = css((this.color[j] >>> 2) & 0x3F3F3F); c.lineWidth = 1;
        c.beginPath(); c.moveTo(mL + 1, top + 0.5); c.lineTo(mL + vW - 1, top + 0.5); c.moveTo(mL + 1, bot + 0.5); c.lineTo(mL + vW - 1, bot + 0.5); c.stroke();
      }
      const pts = [];
      for (let k = this.pop - 1; k >= 0; k--) {
        const x = mL + vW - (k + 1) * this.spacing;
        const raw = this.buf[(this.ptr - k - 1) & 2047] >>> 0;
        const v = b === 32 ? raw : Math.floor(raw / 2 ** j) % (mask + 1);
        const y = bot + Math.trunc(v * (top - bot) / mask);
        pts.push([x + (k === this.pop - 1 ? 1 : 0), y], [x + this.spacing - (k === 0 ? 1 : 0), y]);
      }
      if (pts.length) {
        c.strokeStyle = col; c.lineWidth = this.lineSize;
        c.beginPath(); c.moveTo(pts[0][0] + 0.5, pts[0][1] + 0.5);
        for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0] + 0.5, pts[i][1] + 0.5);
        c.stroke();
        if (this.dotSize > 0) { c.fillStyle = col; for (const [x, y] of pts) { c.beginPath(); c.arc(x + 0.5, y + 0.5, this.dotSize / 2, 0, 7); c.fill(); } }
      }
      j += b;
    }
  }
};

// ── MIDI ────────────────────────────────────────────────────────────────────
DebugDisplays.types.MIDI = class extends DebugDisplays.Window {
  configure(r) {
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v | 0));
    Object.assign(this, { size: 4, first: 21, last: 108, channel: 0, on: [0x00FFFF, 0xFF00FF], state: 0, note: 0 });
    this.vel = new Int16Array(128);
    while (!r.done) {
      const k = r.key();
      if (k === null) break;
      if (this.common(k, r)) continue;
      if (k === 'SIZE') { if (r.isNum()) this.size = clamp(r.num(), 1, 50); }
      else if (k === 'RANGE') { if (r.isNum()) { this.first = clamp(r.num(), 0, 127); this.last = this.first; if (r.isNum()) this.last = clamp(r.num(), this.first, 127); } }
      else if (k === 'CHANNEL') { if (r.isNum()) this.channel = clamp(r.num(), 0, 15); }
      else if (k === 'COLOR') { const a = r.color(); if (a !== null) { this.on[0] = a; const b = r.color(); if (b !== null) this.on[1] = b; } }
    }
    this.title = this.title || `${this.name} - MIDI`;
    const K = this.K = 8 + this.size * 4, border = Math.floor(K / 6);
    const TWEAK = [10, -2, 16, 2, 22, 9, -4, 14, 0, 18, 4, 23], BLACK = [1, 3, 6, 8, 10];
    this.keys = [];
    let x = border, white = 0;
    for (let i = 0; i < 128; i++) {
      const n = i % 12, t = TWEAK[n], b = BLACK.includes(n);
      let key;
      if (b) { const left = x - Math.floor((K * (10 - t) + 16) / 32), right = left + Math.floor(K * 20 / 32); key = { b, left, right, bottom: K * 4, numX: Math.floor((left + right + 1) / 2) }; }
      else { key = { b, left: x, right: x + K, bottom: K * 6, numX: x + Math.floor((K * t + 16) / 32) }; x += K; if (i >= this.first && i <= this.last) white++; }
      this.keys.push(key);
    }
    if (this.keys[this.first].b) { this.offset = this.keys[this.first - 1].left - border; white++; } else this.offset = this.keys[this.first].left - border;
    if (this.keys[this.last].b) white++;
    this.textPt = Math.floor(K / 3);
    this.chrW = DebugDisplays.measure(this.textPt).chrW;
    this.setSize(K * white + 2 * border, K * 6 + border);
    this.render(true);
  }
  update(r) {
    while (!r.done) {
      if (r.isStr()) break;
      if (r.isKey()) {
        const k = r.key();
        if (k === 'CLEAR') this.render(true);
        else if (k === 'SAVE') { while (!r.done && !r.isStr()) r.next(); const n = r.str(null); if (n !== null) DebugDisplays.dataURLSave(this.canvas, n); }
        continue;
      }
      this.byte(r.num());
    }
  }
  byte(v) {
    v &= 0xFF;
    if (v & 0x80) this.state = 0;
    switch (this.state) {
      case 0:
        if ((v & 0x0F) === this.channel) { if ((v & 0xF0) === 0x90) this.state = 1; else if ((v & 0xF0) === 0x80) this.state = 3; }
        break;
      case 1: this.note = v; this.state = 2; break;
      case 2: this.vel[this.note] = v; this.state = 1; this.want = true; break;
      case 3: this.note = v; this.state = 4; break;
      case 4: this.vel[this.note] = -v; this.state = 3; this.want = true; break;
    }
  }
  draw() { if (this.want) { this.want = false; this.render(false); } }
  render(clear) {
    if (clear) this.vel.fill(0);
    const c = this.ctx, K = this.K, rr = Math.floor(K / 4);
    c.fillStyle = '#BFCDDB'; c.fillRect(0, 0, this.w, this.h);
    const box = (l, t, rgt, b, fill) => {
      c.beginPath();
      if (c.roundRect) c.roundRect(l + 0.5, t + 0.5, rgt - l - 1, b - t - 1, rr / 2); else c.rect(l + 0.5, t + 0.5, rgt - l - 1, b - t - 1);
      c.fillStyle = fill; c.fill(); c.strokeStyle = '#808080'; c.lineWidth = 1; c.stroke();
    };
    const px = Math.round(this.textPt * 96 / 72);
    for (const black of [false, true]) {
      for (let i = this.first; i <= this.last; i++) {
        const k = this.keys[i];
        if (k.b !== black) continue;
        const L = k.left - this.offset, R = k.right - this.offset, B = k.bottom;
        box(L, -rr, R, B, black ? '#000000' : '#FFFFFF');
        if (this.vel[i] > 0) box(L, B - rr - Math.floor((B - rr) * this.vel[i] / 127), R, B, DebugDisplays.css(this.on[black ? 1 : 0]));
        c.save();
        c.font = `${px}px ${DebugDisplays.FONT}`;
        const h = px * 1.2;
        c.translate(k.numX - this.offset + Math.round(h / 2), this.chrW); c.rotate(Math.PI / 2);
        c.textBaseline = 'top'; c.fillStyle = black ? '#808080' : '#D0D0D0';
        c.fillText(String(i), 0, 0);
        c.restore();
      }
    }
  }
};

// ── BITMAP ──────────────────────────────────────────────────────────────────
DebugDisplays.types.BITMAP = class extends DebugDisplays.Window {
  pcXY(x, y) { return this.pcDots(x, y, false, false, this.dotX, this.dotY); }            // (PNut's dis_bitmap / dis_spectro branch: Y from the bottom, / DOTSIZE)
  configure(r) {
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v | 0));
    Object.assign(this, { W: 256, H: 256, dotX: 1, dotY: 1, sparse: -1, colorMode: 'RGB24', colorTune: 0, trace: 0, rate: 0, rateCount: 0, manual: false, pack: null });
    this.lut = new Array(256).fill(0);
    while (!r.done) {
      const k = r.key();
      if (k === null) break;
      if (this.common(k, r) || DebugDisplays.packKey(k, r, this) || DebugDisplays.modeKey(k, r, this)) continue;
      if (k === 'SIZE') { if (r.isNum()) this.W = clamp(r.num(), 1, 2048); if (r.isNum()) this.H = clamp(r.num(), 1, 2048); }
      else if (k === 'DOTSIZE') { if (r.isNum()) { this.dotX = this.dotY = clamp(r.num(), 1, 256); if (r.isNum()) this.dotY = clamp(r.num(), 1, 256); } }
      else if (k === 'SPARSE') { const c = r.colorIn(this); if (c !== null) this.sparse = c; }
      else if (k === 'LUTCOLORS') { for (let i = 0; i < 256; i++) { const c = r.colorIn(this); if (c === null) break; this.lut[i] = c; } }
      else if (k === 'TRACE') { if (r.isNum()) this.trace = r.num(); }
      else if (k === 'RATE') { if (r.isNum()) this.rate = r.num(); }
      else if (k === 'UPDATE') this.manual = true;
    }
    this.title = this.title || `${this.name} - BITMAP`;
    if (!(this.sparse !== -1 && this.dotX >= 4 && this.dotY >= 4)) this.sparse = -1;
    // keep huge sparse windows inside what a canvas can hold
    if (this.sparse !== -1 && (this.W * this.dotX > 8192 || this.H * this.dotY > 8192)) this.sparse = -1;
    this.setSize(this.W * this.dotX, this.H * this.dotY);
    if (this.sparse === -1) {
      this.img = new ImageData(this.W, this.H);
      this.px = new Uint32Array(this.img.data.buffer);
    } else {
      this.back = document.createElement('canvas'); this.back.width = this.w; this.back.height = this.h;
      this.bc = this.back.getContext('2d');
    }
    this.front = document.createElement('canvas');
    this.front.width = this.sparse === -1 ? this.W : this.w; this.front.height = this.sparse === -1 ? this.H : this.h;
    this.fc = this.front.getContext('2d');
    this.clearBitmap();
    this.setTrace(this.trace, this.rate === 0);
    if (this.rate === -1) this.rate = this.W * this.H;
    this.present(true);
  }
  background() {
    const m = this.colorMode;
    if (m.startsWith('LUT')) return this.lut[0] & 0xFFFFFF;
    if (['LUMA8W', 'HSV8W', 'RGBI8W', 'HSV16W'].includes(m)) return 0xFFFFFF;
    return 0;
  }
  static abgr(c) { return (0xFF000000 | (c & 0xFF) << 16 | (c & 0xFF00) | (c >> 16) & 0xFF) >>> 0; }
  clearBitmap() {
    const bg = this.background();
    if (this.px) this.px.fill(DebugDisplays.types.BITMAP.abgr(bg));
    else { this.bc.fillStyle = DebugDisplays.css(bg); this.bc.fillRect(0, 0, this.w, this.h); }
  }
  setTrace(path, modifyRate) {
    const p = path & 7;
    this.pixelX = [0, 2, 4, 5].includes(p) ? 0 : this.W - 1;
    this.pixelY = [0, 1, 4, 6].includes(p) ? 0 : this.H - 1;
    if (modifyRate) this.rate = p <= 3 ? this.W : this.H;
    this.trace = path & 0xF;
  }
  step() {
    const scroll = (this.trace & 8) !== 0, p = this.trace & 7, horiz = p <= 3;
    const aDir = p & 1 ? -1 : 1, bDir = p & 2 ? -1 : 1;
    const aMax = horiz ? this.W - 1 : this.H - 1, bMax = horiz ? this.H - 1 : this.W - 1;
    let a = horiz ? this.pixelX : this.pixelY, b = horiz ? this.pixelY : this.pixelX;
    if (a !== (aDir > 0 ? aMax : 0)) a += aDir;
    else {
      a = aDir > 0 ? 0 : aMax;
      if (scroll) { if (horiz) this.scroll(0, bDir); else this.scroll(bDir, 0); }
      else if (b !== (bDir > 0 ? bMax : 0)) b += bDir; else b = bDir > 0 ? 0 : bMax;
    }
    if (horiz) { this.pixelX = a; this.pixelY = b; } else { this.pixelY = a; this.pixelX = b; }
  }
  scroll(x, y) {
    const bg = this.background();
    if (this.px) {
      const W = this.W, H = this.H, src = this.px.slice(), fill = DebugDisplays.types.BITMAP.abgr(bg);
      this.px.fill(fill);
      for (let row = 0; row < H; row++) {
        const ty = row + y;
        if (ty < 0 || ty >= H) continue;
        const x0 = Math.max(0, -x), x1 = Math.min(W, W - x);
        if (x1 > x0) this.px.set(src.subarray(row * W + x0, row * W + x1), ty * W + x0 + x);
      }
    } else {
      const dx = x * this.dotX, dy = y * this.dotY, tmp = document.createElement('canvas');
      tmp.width = this.w; tmp.height = this.h; tmp.getContext('2d').drawImage(this.back, 0, 0);
      this.bc.fillStyle = DebugDisplays.css(bg); this.bc.fillRect(0, 0, this.w, this.h);
      this.bc.drawImage(tmp, dx, dy);
    }
  }
  plot(s) {
    const rgb = DebugDisplays.translate(s, this);
    if (this.px) { this.px[this.pixelY * this.W + this.pixelX] = DebugDisplays.types.BITMAP.abgr(rgb); return; }
    const c = this.bc, dX = this.dotX, dY = this.dotY, x0 = this.pixelX * dX, y0 = this.pixelY * dY;
    c.fillStyle = DebugDisplays.css(this.sparse); c.fillRect(x0, y0, dX, dY);
    const w = dX - (dX >> 2), h = dY - (dY >> 2), cx = x0 + (dX >> 1), cy = y0 + (dY >> 1);
    c.fillStyle = DebugDisplays.css(rgb);
    c.beginPath(); c.ellipse(cx - (w >> 1) + w / 2, cy - (h >> 1) + h / 2, w / 2, h / 2, 0, 0, 7); c.fill();
  }
  update(r) {
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v | 0));
    while (!r.done) {
      if (r.isStr()) break;
      if (r.isKey()) {
        const k = r.key();
        if (DebugDisplays.modeKey(k, r, this)) continue;
        if (k === 'LUTCOLORS') { for (let i = 0; i < 256; i++) { const c = r.colorIn(this); if (c === null) break; this.lut[i] = c; } }
        else if (k === 'TRACE') { if (r.isNum()) this.setTrace(r.num(), true); }
        else if (k === 'RATE') { if (r.isNum()) this.rate = r.num(); }
        else if (k === 'SET') { this.trace &= 7; if (r.isNum()) { this.pixelX = clamp(r.num(), 0, this.W - 1); if (r.isNum()) this.pixelY = clamp(r.num(), 0, this.H - 1); } }
        else if (k === 'SCROLL') { if (r.isNum()) { const x = clamp(r.num(), -this.W, this.W); if (r.isNum()) this.scroll(x, clamp(r.num(), -this.H, this.H)); } }
        else if (k === 'CLEAR') { this.clearBitmap(); if (!this.manual) this.present(); this.setTrace(this.trace, true); }
        else if (k === 'UPDATE') this.present(true);
        else if (k === 'SAVE') { while (!r.done && !r.isStr()) r.next(); const n = r.str(null); if (n !== null) { this.flush(); DebugDisplays.dataURLSave(this.front, n); } }
        continue;
      }
      for (const s of DebugDisplays.unpack(r.num(), this.pack)) {
        this.plot(s);
        this.rateCount = (this.rateCount + 1) | 0;
        if (this.rateCount === this.rate) { this.rateCount = 0; if (!this.manual) this.present(); }
        this.step();
      }
    }
  }
  // automatic presents are copied at the next paint; UPDATE (manual mode) copies at once
  present(now) { this.pending = true; if (now || this.manual) this.flush(); }
  flush() {
    if (!this.pending) return;
    this.pending = false;
    if (this.px) this.fc.putImageData(this.img, 0, 0); else this.fc.drawImage(this.back, 0, 0);
    this.show = true;
  }
  draw() {
    if (!this.manual) this.flush();
    if (!this.show) return;
    this.show = false;
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.drawImage(this.front, 0, 0, this.w, this.h);
  }
};

// ── the FFT engine shared by FFT and SPECTRO (PNut's integer FFT) ───────────
DebugDisplays.FFT = class {
  constructor(exp) {
    this.exp = exp; const N = this.N = 1 << exp;
    const REV4 = [0, 8, 4, 12, 2, 10, 6, 14, 1, 9, 5, 13, 3, 11, 7, 15];
    this.rev = i => (((REV4[i & 15] << 28) | (REV4[(i >> 4) & 15] << 24) | (REV4[(i >> 8) & 15] << 20)) & 0xFFF00000) >>> 0;
    this.sin = new Float64Array(N); this.cos = new Float64Array(N); this.win = new Float64Array(N);
    const round = DebugDisplays.roundEven;
    for (let i = 0; i < N; i++) {
      const t = this.rev(i) / 2 ** 32 * Math.PI;
      this.sin[i] = round(Math.sin(t) * 4096); this.cos[i] = round(Math.cos(t) * 4096);
      this.win[i] = round((1 - Math.cos(2 * Math.PI * i / N)) * 4096);
    }
    this.re = new Float64Array(N); this.im = new Float64Array(N); this.samp = new Int32Array(N);
    this.power = new Float64Array(N >> 1); this.angle = new Uint32Array(N >> 1);
  }
  run(mag) {
    const { N, re, im, sin, cos, win, samp } = this;
    for (let i = 0; i < N; i++) { re[i] = samp[i] * win[i]; im[i] = 0; }
    let i1 = N >> 1, i2 = 1;
    while (i1) {
      let th = 0, i3 = 0, i4 = i1;
      for (let c1 = i2; c1; c1--) {
        let a = i3, b = a + i1;
        for (let c2 = i4 - i3; c2; c2--) {
          const rx = Math.trunc((re[b] * cos[th] - im[b] * sin[th]) / 4096), ry = Math.trunc((re[b] * sin[th] + im[b] * cos[th]) / 4096);
          const ax = re[a], ay = im[a];
          re[a] = ax + rx; im[a] = ay + ry; re[b] = ax - rx; im[b] = ay - ry;
          a++; b++;
        }
        th++; i3 += 2 * i1; i4 += 2 * i1;
      }
      i1 >>= 1; i2 <<= 1;
    }
    const div = (0x800 * 2 ** this.exp) / 2 ** mag;
    for (let k = 0; k < N >> 1; k++) {
      const j = this.rev(k) >>> (32 - this.exp);
      this.power[k] = DebugDisplays.roundEven(Math.hypot(re[j], im[j]) / Math.floor(div));
      this.angle[k] = DebugDisplays.roundEven(Math.atan2(re[j], im[j]) / (2 * Math.PI) * 2 ** 32) >>> 0;
    }
  }
};
DebugDisplays.roundEven = x => { const r = Math.round(x); return Math.abs(x % 1) === 0.5 && r % 2 ? r - 1 : r; };
// SAMPLES n {first {last}} for FFT and SPECTRO
DebugDisplays.samplesKey = function (r, win) {
  if (!r.isNum()) return;
  win.exp = Math.floor(Math.log2(Math.max(4, Math.min(2048, r.num()))));
  const N = 1 << win.exp;
  win.first = 0; win.last = N / 2 - 1;
  if (r.isNum()) { win.first = Math.max(0, Math.min(N / 2 - 2, r.num() | 0)); if (r.isNum()) win.last = Math.max(win.first + 1, Math.min(N / 2 - 1, r.num() | 0)); }
};

// ── FFT ─────────────────────────────────────────────────────────────────────
DebugDisplays.types.FFT = class extends DebugDisplays.types.SCOPE {
  configure(r) {
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v | 0));
    Object.assign(this, { W: 256, H: 256, exp: 9, first: 0, last: 255, rate: 0, dotSize: 0, lineSize: 3, textSize: 10, back: 0, gridColor: 0x404040, logScale: false, pack: null });
    while (!r.done) {
      const k = r.key();
      if (k === null) break;
      if (this.common(k, r) || DebugDisplays.packKey(k, r, this)) continue;
      if (k === 'SIZE') { if (r.isNum()) this.W = clamp(r.num(), 32, 2048); if (r.isNum()) this.H = clamp(r.num(), 32, 2048); }
      else if (k === 'SAMPLES') DebugDisplays.samplesKey(r, this);
      else if (k === 'RATE') { if (r.isNum()) this.rate = clamp(r.num(), 1, 2048); }
      else if (k === 'DOTSIZE') { if (r.isNum()) this.dotSize = clamp(r.num(), 0, 32); }
      else if (k === 'LINESIZE') { if (r.isNum()) this.lineSize = clamp(r.num(), -32, 32); }
      else if (k === 'TEXTSIZE') { if (r.isNum()) this.textSize = clamp(r.num(), 6, 200); }
      else if (k === 'COLOR') { const b = r.color(); if (b !== null) { this.back = b; const g = r.color(); if (g !== null) this.gridColor = g; } }
      else if (k === 'LOGSCALE') this.logScale = true;
    }
    this.title = this.title || `${this.name} - FFT`;
    this.fft = new DebugDisplays.FFT(this.exp);
    this.samples = this.fft.N;
    if (!this.rate) this.rate = this.samples;
    this.rateCount = this.rate - 1;
    if (!this.dotSize && !this.lineSize) this.dotSize = 1;
    this.nCh = 0; this.label = Array(8).fill(''); this.color = DebugDisplays.SCOPE_COLORS.slice();
    this.mag = Array(8).fill(0); this.high = Array(8).fill(0x7FFFFFFF); this.tall = Array(8).fill(this.H);
    this.base = Array(8).fill(0); this.grid = Array(8).fill(0); this.low = Array(8).fill(0);
    this.buf = new Int32Array(2048 * 8); this.ptr = 0; this.pop = 0;
    const m = DebugDisplays.measure(this.textSize);
    Object.assign(this, { font: m.font, chrW: m.chrW, chrH: m.chrH });
    this.ML = m.chrW; this.MT = m.chrH * 2; this.MR = m.chrW; this.MB = m.chrW;
    this.trigCh = -1; this.auto = Array(8).fill(false);
    this.setSize(this.ML + this.W + this.MR, this.MT + this.H + this.MB);
    this.frame();
  }
  update(r) {
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v | 0));
    let ch = 0;
    const samp = new Int32Array(8);
    while (!r.done) {
      if (r.isStr()) {
        const s = r.str();
        if (this.nCh !== 8) this.nCh++;
        const c = this.nCh - 1;
        this.label[c] = s;
        if (!r.isNum()) continue; this.mag[c] = clamp(r.num(), 0, 11);
        if (!r.isNum()) continue; this.high[c] = clamp(r.num(), 1, 0x7FFFFFFF);
        if (!r.isNum()) continue; this.tall[c] = r.num();
        if (!r.isNum()) continue; this.base[c] = r.num();
        if (!r.isNum()) continue; this.grid[c] = r.num();
        const col = r.color(); if (col !== null) this.color[c] = col;
        this.frame();
        continue;
      }
      if (r.isKey()) {
        const k = r.key();
        if (k === 'CLEAR') { this.pop = 0; this.rateCount = this.rate - 1; this.frame(); }
        else if (k === 'SAVE') { while (!r.done && !r.isStr()) r.next(); const n = r.str(null); if (n !== null) DebugDisplays.dataURLSave(this.canvas, n); }
        continue;
      }
      for (const v of DebugDisplays.unpack(r.num(), this.pack)) {
        if (!this.nCh) continue;
        samp[ch++] = v;
        if (ch !== this.nCh) continue;
        ch = 0;
        this.buf.set(samp, this.ptr * 8); this.ptr = (this.ptr + 1) & 2047;
        if (this.pop < this.samples) this.pop++;
        if (this.pop !== this.samples) continue;
        if (++this.rateCount === this.rate) { this.rateCount = 0; this.want = true; }
      }
    }
  }
  // the SCOPE frame with FFT's legends ('+0' / '+high') and the logscale note
  frame() {
    this.low = this.low.map(() => 0);
    const keepPop = this.pop; this.pop = 0;
    DebugDisplays.types.SCOPE.prototype.render.call(this, false);
    this.pop = keepPop;
    if (this.logScale) { const c = this.ctx; c.font = this.font; c.fillStyle = DebugDisplays.css(this.gridColor); c.fillText('logscale', this.w - 1 - this.MR - 8 * this.chrW, this.chrH >> 1); }
  }
  draw() { if (this.want) { this.want = false; this.render(); } }
  render() {
    this.frame();
    const c = this.ctx, css = DebugDisplays.css, { ML, MT, W, H, fft } = this, N = fft.N;
    c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
    for (let j = this.nCh - 1; j >= 0; j--) {
      const scale = (this.tall[j] - 1) / this.high[j], col = css(this.color[j]);
      for (let x = 0; x < N; x++) fft.samp[x] = this.buf[((this.ptr - N + x) & 2047) * 8 + j];
      fft.run(this.mag[j]);
      const yBase = MT + H - 1 - this.base[j], pts = [];
      for (let k = this.first; k <= this.last; k++) {
        let v = fft.power[k];
        if (this.logScale) v = DebugDisplays.roundEven(Math.log2(v + 1) / Math.log2(this.high[j] + 1) * this.high[j]);
        pts.push([ML + (k - this.first) / (this.last - this.first) * (W - 1) + 0.5, yBase - v * scale + 0.5]);
      }
      c.strokeStyle = col; c.fillStyle = col;
      if (this.lineSize > 0) { c.lineWidth = this.lineSize; c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); }
      else if (this.lineSize < 0) { c.lineWidth = -this.lineSize; c.beginPath(); for (const [x, y] of pts) { c.moveTo(x, yBase + 0.5); c.lineTo(x, y); } c.stroke(); }
      if (this.dotSize > 0) for (const [x, y] of pts) { c.beginPath(); c.arc(x, y, this.dotSize / 2, 0, 7); c.fill(); }
    }
    c.restore();
  }
};

// ── SPECTRO ─────────────────────────────────────────────────────────────────
DebugDisplays.types.SPECTRO = class extends DebugDisplays.types.BITMAP {
  configure(r) {
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v | 0));
    Object.assign(this, { trace: 0xF, colorMode: 'LUMA8X', colorTune: 0, exp: 9, first: 0, last: 255, mag: 0, dotX: 1, dotY: 1, range: 0x7FFFFFFF,
      depth: 256, rate: 0, logScale: false, pack: null, sparse: -1, manual: false, rateCount: 0 });
    this.lut = new Array(256).fill(0);
    while (!r.done) {
      const k = r.key();
      if (k === null) break;
      if (this.common(k, r) || DebugDisplays.packKey(k, r, this)) continue;
      if (['LUMA8', 'LUMA8W', 'LUMA8X', 'HSV16', 'HSV16W', 'HSV16X'].includes(k)) { DebugDisplays.modeKey(k, r, this); continue; }
      if (k === 'SAMPLES') DebugDisplays.samplesKey(r, this);
      else if (k === 'DEPTH') { if (r.isNum()) this.depth = clamp(r.num(), 1, 2048); }
      else if (k === 'MAG') { if (r.isNum()) this.mag = clamp(r.num(), 0, 11); }
      else if (k === 'RANGE') { if (r.isNum()) this.range = clamp(r.num(), 1, 0x7FFFFFFF); }
      else if (k === 'RATE') { if (r.isNum()) this.rate = clamp(r.num(), 1, 2048); }
      else if (k === 'TRACE') { if (r.isNum()) this.trace = r.num(); }
      else if (k === 'DOTSIZE') { if (r.isNum()) { this.dotX = this.dotY = clamp(r.num(), 1, 16); if (r.isNum()) this.dotY = clamp(r.num(), 1, 16); } }
      else if (k === 'LOGSCALE') this.logScale = true;
    }
    this.title = this.title || `${this.name} - SPECTRO`;
    this.fft = new DebugDisplays.FFT(this.exp);
    this.samples = this.fft.N;
    if (!this.rate) this.rate = this.samples >> 3;
    this.rateCount = this.rate - 1;
    const bins = this.last - this.first + 1;
    [this.W, this.H] = (this.trace & 4) === 0 ? [bins, this.depth] : [this.depth, bins];
    this.setSize(this.W * this.dotX, this.H * this.dotY);
    this.img = new ImageData(this.W, this.H); this.px = new Uint32Array(this.img.data.buffer);
    this.front = document.createElement('canvas'); this.front.width = this.W; this.front.height = this.H;
    this.fc = this.front.getContext('2d');
    this.sbuf = new Int32Array(2048); this.ptr = 0; this.pop = 0;
    this.clearBitmap();
    this.setTrace(this.trace, false);
    this.present(true);
  }
  update(r) {
    while (!r.done) {
      if (r.isStr()) break;
      if (r.isKey()) {
        const k = r.key();
        if (k === 'CLEAR') { this.clearBitmap(); this.present(true); this.pop = 0; this.rateCount = this.rate - 1; this.setTrace(this.trace, false); }
        else if (k === 'SAVE') { while (!r.done && !r.isStr()) r.next(); const n = r.str(null); if (n !== null) { this.flush(); DebugDisplays.dataURLSave(this.front, n); } }
        continue;
      }
      for (const v of DebugDisplays.unpack(r.num(), this.pack)) {
        this.sbuf[this.ptr] = v; this.ptr = (this.ptr + 1) & 2047;
        if (this.pop < this.samples) this.pop++;
        if (this.pop !== this.samples) continue;
        if (++this.rateCount === this.rate) { this.rateCount = 0; this.line(); }
      }
    }
  }
  line() {
    const fft = this.fft, N = fft.N;
    for (let x = 0; x < N; x++) fft.samp[x] = this.sbuf[(this.ptr - N + x) & 2047];
    fft.run(this.mag);
    const scale = 255 / this.range, hsv = this.colorMode.startsWith('HSV16');
    for (let x = this.first; x <= this.last; x++) {
      let v = fft.power[x];
      if (this.logScale) v = DebugDisplays.roundEven(Math.log2(v + 1) / Math.log2(this.range + 1) * this.range);
      let p = Math.min(255, DebugDisplays.roundEven(v * scale));
      if (hsv) p |= (fft.angle[x] >>> 16) & 0xFF00;
      this.plot(p);
      if (x === this.last) this.present();
      this.step();
    }
  }
};
