// ─────────────────────────────────────────────────────────────────────────────
//  Scope window: triggered captures of up to SIXTEEN pins' voltages (v243: four to begin with, + Trace adds more), beside the rolling pin trace (which stays as it
//  is). The worker (src/p2sim-worker.js, scTick / scCapture) sees every clock: it looks for the trigger in what has
//  run since its last look and sends each capture once the part after the trigger has run. Settings: per channel a
//  pin, volts / div and its vertical position (where its 0 V sits, in divisions from the centre line, up positive - as
//  a scope's position knob, since v181; kept as c.off, the voltage at the centre line = - position x volts / div); time / div; the trigger's channel, edge, level and position
//  (pre-trigger %); auto (free-runs when nothing triggers), normal (waits) or single (one capture, then stops).
//  Stopped or paused, a changed setting shows the same moment again with it (zoom into a single capture).
// A channel can also be a breadboard node by its name (the worker looks it up in the running circuit each time).
// ─────────────────────────────────────────────────────────────────────────────
const Scope = (() => {
  const TDIV = [10e-9, 20e-9, 50e-9, 100e-9, 200e-9, 500e-9, 1e-6, 2e-6, 5e-6, 10e-6, 20e-6, 50e-6, 100e-6, 200e-6, 500e-6,
    1e-3, 2e-3, 5e-3, 10e-3, 20e-3, 50e-3, 0.1, 0.2, 0.5, 1];
  const VDIV = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200];      // (100, 200 since v190: generators reach +-400 V)
  const COLORS = ['#f5d742', '#5ee0e6', '#f07ad8', '#7ce38b', '#ff9a4a', '#8fa8ff', '#ff6b6b', '#b8e04a', '#4ad6a8', '#d59bff', '#ffc2d6', '#6fc3ff', '#e6c08a', '#9be7e0', '#ff8ad0', '#c8d0dc'];
  const MAXCH = 16, MINCH = 4;                                 // (v243) channels: four always, up to sixteen
  const WIN = { w: 600, h: 360, minW: 420, minH: 160 };        // the screen (canvas) in CSS pixels: the size it always had; the window can be made larger
  const mkCh = i => ({ on: i === 0, pin: i, vdiv: 0.5, off: 1.65 });
  const PLACES = ['docked', 'floating', 'detached'];
  const NX = 10, NY = 8, COLS = 500;
  const fmtT = s => { s = +s.toPrecision(9); const a = Math.abs(s); return a === 0 ? '0 s' : a < 1e-6 ? +(s * 1e9).toPrecision(4) + ' ns' : a < 1e-3 ? +(s * 1e6).toPrecision(4) + ' µs' : a < 1 ? +(s * 1e3).toPrecision(4) + ' ms' : +s.toPrecision(4) + ' s'; };
  const fmtF = f => (f = +f.toPrecision(6)) >= 1e6 ? +(f / 1e6).toPrecision(5) + ' MHz' : f >= 1e3 ? +(f / 1e3).toPrecision(5) + ' kHz' : +f.toPrecision(5) + ' Hz';
  const fmtV = v => Math.abs(v) < 1 && v !== 0 ? +(v * 1e3).toPrecision(3) + ' mV' : +v.toPrecision(3) + ' V';
  const posOf = c => +(-c.off / c.vdiv).toFixed(4) + 0;      // a channel's position: its 0 V, in divisions above the centre line
  const DEF = () => ({ ch: [0, 1, 2, 3].map(mkCh), tdiv: 10e-6, trig: { ch: 0, edge: 'rise', level: 1.65 }, pre: 50, mode: 'auto', win: { w: WIN.w, h: WIN.h } });
  // a number box applies as it is typed ("", "-", "1e" wait for more)
  const num = s => { const t = String(s).trim(); return t !== '' && /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t) ? +t : null; };

  // what a channel box holds: a pin (0..63, P8) or a breadboard node's name; null while half-typed or not valid
  // (lane 4, K) a pin in any form a number is written in - 8, P8, $8, 0x8, %1000, P$8 - or a node's name. "0x5" was pin 0 (its first digit, as it was typed)
  // and "$5" was nothing.
  const chanOf = s => { const t = String(s).trim(), m = /^p?(\d+)$/i.exec(t); if (m) return +m[1] <= 63 ? +m[1] : null;
    const S = typeof window !== 'undefined' && window.spin2still, n = S && /^p?([$%]|0[xb])/i.test(t) ? S.num(t.replace(/^p/i, '')) : null; if (n !== null) return n >= 0 && n <= 63 ? n : null;
    return /^[A-Za-z_][\w.]*$/.test(t) ? t : null; };
  const chanName = v => typeof v === 'number' ? 'P' + v : v;
  // ── the { scope … } block in a program's source (v185): the Scope's settings travel with the program ──
  //   { scope
  //     ch1      P16   1V/div   pos -3        ' a pin or a breadboard node; volts / div; where its 0 V sits, in divisions from the centre
  //     ch2      dac   500mV/div pos 0
  //     time     100us/div
  //     trigger  ch1 rising 1.65V  pre 50  auto     ' rising / falling / either; the level; % before the trigger; auto / normal / single
  //     window   900x500 floating                   ' (v243) the screen's size in pixels, and docked / floating / detached (a browser window of its own)
  //   }
  // ch1 .. ch16. The window line is optional: the Scope writes its size and place back into it only when the block has one.
  // A channel not named is off; a setting not given takes its default (1V/div... see DEF; a position not given: -3).
  // The block is a comment to the compiler. It sets the Scope when the program is run or the block is edited, and the
  // Scope window writes its changes back into it (as the breadboard does with its block).
  // (the brace begins its line: a note that mentions "{ scope }" is not the block)
  const findBlock = src => { const m = /^([ \t]*)\{\{?[ \t]*scope\b([^}]*)\}/im.exec(String(src || '')); return m ? { index: m.index + m[1].length, length: m[0].length - m[1].length, text: m[2] } : null; };
  const VU = { '': 1, v: 1, mv: 1e-3 }, TU = { s: 1, ms: 1e-3, us: 1e-6, ns: 1e-9 };
  const unit = (s, units) => { const m = /^([-+]?(?:\d+\.?\d*|\.\d+))([a-zµμ]*)$/i.exec(s); if (!m) return null; const u = m[2].toLowerCase().replace(/[µμ]/, 'u'); return u in units ? +m[1] * units[u] : null; };
  const near = (list, v) => list.reduce((a, b) => Math.abs(Math.log(b / v)) < Math.abs(Math.log(a / v)) ? b : a);
  const EDGES = { rising: 'rise', rise: 'rise', falling: 'fall', fall: 'fall', either: 'either', both: 'either' };
  function parseBlock(text) {
    const c = DEF(), errors = []; c.ch.forEach(x => { x.on = false; }); delete c.win;      // (win: only what a window line says)
    String(text).split('\n').forEach(raw => {
      const line = raw.replace(/('|\/\/).*$/, '').trim(); if (!line) return;
      const w = line.split(/[\s,]+/).map(x => x.replace(/\/div$/i, '')).filter(x => x && !/^div$/i.test(x)), k = w[0].toLowerCase(), bad = t => errors.push(`${w[0]}: "${t}"?`);
      let m;
      if ((m = /^ch(\d+)$/.exec(k)) && +m[1] >= 1 && +m[1] <= MAXCH) {
        while (c.ch.length < +m[1]) { const y = mkCh(c.ch.length); y.on = false; c.ch.push(y); }
        const x = c.ch[m[1] - 1], pin = chanOf(w[1] || ''); if (pin === null) { bad(w[1] || 'no pin or node'); return; }
        x.on = true; x.pin = pin; let pos = -3;
        for (let i = 2; i < w.length; i++) { const t = w[i].toLowerCase();
          if (t === 'off') x.on = false;
          else if (t === 'pos' || t === 'position') { const v = num(String(w[++i] || '').replace(/div$/i, '')); if (v === null) bad('pos ' + (w[i] || '')); else pos = v; }
          else { const v = unit(w[i], VU); if (v === null || v <= 0) bad(w[i]); else x.vdiv = near(VDIV, v); } }
        x.off = -pos * x.vdiv + 0;
      } else if (k === 'time' || k === 'timebase') { const v = unit(w[1] || '', TU); if (v === null || v <= 0) bad(w[1] || 'no time'); else c.tdiv = near(TDIV, v); }
      else if (k === 'trigger' || k === 'trig') {
        for (let i = 1; i < w.length; i++) { const t = w[i].toLowerCase(); let v;
          if ((m = /^ch(\d+)$/.exec(t)) && +m[1] >= 1 && +m[1] <= MAXCH) c.trig.ch = m[1] - 1;
          else if (EDGES[t]) c.trig.edge = EDGES[t];
          else if (t === 'auto' || t === 'normal' || t === 'single') c.mode = t;
          else if (t === 'pre') { v = num(String(w[++i] || '').replace(/%$/, '')); if (v === null || v < 0 || v > 100) bad('pre ' + (w[i] || '')); else c.pre = v; }
          else if ((v = unit(w[i], VU)) !== null) c.trig.level = v;
          else bad(w[i]); }
      } else if (k === 'window' || k === 'win') {
        c.win = c.win || {};
        for (let i = 1; i < w.length; i++) { const t = w[i].toLowerCase(), z = /^(\d+)\s*[x×*]\s*(\d+)$/.exec(t);
          if (z) { c.win.w = Math.max(WIN.minW, Math.min(4000, +z[1])); c.win.h = Math.max(WIN.minH, Math.min(3000, +z[2])); }
          else if (PLACES.includes(t)) c.win.place = t;
          else if (t === 'float') c.win.place = 'floating'; else if (t === 'dock') c.win.place = 'docked'; else if (t === 'detach' || t === 'popout' || t === 'separate') c.win.place = 'detached';
          else bad(w[i]); }
      } else bad(line);
    });
    if (c.trig.ch >= c.ch.length) c.trig.ch = 0;
    return { cfg: c, errors };
  }
  const blkV = v => v < 1 ? +(v * 1e3).toPrecision(6) + 'mV' : +v.toPrecision(6) + 'V';
  const blkT = s => s < 1e-6 ? +(s * 1e9).toPrecision(6) + 'ns' : s < 1e-3 ? +(s * 1e6).toPrecision(6) + 'us' : s < 1 ? +(s * 1e3).toPrecision(6) + 'ms' : +s.toPrecision(6) + 's';
  // the block's lines for these settings; old: the block's text before (a line keeps the note it had)
  function formatBlock(c, old = '') {
    const notes = {}; let head = "' the Scope's settings for this program (a comment to the compiler)";
    String(old).split('\n').forEach((l, i) => { const n = /('|\/\/).*$/.exec(l), k = l.replace(/('|\/\/).*$/, '').trim().split(/\s+/)[0].toLowerCase();
      if (n) { if (i === 0 && !k) head = n[0]; else if (k) notes[k === 'trig' ? 'trigger' : k === 'timebase' ? 'time' : k] = n[0]; } });
    const row = (k, body) => ('  ' + k.padEnd(9) + body).padEnd(46) + (notes[k] ? ' ' + notes[k] : '');
    const lines = c.ch.map((x, i) => x.on ? row('ch' + (i + 1), chanName(x.pin).padEnd(8) + (blkV(x.vdiv) + '/div').padEnd(11) + 'pos ' + posOf(x)) : null).filter(Boolean);
    lines.push(row('time', blkT(c.tdiv) + '/div'));
    lines.push(row('trigger', `ch${c.trig.ch + 1} ${{ rise: 'rising', fall: 'falling', either: 'either' }[c.trig.edge] || 'rising'} ${+(+c.trig.level).toPrecision(6)}V  pre ${c.pre}  ${c.mode}`));
    // (v243) the window line: only a block that has one keeps one - the Scope then writes its size and place there
    if (/^[ \t]*win(dow)?\b/im.test(String(old)) && c.win) lines.push(row('window', `${Math.round(c.win.w || WIN.w)}x${Math.round(c.win.h || WIN.h)}${c.win.place ? ' ' + c.win.place : ''}`));
    return '{ scope'.padEnd(32) + head + '\n' + lines.map(l => l.replace(/\s+$/, '')).join('\n') + '\n}';
  }
  const sameCfg = (a, b) => a.tdiv === b.tdiv && a.pre === b.pre && a.mode === b.mode && a.trig.ch === b.trig.ch && a.trig.edge === b.trig.edge && Math.abs(a.trig.level - b.trig.level) < 1e-9
    && Array.from({ length: Math.max(a.ch.length, b.ch.length) }, (_, i) => i).every(i => { const x = a.ch[i] || { on: false }, y = b.ch[i] || { on: false }; return !!x.on === !!y.on && (!x.on || (x.pin === y.pin && x.vdiv === y.vdiv && Math.abs(x.off - y.off) < 1e-9)); });
  const sameWin = (a, b) => { a = a || {}; b = b || {}; return Math.round(a.w || WIN.w) === Math.round(b.w || WIN.w) && Math.round(a.h || WIN.h) === Math.round(b.h || WIN.h) && (a.place || '') === (b.place || ''); };

  function create({ send, active, nodes = () => [], topText = null, setTopText = null, focusBlock = null }) {
    let el = null, cv = null, cap = null, state = '', run = true, hoverX = -1, z = 70;
    let fill = () => {};                                        // (set by open(): the rows made again from cfg.ch)
    // (v243) THE WINDOW'S SIZE AND PLACE. The size is the screen's (the canvas, CSS pixels; 600 x 360 as it always was):
    // the window is as wide as its screen and the rows below keep their own height, so a larger window is a larger
    // screen - taller for more traces, wider for more samples (the columns follow the width; the divisions stay 10 x 8,
    // so a position in the { scope } block means the same at every size). The place: docked (beside the code),
    // floating (a window over the page) or detached (a browser window of its own, src/popout.js).
    const clampW = w => Math.max(WIN.minW, Math.min(4000, Math.round(+w) || WIN.w)), clampH = h => Math.max(WIN.minH, Math.min(3000, Math.round(+h) || WIN.h));
    function size(w, h) {
      cfg.win = { ...cfg.win, w: clampW(w), h: clampH(h) };
      if (el && cv) { el.style.width = cfg.win.w + 'px'; el.style.height = ''; cv.style.height = cfg.win.h + 'px'; }
    }
    const placeNow = () => !el ? null : el.classList.contains('popped') ? 'detached' : el.classList.contains('docked') ? 'docked' : 'floating';
    function place(p) {
      if (!el || el.hidden || !PLACES.includes(p) || placeNow() === p) return placeNow();
      const D = window.spin2dock, P = window.spin2pop;
      if (p === 'detached') { if (P) P.pop(el); }
      else { if (P && P.isOut(el)) P.back(el); if (D && D.dock) D.dock(el, p === 'docked'); }
      return placeNow();
    }
    // (v216) LOOKING BACK. While the Scope is stopped, or the chip is paused, the screen is a window on what was
    // recorded: a drag on it moves the window left and right, and the wheel zooms about the time under the pointer
    // (Chip: "scroll around to find the signal pattern of interest, and then hover over it to zoom in"). viewFrom is
    // the window's start in seconds, null = where the Scope itself put it (around the trigger, or the newest)
    let viewFrom = null, simRun = true, zoomAt = null;
    const canPan = () => !!cap && (!run || !simRun);
    let cfg = DEF();
    try { const s = JSON.parse(localStorage.getItem('spin2.scope') || 'null'); if (s && s.ch && s.ch.length >= MINCH && s.ch.length <= MAXCH) cfg = { ...DEF(), ...s, trig: { ...DEF().trig, ...s.trig }, win: { ...DEF().win, ...(s.win || {}) } }; } catch {}
    if (cfg.trig.ch >= cfg.ch.length) cfg.trig.ch = 0;
    const save = () => { try { localStorage.setItem('spin2.scope', JSON.stringify(cfg)); } catch {} };
    const isOpen = () => !!el && !el.hidden;
    const wire = () => { if (zoomAt) { viewFrom = Math.max(0, zoomAt.tc - zoomAt.fx * cfg.tdiv * NX); zoomAt = null; }
      return { ch: cfg.ch.map(c => c.on ? c.pin : -1), trig: cfg.trig, win: cfg.tdiv * NX, pre: cfg.pre / 100, mode: cfg.mode, cols: cols(), run, view: canPan() ? viewFrom : null }; };
    // (v243) the screen's columns follow its width: a wider Scope shows the same time in more samples
    const cols = () => { const w = cv && cv.clientWidth; return w ? Math.max(COLS, Math.min(2000, Math.round(w * COLS / WIN.w / 50) * 50)) : COLS; };   // (500 at 600 wide, as ever; 1000 at 1200)
    const push = () => { save(); toSource(); if (isOpen()) send({ type: 'scope', cfg: wire() }); draw(); };
    // the program's { scope } block follows the window (only when the program has one, and only when it says something else)
    function toSource() {
      if (!topText || !setTopText) return;
      const src = topText(), b = findBlock(src); if (!b) return;
      const p = parseBlock(b.text).cfg;
      // (the window line, if the block has one: the size as it is; the place only if the line names one)
      const win = p.win ? { w: cfg.win.w, h: cfg.win.h, place: p.win.place ? (isOpen() ? placeNow() : p.win.place) : undefined } : null;
      if (sameCfg(p, cfg) && (!p.win || sameWin(p.win, win))) return;
      setTopText(src.slice(0, b.index) + formatBlock({ ...cfg, win }, b.text) + src.slice(b.index + b.length));
    }

    function open() {
      if (el) { el.hidden = false; window.spin2front(el); push(); return; }
      // a first look: channel 1 on the first pin the trace shows
      try { if (!localStorage.getItem('spin2.scope')) { const a = active(); if (a.length) cfg.ch[0].pin = a[0]; } } catch {}
      el = document.createElement('div'); el.className = 'sc-win'; el.id = 'sc-win';
      const opt = (list, v, f) => list.map(x => `<option value="${x}"${Math.abs(x - v) < x * 1e-6 ? ' selected' : ''}>${f(x)}</option>`).join('');
      el.innerHTML = `<div class="vp2-analog-head"><span class="mon-title">Scope</span><span class="sc-state"></span>` +
        `<span class="sc-btns"><button class="sc-run" title="Run / stop capturing">Stop</button><button class="sc-single" title="Capture once at the next trigger, then stop">Single</button>` +
        `<button class="sc-force" title="Capture now, without waiting for the trigger">Force</button>` +
        `<button class="sc-stack" title="Every channel on, one above the other: CH1 at the top (with four: 2 V/div each)">Stack 4</button>` +
        `<button class="sc-reset" title="Every channel back to 500 mV/div with 0 V at -3.3 divisions (0 .. 3.3 V fills the screen)">Reset</button>` +
        `<button class="sc-src" title="Keep these settings in the program: a { scope } block in its source, which sets the Scope whenever the program is run and follows what is changed here. (Shows the block if the program has one)">Source</button></span><button class="x" title="Close">✕</button></div>` +
        `<canvas class="sc-cv"></canvas>` +
        `<div class="sc-chs"></div>` +
        // (v243) more traces: under the channel rows, where a new row appears (the title bar has no room for them)
        `<div class="sc-row sc-addrow"><button class="sc-add" title="One more trace (up to ${MAXCH}): a new channel row. The window can be made larger for them - drag its lower right corner">+ Trace</button>` +
        `<button class="sc-del" title="Take the last trace away (four always stay)">−</button><span class="sc-count dim"></span></div>` +
        `<div class="sc-row sc-trow"><select class="sc-tdiv" title="Time per division">${opt(TDIV, cfg.tdiv, v => fmtT(v) + '/div')}</select>` +
        ` Trigger <select class="sc-tch"></select>` +
        `<select class="sc-edge">${[['rise', '↑ rising'], ['fall', '↓ falling'], ['either', '↕ either']].map(([v, t]) => `<option value="${v}"${cfg.trig.edge === v ? ' selected' : ''}>${t}</option>`).join('')}</select>` +
        ` at <input class="sc-level" type="text" inputmode="decimal" spellcheck="false" autocomplete="off" value="${cfg.trig.level}" title="The trigger's level, in volts - the small arrow at the right edge (the mouse wheel steps it)"> V, <input class="sc-pre" type="text" inputmode="decimal" spellcheck="false" autocomplete="off" value="${cfg.pre}" title="How much of the screen is before the trigger"> % before` +
        ` <select class="sc-mode" title="Auto: free-runs when nothing triggers; Normal: waits for the trigger; Single: one capture, then stops">${['auto', 'normal', 'single'].map(m => `<option value="${m}"${cfg.mode === m ? ' selected' : ''}>${m[0].toUpperCase() + m.slice(1)}</option>`).join('')}</select></div>` +
        // (v217) what each channel measures, in a block of its own, two by two: the text beside a channel's row made the
        // window as wide as its longest line, and the window moved as the lines changed (Chip)
        `<div class="sc-measgrid"></div>` +
        `<div class="sc-row sc-info dim"></div>`;
      el.style.top = '90px'; el.style.right = '56px';
      document.body.append(el);
      cv = el.querySelector('canvas');
      size(cfg.win.w, cfg.win.h);
      const q = s => el.querySelector(s);
      q('.x').onclick = () => { el.hidden = true; send({ type: 'scope', cfg: null }); };
      q('.sc-run').onclick = () => { run = !run; viewFrom = null; if (run && cfg.mode === 'single') { cfg.mode = 'auto'; q('.sc-mode').value = 'auto'; } push(); };
      q('.sc-single').onclick = () => { cfg.mode = 'single'; q('.sc-mode').value = 'single'; run = true; viewFrom = null; push(); };
      q('.sc-force').onclick = () => { viewFrom = null; send({ type: 'scopeForce' }); };
      q('.sc-src').onclick = () => { if (!topText || !setTopText) return; const src = topText();
        if (!findBlock(src)) setTopText(formatBlock(cfg) + '\n' + src);
        if (focusBlock) focusBlock(); };
      // the channels' scales and centres, set together: the rows' boxes follow
      const layout = f => { cfg.ch.forEach((c, i) => f(c, i)); fill(); push(); };
      q('.sc-reset').onclick = () => layout(c => { c.vdiv = 0.5; c.off = 1.65; });
      // stacked: every channel on, the screen's eight divisions shared out, CH1 at the top. Each gets the smallest
      // volts / div at which 3.3 V is at most 85% of its share, and its 0 V a twentieth of its share above its bottom
      // (four channels: 2 V/div at positions 2.1, 0.1, -1.9, -3.9, as Stack 4 always was)
      q('.sc-stack').onclick = () => { const n = cfg.ch.length, share = NY / n, vd = VDIV.find(v => v >= 3.3 / (share * 0.85)) || VDIV[VDIV.length - 1];
        layout((c, i) => { c.on = true; c.vdiv = vd; c.off = -(+(NY / 2 - share * (i + 1) + share / 20).toFixed(4)) * vd; }); };
      // (v243) one more trace, up to sixteen: on, on the next pin in use that no channel shows yet
      q('.sc-add').onclick = () => { if (cfg.ch.length >= MAXCH) return; const c = mkCh(cfg.ch.length), used = new Set(cfg.ch.map(x => x.pin));
        const free = active().find(p => !used.has(p)); c.on = true; c.pin = free !== undefined ? free : cfg.ch.length; cfg.ch.push(c); fill(); push(); };
      q('.sc-del').onclick = () => { if (cfg.ch.length <= MINCH) return; cfg.ch.pop(); if (cfg.trig.ch >= cfg.ch.length) cfg.trig.ch = 0; fill(); push(); };
      // the scroll wheel over a setting changes it at once: a scale's select (volts / div, time / div) steps through its
      // list, FORWARD = ZOOM IN, a smaller value per division (v212, Chip: "roll the mouse wheel forward and have it zoom
      // in"; it was forward = larger); a number box steps by `step()` (Shift: a tenth of that), forward = up
      const stepSel = (s, e) => { e.preventDefault(); if (!e.deltaY) return; const i = s.selectedIndex + (e.deltaY < 0 ? -1 : 1);
        if (i >= 0 && i < s.options.length && i !== s.selectedIndex) { s.selectedIndex = i; s.dispatchEvent(new Event('change')); } };
      const wheelSel = s => s.addEventListener('wheel', e => stepSel(s, e), { passive: false });
      const wheelNum = (b, step, lo = -Infinity, hi = Infinity) => b.addEventListener('wheel', e => { e.preventDefault(); if (!e.deltaY) return;
        const d = step() / (e.shiftKey ? 10 : 1), v0 = window.spin2still.real(b.value) ?? 0, v = Math.max(lo, Math.min(hi, v0 + (e.deltaY < 0 ? d : -d)));
        b.value = +v.toFixed(9); b.dispatchEvent(new Event('input')); }, { passive: false });
      // (v243) the channel rows, the trigger's channel list and the measurement lines are made from cfg.ch - at first,
      // and again whenever the channels change (+ Trace, the program's block, set()): the window itself stays
      fill = () => {
        q('.sc-chs').innerHTML = cfg.ch.map((c, i) => `<div class="sc-row" data-i="${i}"><label class="sc-ch" style="--c:${COLORS[i]}"><input type="checkbox" class="sc-on"${c.on ? ' checked' : ''}> CH${i + 1}</label>` +
          `<span class="sc-pinbox"><input class="sc-pin" type="text" spellcheck="false" value="${chanName(c.pin)}" title="A pin (8 or P8) or a breadboard node's name (a, led1, GND, 3V3)"><button class="sc-pick" title="Choose from the pins in use and the breadboard's nodes">▾</button></span> <select class="sc-vdiv" title="Volts per division">${opt(VDIV, c.vdiv, v => fmtV(v) + '/div')}</select>` +
          ` 0 V at <input class="sc-off" type="text" inputmode="decimal" spellcheck="false" autocomplete="off" value="${posOf(c)}" title="Vertical position: where this channel's 0 V sits, in divisions above (+) or below (-) the centre line - the small arrow at the left edge. It stays there when volts / div changes."> div </div>`).join('');
        q('.sc-tch').innerHTML = cfg.ch.map((c, i) => `<option value="${i}"${cfg.trig.ch === i ? ' selected' : ''}>CH${i + 1}</option>`).join('');
        q('.sc-measgrid').innerHTML = cfg.ch.map((c, i) => `<span class="sc-meas" data-i="${i}" style="--c:${COLORS[i]};color:var(--c)"></span>`).join('');
        q('.sc-stack').textContent = 'Stack ' + cfg.ch.length; q('.sc-add').disabled = cfg.ch.length >= MAXCH; q('.sc-del').disabled = cfg.ch.length <= MINCH; q('.sc-count').textContent = `${cfg.ch.length} of ${MAXCH} traces`;
        el.classList.toggle('sc-many', cfg.ch.length > MINCH);
        q('.sc-tdiv').value = String(cfg.tdiv); q('.sc-edge').value = cfg.trig.edge; q('.sc-level').value = cfg.trig.level; q('.sc-pre').value = cfg.pre; q('.sc-mode').value = cfg.mode;
        el.querySelectorAll('.sc-row[data-i]').forEach(r => {
        const c = cfg.ch[+r.dataset.i];
        wheelSel(r.querySelector('.sc-vdiv')); wheelNum(r.querySelector('.sc-off'), () => 0.1);
        r.querySelector('.sc-on').onchange = e => { c.on = e.target.checked; push(); };
        const pb = r.querySelector('.sc-pin');
        // (lane 4, K: "a value that cannot be read turns the box's edge red and says why - it is not thrown away") what is typed takes effect as it is typed
        // when it is a pin or a node; at Enter, what is neither stays in the box with a red edge and the reason - Esc or a press elsewhere shows again what
        // the Scope is set to (v260-pre33), writing nothing. (v262, the robot three times over: "zz stays in the box with no red edge and no word" - without a
        // breadboard in the run ANY name was kept, as a node to come. A name is a node only if the run has that node now; the list beside the box has them.)
        const S = window.spin2still, known = v => typeof v === 'number' || [...nodes(), 'GND', '3V3'].some(n => String(n).toLowerCase() === String(v).toLowerCase());
        const NOPIN = 'No pin or node of that name: a pin (8, P8, $8, %1000) or one of the breadboard\'s nodes - the list beside this box has them';
        pb.oninput = e => { S.bad(pb, ''); const v = chanOf(e.target.value); if (v !== null && known(v)) { c.pin = v; push(); } };
        const pinBack = () => { S.bad(pb, ''); pb.value = chanName(c.pin); };
        pb.onchange = () => { if (!pb.classList.contains('bad') && (pb.ownerDocument || document).activeElement !== pb) pinBack(); };
        pb.addEventListener('blur', e => { if (!S.byMenu(pb, e, pinBack)) pinBack(); });
        let pin0 = c.pin; pb.addEventListener('focus', () => { pin0 = c.pin; });      // (Esc gives back the pin it had when the keyboard came: what is typed takes effect as it is typed)
        pb.addEventListener('keydown', e => { if (e.key === 'Escape' && !S.menuUp(pb)) { e.preventDefault(); if (c.pin !== pin0) { c.pin = pin0; push(); } pinBack(); pb.blur(); }      /* (the field's Esc is the field's alone: it shut an open Decode or Monitors box with it) */
          else if (e.key === 'Enter') { e.preventDefault(); const t = pb.value.trim(), v = chanOf(t); if (t !== '' && (v === null || !known(v))) { S.bad(pb, NOPIN); return; } pinBack(); pb.blur(); } });
        // ... and the three figures - a trace's position, the trigger's level, the part before it - are text fields with the app's reader (window.spin2still
        // numField / real): 1.65, -3.3, .5, and $10 is sixteen. They were the browser's number boxes, which drop a $ or a % without a word ($10 was ten).
        { const off = r.querySelector('.sc-off'); S.numField(off, { lo: -99, hi: 99, what: 'A position in divisions', read: S.real, step: () => 0.1, cur: () => posOf(c), set: (v, typed) => { c.off = -v * c.vdiv; if (!typed) off.value = posOf(c); push(); } }); }
        // its list: every pin the trace shows, the breadboard's nodes, the rails - all of them, whatever the box holds
        // (lane 4, STYLE-GUIDE 11 A: a menu is left by Esc, by a press elsewhere, by a press on the button that opened it. Esc did nothing here, and a
        // second press on the list button shut the list and opened it again.)
        r.querySelector('.sc-pick').onclick = e => { const pk = e.currentTarget; if (pk._shut) { pk._shut = false; return; }
          document.querySelectorAll('.bb-menu').forEach(m => m.remove());
          const names = [...new Set([...active().map(p => 'P' + p), ...nodes(), 'GND', '3V3'])];
          const m = document.createElement('div'); m.className = 'bb-menu sc-menu';
          for (const n of names) { const b = document.createElement('button'); b.textContent = n; if (n === chanName(c.pin)) b.classList.add('cur'); b.onclick = () => { m.remove(); pb.value = n; c.pin = chanOf(n); if (!c.on) { c.on = true; r.querySelector('.sc-on').checked = true; } push(); }; m.append(b); }
          document.body.append(m);
          const bx = pb.getBoundingClientRect();
          m.style.left = Math.max(4, Math.min(window.innerWidth - m.offsetWidth - 4, bx.left)) + 'px'; m.style.top = Math.min(window.innerHeight - m.offsetHeight - 4, bx.bottom + 2) + 'px';
          const shut = () => { m.remove(); document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc, true); };
          const off = ev => { if (m.contains(ev.target)) return; if (ev.target === pk || pk.contains(ev.target)) { pk._shut = true; setTimeout(() => { pk._shut = false; }, 400); } shut(); };
          const esc = ev => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); shut(); pk.focus(); } };
          for (const b of m.querySelectorAll('button')) b.addEventListener('click', shut);
          setTimeout(() => { if (!m.isConnected) return; document.addEventListener('mousedown', off); document.addEventListener('keydown', esc, true); }, 0);
        };
        r.querySelector('.sc-vdiv').onchange = e => { const p = -c.off / c.vdiv; c.vdiv = +e.target.value; c.off = -p * c.vdiv; push(); };      // (the position stays)
      });
      };
      fill();
      // the window is resized by its corner (CSS resize): the screen takes what the window got; a moment after the last
      // change the window is let go of again (its height is its content's: rows added later make it taller, the screen
      // keeps its size), the size is kept, the program's block follows and the worker is told the new columns
      let rsT = 0, rsW = cfg.win.w, rsH = cfg.win.h;
      new ResizeObserver(() => { if (!el || el.hidden || !cv.clientWidth) return; const w = cv.clientWidth, h = cv.clientHeight; if (w === rsW && h === rsH) return; rsW = w; rsH = h; draw();
        clearTimeout(rsT); rsT = setTimeout(() => { if (!el || el.hidden || !cv.clientWidth) return; const out = el.classList.contains('popped') || el.classList.contains('docked');
          // (detached, the screen takes what its browser window leaves: a few pixels more or less than it had are that window's edges, not a new size)
          if (el.classList.contains('popped') && Math.abs(cv.clientWidth - cfg.win.w) < 24 && Math.abs(cv.clientHeight - cfg.win.h) < 24) { push(); return; }
          cfg.win = { ...cfg.win, w: clampW(cv.clientWidth), h: clampH(cv.clientHeight) };
          // (the height the corner gave the window goes to the screen, to the fraction of a pixel it has - nothing is seen
          // to move, the space audit's stutter test holds it to that; the width is the window's own and is left alone)
          if (!out && el.style.height) { const hh = cv.getBoundingClientRect().height; cv.style.height = hh + 'px'; el.style.height = ''; }
          push(); }, 200); }).observe(cv);
      // docked, floated or detached by its buttons: the program's block follows (if its window line names a place)
      new MutationObserver(() => { const p = placeNow(); if (p && p !== el._scPlace) { const was = el._scPlace; el._scPlace = p; if (p !== 'detached') size(cfg.win.w, cfg.win.h); setTimeout(() => { save(); toSource(); draw(); }, 0); } }).observe(el, { attributes: true, attributeFilter: ['class'] });
      q('.sc-tdiv').onchange = e => { cfg.tdiv = +e.target.value; push(); };
      q('.sc-tch').onchange = e => { cfg.trig.ch = +e.target.value; push(); };
      q('.sc-edge').onchange = e => { cfg.trig.edge = e.target.value; push(); };
      { const S = window.spin2still, lv = q('.sc-level'), pr = q('.sc-pre');
        S.numField(lv, { lo: -99, hi: 99, what: 'A level in volts', read: S.real, step: () => cfg.ch[cfg.trig.ch].vdiv / 10, cur: () => cfg.trig.level, set: (v, typed) => { cfg.trig.level = v; if (!typed) lv.value = v; push(); } });
        S.numField(pr, { lo: 0, hi: 100, what: 'A part of the screen in percent', read: S.real, step: () => 5, cur: () => cfg.pre, set: (v, typed) => { cfg.pre = v; if (!typed) pr.value = v; push(); } }); }
      q('.sc-mode').onchange = e => { cfg.mode = e.target.value; run = true; push(); };
      wheelSel(q('.sc-tdiv'));
      // (over the display: time/div, as on its select; looking back, the time under the pointer stays under it)
      cv.addEventListener('wheel', e => { if (canPan() && e.deltaY) { const r = cv.getBoundingClientRect(), fx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); zoomAt = { fx, tc: cap.from + fx * (cap.to - cap.from) }; }
        stepSel(q('.sc-tdiv'), e); zoomAt = null; }, { passive: false });
      wheelNum(q('.sc-level'), () => cfg.ch[cfg.trig.ch].vdiv / 10); wheelNum(q('.sc-pre'), () => 5, 0, 100);
      // drag the window by its title bar
      const head = q('.vp2-analog-head');
      let dx = 0, dy = 0, mv = false;
      el.addEventListener('mousedown', () => { window.spin2front(el); });
      head.addEventListener('mousedown', e => { if (e.button || e.target.closest('button, input, select, textarea, label, a')) return; const r = el.getBoundingClientRect(); mv = true; dx = e.clientX - r.left; dy = e.clientY - r.top; e.preventDefault(); });
      window.addEventListener('mousemove', e => { if (!mv) return; el.style.left = Math.max(60 - el.offsetWidth, Math.min(window.innerWidth - 60, e.clientX - dx)) + 'px'; el.style.top = Math.max(0, Math.min(window.innerHeight - 40, e.clientY - dy)) + 'px'; el.style.right = 'auto'; });
      window.addEventListener('mouseup', () => { mv = false; });
      // (v209) the markers are handles: a channel's 0 V arrow at the left edge drags up and down (its position), the
      // trigger's point along the top drags left and right (% before), its level arrow at the right edge up and down
      const SW = 600, SH = 360, sgy = SH / NY, smid = SH / 2, at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * SW / r.width, (e.clientY - r.top) * SH / r.height]; };
      const y0Of = c => Math.max(6, Math.min(SH - 6, smid + c.off / c.vdiv * sgy));
      // (lane 4, B: a target is 20 x 20 at least) what is dragged on the picture - a trace's zero mark at the left edge, the trigger's point along the top, its
      // level's arrow at the right edge - is taken within 20 px of the screen across and along, whatever size the picture is shown at (they were 16 x 20,
      // 20 x 14 and 14 x 20 of the picture's own 600 x 360, smaller still in a Scope made narrow)
      const grab = (x, y) => { const r = cv.getBoundingClientRect(), ux = r.width ? SW / r.width : 1, uy = r.height ? SH / r.height : 1, hx = 10 * ux, hy = 10 * uy;
        if (x <= 20 * ux) { let best = -1, bd = hy; cfg.ch.forEach((c, i) => { if (!c.on) return; const d = Math.abs(y - y0Of(c)); if (d < bd) { bd = d; best = i; } }); if (best >= 0) return { k: 'pos', i: best }; }
        if (viewFrom === null && y <= 20 * uy && Math.abs(x - cfg.pre / 100 * SW) <= hx) return { k: 'pre' };
        const tcn = cfg.ch[cfg.trig.ch]; if (x >= SW - 20 * ux && tcn.on && Math.abs(y - Math.max(5, Math.min(SH - 5, smid - (cfg.trig.level - tcn.off) / tcn.vdiv * sgy))) <= hy) return { k: 'level' };
        return null; };
      let dragM = null;
      const dragTo = e => { const [x, y] = at(e), q2 = s => el.querySelector(s);
        if (dragM.k === 'pos') { const c = cfg.ch[dragM.i], pos = Math.round((smid - Math.max(0, Math.min(SH, y))) / sgy * 10) / 10; c.off = -pos * c.vdiv; el.querySelector(`.sc-row[data-i="${dragM.i}"] .sc-off`).value = posOf(c); }
        else if (dragM.k === 'pre') { cfg.pre = Math.max(0, Math.min(100, Math.round(x / SW * 100))); q2('.sc-pre').value = cfg.pre; }
        else { const c = cfg.ch[cfg.trig.ch], st = c.vdiv / 20, v = c.off + (smid - Math.max(0, Math.min(SH, y))) / sgy * c.vdiv; cfg.trig.level = +(Math.round(v / st) * st).toFixed(4); q2('.sc-level').value = cfg.trig.level; }
        push(); };
      let panM = null, panQ = false;
      const panSend = () => { if (panQ) return; panQ = true; requestAnimationFrame(() => { panQ = false; if (isOpen()) send({ type: 'scope', cfg: wire() }); }); };
      cv.addEventListener('mousedown', e => { if (e.button) return; const [x, y] = at(e), g = grab(x, y);
        if (g) { dragM = g; hoverX = -1; e.preventDefault(); return; }
        if (canPan()) { panM = { x0: x, from0: cap.from, span: cap.to - cap.from }; hoverX = -1; cv.style.cursor = 'grabbing'; e.preventDefault(); } });
      window.addEventListener('mousemove', e => { if (dragM) dragTo(e); else if (panM) { const [x] = at(e); viewFrom = Math.max(0, panM.from0 - (x - panM.x0) / SW * panM.span); panSend(); } });
      window.addEventListener('mouseup', () => { dragM = null; if (panM) { panM = null; cv.style.cursor = ''; } });
      cv.addEventListener('mousemove', e => { if (dragM || panM) return; const [x, y] = at(e), g = grab(x, y); cv.style.cursor = g ? (g.k === 'pre' ? 'ew-resize' : 'ns-resize') : canPan() ? 'grab' : ''; hoverX = g ? -1 : e.clientX - cv.getBoundingClientRect().left; draw(); });
      cv.addEventListener('mouseleave', () => { hoverX = -1; draw(); });
      window.spin2front(el);
      push();
    }

    function take(m) {
      state = m.state || state;
      if (m.state === 'stop') run = false;
      if (typeof m.running === 'boolean') simRun = m.running;
      if (m.cap) cap = m.cap;
      if (run && simRun) viewFrom = null;                       // (capturing again: the Scope places its own window)
      draw();
    }

    function draw() {
      if (!el || el.hidden) return;
      // (lane 4, the flicker sweep) a part is written only when it would say something else (window.spin2still, src/syswin.js): the Run button's word, the
      // state chip, its hover and each trace's line of figures were all written at every capture - ten times a second - though they said the same
      const q = s => el.querySelector(s), T = window.spin2still;
      T.text(q('.sc-run'), run ? 'Stop' : 'Run');
      const sb = q('.sc-state'); T.text(sb, !run ? 'Stopped' : { trig: "Trig'd", auto: 'Auto', armed: cfg.mode === 'single' ? 'Single: waiting' : 'Waiting for trigger' }[state] || '');
      T.cls(sb, 'sc-state ' + (!run ? 'stop' : state));
      // (v260-pre25: the chip is a word or two - pre22 cut "Auto (no trigger)" to "Auto" - and its hover says the rest)
      T.attr(sb, 'title', !run ? 'Stopped: the picture stands still. Run starts it again.' : { trig: 'Triggered: each sweep starts where the trigger was met.', auto: 'Auto: nothing has met the trigger, so the Scope sweeps anyway. Set Normal to wait for the trigger.', armed: cfg.mode === 'single' ? 'Single: waiting for the trigger; it takes one sweep, then stops.' : 'Waiting for the trigger: the picture stays until it is met.' }[state] || '');
      const W = Math.max(60, cv.clientWidth || cfg.win.w), H = Math.max(60, cv.clientHeight || cfg.win.h), dpr = window.devicePixelRatio || 1;   // (v243: the screen is as large as the window makes it)
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const gx = W / NX, gy = H / NY, mid = H / 2;
      ctx.fillStyle = '#0b0e12'; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = '#1e2530'; ctx.lineWidth = 1; ctx.beginPath();
      for (let i = 1; i < NX; i++) { ctx.moveTo(i * gx + 0.5, 0); ctx.lineTo(i * gx + 0.5, H); }
      for (let j = 1; j < NY; j++) { ctx.moveTo(0, j * gy + 0.5); ctx.lineTo(W, j * gy + 0.5); }
      ctx.stroke();
      ctx.strokeStyle = '#323c4b'; ctx.beginPath();
      ctx.moveTo(W / 2 + 0.5, 0); ctx.lineTo(W / 2 + 0.5, H); ctx.moveTo(0, mid + 0.5); ctx.lineTo(W, mid + 0.5);
      for (let i = 0; i <= NX * 5; i++) { const x = i * gx / 5 + 0.5; ctx.moveTo(x, mid - 3); ctx.lineTo(x, mid + 4); }
      for (let j = 0; j <= NY * 5; j++) { const y = j * gy / 5 + 0.5; ctx.moveTo(W / 2 - 3, y); ctx.lineTo(W / 2 + 4, y); }
      ctx.stroke();
      const yOf = (c, v) => mid - (v - c.off) / c.vdiv * gy;
      // the trigger: its position along the top, its level at the right edge (in its channel's colour)
      const tc = cfg.trig.ch, xT = viewFrom !== null && cap ? (cap.trig !== null && cap.trig !== undefined ? (cap.trig - cap.from) / (cap.to - cap.from) * W : -99) : cfg.pre / 100 * W;   // (looking back: where the trigger really is, if it is in view)
      ctx.fillStyle = COLORS[tc];
      ctx.beginPath(); ctx.moveTo(xT - 5, 0); ctx.lineTo(xT + 5, 0); ctx.lineTo(xT, 7); ctx.fill();
      if (cfg.ch[tc].on) { const y = Math.max(5, Math.min(H - 5, yOf(cfg.ch[tc], cfg.trig.level))); ctx.beginPath(); ctx.moveTo(W, y - 5); ctx.lineTo(W, y + 5); ctx.lineTo(W - 7, y); ctx.fill(); }
      const info = [];
      cfg.ch.forEach((c, i) => {
        const mEl = el.querySelector(`.sc-meas[data-i="${i}"]`);
        if (!c.on) { T.text(mEl, ''); T.attr(mEl, 'title', ''); return; }
        // its 0 V at the left edge
        const y0 = Math.max(6, Math.min(H - 6, yOf(c, 0)));
        ctx.fillStyle = COLORS[i]; ctx.beginPath(); ctx.moveTo(0, y0 - 6); ctx.lineTo(9, y0); ctx.lineTo(0, y0 + 6); ctx.fill();
        ctx.fillStyle = '#0b0e12'; ctx.font = 'bold 8px Bench UI, system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.fillText(String(i + 1), 1, y0 + 3);
        const d = cap && cap.ch[i];
        if (!d || d.pin !== c.pin) { T.text(mEl, ''); T.attr(mEl, 'title', ''); return; }
        const n = d.mn.length, xOf = j => (j + 0.5) / n * W;
        ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
        ctx.strokeStyle = COLORS[i]; ctx.lineWidth = 1.4; ctx.beginPath(); let on = false, lo = Infinity, hi = -Infinity, sum = 0, cnt = 0;
        for (let j = 0; j < n; j++) {
          const a = d.mn[j], b = d.mx[j]; if (a !== a) { on = false; continue; }
          const x = xOf(j);
          if (!on) { ctx.moveTo(x, yOf(c, a)); on = true; } else ctx.lineTo(x, yOf(c, a));
          if (b !== a) { ctx.lineTo(x, yOf(c, b)); ctx.moveTo(x, yOf(c, a)); }
          if (a < lo) lo = a; if (b > hi) hi = b; sum += (a + b) / 2; cnt++;
        }
        ctx.stroke(); ctx.restore();
        const mt = `CH${i + 1} ` + (d.kind === 'none' ? 'no node of that name on the breadboard' : cnt ? `${d.kind === 'dig' ? 'logic' : d.kind === 'dac' ? 'DAC' : d.kind === 'bb' ? 'breadboard' : d.kind === 'node' ? 'node' : 'source'}${d.via !== undefined ? ' via P' + d.via : ''}  min ${lo.toFixed(2)}  max ${hi.toFixed(2)}  mean ${(sum / cnt).toFixed(2)} V` : 'nothing on the pin'); T.text(mEl, mt); T.attr(mEl, 'title', mt);
        info.push([COLORS[i], `${i + 1}: ${fmtV(c.vdiv)}/div`]);
      });
      // scale labels along the bottom
      ctx.font = '10px "Spin2Mono", monospace'; ctx.textAlign = 'left';
      let x = 14; for (const [col, t] of info) { const tw = ctx.measureText(t).width; if (x + tw > W - 96) break; ctx.fillStyle = col; ctx.fillText(t, x, H - 6); x += tw + 14; }   // (v243: as many as fit before the time / div)
      ctx.fillStyle = '#aab3c2'; ctx.textAlign = 'right'; ctx.fillText(fmtT(cfg.tdiv) + '/div', W - 12, H - 6);
      if (!cap) { ctx.fillStyle = '#6b7280'; ctx.textAlign = 'center'; ctx.font = '12px Bench UI, system-ui'; ctx.fillText(send ? `Run a program on the virtual ${document.body.dataset.chip === 'p1' ? 'P1' : 'P2'} to capture its pins.` : '', W / 2, mid - 12); }
      // the cursor: time from the trigger and each channel's voltage there
      if (cap && hoverX >= 0) {
        ctx.strokeStyle = '#ffffff40'; ctx.beginPath(); ctx.moveTo(hoverX + 0.5, 0); ctx.lineTo(hoverX + 0.5, H); ctx.stroke();
        const n = cap.cols, j = Math.max(0, Math.min(n - 1, Math.floor(hoverX / W * n))), t = cap.from + (cap.to - cap.from) * (j + 0.5) / n;
        const parts = [[`#d6dbe5`, cap.trig !== null ? 't ' + (t >= cap.trig ? '+' : '') + fmtT(t - cap.trig) : 't ' + fmtT(t - cap.to)]];
        cfg.ch.forEach((c, i) => { const d = cap.ch[i]; if (c.on && d && d.pin === c.pin && d.mn[j] === d.mn[j]) parts.push([COLORS[i], (d.mx[j] - d.mn[j] > 0.005 ? d.mn[j].toFixed(2) + '…' + d.mx[j].toFixed(2) : ((d.mn[j] + d.mx[j]) / 2).toFixed(3)) + ' V']); });
        ctx.textAlign = 'left'; ctx.font = '11px "Spin2Mono", monospace';
        let xx = Math.min(W - 260, hoverX + 8); const w = parts.reduce((s, [, t]) => s + ctx.measureText(t).width + 10, 0);
        ctx.fillStyle = '#0b0e12d0'; ctx.fillRect(xx - 4, 10, w + 4, 16);
        for (const [col, t] of parts) { ctx.fillStyle = col; ctx.fillText(t, xx, 22); xx += ctx.measureText(t).width + 10; }
      }
      const per = cap && cap.meas && cap.meas.period;
      T.text(q('.sc-info'), cap ? `${viewFrom !== null ? 'Looking back: ' + fmtT(cap.from) + ' to ' + fmtT(cap.to) + (cap.trig !== null ? ', trigger at ' + fmtT(cap.trig) : '') : cap.trig !== null ? 'Trigger at ' + fmtT(cap.trig) : 'Not triggered: the last ' + fmtT(cap.to - cap.from) + ' to ' + fmtT(cap.to)}` +
        (per ? `  ·  CH${tc + 1} period ${fmtT(per)} (${fmtF(1 / per)})` : '') + (canPan() && viewFrom === null ? '  ·  drag the screen to scroll back, wheel to zoom at the pointer' : '') : 'Captures appear here while the program runs.');
    }

    return {
      open, take, draw,
      afterLoad() { cap = null; state = ''; run = true; viewFrom = null; simRun = true; if (isOpen()) send({ type: 'scope', cfg: wire() }); draw(); },
      get open_() { return isOpen(); },
      get capture() { return cap; }, get view() { return viewFrom; },
      get state() { return run ? state : 'stop'; },
      get config() { return JSON.parse(JSON.stringify(cfg)); },
      // settings from code (tests, the assistant): any of { ch: [{ on, pin, vdiv, off }], tdiv, trig, pre, mode, run }
      set(c) {
        // (v243) count: how many channels there are now (4 .. 16); a channel beyond those there are is added
        if (c.count) { const n = Math.max(MINCH, Math.min(MAXCH, c.count | 0)); while (cfg.ch.length < n) cfg.ch.push({ ...mkCh(cfg.ch.length), on: false }); cfg.ch.length = n; }
        if (c.ch) c.ch.forEach((x, i) => { if (!x || i >= MAXCH) return; while (cfg.ch.length <= i) cfg.ch.push({ ...mkCh(cfg.ch.length), on: false }); Object.assign(cfg.ch[i], x); });
        if (cfg.trig.ch >= cfg.ch.length) cfg.trig.ch = 0;
        for (const k of ['tdiv', 'pre', 'mode']) if (c[k] !== undefined) cfg[k] = c[k];
        if (c.trig) Object.assign(cfg.trig, c.trig);
        if (c.run !== undefined) run = !!c.run; else if (c.mode) run = true;
        if (c.trig && cfg.trig.ch >= cfg.ch.length) cfg.trig.ch = 0;
        if (c.win && (c.win.w || c.win.h)) size(c.win.w || cfg.win.w, c.win.h || cfg.win.h);
        if (el) fill();                                           // (the window stays - docked, floating or detached as it is; its rows are made again)
        push();
      },
      // the program's { scope } block, if it has one, sets the Scope (when it says something else than the Scope has).
      // -> null (no block) or { changed, errors }
      fromSource(src) {
        const b = findBlock(src !== undefined ? src : topText ? topText() : ''); if (!b) return null;
        const p = parseBlock(b.text), w = p.cfg.win || null, n = Math.max(MINCH, p.cfg.ch.length);
        const resized = !!w && !!w.w && (clampW(w.w) !== cfg.win.w || clampH(w.h) !== cfg.win.h);
        const changed = !sameCfg(p.cfg, cfg) || (n > cfg.ch.length) || resized;
        if (changed) this.set({ count: Math.max(n, sameCfg(p.cfg, cfg) ? cfg.ch.length : n), ch: p.cfg.ch, tdiv: p.cfg.tdiv, trig: p.cfg.trig, pre: p.cfg.pre, mode: p.cfg.mode, win: resized ? w : null });
        return { changed, errors: p.errors, win: w };
      },
      force() { send({ type: 'scopeForce' }); },
      // (v243) the window's size (the screen's, in pixels) and place: 'docked' | 'floating' | 'detached' (a browser window: needs a click behind it)
      size(w, h) { size(w, h); push(); return { ...cfg.win }; }, place, get placed() { return placeNow(); }, get element() { return el; },
      close() { if (el) { el.hidden = true; send({ type: 'scope', cfg: null }); } },
    };
  }
  return { create, TDIV, VDIV, COLORS, MAXCH, findBlock, parseBlock, formatBlock };
})();
if (typeof window !== 'undefined') window.Scope = Scope;
