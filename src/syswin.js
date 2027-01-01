// (v240-pre4) the app's own question, not the browser's confirm() (refused, unseen, in the claude.ai pane): src/app.js benchAsk
const sysAsk = (t, x, y) => window.benchAsk ? window.benchAsk(t, x, y) : Promise.resolve(window.confirm(t));
// ─────────────────────────────────────────────────────────────────────────────
//  System windows: the P2's subsystems that had no window of their own, each as a picture of what it is doing now
//  (the simulator's state at the clock shown, p2.sysView in the worker - a snapshot; v121: every window has under
//  it a strip of the last clocks, a column a clock, from the simulator's logs - p2.sysSpan, STRIP below):
//    fifo    a cog's hub FIFO: RDFAST / WRFAST, the block and its wrap, the pointer in hub RAM, who uses it
//    events  a cog's 16 event flags and what each watches, the CT targets, INT1..3
//    cordic  the hub's CORDIC: every cog's commands in the pipeline and its result pair
//    hub     the eight cogs and their hub slots, the 16 locks, the clock
//    exec    a cog's execution state: the next instruction, flags, Q, SKIP, REP, the call stack, XBYTE
//    mem     memory (v146): 128 longs of a cog's registers, its LUT or hub RAM, from an address; values changed since the
//            last update highlighted, the PC and PTRA / PTRB marked, each cell's hint
//  One window per kind; the bar's P2 group opens them (window.spin2sys.open(kind, cog)).
// ─────────────────────────────────────────────────────────────────────────────
const SysWin = (() => {
  const { box, arrow, isSlow } = XfrWin.scene;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const hex = (v, d = 8) => '$' + (v >>> 0).toString(16).toUpperCase().padStart(d, '0');
  const bin = (v, n) => '%' + (v >>> 0).toString(2).padStart(n, '0');
  const num = v => Math.round(v).toLocaleString();
  const KINDS = {
    fifo: { title: 'FIFO', cog: true, what: 'its hub FIFO' },
    events: { title: 'Events & interrupts', cog: true, what: 'its events and interrupts' },
    cordic: { title: 'CORDIC', cog: false, what: 'the CORDIC' },
    hub: { title: 'Hub', cog: false, what: 'the hub' },
    exec: { title: 'Executor', cog: true, what: 'its execution state' },
    mem: { title: 'Memory', cog: true, what: 'its registers, LUT RAM and hub RAM' },
    psram: { title: 'PSRAM', cog: false, what: 'the PSRAMs' },
    flash: { title: 'Flash', cog: false, what: 'the flash' },
    sd: { title: 'SD card', cog: false, what: 'the SD card' },
    usbkbd: { title: 'USB keyboard', cog: false, what: 'the USB keyboard' },
    hyper: { title: 'HyperRAM and HyperFlash', cog: false, what: 'the HyperRAM / HyperFlash board' },
    pinmap: { title: 'Pin map', cog: false, any: true, what: 'which cog drives each pin' },
  };
  const EV = ['INT', 'CT1', 'CT2', 'CT3', 'SE1', 'SE2', 'SE3', 'SE4', 'PAT', 'FBW', 'XMT', 'XFI', 'XRO', 'XRL', 'ATN', 'QMT'];
  const EV_WHAT = ['an interrupt occurred', 'CT passed ADDCT1\'s target', 'CT passed ADDCT2\'s target', 'CT passed ADDCT3\'s target', 'selectable event 1', 'selectable event 2', 'selectable event 3', 'selectable event 4',
    'the pin pattern (SETPAT) matched', 'the hub FIFO wrapped to its block\'s start', 'the streamer\'s buffer emptied', 'the streamer finished', 'the streamer\'s NCO rolled over', 'the streamer read LUT $1FF', 'another cog asked for attention (COGATN)', 'GETQX / GETQY with no CORDIC result on its way'];
  const chip = (text, on, title, cls = '') => `<span class="sy-chip${on ? ' on' : ''}${cls ? ' ' + cls : ''}" title="${esc(title || '')}">${text}</span>`;
  const table = (head, rows) => `<table class="ps-tab sy-tab"><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr>${rows.map(r => `<tr${r.cls ? ` class="${r.cls}"` : ''}>${r.c.map((c, i) => `<td class="${i === 0 ? 'ps-n' : i === 1 ? 'ps-v' : 'ps-w'}"${i === 0 ? ' style="--c:#8fc3ff"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</table>`;
  const cogState = c => !c.running ? 'stopped' : c.debug ? 'in the debugger' : c.wait ? c.wait : 'running';
  // a SETSEx setting in words
  function seWords(cfg) {
    if (!(cfg >>> 4)) return `${cfg & 8 ? 'the companion cog' : 'this cog'} ${cfg & 4 ? 'writes' : 'reads'} LUT ${hex(0x1FC | (cfg & 3), 3)}`;
    if (!(cfg >>> 6)) { const k = (cfg >>> 4) & 3; return `lock ${cfg & 15} ${k === 1 ? 'is taken' : k === 2 ? 'is freed' : 'changes'}`; }
    const m = cfg >>> 6, pin = cfg & 63;
    return `P${pin} ${m === 1 ? 'rises' : m === 2 ? 'falls' : m === 3 ? 'changes' : m >= 6 ? 'is high' : 'is low'}`;
  }

  // ── FIFO ──
  // the FIFO's contents (v148): 19 slots, hub RAM's side on the left, the side it is read out on the right; the longs
  // in it stack against the out end, so the queue stretches as the FIFO reads ahead and shrinks as longs are taken.
  // Each long is keyed by its place in the stream (data-k), so a redraw slides it along (flip, below); a long read
  // less than 5 clocks ago is still on its way (striped); the line marks 14, where the FIFO stops reading
  // keyed elements slide from where they were to where they are; new ones come in from the left
  const flipOf = el => { const m = new Map(); for (const e of el.querySelectorAll('[data-k]')) m.set(e.dataset.k, e.getBoundingClientRect().left); return m; };
  function flipTo(el, was) {
    const moved = [];
    for (const e of el.querySelectorAll('[data-k]')) {
      const x0 = was.get(e.dataset.k), x = e.getBoundingClientRect().left;
      if (x0 === undefined) { e.style.transition = 'none'; e.style.transform = 'translateX(-18px)'; e.style.opacity = '0'; moved.push(e); }
      else if (Math.abs(x0 - x) > 0.5) { e.style.transition = 'none'; e.style.transform = `translateX(${x0 - x}px)`; moved.push(e); }
    }
    if (!moved.length) return;
    void el.offsetWidth;
    for (const e of moved) { e.style.transition = 'transform .35s ease, opacity .35s ease'; e.style.transform = ''; e.style.opacity = ''; }
  }
  const h8 = v => (v >>> 0).toString(16).toUpperCase().padStart(8, '0');
  function fifoPipe(q, v) {
    if (!q) return '';
    if (q.write) {
      const bytes = [0, 1, 2, 3].map(i => `<span class="fq-b${i < q.n ? ' done' : i === q.n ? ' nx' : ''}">${i < q.n ? ((q.v >>> (8 * i)) & 255).toString(16).toUpperCase().padStart(2, '0') : '··'}</span>`).join('');
      return `<div class="fq-wrap"><div class="fq-head">contents · write mode</div><div class="fq-pipe w"><div class="fq-out" title="The long being gathered at ${hex(q.a, 5)}: ${q.n} of 4 bytes put">${bytes}<i>${hex(q.a, 5)}</i></div>` +
        `<div class="fq-note">bytes gather into longs here and go to hub RAM at the cog's slot (the longs on their way are not followed)</div></div></div>`;
    }
    const n = q.longs.length, slots = [];
    for (let i = 0; i < q.depth - n; i++) slots.push(`<div class="fq-s e${q.depth - i === q.full ? ' fl' : ''}"></div>`);
    for (let i = n - 1; i >= 0; i--) {
      const L = q.longs[i], pos = i + 1, head = i === 0;
      const tip = `${head ? 'next out' : pos + ' from the out end'}: hub ${hex(L.a, 5)} = $${h8(L.v)} (${L.v | 0}) · read at clock ${num(L.t)}${L.arriving ? ', still on its way (in at ' + num(L.t + 5) + ')' : ''}`;
      const val = head && q.used ? [3, 2, 1, 0].map(b => `<em${b < q.used ? ' class="u"' : ''}>${((L.v >>> (8 * b)) & 255).toString(16).toUpperCase().padStart(2, '0')}</em>${b === 2 ? '<br>' : ''}`).join('') : h8(L.v).replace(/^(.{4})/, '$1<br>');
      slots.push(`<div class="fq-s${L.arriving ? ' ar' : ''}${head ? ' hd' : ''}${pos === q.full ? ' fl' : ''}" data-k="${L.k}" title="${tip}"><b>${val}</b><i>${(L.a & 0xFFF).toString(16).toUpperCase().padStart(3, '0')}</i></div>`);
    }
    const what = q.hubx ? 'the next instruction' : v.user === 'streamer-read' ? 'the streamer' : 'RFxxxx';
    return `<div class="fq-wrap"><div class="fq-head">contents · ${n} of ${q.depth} long${n === 1 ? '' : 's'}${n && q.longs.some(L => L.arriving) ? ` (${q.longs.filter(L => L.arriving).length} on the way in)` : ''} · read ${num(q.read)}, taken ${num(q.taken)}</div>` +
      `<div class="fq-pipe"><div class="fq-end in" title="hub RAM: the FIFO reads the next long at its hub slot while it holds fewer than 14">hub ▸</div>${slots.join('')}<div class="fq-end out" title="Out: ${what} takes the head long; ${q.used ? q.used + ' of its bytes used' : 'none of its bytes used yet'}">▸ ${q.hubx ? 'fetch' : 'out'}</div></div>` +
      `<div class="fq-key"><span>hub reads come in here</span><span>yellow mark: 14 longs - the FIFO starts no new hub read past it${q.used ? ` · head: ${q.used} byte${q.used > 1 ? 's' : ''} used (dim)` : ''}${q.longs.some(L => L.arriving) ? ' · striped: on the way in' : ''}</span><span>the head is read out here</span></div></div>`;
  }
  function fifoHtml(v) {
    if (!v.set && v.exec !== 'hub') return { cap: `<b>Not set up</b> · Cog ${v.cog} has not run RDFAST or WRFAST, and is not running hub code.`,
      flow: `<div class="xs-idle">The FIFO is idle. RDFAST starts it reading hub RAM for RFBYTE / RFWORD / RFLONG / RFVAR and the streamer's hub-read modes; WRFAST starts it writing for WFBYTE / WFWORD / WFLONG and the streamer's capture modes; hub code uses it to fetch its instructions.</div>`, rows: [], foot: '' };
    const hubx = v.exec === 'hub';
    const used = v.used, per = v.region ? Math.min(100, 100 * v.region.used / v.region.len) : 0;
    const userBox = hubx ? box('hub code', `the cog fetches its<br>instructions at ${hex(v.pc, 5)}`, 'hub-exec owns the FIFO: RDFAST / WRFAST there re-point it')
      : v.user === 'streamer-read' ? box('the streamer', `<a data-xfr="${v.cog}" title="This cog's Streamer window">${esc(v.streamName)}</a><br>takes its samples`, 'a hub-read mode: a byte / word / long a rollover')
      : v.user === 'streamer-write' ? box('the streamer', `<a data-xfr="${v.cog}" title="This cog's Streamer window">${esc(v.streamName)}</a><br>puts its samples`, 'a capture mode: written as each is taken')
      : box(v.write ? 'the cog writes' : 'the cog reads', v.write ? 'WFBYTE / WFWORD /<br>WFLONG' : 'RFBYTE / RFWORD /<br>RFLONG / RFVAR', v.lastT >= 0 ? `last: ${v.lastN} byte${v.lastN > 1 ? 's' : ''} at ${hex(v.lastA, 5)}, clock ${num(v.lastT)}` : 'none yet');
    // hub RAM around the pointer: 32 bytes, the pointer's boxed
    const cells = v.bytes.map(b => `<span class="xs-g${b.a === v.ptr ? ' cur' : b.a < v.ptr ? (v.write ? '' : ' mt') : (v.write ? ' mt' : '')}" title="${hex(b.a, 5)}">${b.v.toString(16).toUpperCase().padStart(2, '0')}</span>`).join('');
    const strip = `<div class="xs-gs tight" style="grid-template-columns:repeat(16,max-content)">${cells}</div><div class="xs-gk dim"><span>${hex(v.bytes[0].a, 5)}</span><span>${hex(v.bytes[v.bytes.length - 1].a, 5)}</span></div>`;
    const blk = v.region ? `<div class="sy-bar" title="The block: ${hex(v.region.start, 5)} .. ${hex(v.region.start + v.region.len - 1, 5)} (${v.region.len} bytes); the pointer is ${v.region.used} bytes in"><i style="width:${per.toFixed(1)}%"></i></div>` +
        `<div class="xs-gk dim"><span>${hex(v.region.start, 5)}</span><span>wraps at ${hex(v.region.start + v.region.len, 5)}${v.next ? ' to ' + hex(v.next.start, 5) + ' (FBLOCK)' : v.base ? ' to ' + hex(v.base.start, 5) : ''}</span></div>` : '';
    const hubBox = box('hub RAM', `<b>${hex(v.ptr, 5)}</b> <span class="dim">the next byte${v.write ? ' written' : ' taken'}</span>` + strip + blk, v.region ? `${v.blocks} block${v.blocks > 1 ? 's' : ''} of 64 bytes, then it wraps (FBW)` : hubx ? '' : 'no wrap (block count 0)');
    const fifoBox = box('FIFO', `<b>${hubx ? 'hub-exec' : v.write ? 'WRFAST' : 'RDFAST'}</b>` + (v.set && !hubx ? `<br>from ${hex(v.start, 5)}<br>${num(used)} byte${used === 1 ? '' : 's'} ${v.write ? 'written' : 'taken'}<br>GETPTR ${hex(v.getptr, 5)}` : ''),
      v.write ? 'bytes gather into longs and go to hub at the cog\'s slot' : `reads ahead of the cog: up to ${v.ahead} longs`);
    const flow = v.write && !hubx ? userBox + arrow('put') + fifoBox + arrow('hub writes') + hubBox : hubBox + arrow('hub reads') + fifoBox + arrow(hubx ? 'fetch' : 'take') + userBox;
    const cap = hubx ? `<b>Hub-exec</b> · Cog ${v.cog} is running hub code: the FIFO feeds it instructions from ${hex(v.pc, 5)} on.`
      : `<b>${v.write ? 'Writing' : 'Reading'} hub RAM</b> · ${v.write ? 'WRFAST' : 'RDFAST'} at ${hex(v.start, 5)}${v.region ? `, ${v.blocks} block${v.blocks > 1 ? 's' : ''} (${v.blocks * 64} bytes) then back to the start` : ', no wrap'}: ${num(used)} byte${used === 1 ? '' : 's'} so far.`;
    const rows = [
      ['mode', hubx ? 'hub-exec' : v.write ? 'write (WRFAST)' : 'read (RDFAST)', 'what the FIFO is doing'],
      ['pointer', hex(v.ptr, 5), 'the hub address of the next byte'],
      ['GETPTR', hex(v.getptr, 5), 'what GETPTR returns: the start + the bytes used (not wrapped)'],
      ['start', v.start >= 0 ? hex(v.start, 5) : '—', 'RDFAST / WRFAST\'s S' + (v.setT >= 0 ? `, at clock ${num(v.setT)}` : '')],
      ['blocks', String(v.blocks), 'D[13:0]: 64-byte blocks before the wrap (0 = never)'],
      ['block', v.region ? `${hex(v.region.start, 5)} + ${v.region.len}` : '—', 'the block the pointer is in, and how far: ' + (v.region ? v.region.used + ' bytes' : '')],
      ['next block', v.next ? `${hex(v.next.start, 5)} + ${v.next.len}` : '—', 'FBLOCK\'s: where the next wrap goes'],
      ['FBW', v.fbw.length ? v.fbw.map(num).join(', ') : '—', 'the clocks of the last wraps (the FBW event)'],
      ['last use', v.lastT >= 0 ? `${v.lastN} at ${hex(v.lastA, 5)}` : '—', v.lastT >= 0 ? 'bytes and address, at clock ' + num(v.lastT) : ''],
    ];
    return { cap, flow: `<div class="xs-flow">${flow}</div>` + fifoPipe(v.q, v), flip: true, rows, foot: 'The simulator\'s FIFO as it stands at this clock. A start address that is not long-aligned wraps to the aligned base; an RFxxxx after WRFAST reads 0, a WFxxxx after RDFAST writes nothing.' };
  }

  // ── events and interrupts ──
  function eventsHtml(v) {
    const src = i => i >= 1 && i <= 3 ? (() => { const c = v.ct[i - 1]; return c.at === Infinity || c.at === null ? 'no target' : c.passed ? 'target passed' : `in ${num(c.at - v.t)} clocks`; })()
      : i >= 4 && i <= 7 ? (v.se[i - 4] ? seWords(v.se[i - 4].cfg) : i === 4 && v.bootSe ? 'left set by the boot ROM' : 'this cog reads LUT $1FC') : i === 8 ? (v.pat ? `IN${v.pat.port ? 'B' : 'A'} & ${hex(v.pat.mask)} ${v.pat.eq ? '=' : '≠'} ${hex(v.pat.match)}` : 'not set') : '';
    const flags = EV.map((n, i) => `<div class="sy-ev${v.flags[i] ? ' on' : ''}" title="${esc(EV_WHAT[i])}"><b>${n}</b><span>${esc(src(i))}</span></div>`).join('');
    const ST = ['idle', 'idle', 'pending', 'in its ISR'];
    const ints = v.ints.map(x => box(`INT${x.j}`, `<b>${x.sel ? EV[x.sel] : 'off'}</b><br>${ST[x.state] || 'idle'}`, `IJMP${x.j} ${hex(x.ijmp & 0xFFFFF, 5)}, IRET${x.j} ${hex(x.iret & 0xFFFFF, 5)}`)).join('');
    const set = v.flags.map((f, i) => f ? EV[i] : '').filter(Boolean);
    const cap = `<b>${set.length ? set.length + ' flag' + (set.length > 1 ? 's' : '') + ' set' : 'No flags set'}</b> · ${set.length ? set.join(', ') + '. ' : ''}A flag stays set until a POLLxxx / WAITxxx / Jxxx takes it` + (v.stall ? '; interrupts are stalled (STALLI).' : '.');
    const rows = [
      ...v.ct.map(c => [`CT${c.i}`, c.at === Infinity || c.at === null ? '—' : c.passed ? 'passed' : 'clock ' + num(c.at), 'ADDCT' + c.i + '\'s target: the flag is set again every clock while CT is past it' + (c.i === 1 && v.cog === 0 ? ' (cog 0 starts with the boot ROM\'s target)' : '')]),
      ...v.se.map((e, j) => [`SE${j + 1}`, e ? bin(e.cfg, 9) : '—', e ? seWords(e.cfg) : 'SETSE' + (j + 1) + ' not run' + (j === 0 && v.bootSe ? ': the boot ROM left its flag set' : '')]),
      ['PAT', v.pat ? hex(v.pat.mask) : '—', v.pat ? `SETPAT: IN${v.pat.port ? 'B' : 'A'} masked ${v.pat.eq ? 'equals' : 'differs from'} ${hex(v.pat.match)}` : 'SETPAT not run'],
      ...v.ints.map(x => [`INT${x.j}`, x.sel ? EV[x.sel] : 'off', `${ST[x.state] || 'idle'}; SETINT${x.j} #${x.sel}`]),
      ['STALLI', v.stall ? 'on' : 'off', 'interrupts held off until ALLOWI'],
    ];
    return { cap, flow: `<div class="sy-evs">${flags}</div><div class="xs-flow">${ints}</div>`, rows, foot: 'The flags as a POLLxxx at this clock would read them.' };
  }

  // ── CORDIC ──
  // (each command has its colour: its name in the caption, its ball in the pipeline, and the result pair it left)
  const QN = ['QMUL', 'QDIV', 'QFRAC', 'QSQRT', 'QROTATE', 'QVECTOR', 'QLOG', 'QEXP'];
  // (eight hues that cannot be taken for one another: cyan, orange, pink, green, blue, violet, yellow, red - no white:
  // a white ball looked like one that had no colour)
  const QC = ['#35d6e8', '#ff9a3c', '#ff7ac8', '#5fe36f', '#4d8dff', '#a66bff', '#ffe14d', '#ff5757'];
  function cordicHtml(v) {
    const act = v.cogs.filter(c => c.running);
    const qc = f => QC[f] || '#9aa7b8', qn = f => QN[f] || 'a command';
    const rows = act.map(c => {
      const dots = c.pipe.map(e => { const left = e.at - v.t, pos = Math.max(0, Math.min(100, 100 * (1 - left / v.len))); return `<i class="${left <= 0 ? 'done' : ''}" data-q="${qn(e.f)}" style="left:${pos.toFixed(1)}%;--q:${qc(e.f)}" title="${qn(e.f)}: ${left > 0 ? 'out in ' + left + ' clocks' : 'out: X ' + hex(e.x) + ', Y ' + hex(e.y)}"></i>`; }).join('');
      const res = c.qf >= 0 ? ` style="--c:${qc(c.qf)};color:var(--c)" title="${qn(c.qf)}'s result"` : '';
      return `<tr><td class="ps-n" style="--c:#8fc3ff">cog ${c.id}</td><td><div class="sy-pipe" title="The pipeline, ${v.len} clocks: a command goes in at the left and its results come out at the right">${dots}</div></td>` +
        `<td class="ps-v"><span${res}>${hex(c.qx)}</span>${c.gotX ? '' : ' <span class="dim">taken</span>'}</td><td class="ps-v"><span${res}>${hex(c.qy)}</span>${c.gotY ? '' : ' <span class="dim">taken</span>'}</td><td class="ps-w">${c.pipe.filter(e => e.at > v.t).length} on the way</td></tr>`;
    }).join('');
    const inflight = act.reduce((n, c) => n + c.pipe.filter(e => e.at > v.t).length, 0);
    // (Chip: "the color legend, or the names, should be stationary above the action area, so they are not jumping all
    // over the place as status changes" - the legend is a row of its own, always the same eight in the same places,
    // each with a ball of its colour; the ones in a pipeline or holding a result pair now are lit, the rest dimmed.
    // The caption's fixed text comes first and the count, which changes, last)
    const used = new Set(); for (const c of act) { for (const e of c.pipe) used.add(e.f); used.add(c.qf); }
    const legend = `<div class="sy-qleg" title="Each CORDIC command's colour: its balls in the pipelines below, and the result pair it left. Lit: in use now">${QN.map((n, f) => `<span class="sy-qk${used.has(f) ? ' on' : ''}" style="--q:${QC[f]}"><i></i>${n}</span>`).join('')}</div>`;
    return { cap: `One pipeline for all cogs, ${v.len} clocks from a command to its results · <b>${inflight ? inflight + ' in the pipeline' : 'idle'}</b>`,
      flow: legend + `<table class="ps-tab sy-tab sy-cor"><tr><th>cog</th><th>in the pipeline →</th><th>X result</th><th>Y result</th><th></th></tr>${rows || '<tr><td colspan="5" class="dim">no cog is running</td></tr>'}</table>`, rows: [],
      foot: 'Each cog has one result pair: a later result replaces an earlier one that was not read, and a new command clears "taken". GETQX / GETQY wait for a result on its way; with none coming they return what is there and set QMT.' };
  }

  // ── hub ──
  function hubHtml(v) {
    const rows = v.cogs.map(c => `<tr class="${c.running ? '' : 'dim'}"><td class="ps-n" style="--c:#8fc3ff">cog ${c.id}</td><td class="ps-v">${cogState(c)}</td><td class="ps-v">${c.running ? hex(c.pc, c.exec === 'hub' ? 5 : 3) : ''}</td><td class="ps-w">${c.running ? c.exec + ' code' : ''}</td>` +
      `<td><span class="sy-slot" title="At this clock cog ${c.id} can reach the hub longs whose address bits 4:2 are ${c.slot}: its turn at any one long comes every 8 clocks">${c.slot}</span></td>` +
      `<td class="ps-v" title="What GETRND gives cog ${c.id} at this clock: its own 32 of the generator's 64 bits">${c.rnd === undefined ? '' : hex(c.rnd)}</td></tr>`).join('');
    const locks = v.locks.map(l => chip(l.owner >= 0 ? l.owner : l.alloc ? '·' : '', l.owner >= 0, `lock ${l.i}: ${l.owner >= 0 ? 'held by cog ' + l.owner : l.alloc ? 'allocated (LOCKNEW), free' : 'not allocated'}`, l.alloc ? 'alloc' : '')).join('');
    const ct = BigInt(Math.floor(v.t));
    const flow = box('clock', `<b>${(v.freq / 1e6).toFixed(v.freq % 1e6 ? 3 : 0)} MHz</b><br>HUBSET ${hex(v.clkmode)}`, `${(1e9 / v.freq).toFixed(2)} ns a clock`) +
      box('CT', `<b>${hex(Number(ct & 0xFFFFFFFFn))}</b><br>high ${hex(Number(ct >> 32n))}`, `<span class="xs-nw">clock ${num(v.t)}</span><br><span class="xs-nw">${v.seconds.toFixed(6)} s</span>`) +      // (lane 4, G: two lines that never wrap - see style.css, end)
      box('locks', `<div class="sy-locks">${locks}</div>`, '16 locks: the number is the cog holding it') +
      box('debug', `enables ${bin(v.debugEnable, 8)}`, v.protect ? 'the top 16 KB is write-protected' : 'no write protect') +
      // (v242-pre3, Chip: "We should have an RND box in here, too") the hub's random generator at this clock: its 64 bits, of which each cog's GETRND is its own 32 (the table's last column)
      (v.rnd ? `<span title="The hub's random generator: xoroshiro128**, a step every clock whether anyone asks or not. These are its 64 bits at this clock; each cog's GETRND is its own 32 of them, in its own order (the table below), and each pin's noise bit is one of them. HUBSET with bit 31 set puts 31 bits of seed in. The Virtual P2's starts from reset, so its numbers are not a real chip's, whose start is where its boot left it." class="sy-rnd" style="display:contents">` + box('Xoroshiro128**', `<b>${hex(v.rnd.hi)}</b><br><b>${hex(v.rnd.lo)}</b>`, v.rnd.seeds ? `seed ${hex(v.rnd.seedD)} (HUBSET) at clock ${num(v.rnd.seedT)}` + (v.rnd.seeds > 1 ? ` (the ${v.rnd.seeds}${v.rnd.seeds === 2 ? 'nd' : v.rnd.seeds === 3 ? 'rd' : 'th'} seed)` : '') : 'the hub\'s RND, a step a clock') + '</span>' : '');
    const run = v.cogs.filter(c => c.running).length;
    return { cap: `<b>${run} cog${run === 1 ? '' : 's'} running</b> · The hub gives each cog a turn at hub RAM every 8 clocks: at any clock, cog n reaches the longs whose address bits 4:2 equal its slot.`,
      flow: `<div class="xs-flow">${flow}</div><table class="ps-tab sy-tab"><tr><th>cog</th><th>state</th><th>PC</th><th>running</th><th>slot now</th><th>GETRND now</th></tr>${rows}</table>`, rows: [], foot: 'COGINIT "new" takes the free cog of the lowest half-used pair, else the even cog of the lowest free pair.' };
  }

  // ── executor ──
  function execHtml(v) {
    if (!v.running) return { cap: `<b>Stopped</b> · Cog ${v.cog} is not running.`, flow: '', rows: [], foot: '' };
    let ins = hex(v.ir);
    try { if (typeof P2Disasm !== 'undefined') { const d = P2Disasm.disasm(v.ir, { pc: v.pc }); if (d && d.text) ins = esc(d.text); } } catch {}
    const depth = v.stack.filter(x => x).length;
    const skipBits = v.skip ? `<div class="xs-gs tight" style="grid-template-columns:repeat(16,max-content)">${Array.from({ length: 32 }, (_, i) => `<span class="xs-g${(v.skip >>> i) & 1 ? ' cur' : ''}" title="instruction +${i}: ${(v.skip >>> i) & 1 ? 'skipped' : 'runs'}">${(v.skip >>> i) & 1}</span>`).join('')}</div><div class="xs-gk dim"><span>next</span><span>+31</span></div>` : `<div class="xs-gs tight dim" style="grid-template-columns:repeat(16,max-content)">${'<span class="xs-g">0</span>'.repeat(32)}</div><div class="xs-gk dim"><span>next</span><span>+31</span></div>`;      /* (v242-pre26: the pattern's 32 places are there with no pattern too - all 0, dim - so the row of boxes does not change shape when one comes) */
    // (v242-pre26; Chip, of the P1's boxes: "make the PC box much narrower so the INSTRUCTION box can be wider, so it
    // doesn't sometimes get taller, causing the disassembly below to jump up and down. This needs to be looked into for
    // both the P1 and P2.") Here the six boxes wrapped as their texts came and went - one row or two, 122 to 168 px
    // high. Now two set rows: next (wide: its instruction on ONE line), flags, Q; then SKIP, REP, XBYTE - each box a
    // set width, each row a set height (src/style.css .ex2-a / .ex2-b).
    const flow = box('next', `<b>${hex(v.pc, v.exec === 'hub' ? 5 : 3)}</b><br><span class="ex2-dis" title="${ins}">${ins}</span>`, `${v.exec} code${v.wait ? ', ' + v.wait : ''}${v.debug ? ', in the debugger' : ''}`) +
      box('flags', `C = <b>${v.c}</b>&nbsp; Z = <b>${v.z}</b>`, '') +
      box('Q', hex(v.q), v.qFresh ? 'SETQ: the next instruction takes it' : 'last SETQ / MUXQ / CORDIC value') + '</div><div class="xs-flow ex2-b">' +
      box(v.skipf ? 'SKIPF' : 'SKIP', skipBits, v.skip ? (v.skipf ? 'fast: skipped instructions take no time' : 'skipped instructions run as NOPs') + (v.skipDepth ? '; held inside a CALL' : '') : 'no pattern') +
      box('REP', v.rep ? `${hex(v.rep.start, 5)}..${hex((v.rep.end - 1) >>> 0, 5)}<br>${v.rep.count === Infinity || v.rep.count === null ? 'forever' : num(v.rep.left) + ' of ' + num(v.rep.count) + ' left'}` : '<span class="dim">none</span>', '') +
      box('XBYTE', v.xbyte ? `on${v.bcAddr >= 0 ? '<br>bytecode at ' + hex(v.bcAddr, 5) : ''}` : '<span class="dim">off</span>', v.xbyte ? '$1FF is on the stack: RET runs the next bytecode' : '');
    const stack = v.stack.map((x, i) => [i === 0 ? 'stack top' : 'stack +' + i, hex(x), x ? `C=${x >>> 31}, Z=${(x >>> 30) & 1}, returns to ${hex(x & 0xFFFFF, 5)}${(x & 0xFFFFF) === 0x1FF ? ' (XBYTE)' : ''}` : '']);
    const rows = [['PTRA', hex(v.ptra), ''], ['PTRB', hex(v.ptrb), ''], ['AUGS / AUGD', (v.augS >= 0 ? 'S' : '') + (v.augD >= 0 ? 'D' : '') || '—', 'an AUGx waiting for the next #S / #D'], ['ALTx', v.alt ? 'pending' : '—', 'an ALTx changing the next instruction'], ['instructions', num(v.instructions), 'run by this cog so far'], ...stack];
    return { cap: `<b>${cogState(v)}</b> · Cog ${v.cog} at ${hex(v.pc, v.exec === 'hub' ? 5 : 3)} in ${v.exec} code; the call stack holds ${depth} of 8.`, flow: `<div class="xs-flow ex2-a">${flow}</div>`, rows, foot: 'The 8-level hardware stack is below (PUSH / POP / CALL / RET); CALLA / CALLB use hub RAM at PTRA / PTRB.' };
  }
  // ── Memory ──
  const SPECIAL = { 0x1F0: 'IJMP3', 0x1F1: 'IRET3', 0x1F2: 'IJMP2', 0x1F3: 'IRET2', 0x1F4: 'IJMP1', 0x1F5: 'IRET1', 0x1F6: 'PA', 0x1F7: 'PB', 0x1F8: 'PTRA', 0x1F9: 'PTRB',
    0x1FA: 'DIRA', 0x1FB: 'DIRB', 0x1FC: 'OUTA', 0x1FD: 'OUTB', 0x1FE: 'INA', 0x1FF: 'INB' };
  for (let i = 0; i < 8; i++) SPECIAL[0x1D8 + i] = 'PR' + i;
  const memPrev = {};                                  // per window key: the longs at the last clock, and those before it
  const memPrevB = {};
  function memHtml(v) {
    const hub = v.space === 'hub', step = hub ? 4 : 1, key = v.cog + v.space + v.addr;
    // (v242-pre6) the hub a byte at a time (Chip: "hub RAM needs to be shown as bytes, not longs") - P1Win.hubBytes, the P1's too
    if (hub && typeof P1Win !== 'undefined' && P1Win.hubBytes) { const B = P1Win.hubBytes(v, { kind: 'mem', digits: 5, store: memPrevB, mark: a => {
        // (v268-pre5) a SPIN2 cog's five pointers, as the P1's are boxed (P1Win's memHtml): "bytecode" on its byte, PBASE, VBASE, DBASE and PTRA round
        // their long (ptr4 on the long's first byte). A PASM cog has no v.ptrs: its PTRA / PTRB are raw registers that may point at anything - a byte each.
        const isPc = v.pc >= 0x400 && (v.pc & ~3) === (a & ~3), P = v.ptrs, pa = !P && (v.ptra & 0xFFFFF) === a, pb = !P && (v.ptrb & 0xFFFFF) === a;
        const ks = P ? Object.keys(P) : [], bt = ks.filter(k => k === 'bytecode' && P[k] === a).length > 0, lg = ks.filter(k => k !== 'bytecode' && (P[k] & ~3) === (a & ~3)).join(', ');
        return { what: 'hub', cls: [isPc && !(a & 3) ? 'pc4' : '', pa || pb || bt ? 'ptr' : '', lg && !(a & 3) ? 'ptr4' : ''], tip: [isPc ? 'the PC is in this long' : '', pa ? 'PTRA points here' : '', pb ? 'PTRB points here' : '', bt ? `cog ${v.cog}'s bytecode is here` : '', lg ? `cog ${v.cog}'s ${lg} point${lg.includes(',') ? '' : 's'} to this long` : ''] }; } });      // (v268-pre4: the PC's long has ONE box round its four bytes - pc4 on the first, as the P1's long pointers have; it was four boxes, a byte each)
      return { cap: `<b>hub RAM</b> · ${hex(B.first, 5)} .. ${hex(B.last, 5)}${B.changed ? ` · ${B.changed} changed since the last update` : ''}`, flow: B.html, rows: [],
        foot: 'Hub RAM, a byte at a time. Changed bytes are highlighted; the PC and a cog\'s pointers are boxed. Hover a byte for its address, its value and the long it is in; click it to change it: type hex over it - two digits and the box is on the next byte; Space moves on, Enter ends. The wheel moves a page; with Shift held, one row ($10 bytes). The bar at the right is the whole space: drag it. Drag the corner for more rows.' }; }
    let P = memPrev[key];
    if (!P || P.t !== v.t) { memPrev[key] = P = { t: v.t, base: P ? P.last : null, last: v.longs }; }
    const base = P.base, name = a => hub || v.space === 'lut' ? '' : SPECIAL[a] || '';
    const GO = !hub && typeof window !== 'undefined' && window.spin2memGo && window.spin2memGo.kind === 'mem' && window.spin2memGo.cog === v.cog && window.spin2memGo.space === v.space ? window.spin2memGo : null;
    const goInk = GO && typeof P1Win !== 'undefined' && P1Win.inkCss ? P1Win.inkCss(GO.ink) : '';
    // (v268, items 3 and 7) a PASM cog's own names: each named register is written in its symbol's colour and named in its hover, as both P1 views name theirs
    const RG = v.space === 'cog' && typeof window !== 'undefined' && window.spin2memNames && window.spin2memNames.regs ? window.spin2memNames.regs(v) : null, inkOf1 = c => typeof P1Win !== 'undefined' && P1Win.inkCss ? P1Win.inkCss(c) : '';
    const at = i => v.addr + i * step, fmt = a => hub ? hex(a, 5) : hex(v.space === 'lut' ? a + 0x200 : a, 3);      // (v228-pre3: the LUT by its addresses $200..$3FF, as code in it and the debugger name them)
    let h = '<table class="sy-mem"><tr><th></th>' + [0, 1, 2, 3, 4, 5, 6, 7].map(i => `<th>+${hub ? (i * 4).toString(16).toUpperCase() : i}</th>`).join('') + (hub ? '<th>bytes</th>' : '') + '</tr>';
    const R = typeof P1Win !== 'undefined' && P1Win.rowsOf ? P1Win.rowsOf(v, 8) : 16;      // (v269-pre2: as many rows as the window has)
    for (let r = 0; r < R; r++) {
      h += `<tr><td class="sy-ma">${fmt(at(r * 8))}</td>`;
      let txt = '';
      for (let k = 0; k < 8; k++) {
        const i = r * 8 + k, a = at(i), val = v.longs[i], was = base ? base[i] : val, ch = was !== val;
        const isPc = !hub ? (v.space === 'lut' ? v.pc === 0x200 + a : v.pc === a) : (v.pc >= 0x400 && (v.pc & ~3) === a);
        const isPtr = hub && ((v.ptra & 0xFFFFC) === a || (v.ptrb & 0xFFFFC) === a);
        const gr = GO && typeof P1Win !== 'undefined' && P1Win.goRange ? P1Win.goRange(GO, a) : null, gone = !!gr && gr[0] === 0 && gr[1] === 4, part = !!gr && !gone;      // (v269-pre1: part - a BYTE or WORD label's own digits; v268-pre11: the register a name in the panel jumped to)
        const rn = RG && a < 0x1F0 ? RG.get(a) : null, n = name(a) || (rn ? rn.name : ''), cls = [ch ? 'ch' : '', isPc ? 'pc' : '', isPtr ? 'ptr' : '', name(a) ? 'nm' : '', gone ? 'go' : part ? 'gop' : ''].filter(Boolean).join(' ');
        const tip = [`${hub ? 'hub' : v.space === 'lut' ? 'LUT' : 'cog register'} ${fmt(a)}${n ? ' (' + n + ')' : ''}${v.space === 'lut' ? ' - RDLUT / WRLUT address ' + hex(a, 3) : ''}`, `${hex(val)} = ${val >>> 0} = ${val | 0}`,
          ch ? `was ${hex(was)} at the last update` : '', isPc ? 'the PC is here' : '', isPtr ? ((v.ptra & 0xFFFFC) === a ? 'PTRA points here' : 'PTRB points here') : ''].filter(Boolean).join('\n');
        h += `<td class="${cls}" data-i="${i}"${(gone && goInk) || (rn ? inkOf1(rn.ink) : '')} title="${esc(tip)}">${gone ? '<i class="sy-wave"></i>' : ''}${part ? P1Win.goPart((val >>> 0).toString(16).toUpperCase().padStart(8, '0'), gr, GO.ink) : (val >>> 0).toString(16).toUpperCase().padStart(8, '0')}</td>`;
        if (hub) for (let b = 0; b < 4; b++) { const c = (val >>> (8 * b)) & 255; txt += c >= 32 && c < 127 ? String.fromCharCode(c) : '·'; }
      }
      h += (hub ? `<td class="sy-mt">${esc(txt)}</td>` : '') + '</tr>';
    }
    h += '</table>';
    const changed = base ? v.longs.filter((x, i) => x !== base[i]).length : 0;
    const what = hub ? 'hub RAM' : v.space === 'lut' ? `cog ${v.cog}'s LUT RAM` : `cog ${v.cog}'s registers${v.inDebug ? ' (inside the DEBUG interrupt: its own)' : ''}`;
    return { cap: `<b>${esc(what)}</b> · ${fmt(v.addr)} .. ${fmt(at(R * 8 - 1))}${changed ? ` · ${changed} changed since the last update` : ''}`, flow: h, rows: [],
      foot: 'Changed values are highlighted; the PC and PTRA / PTRB are marked. Hover a value for its address, decimal and what it was; click it to change it: type hex over it - eight digits and the box is on the next long; Space moves on, Enter ends. The wheel moves a page; with Shift held, one row (8 longs). The bar at the right is the whole space: drag it. Drag the corner for more rows.' };
  }
  // ── PSRAM (v149): the chips on P57 / P56 / P55 down - their modes, the bursts, the notes, the memory ──
  const PS_NOTE = { tcem: 'CSn low > 8 us', page: 'page crossed > 84 MHz', race: 'SIO changed with CLK rise', marginal: 'marginal read timing', tcph: 'CSn high < 18 ns', tcsp: 'CSn fell with CLK rise', tchd: 'CSn rose with CLK rise', cmd: 'unknown command', fight: 'bus contention' };
  const psHex = (v, n) => '$' + (v >>> 0).toString(16).toUpperCase().padStart(n, '0');
  function psramHtml(v) {
    if (v.none) return { cap: '<b>No PSRAM</b> · Choose PSRAM in the Virtual P2 bar (1, 2, 4 or 8 chips), then Restart.', flow: '<div class="xs-idle">PSRAM chips share CSn on P57 and CLK on P56; chip 0\'s data is P52..P55, chip 1\'s P48..P51, and so on down, P55 the bus\'s most significant bit.</div>', rows: [], foot: '' };
    const lo = 56 - 4 * v.n, us = t => (t / v.mhz).toFixed(2);
    const modes = v.chips.map((c, i) => `<span class="sy-chip${c.qpi ? ' on' : ''}" title="chip ${i}: P${52 - 4 * i}..P${55 - 4 * i}">${i} ${c.qpi ? 'QPI' : 'SPI'}${c.wrap32 ? ' wrap 32' : ''}</span>`).join(' ');
    const cap = `<b>${v.n} PSRAM${v.n > 1 ? 's' : ''}</b> · ${4 * v.n}-bit bus P${lo}..P55 · CSn ${v.cs ? 'high' : '<b>low</b>'} · ${v.ideal ? 'ideal' : 'real'} timing · ${v.bursts} burst${v.bursts === 1 ? '' : 's'}<div class="ps-modes">${modes}</div>`;
    let h = '';
    if (v.burst) h += `<div class="ps-burst">burst under way since ${us(v.burst.t0)} us: ${v.burst.cmd >= 0 ? psHex(v.burst.cmd, 2) : 'command'} · ${v.burst.st} · ${v.burst.rises} clocks${v.burst.mhz ? ' at ' + v.burst.mhz + ' MHz' : ''}${v.burst.st === 'out' || v.burst.st === 'in' ? ' · address ' + psHex(v.burst.a, 6) + ', ' + v.burst.n + ' bytes' : ''}</div>`;
    const L = v.log.slice().reverse().slice(0, 24);
    h += '<div class="fq-head">bursts (newest first)</div>' + (L.length ? `<table class="ps-tab sy-tab ps-log"><tr><th>at (us)</th><th>command</th><th>address</th><th>bytes</th><th>CLK MHz</th><th>clocks</th><th></th></tr>` +
      L.map(e => `<tr title="clocks ${e.t0} .. ${e.t1}${e.cross ? ' · crossed ' + e.cross + ' page boundar' + (e.cross > 1 ? 'ies' : 'y') : ''}"><td>${us(e.t0)}</td><td>${esc(e.name)} <span class="dim">${e.cmd >= 0 ? psHex(e.cmd, 2) : ''}</span></td><td>${/READ|WRITE/.test(e.name) && e.name !== 'READ ID' ? psHex(e.addr, 6) : ''}</td><td>${e.n || ''}</td><td>${e.mhz || ''}</td><td>${e.clocks}</td><td class="dim">${e.all ? '' : 'chip ' + e.chip + ' differs'}</td></tr>`).join('') + '</table>' : '<div class="xs-idle">No burst yet.</div>');
    const kinds = Object.keys(v.wcount);
    h += '<div class="fq-head">notes</div>' + (kinds.length ? `<div class="ps-notes">${kinds.map(k => `<span class="sy-chip warn" title="${esc((v.warns.filter(w => w.kind === k || (k.startsWith('mhz') && w.kind === k)).slice(-1)[0] || {}).text || '')}">${esc(PS_NOTE[k] || (k.startsWith('mhz') ? 'CLK too fast for a command' : k))} × ${v.wcount[k]}</span>`).join(' ')}</div>` +
      `<div class="ps-warns">${kinds.map(k => v.warns.filter(w => w.kind === k).slice(-1)[0]).filter(Boolean).sort((x, y) => y.t - x.t).map(w => `<div><span class="dim">last at ${us(w.t)} us</span> ${esc(w.text)}</div>`).join('')}</div>` : '<div class="xs-idle">None: every burst so far kept to the datasheet\'s timing.</div>');
    // memory: a column a chip, as each chip holds them (a byte's high nibble goes out first)
    let m = `<div class="fq-head">memory · each chip's bytes from ${psHex(v.addr, 6)}</div><table class="sy-mem ps-mem"><tr><th></th>${v.chips.map((c, i) => `<th>chip ${i}</th>`).join('')}</tr>`;
    // (bytes a row a chip: 16 for one chip, 8 for two, 4 for four or eight - about 16 across either way)
    const per = Math.max(4, 16 / v.n);
    for (const r of v.rows) for (let o = 0; o < 16; o += per) m += `<tr><td class="sy-ma">${psHex(r.a + o, 6)}</td>${r.chips.map(b => `<td>${b.slice(o, o + per).map(x => x.toString(16).toUpperCase().padStart(2, '0')).join(' ')}</td>`).join('')}</tr>`;
    h += m + '</table>';
    const rows = [['chips', `${v.n} × 64 Mbit`, 'APS6404L-style QSPI PSRAM, 8M x 8 each (8 MB a chip)'], ['CSn / CLK', 'P57 / P56', 'shared by every chip'], ['data', `P${lo}..P55`, 'chip i: P(52-4i)..P(55-4i), SIO0 the lowest'],
      ['timing', v.ideal ? 'ideal' : 'real', v.ideal ? 'read data at the falling edge\'s own clock' : 'read data 3.5 ns after a falling edge (2 .. 5.5), held 1.5 ns; inputs on the rising edge']];
    return { cap, flow: h, rows, foot: 'Random at power-up; the chips start in SPI mode (35 enters QPI) and are not reset with the P2. A burst is logged when CSn rises. Drag the corner for more rows.' };
  }
  // ── The HyperRAM / HyperFlash board (v258-pre5): both chips' state, the transfers as sent, the notes, one chip's memory ──
  const HY_NOTE = { reset: 'CS# with RESET# low', trh: 'CS# too soon after RESET#', trph: 'flash not ready after RESET#', trp: 'RESET# pulse too short', tcshi: 'CS# high < 10 ns', ckidle: 'CK high at CS#', race: 'DQ changed with a CK edge', short: 'cut short',
    reg: 'no such register', idw: 'write to an ID register', dpd: 'deep power-down (not modelled)', latcode: 'reserved latency code', rwds: 'RWDS not driven in a write', die: 'burst ran off a die', tcsm: 'CS# low > 4 us', mhz: 'CK above 100 MHz', latmhz: 'CK too fast for the latency',
    marginal: 'marginal read timing', fight: 'bus contention', tcsp: 'CS# fell with a CK rise', tchd: 'CS# rose with a CK rise', busy: 'command while busy', busyrd: 'read while busy', pgm0: 'programmed 0 back to 1', line: 'program crossed a 512-byte line', wba: 'write-buffer abort',
    susp: 'suspend / resume (not modelled)', cmd: 'not a command', seq: 'sequence broken', asp: 'protection commands (not modelled)', rstbusy: 'RESET# while busy' };
  function hyperHtml(v) {
    if (v.none) return { cap: '<b>No HyperRAM or HyperFlash</b> · Choose HyperRAM in Chips…, then Restart.', flow: '<div class="xs-idle">One or two HyperBus chips - HyperRAM (16 MB) or HyperFlash (32 MB) - on pins you choose, or Parallax\'s HyperRAM / HyperFlash add-on board (64004) on a group of 16 pins. Two chips on the same DQ0..7 pins share one 8-bit bus (CS# picks the chip); on other pins each has a bus of its own.</div>', rows: [], foot: '' };
    const us = t => (t / v.mhz).toFixed(2), bit = (x, i, n, tip) => `<span class="sy-chip${(x >>> i) & 1 ? ' on' : ''}" title="${esc(tip)}">${n}</span>`;
    const C = v.chips, on = C.filter(Boolean), two = on.length === 2, nm = c => 'chip ' + (c.slot + 1) + ' ' + (c.kind === 'flash' ? 'HyperFlash' : 'HyperRAM');
    const pinsOf = c => `DQ P${c.pins.dq}..P${c.pins.dq + 7} · CK P${c.pins.ck} · RWDS P${c.pins.rwds} · CS# P${c.pins.cs} · RESET# ${c.pins.rst >= 0 ? 'P' + c.pins.rst + (c.reset ? ' high' : ' <b>low: takes nothing</b>') : 'none'}`;
    const bus = two ? (C[0].pins.dq === C[1].pins.dq ? `one shared bus, P${C[0].pins.dq}..P${C[0].pins.dq + 7}` : 'two buses') : 'one chip';
    let cap = (v.board !== null ? `<b>HyperRAM / HyperFlash board</b> · P${v.board}..P${v.board + 15}` : `<b>HyperBus chips on their own pins</b> · ${bus}`) + ` · ${v.ideal ? 'ideal' : 'real'} timing`;
    for (const c of on) {
      cap += `<div class="ps-modes"><b>${nm(c)}</b> <span class="dim">${pinsOf(c)}</span></div><div class="ps-modes" style="padding-left:12px">CS# ${c.cs ? 'high' : '<b>low</b>'} · `;
      if (c.kind === 'ram') { const same = c.cr0[0] === c.cr0[1];
        cap += `CR0 ${same ? psHex(c.cr0[0], 4) : psHex(c.cr0[0], 4) + ' / ' + psHex(c.cr0[1], 4)} · latency ${same ? c.latency[0] : c.latency[0] + ' / ' + c.latency[1]} clocks <span class="dim">(twice the ${same ? c.latency[0] / 2 : 'count'} in CR0)</span> · wrap ${same ? c.wrap[0] : c.wrap[0] + ' / ' + c.wrap[1]} bytes${c.hybrid[0] ? ' (hybrid)' : ''} · ${c.bursts} transfer${c.bursts === 1 ? '' : 's'}</div>`; }
      else { const fst = c.busy ? `<b>BUSY</b> (${esc(c.busyWhat)}, ${c.busyLeft >= 1 ? c.busyLeft.toFixed(2) + ' s' : (c.busyLeft * 1e3).toFixed(2) + ' ms'} left)` : 'ready';
        cap += `${fst} · status ${psHex(c.sr, 2)} ${bit(c.sr, 7, 'RDY', 'bit 7: ready')}${bit(c.sr, 5, 'ERS', 'bit 5: an erase failed, or a blank check found the sector not blank')}${bit(c.sr, 4, 'PGM', 'bit 4: a program failed')}${bit(c.sr, 3, 'WBA', 'bit 3: a write to buffer was aborted')}${bit(c.sr, 0, 'EST', 'bit 0: the sector checked was erased whole')}` +
          ` · VCR ${psHex(c.vcr, 4)} · latency ${c.latency} clocks · ${esc(c.mode)}${c.pending ? ' · <span class="dim">' + esc(c.pending) + '</span>' : ''} · ${c.bursts} transfer${c.bursts === 1 ? '' : 's'}</div>`; }
    }
    let h = '';
    for (const c of on) if (c.burst) { const b = c.burst; h += `<div class="ps-burst">${nm(c)}: a transfer under way since ${us(b.t0)} us · ${b.st === 'ca' ? 'Command-Address' : b.st === 'lat' ? 'latency' : b.rd ? 'reading' : 'writing'} · ${b.edges} clock edges${b.st === 'out' || b.st === 'in' ? ' · from ' + psHex(b.addr, 7) + ', ' + b.n + ' bytes' : ''}</div>`; }
    // (a status poll - the command 70 and its read - is one row, and a run of them one row with a count)
    const L = []; for (const e of v.log) { const p = L[L.length - 1], poll = e.chip === 'flash' && (e.name === 'STATUS READ' || e.name === 'READ status');
      if (poll && p && p.poll && p.slot === e.slot) { if (e.name === 'STATUS READ') p.k++; p.t1 = e.t1; } else L.push({ ...e, poll, k: 1, name: poll ? 'STATUS READ' : e.name }); }
    const T = L.reverse().slice(0, 24);
    h += '<div class="fq-head">transfers (newest first)</div>' + (T.length ? `<table class="ps-tab sy-tab ps-log"><tr><th>at (us)</th><th>chip</th><th>what</th><th>address</th><th>bytes</th><th>latency</th><th>CK MHz</th></tr>` +
      T.map(e => `<tr title="clocks ${e.t0} .. ${e.t1} · ${e.clocks} CK cycles · word address $${e.word.toString(16).toUpperCase()}${e.lin ? ' · linear' : ' · wrapped'}"><td>${us(e.t0)}</td><td>${e.slot + 1} ${e.chip === 'ram' ? 'RAM' : 'flash'}</td><td>${esc(e.name)}${e.data !== undefined && !/=/.test(e.name) ? ' <span class="dim">' + psHex(e.data, 4) + '</span>' : ''}${e.k > 1 ? ` <b>× ${e.k}</b>` : ''}</td><td>${e.poll ? '' : e.chip === 'flash' && !e.rd && !e.n ? `<span title="A command's WORD address, as the datasheet writes it (bytes: twice that)">${psHex(e.word, 3)} <span class="dim">word</span></span>` : psHex(e.addr, 7)}</td><td>${e.n || ''}${e.masked ? ' <span class="dim">+' + e.masked + ' masked</span>' : ''}</td><td>${e.lat || ''}</td><td>${e.mhz || ''}</td></tr>`).join('') + '</table>' : '<div class="xs-idle">No transfer yet.</div>');
    const kinds = Object.keys(v.wcount), slotOf = k => +k[1] - 1, kn = k => k.slice(k.indexOf(':') + 1), knm = k => { const c = C[slotOf(k)]; return 'chip ' + k[1] + (c ? ' ' + (c.kind === 'flash' ? 'flash' : 'RAM') : '') + ': ' + (HY_NOTE[kn(k)] || kn(k)); };
    const lastOf = k => v.warns.filter(w => w.kind === kn(k) && w.slot === slotOf(k)).slice(-1)[0];
    h += '<div class="fq-head">notes</div>' + (kinds.length ? `<div class="ps-notes">${kinds.map(k => `<span class="sy-chip warn" title="${esc((lastOf(k) || {}).text || '')}">${esc(knm(k))} × ${v.wcount[k]}</span>`).join(' ')}</div>` +
      `<div class="ps-warns">${kinds.map(lastOf).filter(Boolean).sort((x, y) => y.t - x.t).map(w => `<div><span class="dim">last at ${us(w.t)} us</span> ${esc(w.text)}</div>`).join('')}</div>` : '<div class="xs-idle">None so far.</div>');
    const S = C[v.chip], fl = v.kind === 'flash';
    let m = `<div class="fq-head">chip ${v.chip + 1}'s memory (${fl ? 'HyperFlash' : 'HyperRAM'}) from ${psHex(v.addr, 7)}` + (fl ? ` · ${S.pages} of 8192 4 KB pages hold data, the rest are erased ($FF) <button class="fl-erase" data-hy="${v.chip}" title="Erase this whole HyperFlash, as a chip erase would, at once">Erase chip</button><button class="fl-file" data-hy="${v.chip}" data-fl="load" title="Put a file's bytes into this HyperFlash from address 0; the rest of the chip is erased">Load image…</button><button class="fl-file" data-hy="${v.chip}" data-fl="save" title="Save this HyperFlash's contents to a file, up to the last 4 KB page that holds data">Save image…</button>` : ' · die 0 to $7FFFFF, die 1 from $800000') + `</div><table class="sy-mem ps-mem">`;
    for (const r of v.rows) m += `<tr><td class="sy-ma">${psHex(r.a, 7)}</td><td>${r.b.map(x => x.toString(16).toUpperCase().padStart(2, '0')).join(' ')}</td><td class="sy-mt">${r.b.map(x => x >= 32 && x < 127 ? esc(String.fromCharCode(x)) : '·').join('')}</td></tr>`;
    h += m + '</table>';
    const rows = on.map(c => [`chip ${c.slot + 1}`, c.kind === 'flash' ? 'IS26KL256S' : 'IS66WVH16M8BLL', (c.kind === 'flash' ? 'HyperFlash, 32 MB, 256 KB sectors' : 'HyperRAM, 16 MB (two stacked 8 MB dies)') + ' · ' + pinsOf(c).replace(/<[^>]+>/g, '')]);
    if (two) rows.push(['bus', bus, C[0].pins.dq === C[1].pins.dq ? 'DQ0..7 shared; CS# picks the chip' : 'each chip on its own DQ0..7']);
    rows.push(['timing', v.ideal ? 'ideal' : 'real', v.ideal ? 'read data at its clock edge\'s own clock; program / erase in a few clocks' : 'read data 4 ns (RAM; 1 .. 8) or 3 ns (flash; 1 .. 5.5) after its CK edge; typical program / erase times']);
    return { cap, flow: h, rows, foot: 'Addresses are of bytes (a word address × 2). A RAM is random at power-up; a flash keeps what a run writes for the next. RESET# low puts a chip\'s registers back; RESET# none: tied high. Not modelled: the flash\'s INT#, its sector protection, suspend / resume, deep power-down. Drag the corner for more rows.' };
  }
  // ── Flash (v150): the W25Q128JV on P61..P58 - status, BUSY, the commands, the notes, the memory ──
  const FL_NOTE = { busy: 'command while BUSY', wel: 'no WRITE ENABLE first', bits: 'CS# not on a byte boundary', wrap: 'page program wrapped', cmd: 'unknown / unwired command', nomodel: 'not modelled', marginal: 'marginal read timing', race: 'DI changed with CLK rise', tshsl: 'CS# high too short', tcsp: 'CS# fell with CLK rise', tchd: 'CS# rose with CLK rise', fight: 'bus contention' };
  // (v258-pre3) THE USB KEYBOARD: a key's KeyboardEvent.code -> its HID usage (the keyboard / keypad page; $E0-$E7 the modifiers)
  const UK_CODE = (() => {
    const m = {}; for (let i = 0; i < 26; i++) m['Key' + String.fromCharCode(65 + i)] = 4 + i;
    for (let i = 1; i <= 9; i++) { m['Digit' + i] = 0x1D + i; m['Numpad' + i] = 0x58 + i; } m.Digit0 = 0x27; m.Numpad0 = 0x62;
    for (let i = 1; i <= 12; i++) m['F' + i] = 0x39 + i;
    Object.assign(m, { Enter: 0x28, Escape: 0x29, Backspace: 0x2A, Tab: 0x2B, Space: 0x2C, Minus: 0x2D, Equal: 0x2E, BracketLeft: 0x2F, BracketRight: 0x30, Backslash: 0x31, IntlHash: 0x32,
      Semicolon: 0x33, Quote: 0x34, Backquote: 0x35, Comma: 0x36, Period: 0x37, Slash: 0x38, CapsLock: 0x39, PrintScreen: 0x46, ScrollLock: 0x47, Pause: 0x48, Insert: 0x49, Home: 0x4A,
      PageUp: 0x4B, Delete: 0x4C, End: 0x4D, PageDown: 0x4E, ArrowRight: 0x4F, ArrowLeft: 0x50, ArrowDown: 0x51, ArrowUp: 0x52, NumLock: 0x53, NumpadDivide: 0x54, NumpadMultiply: 0x55,
      NumpadSubtract: 0x56, NumpadAdd: 0x57, NumpadEnter: 0x58, NumpadDecimal: 0x63, IntlBackslash: 0x64, ContextMenu: 0x65,
      ControlLeft: 0xE0, ShiftLeft: 0xE1, AltLeft: 0xE2, MetaLeft: 0xE3, ControlRight: 0xE4, ShiftRight: 0xE5, AltRight: 0xE6, MetaRight: 0xE7 });
    return m;
  })();
  const UK_NAME = (() => { const m = {}; for (const [c, u] of Object.entries(UK_CODE)) m[u] = c.replace(/^Key|^Digit/, '').replace(/^Arrow(.*)$/, '$1 arrow').replace(/^(Control|Shift|Alt|Meta)(Left|Right)$/, '$2 $1').replace(/^Numpad/, 'Keypad '); return m; })();
  function usbkbdHtml(v) {
    if (v.none) return { cap: '<b>No USB keyboard</b> · Choose USB keyboard in Chips…, then Restart.', flow: '<div class="xs-idle">A low-speed USB keyboard on a pair of pins: D- on the even pin (with its 1.5 k pull-up), D+ on the next. A program that runs a USB host on them finds it, sets it up and reads its keys.</div>', rows: [], foot: '' };
    const ms = t => (t / v.freq * 1e3).toFixed(2), lamp = (i, n) => `<span class="sy-chip uk-led${(v.leds >>> i) & 1 ? ' on' : ''}" title="${n} Lock: the host lights it">${n}</span>`;
    const st = !v.plugged ? '<b>unplugged</b>' : v.configured ? `set up · address ${v.address} · ${v.protocol} protocol` : v.address ? `address ${v.address}, not yet configured` : v.resets ? 'reset by the host, no address yet' : 'waiting for a host';
    const mods = []; for (let i = 0; i < 8; i++) if ((v.modifiers >>> i) & 1) mods.push(UK_NAME[0xE0 + i]);
    const held = mods.concat(v.held.map(u => UK_NAME[u] || '$' + u.toString(16).toUpperCase()));
    const cap = `<b>USB keyboard</b> · D- P${v.pins[0]} · D+ P${v.pins[1]} · low speed · ${st}` +
      `<div class="ps-modes">${lamp(0, 'Num')}${lamp(1, 'Caps')}${lamp(2, 'Scroll')} &nbsp; held: ${held.length ? esc(held.join(' + ')) : '<span class="dim">no key</span>'}${v.waiting ? ` &nbsp; <span class="dim">${v.waiting} report${v.waiting > 1 ? 's' : ''} waiting for the host</span>` : ''}<button class="uk-plug" title="${v.plugged ? 'Pull the plug: the host sees the lines fall, and the keyboard forgets its address' : 'Plug it in again'}">${v.plugged ? 'Unplug' : 'Plug in'}</button></div>`;
    const R = v.log.slice().reverse().slice(0, 14);
    let h = '<div class="fq-head">what the host asked (newest first)</div>' + (R.length ? '<table class="ps-tab sy-tab ps-log"><tr><th>at (ms)</th><th>request</th></tr>' + R.map(e => `<tr><td>${ms(e.t)}</td><td>${esc(e.text)}</td></tr>`).join('') + '</table>' : '<div class="xs-idle">Nothing yet: no host has spoken to it.</div>');
    h += '<div class="fq-head">notes</div>' + (v.notes.length ? `<div class="ps-warns">${v.notes.slice(-4).reverse().map(w => `<div><span class="dim">at ${ms(w.t)} ms</span> ${esc(w.text)}</div>`).join('')}</div>` : '<div class="xs-idle">None so far.</div>');
    return { cap, flow: h, rows: [], foot: `Reports sent ${num(v.reports)} · polled ${num(v.polls)} times (${num(v.naks)} with nothing new) · bus resets ${v.resets}.` };
  }
  function flashHtml(v) {
    if (v.none) return { cap: '<b>No flash</b> · Choose Flash in the Virtual P2 bar, then Restart.', flow: '<div class="xs-idle">The P2 Edge\'s W25Q128JV: CS# P61, CLK P60, DI P59 (P2 to flash), DO P58 (flash to P2). Its contents stay from run to run.</div>', rows: [], foot: '' };
    const us = t => (t / v.mhz).toFixed(2), sr = v.sr, bit = (r, i, n) => `<span class="sy-chip${(r >>> i) & 1 ? ' on' : ''}" title="${n}">${n}</span>`;
    const st = v.busy ? `<b>BUSY</b> (${esc(v.busyWhat)}, ${v.busyLeft >= 1 ? v.busyLeft.toFixed(2) + ' s' : (v.busyLeft * 1e3).toFixed(2) + ' ms'} left)` : 'ready';
    const cap = `<b>W25Q128JV</b> · CS# P61 · CLK P60 · DI P59 · DO P58 · ${st}${v.pd ? ' · <b>powered down</b>' : ''} · ${v.ideal ? 'ideal' : 'real'} timing` +
      `<div class="ps-modes">SR1 ${psHex(sr[0], 2)} ${bit(sr[0], 0, 'BUSY')}${bit(sr[0], 1, 'WEL')}${bit(sr[0], 2, 'BP0')}${bit(sr[0], 3, 'BP1')}${bit(sr[0], 4, 'BP2')}${bit(sr[0], 5, 'TB')}${bit(sr[0], 6, 'SEC')}${bit(sr[0], 7, 'SRP')}` +
      ` &nbsp; SR2 ${psHex(sr[1], 2)} ${bit(sr[1], 1, 'QE')}${bit(sr[1], 6, 'CMP')} &nbsp; SR3 ${psHex(sr[2], 2)}</div>`;
    let h = '';
    if (v.burst) h += `<div class="ps-burst">command under way since ${us(v.burst.t0)} us: ${v.burst.cmd >= 0 ? psHex(v.burst.cmd, 2) : 'command'} · ${v.burst.st} · ${v.burst.rises} clocks</div>`;
    // (a run of the same command - BUSY polling - is one row with a count)
    const L = []; for (const e of v.log) { const p = L[L.length - 1]; if (p && p.cmd === e.cmd && p.did === e.did && e.addr < 0 && p.addr < 0) { p.k += e.k || 1; p.t1 = e.t1; } else L.push({ ...e, k: e.k || 1 }); }
    const R = L.reverse().slice(0, 24);
    h += '<div class="fq-head">commands (newest first)</div>' + (R.length ? `<table class="ps-tab sy-tab ps-log"><tr><th>at (us)</th><th>command</th><th>address</th><th>bytes</th><th>CLK MHz</th><th>result</th></tr>` +
      R.map(e => `<tr><td>${us(e.t0)}</td><td>${esc(e.name)} <span class="dim">${e.cmd >= 0 ? psHex(e.cmd, 2) : ''}</span>${e.k > 1 ? ` <b>× ${e.k}</b>` : ''}</td><td>${e.addr >= 0 ? psHex(e.addr, 6) : ''}</td><td>${e.n || ''}</td><td>${e.mhz || ''}</td><td class="dim">${esc(e.did || '')}</td></tr>`).join('') + '</table>' : '<div class="xs-idle">No command yet.</div>');
    const kinds = Object.keys(v.wcount);
    h += '<div class="fq-head">notes</div>' + (kinds.length ? `<div class="ps-notes">${kinds.map(k => `<span class="sy-chip warn">${esc(FL_NOTE[k] || (k.startsWith('mhz') ? 'CLK too fast for a command' : k))} × ${v.wcount[k]}</span>`).join(' ')}</div>` +
      `<div class="ps-warns">${kinds.map(k => v.warns.filter(w => w.kind === k).slice(-1)[0]).filter(Boolean).sort((x, y) => y.t - x.t).map(w => `<div><span class="dim">last at ${us(w.t)} us</span> ${esc(w.text)}</div>`).join('')}</div>` : '<div class="xs-idle">None so far.</div>');
    let m = `<div class="fq-head">memory from ${psHex(v.addr, 6)} · ${v.pages} of 4096 4 KB sectors hold data, the rest are erased ($FF) <button class="fl-erase" title="Erase the whole flash, as a CHIP ERASE would, at once">Erase chip</button><button class="fl-file" data-fl="load" title="Put a file's bytes into the flash from address 0 (a flash image read from a real chip, or one saved here); the rest of the chip is erased">Load image…</button><button class="fl-file" data-fl="save" title="Save the flash's contents to a file, up to the last 4 KB sector that holds data">Save image…</button><button class="fl-file" data-fl="full" title="Save all 16 MB (16,777,216 bytes), erased parts as $FF">Save whole chip…</button></div><table class="sy-mem ps-mem">`;
    for (const r of v.rows) m += `<tr><td class="sy-ma">${psHex(r.a, 6)}</td><td>${r.b.map(x => x.toString(16).toUpperCase().padStart(2, '0')).join(' ')}</td><td class="sy-mt">${r.b.map(x => x >= 32 && x < 127 ? esc(String.fromCharCode(x)) : '·').join('')}</td></tr>`;
    h += m + '</table>';
    const rows = [['part', 'W25Q128JV-IQ', '128 Mbit SPI NOR flash, JEDEC ID EF 40 18, 256-byte pages, 4 KB sectors'], ['wiring', 'P61 / P60 / P59 / P58', 'CS# / CLK / DI / DO; /WP and /HOLD pulled up (single SPI, dual output)'],
      ['timing', v.ideal ? 'ideal' : 'real', v.ideal ? 'DO at the falling edge\'s own clock; program / erase in a few clocks' : 'DO 5 ns after a falling edge (6 max), held 1.5; typical program / erase times']];
    return { cap, flow: h, rows, foot: 'Non-volatile: what a run writes is there for the next. Block protection bits are kept but not enforced. Drag the corner for more rows.' };
  }
  // ── SD card (v153): what is on the card (FAT32 files), its state, the commands, the notes, a sector ──
  const SD_NOTE = { crc: 'CRC wrong', order: 'command out of order', mhz: 'CLK too fast', range: 'past the card\'s end', token: 'write token missing', cs: 'CS high mid-transfer', cmd: 'command not modelled', race: 'DI changed with CLK rise', marginal: 'marginal read timing', fight: 'bus contention', tcsp: 'CS fell with CLK rise', tchd: 'CS rose with CLK rise' };
  const kb = n => n >= 1 << 20 ? (n / (1 << 20)).toFixed(1) + ' MB' : n >= 1024 ? (n / 1024).toFixed(1) + ' KB' : n + ' B';
  function sdHtml(v) {
    const c = v.card || {}, fs = c.fs || {}, gb = (c.sectors || 0) * 512 / 1e9, us = t => (t / (v.mhz || 1)).toFixed(2);
    // (v260-pre6) on its own SD bus the card has the spec's states, and its lines may be a breakout's
    const onSd = /^SD/.test(v.bus || ''), SDST = { idle: 'idle (CMD8, then CMD55 + ACMD41 until ready)', ready: 'ready (CMD2 next)', ident: 'identification (CMD3 next)', stby: 'stand-by (CMD7 selects it)', tran: 'transfer', data: 'sending data', rcv: 'receiving data', prg: 'programming', ina: 'inactive' };
    const stName = onSd ? `<b>${esc(v.bus)}</b> · ${SDST[v.st] || v.st}${v.rca ? ' · address $' + v.rca.toString(16).toUpperCase() : ''}` : v.bus === 'none yet' ? 'no bus yet: CMD0 with CS low for SPI, any command with DAT3 high for its SD bus' : esc({ off: 'not in SPI mode yet (send CMD0)', idle: 'SPI · idle - initializing (CMD55 + ACMD41 until R1 = $00)', ready: 'SPI · ready' }[v.st] || '');
    const sdPins = v.wiring === undefined || v.wiring === 'socket' ? 'CS / DAT3 P60 · CLK P61 · DI / CMD P59 · DO / DAT0 P58' : `breakout: DAT0..3 P${v.wiring}..P${v.wiring + 3} · CMD P${v.wiring + 4} · CLK P${v.wiring + 5}`;
    const cap = (v.off ? '<b>Not fitted</b> · choose SD card in Chips… for the next run; this is the card that will be in the socket' : `<b>32 GB SDHC</b> · ${sdPins} · ${stName}${v.busy ? ' · <b>busy</b>' : ''}${v.hs ? ' · high speed' : ''}${v.crc ? ' · CRC on' : ''} · ${v.ideal ? 'ideal' : 'real'} timing`) +
      `<div class="ps-modes">card: ${esc(c.label || '')} · ${gb.toFixed(2)} GB, ${(c.sectors || 0).toLocaleString()} sectors · ${fs.type ? 'FAT' + fs.type + (fs.label ? ' "' + esc(fs.label) + '"' : '') : fs.none ? 'no FAT file system found' : ''} · ${kb((c.pages || 0) * 4096)} holding data</div>`;
    let h = `<div class="sd-btns"><button data-sd="files" title="Put files on the card (the card is rebuilt as FAT32 with them and what was on it)">Add files…</button><button data-sd="folder" title="Put a folder on the card, with its subfolders">Add folder…</button>` +
      `<button data-sd="image" title="Put a disk image in the socket instead (.img: a whole card, or one FAT volume)">Load image…</button><button data-sd="save" title="The card as an image file, up to its last sector holding data">Save image…</button>` +
      `<button data-sd="format" title="An empty FAT32 card">Format</button></div>`;
    const files = (fs.files || []).filter(f => !f.dir);
    h += `<div class="fq-head">files on the card${fs.files ? ' · ' + files.length : ''}</div>` + (fs.files ? (files.length ? `<table class="ps-tab sy-tab ps-log sd-files"><tr><th>name</th><th>size</th><th></th></tr>` +
      files.slice(0, 200).map(f => `<tr><td>${esc(f.path)}</td><td>${f.size.toLocaleString()}</td><td><a href="#" data-sd="get" data-path="${esc(f.path)}" title="Save this file">save</a> · <a href="#" data-sd="del" data-path="${esc(f.path)}" title="Take it off the card">delete</a></td></tr>`).join('') + '</table>' : '<div class="xs-idle">No files: Add files… or Add folder… puts some on.</div>')
      : `<div class="xs-idle">${fs.error ? 'The file system could not be read: ' + esc(fs.error) : 'No FAT file system on this card (an image of something else, or never formatted).'}</div>`);
    if (!v.off) {
      // (CMD55 + ACMD41 polling as one row with a count)
      const L = []; for (const e of (v.log || [])) { const p = L[L.length - 1], pp = L[L.length - 2];
        if (e.app && p && p.cmd === 55 && !p.app) { p.name = 'CMD55 + ' + e.name; p.r = e.r; p.app2 = true; p.n += e.n; continue; }
        if (p && pp && p.name === pp.name && p.r === pp.r && p.addrless) { pp.k++; L.pop(); }
        L.push({ ...e, k: 1, addrless: ![17, 18, 24, 25].includes(e.cmd) || e.app }); }
      for (let i = L.length - 1; i > 0; i--) if (L[i].name === L[i - 1].name && L[i].r === L[i - 1].r && L[i].addrless) { L[i - 1].k += L[i].k; L.splice(i, 1); }
      const R = L.reverse().slice(0, 24);
      h += '<div class="fq-head">commands (newest first)</div>' + (R.length ? `<table class="ps-tab sy-tab ps-log"><tr><th>at (us)</th><th>command</th><th>argument</th><th>R1</th><th>blocks</th><th>CLK MHz</th></tr>` +
        R.map(e => `<tr><td>${us(e.t0)}</td><td>${esc(e.name)}${e.k > 1 ? ` <b>× ${e.k}</b>` : ''}</td><td>${psHex(e.arg, 8)}</td><td>${e.r < 0 ? (e.r === -2 ? 'none' : e.r === -3 ? 'illegal' : '') : psHex(e.r, e.bus ? 8 : 2)}</td><td>${[17, 18, 24, 25].includes(e.cmd) && !e.app ? e.n : ''}</td><td>${e.mhz || ''}</td></tr>`).join('') + '</table>' : '<div class="xs-idle">No command yet.</div>');
      const kinds = Object.keys(v.wcount || {});
      h += '<div class="fq-head">notes</div>' + (kinds.length ? `<div class="ps-notes">${kinds.map(k => `<span class="sy-chip warn">${esc(SD_NOTE[k] || k)} × ${v.wcount[k]}</span>`).join(' ')}</div>` +
        `<div class="ps-warns">${kinds.map(k => v.warns.filter(w => w.kind === k).slice(-1)[0]).filter(Boolean).sort((x, y) => y.t - x.t).map(w => `<div><span class="dim">last at ${us(w.t)} us</span> ${esc(w.text)}</div>`).join('')}</div>` : '<div class="xs-idle">None so far.</div>');
    }
    let m = `<div class="fq-head">sector ${(v.sector || 0).toLocaleString()} (byte ${psHex((v.sector || 0) * 512, 9)})</div><table class="sy-mem ps-mem">`;
    const d = v.data || [];
    for (let o = 0; o < d.length; o += 16) { const r = d.slice(o, o + 16); m += `<tr><td class="sy-ma">${psHex(o, 3)}</td><td>${r.map(x => x.toString(16).toUpperCase().padStart(2, '0')).join(' ')}</td><td class="sy-mt">${r.map(x => x >= 32 && x < 127 ? esc(String.fromCharCode(x)) : '·').join('')}</td></tr>`; }
    h += m + '</table>';
    return { cap, flow: h, rows: [], foot: 'The card stays in the socket from run to run: what a program writes is there for the next run (Save image… or each file\'s save takes it off). Sector 0 holds the MBR; a built card\'s FAT32 volume starts at sector 8192.' };
  }
  // ── the Pin map (v233): every pin, its level, the cogs whose DIR bit is set on it (in their colours), its smart pin
  // mode (P2), and what looks wrong: two cogs driving one pin (the pin is the OR of their outputs), OUT high with DIR
  // low (nothing comes out; not flagged on a P2 smart pin, whose OUT means something else), a P1 counter or video
  // generator set to drive a pin its cog's DIRA leaves low. The same view comes from the real P1 debugger (pinmapOf) ──
  const SM_SHORT = ['', 'REPO / DAC', 'DAC noise', 'DAC PWM', 'PULSE', 'TRANSITION', 'NCO FREQ', 'NCO DUTY', 'PWM TRI', 'PWM SAW', 'PWM SMPS', 'QUADRATURE',
    'REG UP', 'REG UP/DN', 'COUNT RISES', 'COUNT HIGHS', 'STATE TICKS', 'HIGH TICKS', 'EVENTS TICKS', 'PERIODS TICKS', 'PERIODS HIGHS', 'COUNTER TICKS',
    'COUNTER HIGHS', 'COUNTER PERIODS', 'ADC', 'ADC EXT', 'ADC SCOPE', 'USB PAIR', 'SYNC TX', 'SYNC RX', 'ASYNC TX', 'ASYNC RX'];
  const SM_P = ['', 'P_REPOSITORY / P_DAC_NOISE', 'P_DAC_DITHER_RND', 'P_DAC_DITHER_PWM', 'P_PULSE', 'P_TRANSITION', 'P_NCO_FREQ', 'P_NCO_DUTY', 'P_PWM_TRIANGLE', 'P_PWM_SAWTOOTH', 'P_PWM_SMPS', 'P_QUADRATURE',
    'P_REG_UP', 'P_REG_UP_DOWN', 'P_COUNT_RISES', 'P_COUNT_HIGHS', 'P_STATE_TICKS', 'P_HIGH_TICKS', 'P_EVENTS_TICKS', 'P_PERIODS_TICKS', 'P_PERIODS_HIGHS', 'P_COUNTER_TICKS',
    'P_COUNTER_HIGHS', 'P_COUNTER_PERIODS', 'P_ADC', 'P_ADC_EXT', 'P_ADC_SCOPE', 'P_USB_PAIR', 'P_SYNC_TX', 'P_SYNC_RX', 'P_ASYNC_TX', 'P_ASYNC_RX'];
  const bitOf = (a, p) => a ? (a[p >> 5] >>> (p & 31)) & 1 : 0;
  const cogInk = k => (typeof Spin2Editor !== 'undefined' && Spin2Editor.COG_INK ? Spin2Editor.COG_INK[k & 7] : '#8fc3ff');
  // pins as P0, P4..P7, P16..P23
  const pinList = ps => { const out = []; for (let i = 0; i < ps.length; i++) { let j = i; while (j + 1 < ps.length && ps[j + 1] === ps[j] + 1) j++; out.push(j > i + 1 ? `P${ps[i]}..P${ps[j]}` : j === i + 1 ? `P${ps[i]}, P${ps[j]}` : `P${ps[i]}`); i = j; } return out.join(', '); };
  const whereOf = w => w && w.file ? `${w.file.split(/[\\/]/).pop()}:${w.line}` : '';
  // the pins and the notes, from a view (also the AI's answer: what the window shows, as data)
  function pinmapOf(v) {
    const n = v.n || 32, cogs = (v.cogs || []).filter(c => c.on || c.run || c.unknown), pins = [], notes = [];
    for (let p = 0; p < n; p++) {
      const sm = v.smart ? v.smart[p] | 0 : 0, by = [], wantOut = [], ctrNoDir = [];
      for (const c of cogs) {
        if (c.unknown) continue;
        const d = bitOf(c.dir, p);
        if (d) by.push({ cog: c.id, val: bitOf(c.drv, p), live: !!c.live });
        else {
          if (bitOf(c.out, p) && !sm) wantOut.push(c.id);
          if (bitOf(c.ctr, p)) ctrNoDir.push({ cog: c.id, what: 'counter' });
          if (bitOf(c.vid, p)) ctrNoDir.push({ cog: c.id, what: 'video generator' });
        }
      }
      const pin = { pin: p, level: v.lvl ? bitOf(v.lvl, p) : null, dir: v.dir ? bitOf(v.dir, p) : by.length ? 1 : 0, by, smart: sm, flags: [] };
      if (by.length > 1) { const vals = new Set(by.map(b => b.val)); pin.flags.push({ kind: 'shared', warn: vals.size > 1, text: `${by.length} cogs drive P${p} (${by.map(b => `cog ${b.cog} ${b.val}`).join(', ')}): the pin is the OR of their outputs${vals.size > 1 ? ', so the cog wanting 0 loses' : ''}` }); }
      if (v.real && pin.level === 1 && by.length && !by.some(b => b.val) && !by.some(b => b.live) /* (v234: not of a pin a RUNNING cog drives - its OUTA and the pin are read at different moments, and a pin it toggles gave this note at every other look) */) pin.flags.push({ kind: 'other', warn: false, text: `P${p} is high, though ${by.map(b => 'cog ' + b.cog).join(' and ')} drive${by.length > 1 ? '' : 's'} it 0: a cog not read yet (it is running), or something outside, holds it high` });
      for (const k of wantOut) pin.flags.push({ kind: 'outNoDir', warn: false, text: `cog ${k} has OUT high on P${p} but its DIR bit is low: it drives nothing there` });
      for (const o of ctrNoDir) pin.flags.push({ kind: 'ctrNoDir', warn: true, text: `cog ${o.cog}'s ${o.what} is set to drive P${p}, but cog ${o.cog}'s DIRA bit for it is 0: nothing comes out` });
      for (const f of pin.flags) notes.push({ pin: p, ...f });
      pins.push(pin);
    }
    const legend = cogs.map(c => { const ps = []; if (!c.unknown) for (let p = 0; p < n; p++) if (bitOf(c.dir, p)) ps.push(p); return { cog: c.id, kind: c.unknown ? (c.spin ? 'Spin' : 'PASM') : c.spin ? 'Spin' : 'PASM', unknown: !!c.unknown, live: !!c.live, stale: !!c.stale, where: c.where || null, drives: ps, note: c.note || '' }; });
    return { chip: v.chip, n, pins, notes, cogs: legend, unknown: cogs.filter(c => c.unknown).map(c => c.id) };
  }
  function pinmapHtml(v) {
    const M = pinmapOf(v), n = M.n, p2 = v.chip === 'p2';
    const cell = P => {
      const p = P.pin, sole = P.by.length === 1 ? P.by[0].cog : -1, warn = P.flags.some(f => f.warn), note = P.flags.length && !warn;
      const tip = [`P${p}: ${P.level === null ? 'level unknown' : P.level ? 'high' : 'low'}${P.dir ? '' : ' (no cog drives it: an input)'}`]
        .concat(P.by.map(b => `cog ${b.cog} drives it ${b.val}`), P.smart ? [`smart pin: ${SM_P[P.smart]} (%${P.smart.toString(2).padStart(5, '0')})`] : [], P.flags.map(f => '• ' + f.text)).join('\n');
      return `<div class="pm-pin${P.level ? ' hi' : ''}${P.dir ? ' drv' : ''}${warn ? ' warn' : note ? ' note' : ''}"${sole >= 0 ? ` style="--cog:${cogInk(sole)}"` : ''} data-pin="${p}" title="${esc(tip)}">` +
        `<b>P${p}</b><span class="pm-lv">${P.level === null ? '?' : P.level}</span>` +
        `<span class="pm-cogs">${P.by.map(b => `<i style="--cog:${cogInk(b.cog)}">${b.cog}</i>`).join('')}</span>` +
        (P.smart ? `<span class="pm-sm">${esc(SM_SHORT[P.smart])}</span>` : '') + `</div>`;
    };
    let rows = '';
    for (let r = 0; r < n / 8; r++) rows += `<div class="pm-row"><span class="pm-rl dim">P${r * 8}..${r * 8 + 7}</span>${M.pins.slice(r * 8, r * 8 + 8).map(cell).join('')}</div>`;
    const leg = M.cogs.length ? M.cogs.map(c => `<div class="pm-cog" style="--cog:${cogInk(c.cog)}"><i>${c.cog}</i><span class="pm-ck">${c.kind}</span><span class="pm-cw">${esc(whereOf(c.where) || (c.note || ''))}</span>` +
      `<span class="pm-cd">${c.unknown ? '<span class="dim">running: its DIRA and OUTA can\'t be read until it stops</span>' : (c.drives.length ? 'drives ' + esc(pinList(c.drives)) : '<span class="dim">drives no pin</span>') + (c.stale ? ' <span class="dim" title="It has not passed its watch since: this is what it last showed there">(as last read)</span>' : c.live ? ' <span class="dim" title="Read as it passes its watch: a pin it changes may show a level from another moment">(running)</span>' : '')}</span></div>`).join('') : '<div class="dim">No cog is running.</div>';
    const shown = M.notes.slice(0, 40);
    const notes = M.notes.length ? `<div class="pm-notes">${shown.map(f => `<div class="${f.warn ? 'warn' : 'dim'}">${f.warn ? '⚠ ' : ''}${esc(f.text)}</div>`).join('')}${M.notes.length > shown.length ? `<div class="dim">… and ${M.notes.length - shown.length} more</div>` : ''}</div>` : '';
    const driven = M.pins.filter(P => P.dir).length, warns = M.notes.filter(f => f.warn).length;
    return {
      cap: `${p2 ? 'P2' : v.real ? 'The real P1' : 'P1'} · ${n} pins · ${M.cogs.length} cog${M.cogs.length === 1 ? '' : 's'} running · ${driven} pin${driven === 1 ? '' : 's'} driven${warns ? ` · <span class="warn">${warns} to look at</span>` : ''}`,
      flow: `<div class="pm-map">${rows}<div class="fq-head">cogs</div><div class="pm-legend">${leg}</div>${notes ? '<div class="fq-head">notes</div>' + notes : ''}</div>`,
      rows: [], foot: (v.real ? 'Running cogs are read at their next stop. ' : '') + 'A pin is the OR of the outputs of every cog whose DIR bit is set on it. Hover a pin for who drives it.',
    };
  }
  // (v239-pre24: the Motor window and the LEDs window that were here are the motor and leds add-ons' own windows now)
  const RENDER = { pinmap: pinmapHtml, fifo: fifoHtml, events: eventsHtml, cordic: cordicHtml, hub: hubHtml, exec: execHtml, mem: memHtml, psram: psramHtml, flash: flashHtml, sd: sdHtml, usbkbd: usbkbdHtml, hyper: hyperHtml };
  // (v219) the P1's windows - Counters, Video generator, Hub, Memory (src/p1win.js) - are shown by the same machinery
  if (typeof P1Win !== 'undefined') { Object.assign(KINDS, P1Win.KINDS); Object.assign(RENDER, P1Win.RENDER); }

  // ── the strips (v121): the last `span` clocks, a column a clock, now at the right - p2.sysSpan in the worker ──
  const SPANS = [64, 128, 256, 512, 1024, 2048];
  // CORDIC. Where a command is, k clocks after its hub slot - from the Verilog: cog.sv sysg / cor_start, hub.sv
  // cor_ena, hub_cor.sv's go[53:0] shift register and its stages, hub.sv cor_x_czr[], cog.sv qx_czr. 58 clocks in all
  // (bench79 on silicon).
  const Q_ITER = ['sec00', 'sec01', 'adj02', 'sec02', 'adj03', 'sec03', 'adj04', 'sec04', 'sec04x', 'sec05', 'sec06', 'adj07', 'sec07', 'adj08', 'sec08', 'sec09', 'adj10', 'sec10', 'sec11', 'adj12', 'sec12', 'sec13', 'sec13x', 'adj14', 'sec14', 'sec15', 'adj16', 'sec16', 'sec17', 'sec18', 'adj19', 'sec19', 'adj20', 'sec20', 'sec21', 'adj22', 'sec22', 'adj23', 'sec23', 'adj24', 'sec24', 'adj25', 'sec25', 'sec26', 'sec27', 'sec28', 'sec29', 'adj30', 'sec30', 'sec31'];
  function qStage(k, len) {
    if (len !== 58) return `${k} of ${len} clocks`;
    return k === 0 ? 'taken at the cog\'s hub slot' : k === 1 ? 'on the sys bus to the hub (cor_start: X / Y no longer "there")' : k === 2 ? 'stage 1: magnitude' : k === 3 ? 'stage 2: initial x, y, z'
      : k === 4 ? 'into the iterations' : k <= 54 ? `iteration ${k - 4} of 50 (${Q_ITER[k - 5]}${Q_ITER[k - 5][0] === 'a' ? ', k-factor adjust' : ''})` : k === 55 ? 'shift and round' : k === 56 ? 'the CORDIC\'s output register' : 'the hub\'s result register for this cog';
  }
  const QRH = 9, QPH = 15;       // a command row's height, the result pair's (X over Y)
  // the lanes: every cog that runs or has something in the span; rows: as many as its commands' rows (kept: `keep`)
  function cordicLanes(S, keep) {
    const lanes = []; let y = 4;
    for (const c of S.cogs) {
      if (!c.running && !c.cmds.length && !c.reads.length) continue;
      let rows = 1; for (const e of c.cmds) rows = Math.max(rows, e.row + 1);
      rows = keep[c.id] = Math.max(rows, keep[c.id] || 1);
      const h = rows * QRH + 2 + QPH; lanes.push({ id: c.id, y, h, rows, c }); y += h + 5;
    }
    return { lanes, H: y + 12 };
  }
  function cordicPaint(ctx, S, G) {
    const { X, cw, LX, x1 } = G, qc = f => QC[f] || '#9aa7b8';
    const seg = (a, b, y, h) => { const xa = Math.max(LX, X(a)), xb = Math.min(x1, X(b)); if (xb > xa) ctx.fillRect(xa, y, Math.max(1, xb - xa), h); };
    for (const L of G.lanes) {
      const c = L.c;
      ctx.globalAlpha = 1; ctx.fillStyle = '#9aa3b2'; ctx.textAlign = 'right'; ctx.fillText('cog ' + c.id, LX - 6, L.y + L.rows * QRH / 2 + 3);
      ctx.fillStyle = '#141a24'; ctx.fillRect(LX, L.y, x1 - LX, L.h);
      for (const e of c.cmds) {
        const y = L.y + e.row * QRH; ctx.fillStyle = qc(e.f);
        ctx.globalAlpha = 0.3; seg(e.t0, e.in, y + 1, QRH - 2);                 // waiting for its hub slot
        ctx.globalAlpha = 0.8; seg(e.in, e.out, y, QRH - 1);                    // through the pipeline
        ctx.globalAlpha = 1; ctx.fillStyle = '#ffffff'; seg(e.out, e.out + 1, y, QRH - 1);   // its results are in the cog
      }
      // the result pair, X over Y: whose result it holds, lit while "there" (qx_got / qy_got)
      const py = L.y + L.rows * QRH + 2, hx = Math.floor(QPH / 2), ev = new Set([S.from]);
      for (const e of c.cmds) { ev.add(e.in); ev.add(e.out); } for (const r of c.reads) ev.add(r.at);
      const ts = [...ev].filter(t => t >= S.from && t <= S.to).sort((a, b) => a - b);
      ts.forEach((t, i) => {
        const p = pairAt(S, c, t), end = i + 1 < ts.length ? ts[i + 1] : S.to + 1;
        if (!p || !p.known || p.f < 0) return;
        ctx.fillStyle = qc(p.f);
        ctx.globalAlpha = p.gotX ? 1 : 0.22; seg(t, end, py, hx);
        ctx.globalAlpha = p.gotY ? 1 : 0.22; seg(t, end, py + hx + 1, hx);
      });
      for (const r of c.reads) {
        const y = py + (r.which ? hx + 1 : 0);
        ctx.globalAlpha = 0.45; ctx.fillStyle = '#ffffff'; seg(r.t0, r.at, y + 1, 1);       // a GETQX / GETQY waiting for its result
        ctx.globalAlpha = 1; ctx.fillStyle = '#ffffff';
        const x = X(r.at), w = Math.max(2, cw); if (x < LX || x >= x1) continue;
        // (QMT - nothing was on its way: an open box, not a colour - every colour is a command's)
        if (r.mt) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.strokeRect(Math.round(x) - 1.5, y - 0.5, Math.max(5, Math.round(w) + 3), hx + 1); } else ctx.fillRect(x, y, w, hx);
      }
      ctx.globalAlpha = 1; ctx.fillStyle = '#6b7484'; ctx.font = '8px "Spin2Mono", monospace'; ctx.textAlign = 'right';
      ctx.fillText('X', LX - 4, py + hx - 0.5); ctx.fillText('Y', LX - 4, py + 2 * hx + 0.5); ctx.font = '10px "Spin2Mono", monospace';
    }
  }
  const pairAt = (S, c, t) => {
    if (typeof P2Sim === 'undefined' || !P2Sim.sysAt) return null;
    const a = P2Sim.sysAt({ ...S, cogs: [c] }, t); return a ? a.cogs[0].pair : null;
  };
  function cordicTip(S, t, L) {
    const qn = f => QN[f] || 'a command', c = L && L.c, out = [`clock ${num(t)}${t === S.to ? ' (now)' : ', ' + num(S.to - t) + ' before now'}`];
    if (!c) return out[0];
    const on = c.cmds.filter(e => e.t0 <= t && e.out >= t);
    for (const e of on) out.push(`${qn(e.f)}: ${t < e.in ? `waits for cog ${c.id}'s hub slot (${e.in - t} to go)` : t === e.out ? `results in the cog - X ${hex(e.x)}, Y ${hex(e.y)}` : qStage(t - e.in, S.len) + `, out in ${e.out - t}`}`);
    for (const r of c.reads) if (r.t0 <= t && r.at >= t) out.push(`GETQ${r.which ? 'Y' : 'X'}${t < r.at ? ' waits for a result' : r.mt ? ': nothing on the way - the old value, QMT set' : ' takes ' + (r.which ? 'Y' : 'X')}`);
    const p = pairAt(S, c, t);
    if (p && p.known) out.push(p.f < 0 ? 'no result yet' : `the pair holds ${qn(p.f)}'s: X ${hex(p.x)}${p.gotX ? '' : ' (taken)'}, Y ${hex(p.y)}${p.gotY ? '' : ' (taken)'}`);
    return `cog ${c.id} · ` + out.join(' · ');
  }
  // Hub. From the Verilog: hub_mem.sv's slot rotator (sx: each clock every cog moves on to the next of the 8 RAM
  // slices, the slice = a long's address bits 4:2), hub.sv's sys counter (sys_s: one cog's turn a clock, every 8),
  // and a sys instruction's way: it waits for its cog's turn, is on the bus the clock after, and the hub's registers
  // (cog_e, lock, lock_cog, cfg) and its answer (sys_q) have it the clock after that
  const CC = QC;                  // a colour a cog
  const SYSOP = ['HUBSET', 'COGID', 'COGINIT', 'COGSTOP', 'LOCKNEW', 'LOCKRET', 'LOCKTRY', 'LOCKREL'];
  const HRH = 11;
  const hubAt = (S, t) => typeof P2Sim !== 'undefined' && P2Sim.sysAt ? P2Sim.sysAt(S, t) : null;
  function sysOpWords(o) {
    const n = SYSOP[o.op];
    return o.op === 0 ? `HUBSET ${hex(o.arg)}` : o.op === 1 ? (o.arg < 0 ? `COGID: ${o.res}` : `COGID ${o.arg}: C = ${o.res}`) : o.op === 2 ? (o.res < 0 ? 'COGINIT: no cog free' : `COGINIT starts cog ${o.res}${(o.arg & 0x11) === 0x11 ? ' and ' + (o.res + 1) : ''}`)
      : o.op === 3 ? (o.res < 0 ? 'COGSTOP: no such cog' : `COGSTOP cog ${o.res}`) : o.op === 4 ? (o.res < 0 ? 'LOCKNEW: none free' : `LOCKNEW: lock ${o.res}`) : o.op === 5 ? `LOCKRET ${o.arg}`
      : o.op === 6 ? `LOCKTRY ${o.arg}: ${o.res ? 'got it' : 'not free'}` : `${n} ${o.arg}${o.res ? ': still held' : ''}`;
  }
  function hubLanes(S, keep) {
    const A = hubAt(S, S.from), lanes = []; let y = 4;
    const add = (id, label, h, extra) => { lanes.push({ id, label, y, h, ...extra }); y += h + 3; };
    add('ram', 'long 0', HRH, {}); add('sys', 'sys', HRH, {});
    y += 3;
    // (a cog's lane: it ran in the span, or has a sys instruction in it; kept once shown, so the lanes don't jump)
    const cogs = new Set(); if (A) A.run.forEach((r, i) => { if (r) cogs.add(i); });
    for (const e of S.ev) if (!e.lock) cogs.add(e.i); for (const o of S.ops) cogs.add(o.cog);
    for (let i = 0; i < 8; i++) { if (cogs.has(i)) keep['c' + i] = 1; if (keep['c' + i]) add('c' + i, 'cog ' + i, HRH, { cog: i }); }
    y += 3;
    const locks = new Set(); if (A) A.alloc.forEach((a, i) => { if (a || A.owner[i] >= 0) locks.add(i); });
    for (const e of S.ev) if (e.lock) locks.add(e.i);
    for (let i = 0; i < 16; i++) { if (locks.has(i)) keep['l' + i] = 1; if (keep['l' + i]) add('l' + i, 'lock ' + i, HRH - 3, { lock: i }); }
    return { lanes, H: y + 12 };
  }
  function hubPaint(ctx, S, G) {
    const { X, cw, LX, x1 } = G;
    const seg = (a, b, y, h) => { const xa = Math.max(LX, X(a)), xb = Math.min(x1, X(b)); if (xb > xa) ctx.fillRect(xa, y, Math.max(1, xb - xa), h); };
    // a lane of states: `val(t)` over the span, drawn as runs; the runs' ends are the clocks in `at`
    const runs = (L, at, val, paint) => { const ts = [...new Set([S.from, ...at.filter(t => t > S.from && t <= S.to)])].sort((a, b) => a - b);
      ts.forEach((t, k) => { const v = val(t); if (v !== null && v !== undefined) paint(v, t, k + 1 < ts.length ? ts[k + 1] : S.to + 1, L); }); };
    const evT = S.ev.map(e => e.t);
    for (const L of G.lanes) {
      ctx.globalAlpha = 1; ctx.font = '10px "Spin2Mono", monospace'; ctx.fillStyle = '#9aa3b2'; ctx.textAlign = 'right'; ctx.fillText(L.label, LX - 6, L.y + L.h - 2);
      ctx.fillStyle = '#141a24'; ctx.fillRect(LX, L.y, x1 - LX, L.h);
      if (L.id === 'ram' || L.id === 'sys') {
        // (whose turn each clock: the cog that reaches long 0 - address bits 4:2 = 0 - and the cog the sys counter is at)
        ctx.font = '8px "Spin2Mono", monospace'; ctx.textAlign = 'center';
        for (let t = S.from; t <= S.to; t++) { const c = L.id === 'ram' ? (-(t + 1)) & 7 : (t - S.sysPhase) & 7;
          ctx.globalAlpha = 0.85; ctx.fillStyle = CC[c]; ctx.fillRect(X(t), L.y, Math.max(1, cw - (cw > 3 ? 0.5 : 0)), L.h);
          if (cw >= 7) { ctx.globalAlpha = 1; ctx.fillStyle = '#0b0e12'; ctx.fillText(String(c), X(t) + cw / 2, L.y + L.h - 2.5); } }
      } else if (L.cog !== undefined) {
        runs(L, evT, t => { const a = hubAt(S, t); return a ? a.run[L.cog] : null; }, (v, a, b) => { if (!v) return; ctx.globalAlpha = 0.28; ctx.fillStyle = CC[L.cog]; seg(a, b, L.y + 3, L.h - 6); });
        for (const o of S.ops) if (o.cog === L.cog) {
          ctx.fillStyle = CC[L.cog]; ctx.globalAlpha = 0.45; seg(o.t0, o.slot, L.y + 2, L.h - 4);            // waiting for its turn
          ctx.globalAlpha = 1; seg(o.slot, o.slot + 1, L.y, L.h);                                              // its sys slot
          ctx.fillStyle = '#ffffff'; seg(o.slot + 1, o.slot + 2, L.y, L.h);                                    // on the bus: the hub acts
        }
      } else {
        runs(L, evT, t => { const a = hubAt(S, t); return a ? { o: a.owner[L.lock], al: a.alloc[L.lock] } : null; }, (v, a, b) => {
          if (v.o >= 0) { ctx.globalAlpha = 0.9; ctx.fillStyle = CC[v.o]; seg(a, b, L.y, L.h); } else if (v.al) { ctx.globalAlpha = 1; ctx.fillStyle = '#3a4456'; seg(a, b, L.y + L.h / 2 - 1, 2); } });
      }
      ctx.globalAlpha = 1;
    }
    ctx.font = '10px "Spin2Mono", monospace';
  }
  function hubTip(S, t, L) {
    const a = hubAt(S, t), out = [`clock ${num(t)}${t === S.to ? ' (now)' : ', ' + num(S.to - t) + ' before now'}`];
    if (!a) return out[0];
    if (!L || L.id === 'ram') out.push(`cog ${(-(t + 1)) & 7} reaches the hub longs whose address bits 4:2 are 0` + (L ? ` (cog 0 those with ${a.ram[0]}, cog 1 ${a.ram[1]} ..)` : ''));
    if (!L || L.id === 'sys') out.push(`cog ${a.sys}'s turn on the sys counter`);
    if (L && L.cog !== undefined) {
      out.push(`cog ${L.cog} ${a.run[L.cog] ? 'runs' : 'is stopped'}, reaches the longs with address bits 4:2 = ${a.ram[L.cog]}`);
      for (const o of S.ops) if (o.cog === L.cog && o.t0 <= t && o.slot + 1 >= t) out.push(sysOpWords(o) + (t < o.slot ? ` - waits for its sys slot (${o.slot - t} to go)` : t === o.slot ? ' - its sys slot' : ' - on the sys bus: the hub has it the next clock'));
    }
    if (L && L.lock !== undefined) out.push(`lock ${L.lock}: ${a.owner[L.lock] >= 0 ? 'held by cog ' + a.owner[L.lock] : a.alloc[L.lock] ? 'allocated, free' : 'not allocated'}`);
    return out.join(' · ');
  }
  // Events: the 16 flags, a lane each - set from the clock its event came to the clock an instruction took it
  const ERH = 8;
  // (v124: under them INT1..3, a lane each - orange while pending, green while its routine runs)
  const INT_C = { 2: '#ff9a3c', 3: '#5fe36f' }, INT_W = { 0: 'idle', 2: 'pending', 3: 'in its routine' };
  function eventsLanes(S) { return { lanes: EV.map((n, i) => ({ id: 'e' + i, code: i, label: n, y: 4 + i * ERH, h: ERH - 1 })).concat([1, 2, 3].map(j => ({ id: 'i' + j, int: j, label: 'INT' + j, y: 4 + 16 * ERH + 3 + (j - 1) * ERH, h: ERH - 1 }))), H: 4 + 19 * ERH + 3 + 14 }; }
  function eventsPaint(ctx, S, G) {
    const { X, LX, x1, cw } = G;
    const seg = (a, b, y, h) => { const xa = Math.max(LX, X(a)), xb = Math.min(x1, X(b)); if (xb > xa) ctx.fillRect(xa, y, Math.max(1, xb - xa), h); };
    ctx.font = '8px "Spin2Mono", monospace'; ctx.textAlign = 'right';
    for (const L of G.lanes) {
      const set = L.int ? !!S.ints && (S.ints.base[L.int] > 0 || S.ints.ev.some(e => e.j === L.int && e.s > 0)) : S.iv.some(e => e.code === L.code);
      ctx.globalAlpha = 1; ctx.fillStyle = set ? (L.int ? '#5fe36f' : '#f5d742') : '#6b7484'; ctx.fillText(L.label, LX - 6, L.y + L.h - 0.5);
      ctx.fillStyle = (L.int || L.code) & 1 ? '#141a24' : '#171e2a'; ctx.fillRect(LX, L.y, x1 - LX, L.h);
      if (L.int && S.ints) {                           // (its state from the clock before the span through the changes in it)
        let s = S.ints.base[L.int], a = S.from;
        const put = b => { if (INT_C[s] && b > a) { ctx.fillStyle = INT_C[s]; seg(a, b, L.y, L.h); } };
        for (const e of S.ints.ev) if (e.j === L.int) { put(e.t); s = e.s; a = Math.max(S.from, e.t); }
        put(S.to + 1);
      }
      if (S.since > S.from) { ctx.fillStyle = '#0f1217'; ctx.globalAlpha = 0.7; seg(S.from, S.since, L.y, L.h); ctx.globalAlpha = 1; }   // (before the window watched: not known)
    }
    for (const e of S.iv) { const L = G.lanes[e.code];
      ctx.globalAlpha = 1; ctx.fillStyle = '#f5d742'; seg(Math.max(e.a, S.from), Math.min(e.b, S.to + 1), L.y, L.h);
      if (e.b <= S.to) { ctx.fillStyle = '#ffffff'; const x = X(e.b); if (x >= LX && x < x1) ctx.fillRect(x, L.y, Math.max(2, cw), L.h); } }   // (taken)
    ctx.font = '10px "Spin2Mono", monospace';
  }
  function eventsTip(S, t, L) {
    const a = typeof P2Sim !== 'undefined' && P2Sim.sysAt ? P2Sim.sysAt(S, t) : null, out = [`cog ${S.cog} · clock ${num(t)}${t === S.to ? ' (now)' : ', ' + num(S.to - t) + ' before now'}`];
    if (!a) return out[0];
    if (!a.known) return out[0] + ' · before this window watched the cog: not known';
    const set = EV.filter((n, i) => a.flags[i]);
    out.push(set.length ? 'set: ' + set.join(', ') : 'no flag set');
    if (a.taken.length) out.push('taken here: ' + a.taken.map(i => EV[i]).join(', '));
    if (a.ints && (a.ints[1] || a.ints[2] || a.ints[3])) out.push([1, 2, 3].filter(j => a.ints[j]).map(j => `INT${j} ${INT_W[a.ints[j]]}`).join(', '));
    if (L && L.int) { const ev = S.ints ? S.ints.ev.filter(e => e.j === L.int && e.t <= t) : [], e = ev[ev.length - 1];
      out.push(`INT${L.int}: ${INT_W[a.ints ? a.ints[L.int] : 0]}` + (e ? ` since clock ${num(e.t)}` : '')); }
    if (L && L.code !== undefined) { const e = S.iv.find(e => e.code === L.code && e.a <= t && t <= e.b);
      out.push(`${EV[L.code]}: ${EV_WHAT[L.code]}` + (e ? ` - set ${e.a === -Infinity ? 'by the boot ROM' : 'at clock ' + num(e.a)}${e.b === Infinity ? ', not taken yet' : ', taken at ' + num(e.b)}` : '')); }
    return out.join(' · ');
  }
  // FIFO (cog_mem_fifo.sv: 19 longs deep, "full" - no more hub reads - at 14, because reads are still on their way):
  // its level clock by clock, its own hub reads, the longs the program takes, the RFxxxx / WFxxxx / streamer uses
  const FLH = 30, FTH = 8;
  const FK = ['RDFAST', 'WRFAST', 'the FIFO reads a long from the hub', 'a long is taken out', 'use', 'FBLOCK', '', 'the FIFO starts afresh'];
  function fifoLanes() { let y = 4; const add = (id, label, h) => { const l = { id, label, y, h }; y += h + 3; return l; };
    return { lanes: [add('level', 'level', FLH), add('rd', 'hub rd', FTH), add('pop', 'taken', FTH), add('use', 'use', FTH)], H: y + 12 }; }
  function fifoPaint(ctx, S, G) {
    const { X, LX, x1, cw } = G, [LV, RD, POP, USE] = G.lanes, w = Math.max(1, cw);
    ctx.font = '9px "Spin2Mono", monospace'; ctx.textAlign = 'right';
    for (const L of G.lanes) { ctx.globalAlpha = 1; ctx.fillStyle = '#9aa3b2'; ctx.fillText(L.label, LX - 6, L.y + Math.min(L.h, 10) - 1); ctx.fillStyle = '#141a24'; ctx.fillRect(LX, L.y, x1 - LX, L.h); }
    // the level: a column a clock, 0 .. the FIFO's depth; the line: "full" (the hub reads stop there)
    let lvl = S.base, k = 0;
    for (let t = S.from; t <= S.to; t++) {
      for (; k < S.ev.length && S.ev[k].t <= t; k++) { const e = S.ev[k]; lvl = e.k === 0 || e.k === 7 ? 0 : e.k === 1 ? null : e.k === 6 ? (e.a < 0 ? null : e.a) : lvl === null ? null : e.k === 2 ? lvl + 1 : e.k === 3 ? lvl - 1 : lvl;
        if (e.t !== t) continue; const x = X(t);
        if (e.k === 2) { ctx.fillStyle = '#5ee0e6'; ctx.fillRect(x, RD.y, w, RD.h); }
        else if (e.k === 3) { ctx.fillStyle = '#ff9a3c'; ctx.fillRect(x, POP.y, w, POP.h); }
        else if (e.k === 4) { ctx.fillStyle = '#5fe36f'; ctx.fillRect(x, USE.y, Math.max(2, w), USE.h); }
        else if (e.k !== 6) { ctx.fillStyle = '#ffffff'; ctx.fillRect(x, LV.y, Math.max(2, w), USE.y + USE.h - LV.y); } }
      if (t < S.since || lvl === null) continue;
      const h = Math.max(1, Math.min(FLH, lvl / S.depth * FLH)); ctx.fillStyle = lvl >= S.full ? '#f5d742' : '#4d8dff'; ctx.fillRect(X(t), LV.y + FLH - h, w, h);
    }
    ctx.fillStyle = '#ffffff40'; ctx.fillRect(LX, LV.y + FLH - S.full / S.depth * FLH, x1 - LX, 1);
    if (S.since > S.from) { ctx.fillStyle = '#0f1217'; ctx.globalAlpha = 0.7; ctx.fillRect(LX, LV.y, Math.min(x1, X(S.since)) - LX, USE.y + USE.h - LV.y); ctx.globalAlpha = 1; }
    ctx.font = '10px "Spin2Mono", monospace';
  }
  function fifoTip(S, t) {
    const a = typeof P2Sim !== 'undefined' && P2Sim.sysAt ? P2Sim.sysAt(S, t) : null, out = [`cog ${S.cog} · clock ${num(t)}${t === S.to ? ' (now)' : ', ' + num(S.to - t) + ' before now'}`];
    if (!a) return out[0];
    if (!a.known) return out[0] + ' · before this window watched the cog: not known';
    out.push(a.level === null ? 'level not known (no RDFAST since the window opened, or a WRFAST: its hub writes are not followed)' : `${a.level} long${a.level === 1 ? '' : 's'} in the FIFO or on their way${a.level >= S.full ? ' - full: no new hub read is begun' : ''}`);
    for (const e of a.here) if (e.k !== 6) out.push(e.k === 4 ? `${e.n} byte${e.n > 1 ? 's' : ''} used at ${hex(e.a, 5)}` : e.k <= 1 || e.k === 5 ? `${FK[e.k]} ${hex(e.a, 5)}${e.n ? ', ' + e.n + ' block' + (e.n > 1 ? 's' : '') : ''}` : FK[e.k]);
    return out.join(' · ');
  }
  // Executor: every instruction a block as long as its clocks - 2 for most; the clocks past 2 (a hub slot's wait, a
  // WAITxxx, a branch's refill) in a second colour - and the PC under it
  const XH = 14, XPH = 26;
  const xDis = e => { try { if (typeof P2Disasm !== 'undefined') { const d = P2Disasm.disasm(e.w, { pc: e.pc }); if (d && d.text) return d.text; } } catch {} return hex(e.w); };
  const X_KIND = [null, 'NOT RUN: its condition was false', 'CANCELLED by the skip pattern (SKIP / SKIPF / EXECF / XBYTE), 2 clocks', null, 'not run: an interrupt\'s entry (a CALLD to its routine) took its place', 'not run: the debug interrupt\'s entry took its place'];
  function execLanes() { return { lanes: [{ id: 'ins', label: 'instr', y: 7, h: XH }, { id: 'pc', label: 'PC', y: 7 + XH + 4, h: XPH }], H: 7 + XH + 4 + XPH + 14 }; }
  function execPaint(ctx, S, G) {
    const { X, LX, x1, cw } = G, [IN, PC] = G.lanes;
    const seg = (a, b, y, h, gap) => { const xa = Math.max(LX, X(a)), xb = Math.min(x1, X(b)); if (xb > xa) ctx.fillRect(xa, y, Math.max(1, xb - xa - (gap && cw >= 2 ? 1 : 0)), h); };
    ctx.font = '9px "Spin2Mono", monospace'; ctx.textAlign = 'right';
    for (const L of G.lanes) { ctx.fillStyle = '#9aa3b2'; ctx.fillText(L.label, LX - 6, L.y + 10); ctx.fillStyle = '#141a24'; ctx.fillRect(LX, L.y, x1 - LX, L.h); }
    let lo = Infinity, hi = -Infinity; for (const e of S.ins) { lo = Math.min(lo, e.pc); hi = Math.max(hi, e.pc); }
    const yp = pc => PC.y + PC.h - 2 - (hi > lo ? (pc - lo) / (hi - lo) : 0.5) * (PC.h - 4);
    S.ins.forEach((e, i) => {
      const end = e.n < 0 ? S.to + 1 : e.t0 + e.n, body = Math.min(end, e.t0 + 2);
      // (v124, e.k: 1 cancelled by its condition, 2 by a skip pattern - grey, hollow / filled; 3 stepped over by SKIPF
      // for nothing - a grey tick above the block that follows; 4 / 5 an interrupt's / the debugger's entry - pink)
      if (e.k === 3) { ctx.fillStyle = '#9aa7b8'; const x = X(e.t0); if (x >= LX && x < x1) ctx.fillRect(x, IN.y - 3, Math.max(1, Math.min(cw, 3)), 3); return; }
      if (e.k === 1) { ctx.fillStyle = '#6b7484'; seg(e.t0, body, IN.y, IN.h, true); ctx.fillStyle = '#141a24'; if (cw >= 2) seg(e.t0 + 0.25, body - 0.25, IN.y + 2, IN.h - 4, true); }
      else { ctx.fillStyle = e.k === 2 ? '#6b7484' : e.k >= 4 ? '#ff5fa2' : i & 1 ? '#4d8dff' : '#35d6e8'; seg(e.t0, body, IN.y, IN.h, end === body); }
      if (end > body) { ctx.fillStyle = '#ff9a3c'; ctx.globalAlpha = 0.75; seg(body, end, IN.y + 3, IN.h - 6, true); ctx.globalAlpha = 1; }
      ctx.fillStyle = e.pc >= 0x400 ? '#a66bff' : e.pc >= 0x200 ? '#5fe36f' : '#ffe14d'; seg(e.t0, end, yp(e.pc) - 1, 2, false);
    });
    if (S.since > S.from) { ctx.fillStyle = '#0f1217'; ctx.globalAlpha = 0.7; ctx.fillRect(LX, IN.y, Math.min(x1, X(S.since)) - LX, PC.y + PC.h - IN.y); ctx.globalAlpha = 1; }
    ctx.font = '10px "Spin2Mono", monospace';
  }
  function execTip(S, t) {
    const a = typeof P2Sim !== 'undefined' && P2Sim.sysAt ? P2Sim.sysAt(S, t) : null, out = [`cog ${S.cog} · clock ${num(t)}${t === S.to ? ' (now)' : ', ' + num(S.to - t) + ' before now'}`];
    if (!a) return out[0];
    if (!a.known) return out[0] + ' · before this window watched the cog: not known';
    const e = a.ins; if (!e) { out.push('no instruction'); return out.join(' · '); }
    out.push(`${hex(e.pc, e.pc >= 0x400 ? 5 : 3)}  ${xDis(e)}` + (X_KIND[e.k] ? ' - ' + X_KIND[e.k] : ''));
    if (a.free && a.free.length) out.push(`SKIPF stepped over ${a.free.length} before it for nothing: ${a.free.map(f => hex(f.pc, 3)).join(', ')}`);
    out.push(e.n < 0 ? `began at clock ${num(e.t0)}, the cog is still in it` : `clock ${a.clock + 1} of ${e.n}` + (e.n > 2 ? (a.clock >= 2 ? ' - past its 2: waiting (a hub slot, a WAITxxx, a result) or refilling after a branch' : '') : ''));
    if (e.to !== ((e.pc >= 0x400 ? e.pc + 4 : e.pc + 1) & 0xFFFFF) && e.n >= 0) out.push(`then to ${hex(e.to, e.to >= 0x400 ? 5 : 3)}`);
    return out.join(' · ');
  }
  const STRIP = { exec: { lanes: execLanes, paint: execPaint, tip: execTip,
    hint: 'A column a clock, now at the right. "instr": every instruction a block as long as its clocks, alternately light and dark blue; the clocks past its first 2 in orange - a wait for a hub slot or an event, a branch refilling the pipeline. "PC": where it ran, low addresses at the bottom - yellow cog RAM, green LUT, violet hub. Grey: an instruction that did not run - hollow when its condition was false, filled when a skip pattern cancelled it; a grey tick above a block: one SKIPF stepped over for nothing. Pink: an interrupt\'s entry in an instruction\'s place. The debugger\'s ROM shows as blocks too. Kept from the clock this window began to watch the cog. Point at a clock for the instruction.' },
    fifo: { lanes: fifoLanes, paint: fifoPaint, tip: fifoTip,
    hint: 'A column a clock, now at the right. "level": the longs in the FIFO or on their way to it - blue, yellow from 14 on, where it is "full" and begins no new read (the line); the reads already on their way take it to 19, all it holds. "hub rd": a clock the FIFO reads a long from hub RAM, in the cog\'s slot for that long. "taken": the program takes a long out (hub code\'s fetch, an RFxxxx crossing into a new long). "use": an RFxxxx / WFxxxx or a streamer take. A white line: RDFAST / WRFAST / FBLOCK, or a branch in hub code. Kept from the clock this window began to watch the cog.' },
    events: { lanes: eventsLanes, paint: eventsPaint, tip: eventsTip,
    hint: 'A column a clock, now at the right; a lane a flag. Yellow: the flag is set - from the clock its event came until a POLLxxx / WAITxxx / Jxxx took it (the white tick). Under them INT1, INT2, INT3: orange while the interrupt is pending - found when the cog next looks, shown from its signal\'s clock - and green while its routine runs. Kept from the clock this window began to watch the cog (darker before that). Point at a clock for which flags were set and what took them.' },
    hub: { lanes: hubLanes, paint: hubPaint, tip: hubTip,
    hint: 'A column a clock, now at the right. "long 0": the cog that reaches the hub longs with address bits 4:2 = 0 that clock - every cog moves on one slice a clock, round in 8. "sys": the cog whose turn it is for a sys instruction. A cog\'s lane: a band while it runs; a sys instruction (COGINIT, COGSTOP, COGID, LOCKxxx, HUBSET) is faint while it waits for its turn, solid at its sys slot, white the clock after, on the bus. A lock\'s lane: the colour of the cog that holds it, a thin line while allocated and free. Point at a clock for the details.' },
    cordic: { lanes: cordicLanes, paint: cordicPaint, tip: cordicTip,
    hint: 'A column a clock, now at the right. A bar is a command: faint while it waits for its cog\'s hub slot, solid through the 58-clock pipeline, white where its results reach the cog. Under the bars the cog\'s result pair, X over Y: lit while there, dim once read or once a new command starts; a white tick is a GETQX / GETQY, an open box one that found nothing on its way and set QMT. Point at a clock for what is in which stage.' } };

  if (typeof P1Win !== 'undefined' && P1Win.STRIP) Object.assign(STRIP, P1Win.STRIP);      // (v219: the P1's Counters, Video generator and Hub)

  function create({ send }) {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('spin2.syswin') || '{}') || {}; } catch {}
    const wins = {};
    // (v269-pre2, found by memrows-checks) WHAT IS KEPT FOR A WINDOW THAT HAS NOT BEEN OPENED IN THIS PAGE STAYS KEPT: save() wrote only the windows made
    // since the page was loaded, so opening the Hub window first - or any save before the Memory window was opened - threw away the Memory window's
    // cog, space, address (and now its rows) for the next time. The kept state of the others is carried over.
    const save = () => { try { const o = {}; for (const k in saved) if (saved[k] && typeof saved[k] === 'object') o[k] = saved[k]; for (const k in wins) o[k] = saved[k] = { cog: wins[k].cog(), span: wins[k].span(), mem: wins[k].mem() }; localStorage.setItem('spin2.syswin', JSON.stringify(o)); } catch {} };
    const shown = () => Object.values(wins).filter(w => w.isOpen());
    const watching = () => [...shown().map(w => ({ kind: w.kind, cog: w.cog(), span: w.span(), mem: w.mem() })),
      ...(window.spin2addons && window.spin2addons.watching() ? [{ kind: 'addons', cog: 0, span: 256, mem: null }] : [])];      // (v239-pre5: the add-ons' windows are fed the same way - src/addonwin.js)
    const watch = () => send({ type: 'sysState', watch: watching() });
    // (mem: the Memory window's space and address; open('mem', cog, { space, addr }) goes there)
    function open(kind, cog, mem) {
      if (!KINDS[kind]) return;
      { const e = document.getElementById('sy-' + kind); if (e) delete e.dataset.side; }   // (v239-pre2) whoever opens it for the REAL side marks it after (src/p1debug-ui.js, src/board-ai.js)
      const s = saved[kind] || {};
      const w = wins[kind] || (wins[kind] = makeWin(kind, { save, watch, send }, s.cog >= 0 && s.cog <= 7 ? s.cog : 0, SPANS.includes(s.span) ? s.span : 256, s.mem));
      w.open(cog, mem);
    }
    const take = m => { const w = m && m.view && wins[m.kind]; if (w) w.take(m); };
    const afterLoad = () => { for (const w of Object.values(wins)) w.afterLoad(); };
    // (strip(k): the strip as drawn - its span data and where its columns and lanes are, for the tests)
    return { open, take, afterLoad, watching, rewatch: watch, redraw: k => { const w = wins[k]; if (w && w.isOpen() && w.redraw) w.redraw(); }, isOpen: k => !!wins[k] && wins[k].isOpen(), view: k => wins[k] ? wins[k].view() : null, strip: k => wins[k] ? wins[k].strip() : null, rows: (k, n) => wins[k] ? wins[k].rows(n) : null, kinds: Object.keys(KINDS) };      // (v269-pre2: rows(kind[, n]) - a memory window's rows, read or set as a drag sets them)
  }
  // (v261-pre1; Chip, 24 Dec 2026, of the real P1's Memory window: "This window constantly flickers as it redraws.") A window that is read again and again was
  // written anew each time - the caption, the whole table, the rows, the foot, the state - though nothing in it had changed: twice a second on a real P1.
  // Now a part is written only when what it says has changed, and a memory table is MENDED IN PLACE: only the cells whose text or mark changed are touched,
  // so the rest of the table is the same elements as before - nothing blinks, the pointer's hover and a selection stay where they were.
  const mend = (a, b) => {
    if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) return false;
    if (a.nodeType === 3) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return true; }
    if (a.nodeType !== 1) return false;
    for (const at of [...a.attributes]) if (!b.hasAttribute(at.name)) a.removeAttribute(at.name);
    for (const at of b.attributes) if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
    kids(a, b); return true; };
  // (lane 4, G) A PART THAT HAS ONE THING MORE OR LESS IS STILL MENDED: what it has in common with the new reading, from its start, is mended, and only the
  // things past that are put in or taken out. A different count made the whole part new - the Virtual P1's Executor, whose call stack is a chip deeper or
  // shallower from one report to the next, had its whole body made anew 37 times in ten seconds of a run: a hover's hint over it never came up.
  const kids = (a, b) => { const n = Math.min(a.childNodes.length, b.childNodes.length);
    for (let i = 0; i < n; i++) if (!mend(a.childNodes[i], b.childNodes[i])) a.replaceChild(b.childNodes[i].cloneNode(true), a.childNodes[i]);
    while (a.childNodes.length > b.childNodes.length) a.removeChild(a.lastChild);
    for (let i = a.childNodes.length; i < b.childNodes.length; i++) a.appendChild(b.childNodes[i].cloneNode(true)); };
  // (what a part says is remembered on it; anything else that changes the part - an edit box laid in a cell and taken out again - makes it forget, so the next
  // reading writes it whole)
  // (lane 4) fix: { key, apply(root) } - a last touch on what was made from the html before it is compared with what is shown (a value flipped to decimal by
  // a click, VALUES below); its key is part of "the same as last time"
  const put = (node, html, inPlace, fix) => { if (!node) return; const fk = fix ? fix.key : '';
    if (!node._obs) { try { node._obs = new MutationObserver(() => { node._html = undefined; }); node._obs.observe(node, { childList: true, subtree: true, characterData: true, attributes: true }); } catch {} }
    if (node._obs && node._obs.takeRecords().length) node._html = undefined;      // (changed by other code in this same task, its notice not yet given: a press's handler that draws at once)
    if (node._html === html && node._fk === fk) return; const first = node._html === undefined; node._html = html; node._fk = fk;
    const mine = () => { if (node._obs) node._obs.takeRecords(); };      // (our own writing is not "anything else")
    if (inPlace && !first && node.firstChild && !node.querySelector('input, canvas')) { const t = node.cloneNode(false); t.innerHTML = html; if (fix) fix.apply(t);      // (lane 4: an element of the part's own kind - a table's rows read into a div are not rows, the parser drops them)
      kids(node, t); mine(); return; }
    node.innerHTML = html; if (fix) fix.apply(node); mine(); };
  // (lane 4, the flicker sweep) THE SAME FOR EVERY WINDOW THAT IS DRAWN AGAIN AND AGAIN - the Scope, the Smart pin, the Streamer, the Colorspace converter, the
  // P1's windows: window.spin2still. put(node, html, inPlace) as above; text / cls / attr / hide write a part only when it would say something else.
  // A window's draw() may be called as often as it likes: what the observer of STYLE-GUIDE 4 counts is what CHANGED.
  const STILL = { put, mend,
    text: (n, t) => { if (n && n.textContent !== t) n.textContent = t; },
    cls: (n, c) => { if (n && n.className !== c) n.className = c; },
    tog: (n, c, on) => { if (n && n.classList.contains(c) !== !!on) n.classList.toggle(c, !!on); },
    attr: (n, k, v) => { if (!n) return; if (v === null || v === undefined || v === false) { if (n.hasAttribute(k)) n.removeAttribute(k); } else if (n.getAttribute(k) !== String(v)) n.setAttribute(k, String(v)); },
    hide: (n, on) => { if (n && n.hidden !== !!on) n.hidden = !!on; },
    css: (n, k, v) => { if (n && n.style[k] !== v) n.style[k] = v; } };
  // (lane 4, STYLE-GUIDE 11 K and 8) IT FORGIVES WHAT IS TYPED. THE ONE READER OF A TYPED NUMBER IS window.spin2values.numIn (src/values.js; lane 2, stage 1):
  // $FF, 0xFF, 255, %1111_1111, 0b1111_1111, spaces, underscores, 80,000, "A". This is that reader for a window's field - null where it says NaN - with the one
  // thing a field of ADDRESSES adds: `bare` 16, a number with no mark is hex there (its hover says "in hex"), 1F0 as $1F0. No second reader is written here.
  STILL.num = (s, bare = 10) => { const N = window.spin2values && window.spin2values.numIn, n = N ? N(s, { bareHex: bare === 16 }) : NaN; return Number.isNaN(n) ? null : n; };      // (stage 3, from lane 2: numIn reads a bare hex itself now - nothing of a reader is left here)
  STILL.NOTNUM = 'Not a number: decimal (-5), hex ($1F or 0x1F) or binary (%1010).';      // (the app's one sentence for it, as values.js says it)
  // what cannot be read is not thrown away: the field's edge turns red (class bad) and its hover says why, until it is typed in again or left
  STILL.bad = (inp, why) => { if (!inp) return;
    if (why) { if (inp.dataset.hint === undefined) inp.dataset.hint = inp.title; if (inp.title !== why) inp.title = why; inp.classList.add('bad'); }
    else if (inp.classList.contains('bad')) { inp.classList.remove('bad'); inp.title = inp.dataset.hint || ''; delete inp.dataset.hint; } };
  // A SMALL NUMBER'S FIELD THAT ACTS AS IT IS TYPED - a window's cog (0 to 7), the Smart pin's pin (0 to 63): every form of the number is read; one out of
  // range or unreadable marks the field and says why; Esc puts back the one that was shown when the field was entered; left, the field says what is shown.
  // set(n, true): the field is being typed in - it is not written over under the hand ("%1" would become "1" before "%111" was done).
  // (lane 4; his word of 24 Dec 22:30: a right click in a box that is typed into gives THE APP'S OWN menu - Cut, Copy, Paste, Select all: lane 6 builds it,
  // in the shape of .bench-menu, in the field's own document) A FIELD DOES NOT FIGHT ITS MENU. A press on the menu's entry takes the keyboard from the field
  // for a moment: that is no leaving - what was typed stays for the entry to work on - and Esc while the menu is up is the menu's. If the menu goes and the
  // keyboard has not come back to the field, the field is left then.   byMenu(inp, e, leave) -> true: held, leave() will be called later if it is due
  STILL.menuUp = inp => { const d = (inp && inp.ownerDocument) || document; return d.querySelector('.bench-menu'); };
  STILL.byMenu = (inp, e, leave) => { const m = STILL.menuUp(inp); if (!m || (e && e.relatedTarget && !m.contains(e.relatedTarget))) return false;
    const d = inp.ownerDocument || document; try { const mo = new MutationObserver(() => { if (m.isConnected) return; mo.disconnect(); setTimeout(() => { if (d.activeElement !== inp) leave(); }, 0); }); mo.observe(m.parentNode || d.body, { childList: true }); } catch { return false; }
    return true; };
  // (lane 4, K; the robot's keys survey on v261-pre4: "zz was thrown away without a word: the box reads 3 again") WHAT CANNOT BE READ IS NOT THROWN AWAY AT
  // ENTER: the box keeps it, its edge red and its hover saying why, until it is mended, or left (Esc, a press elsewhere: the value shown again, nothing
  // written). read: the reader (the app's one for whole numbers; STILL.real for a figure with a fraction - volts, divisions); step: what an arrow key adds.
  STILL.real = s => { const t = String(s).trim(); if (t !== '' && /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return +t; return STILL.num(t); };      // (1.65, -3.3, .5, 1e-3 - or $10, 0x10, %101)
  STILL.numField = (inp, { lo, hi, what, set, cur, read = STILL.num, step = () => 1 }) => { let v0 = cur();
    const part = t => /^[-+]?(\$|0[xb]|%{1,2}|\.|\d+\.|\d*\.?\d+e[-+]?)?$/i.test(t);      // (nothing yet, or only the beginning of a form: -, $, 0x, %, 1., 1e-)
    const why = n => n === null ? `${STILL.NOTNUM} ${what}: ${lo} to ${hi}.` : `${what}: ${lo} to ${hi}`, good = n => n !== null && n >= lo && n <= hi;
    inp.addEventListener('focus', () => { v0 = cur(); });
    inp.oninput = () => { const t = inp.value.trim(), n = read(t);
      if (good(n)) { STILL.bad(inp, ''); set(n, true); }
      else STILL.bad(inp, part(t) ? '' : why(n)); };
    const back = () => { STILL.bad(inp, ''); if (inp.value !== String(cur())) inp.value = cur(); };
    inp.onchange = () => { if (!inp.classList.contains('bad') && (inp.ownerDocument || document).activeElement !== inp) back(); };
    inp.addEventListener('blur', e => { if (!STILL.byMenu(inp, e, back)) back(); });
    inp.addEventListener('keydown', e => { if (e.key === 'Escape' && STILL.menuUp(inp)) return; if (e.key === 'Escape') { e.preventDefault(); if (cur() !== v0) set(v0); back(); inp.blur(); }
      else if (e.key === 'Enter') { e.preventDefault(); const t = inp.value.trim(), n = read(t); if (t !== '' && !good(n)) { STILL.bad(inp, why(n)); return; } back(); inp.blur(); }
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const n = +(cur() + (e.key === 'ArrowUp' ? 1 : -1) * step() / (e.shiftKey && step() !== 1 ? 10 : 1)).toFixed(9); if (n >= lo && n <= hi) { STILL.bad(inp, ''); set(n); } } }); };      // (the arrows step it, as they did when the field was the browser's number box - which could not take a $)
  // (lane 4; HIS WORD OF 24 Dec 20:58 on the gestures, STYLE-GUIDE 11 C) A VALUE SHOWN FOR READING IN A CHIP WINDOW'S ROW - td.ps-v, in every window that has
  // rows - answers as a value's box over the code does:
  //   A CLICK FLIPS IT hex / decimal where it is a number ($0000C350 <-> 50000): it stays flipped while the window lives, through every redraw (the fix of
  //   put() above writes it so; nothing else in the row moves);
  //   A RIGHT CLICK GIVES THE VALUE'S MENU, the app's one (window.spin2values.menu) - not the browser's: the name, the value, and what can be done with it.
  // STILL.values(el, { cog, what(cell) }) wires a window; it returns the fix to hand to put() for each part that holds rows. what(cell) may give the menu more
  // than the row says: { addr, size, write, why }.
  STILL.values = (el, opt = {}) => { const dec = new Set(); let ver = 0;
    const HEX = /^\$([0-9A-F]{1,8})$/i, DEC = /^-?\d{1,3}(?:,\d{3})+$|^-?\d+$/;
    const keyOf = td => { const tr = td.closest('tr'), tb = td.closest('table'); if (!tr) return null; const n = tr.querySelector('td.ps-n, td:first-child'); return (tb && tb.className.split(' ')[0] || '') + '|' + (n ? n.textContent.trim() : tr.rowIndex) + '|' + td.cellIndex; };
    // the one text of a cell that is a number: the cell's own, or its first span's (the CORDIC's results)
    const numNode = td => { for (const n of td.childNodes) { if (n.nodeType === 3 && n.nodeValue.trim()) return HEX.test(n.nodeValue.trim()) || DEC.test(n.nodeValue.trim()) ? n : null; if (n.nodeType === 1) { const t = n.firstChild; return n.childNodes.length === 1 && t && t.nodeType === 3 && (HEX.test(t.nodeValue.trim()) || DEC.test(t.nodeValue.trim())) ? t : null; } } return null; };
    const other = t => { const x = t.trim(), m = HEX.exec(x); return m ? String(parseInt(m[1], 16)) : '$' + (Number(x.replace(/,/g, '')) >>> 0).toString(16).toUpperCase(); };
    // (td.ps-v.nv is a number that is NO value of a row: a listing's address and its word, a frame's index. It keeps the look and does not flip - the target
    // survey found them marked: 18 rows of the P1 Executor's listing, 18 px high, and two indexes 12 px wide)
    // (the mark of a value that flips - class vnum: the hand, src/style.css - and its hover are written HERE, into what put() compares, not onto the shown cell
    // as the pointer comes: put() would take that for another's writing and make the whole part anew at every report, under the pointer)
    const TIP = 'Click: hex / decimal \u00b7 right click: menu', TIPSET = 'Click: hex / decimal \u00b7 double click or Enter: change it \u00b7 right click: menu';      // (as a value's box over the code says it)
    const can = td => { const m = opt.what ? opt.what(td) : null; return m && typeof m.write === 'function' ? m : null; };
    const fix = { get key() { return 'v' + ver; }, apply: root => { for (const td of root.querySelectorAll('td.ps-v:not(.nv)')) { const n = numNode(td); if (!n) continue; td.classList.add('vnum'); const set = can(td); if (!td.title) td.title = set ? TIPSET : TIP; if (set) td.setAttribute('tabindex', '0'); if (dec.has(keyOf(td))) n.nodeValue = other(n.nodeValue); } } };
    const nameOf = td => { const tr = td.closest('tr'), n = tr && tr.querySelector('td.ps-n'), ths = td.closest('table') ? [...td.closest('table').querySelectorAll('tr:first-child th')] : [], h = ths[td.cellIndex]; return (n ? n.textContent.trim() : 'value') + (h && td.cellIndex > 1 && h.textContent.trim() ? ' ' + h.textContent.trim() : ''); };
    let down = null;
    el.addEventListener('mousedown', e => { down = e.button === 0 ? [e.clientX, e.clientY] : null; });
    el.addEventListener('click', e => { const td = e.target.closest && e.target.closest('td.ps-v:not(.nv)'); if (!td || !el.contains(td) || e.target.closest('button, a, input, select, .sy-ptr-go')) return;
      if (!down || Math.abs(e.clientX - down[0]) > 3 || Math.abs(e.clientY - down[1]) > 3) return;      // (a drag over it selects its text: no flip)
      const k = keyOf(td); if (!k || !numNode(td)) return; if (dec.has(k)) dec.delete(k); else dec.add(k); ver++; if (opt.redraw) opt.redraw(); });
    // (his word of 24 Dec 21:55: "yes") A DOUBLE CLICK OPENS A VALUE THAT CAN BE SET - a row that is a cog's register with an address of its own (what(td) gives
    // its write). The field is the app's one: the value's menu's "Change its value...", opened at the value ($FF, 0xFF, 255, %1111_1111; Enter writes, Esc or a
    // press elsewhere leaves). The two clicks before it flipped the value and flipped it back.
    const openField = td => { const M = window.spin2values && window.spin2values.menu, more = M && can(td); if (!more) return false; const r = td.getBoundingClientRect(), cog = opt.cog ? opt.cog() : null;
      M(Object.assign({ name: nameOf(td), text: td.textContent.trim().slice(0, 40), cog: Number.isInteger(cog) ? cog : undefined, over: td }, more), Math.round(r.left + 6), Math.round(r.top + r.height / 2));
      const b = document.querySelector('.name-menu button[data-k="set"]'); if (b) b.click(); return true; };
    el.addEventListener('dblclick', e => { const td = e.target.closest && e.target.closest('td.ps-v'); if (!td || !el.contains(td) || !can(td)) return;
      e.preventDefault(); try { getSelection().removeAllRanges(); } catch {} openField(td); });
    // (lane 4, J: "every field is reached by Tab") ... AND WITH THE KEYBOARD: a value that can be set is a stop of Tab (tabindex, written with the mark above),
    // and Enter or F2 on it opens the same field - as on a value of the debugger's panel (src/debugview.js). A value that only flips is no field and no stop.
    el.addEventListener('keydown', e => { if ((e.key !== 'Enter' && e.key !== 'F2') || e.ctrlKey || e.altKey || e.metaKey) return; const td = e.target; if (!td.matches || !td.matches('td.ps-v.vnum[tabindex]') || !el.contains(td)) return;
      if (openField(td)) e.preventDefault(); });
    el.addEventListener('contextmenu', e => { const td = e.target.closest && e.target.closest('td.ps-v'); if (!td || !el.contains(td) || !window.spin2values || !window.spin2values.menu) return; e.preventDefault();
      const more = opt.what ? opt.what(td) || {} : {}, cog = opt.cog ? opt.cog() : null;
      window.spin2values.menu(Object.assign({ name: nameOf(td), text: td.textContent.trim().slice(0, 40), cog: Number.isInteger(cog) ? cog : undefined, over: td, why: 'A register is shown here for reading: it is written in the Memory window, or by the program' }, more), e.clientX, e.clientY); });
    return fix; };
  // (lane 4, the words) AFTER STOP NO WINDOW SAYS "live". The chip windows keep the run's last moment, which is right - but their state word stayed as the
  // last report had left it: 15 of the Virtual P2's windows and 6 of the P1's said "live" (green) under a stopped chip, others "paused" or "exact".
  // The word is "stopped" now, in the "no run" look; the next run's first report writes its own word again. (Called by src/vp2.js stop().)
  STILL.stopped = () => { for (const b of document.querySelectorAll('.sc-state.ps-state')) { const t = b.textContent; if (t === 'no run' || t === 'error' || t === 'n/a' || t === 'reading') continue; STILL.text(b, 'stopped'); STILL.cls(b, 'sc-state ps-state'); } };
  window.spin2still = STILL;
  // (lane 4, STYLE-GUIDE 11 A: "a press anywhere else leaves an edit box") A PRESS ON A WINDOW'S TITLE BAR begins a drag, and so keeps the browser from moving
  // the focus: a field that was being typed in - an address, a cog - stayed open with what was typed, through the drag and after. Now it is left, as by a
  // press anywhere else (every window with the app's title bar; a detached window's own page is given the same by its document's listener, below).
  const leaveField = e => { const d = e.target && e.target.ownerDocument, a = d && d.activeElement; if (!a || a === e.target || !/^(INPUT|TEXTAREA)$/.test(a.tagName)) return;
    if (e.target.closest && e.target.closest('.vp2-analog-head') && !e.target.closest('input, select, textarea, label, button')) a.blur(); };
  document.addEventListener('mousedown', leaveField, true);
  STILL.leaveField = leaveField;
  function makeWin(kind, { save, watch, send }, cog0, span0, mem0) {
    const K = KINDS[kind], ST = STRIP[kind] || null;
    const p1m = kind === 'p1mem', memQ = kind === 'mem' || p1m, SPACES = p1m ? ['cog', 'hub'] : ['cog', 'lut', 'hub'];      // (memQ - v261-pre1: the Memory windows have the title bar's "?")      // (the P1 has no LUT; its hub memory is 64 KB)
    const mem = kind === 'mem' || p1m ? { space: mem0 && SPACES.includes(mem0.space) ? mem0.space : 'cog', addr: mem0 && mem0.addr >= 0 ? mem0.addr | 0 : 0 }
      : kind === 'psram' || kind === 'flash' || kind === 'sd' || kind === 'eeprom' ? { space: kind === 'sd' ? 'sd' : 'ps', addr: mem0 && mem0.addr >= 0 ? mem0.addr & (kind === 'eeprom' ? 0x7FF0 : 0xFFFFF0) : 0 }      // (v269-pre3: the P1 board's EEPROM, a window as the flash's)
      : kind === 'hyper' ? { space: mem0 && ['0', '1', 'ram', 'flash'].includes(String(mem0.space)) ? String(mem0.space) : '0', addr: mem0 && mem0.addr >= 0 ? mem0.addr & 0x1FFFFF0 : 0 }      // (v258-pre5: which chip's memory, and where)
      : null;
    // (v269-pre2; the interface audit's 13: "Only Scope, the Monitor screens, Knowledge Base and Getting Started can be resized. A Memory window always
    // shows 16 rows, however big the screen. Let the windows that are rows of memory be dragged taller for more rows.") A WINDOW THAT IS ROWS OF MEMORY
    // HAS AS MANY ROWS AS IT IS DRAGGED TO: mem.rows, 4 to 64 (ROWS0 as it opens the first time: sixteen, a memory chip's eight), kept with the window's
    // other state. A page - the wheel, the arrows, the keys - is what the window shows. The SD card's window is a whole sector, always: it has no rows.
    const ROWS0 = kind === 'mem' || p1m ? 16 : 8, rowsQ = !!mem && kind !== 'sd', ROWS_MIN = 4, ROWS_MAX = 64;
    if (rowsQ) { mem.rows = mem0 && mem0.rows >= ROWS_MIN && mem0.rows <= ROWS_MAX ? mem0.rows | 0 : ROWS0; if (mem0 && mem0.want >= ROWS_MIN && mem0.want <= ROWS_MAX) mem.want = mem0.want | 0; }
    const pageOf = sp => rowsQ ? mem.rows * (sp === 'hub' || sp === 'ps' || kind === 'hyper' ? 16 : 8) : sp === 'hub' ? 256 : 128;      // (bytes of the hub or a memory chip, longs of a cog's registers or its LUT)
    let el = null, cog = cog0, view = null, msg = null, detail = false, span = span0, strip = null, geom = null, hov = null;
    const keep = {};
    const isOpen = () => !!el && !el.hidden;
    const front = () => { window.spin2front(el); };
    function open(c, m) {
      // (v268-pre8; Chip, 31 Dec 2026: "It would be better if the memory pane would always keeps its top address at $xxx0, and then locate 'result' at the
      // 8th line, unless the line is within +/- 4 of the current 8th line, in which case it will keep the current top address. If the needed line is
      // somewhere above the 4th line, it will set the top address so that it will locate the variable on the 4th line. If the needed line is somewhere
      // below the 12th line, ... on the 12th line. This will keep the display from reorienting and jumping all around when I successively click on
      // adjacent variables. It will also let me see if the variable is above or below the previous memory range shown.") A LINK'S JUMP (m.seek: a
      // variable's name, a pointer, a value's "Memory" entry) KEEPS THE VIEW WHERE IT CAN: with the window already on this cog's hub, the wanted line
      // stays where it is if it is one of lines 4 to 12; above them the view moves just far enough to have it on line 4, below them on line 12. A window
      // that was shut, or on another cog or space, has nothing to keep: line 8. Memory's two ends stop the view. The value is then marked (spin2memGo).
      let kept = false;      // (v268-pre9: the window is already on this cog's hub - its bytes stand while it moves, see the end of this function)
      // (v268-pre11; Chip: "Could you make it just shimmer the register") THE SAME RULE IN A COG'S REGISTERS (and the P2's LUT): a register's name in the
      // panel jumps there - a line is eight longs, the top a multiple of 8, the space's ends $000 and $1FF.
      if (mem && m && m.seek && (kind === 'mem' || kind === 'p1mem') && m.addr >= 0 && (m.space === 'hub' || m.space === 'cog' || (m.space === 'lut' && kind === 'mem'))) {
        const sp = m.space, per = sp === 'hub' ? 16 : 8, want = c >= 0 && c <= 7 ? c : cog, row = (m.addr | 0) - (m.addr | 0) % per, same = isOpen() && mem.space === sp && cog === want, T = mem.addr - mem.addr % per, line = (row - T) / per;
        // (v269-pre2) with R rows: lines 4 to R - 4 keep the view (of sixteen: 4 to 12), a new view has the line in the middle
        const R = mem.rows, lo = Math.min(3, (R - 1) >> 1), hi = Math.max(lo, R - 5), mid = (R - 1) >> 1;
        const top = !same ? row - mid * per : line < lo ? row - lo * per : line > hi ? row - hi * per : T, end = sp === 'hub' ? (kind === 'p1mem' ? 0x10000 : 0x80000) - R * 16 : 0x200 - R * 8;
        window.spin2memGo = { kind, cog: want, space: sp, addr: m.addr | 0, n: m.n > 0 ? m.n | 0 : 0, ink: typeof m.ink === 'string' ? m.ink : '', sub: sp !== 'hub' && m.sub && m.sub.nb > 0 ? { b0: m.sub.b0 & 3, nb: m.sub.nb | 0 } : null };      // (v268-pre13: ink - the symbol's colour in the code; the marked value is written in it)
        m = { space: sp, addr: Math.max(0, Math.min(end, top)) }; kept = same;
      }
      if (rowsQ && mem.want >= ROWS_MIN && mem.want <= ROWS_MAX && !isOpen()) mem.rows = mem.want | 0;      // (v269-pre2: a shut window opens with the rows it was dragged to)
      if (c >= 0 && c <= 7) cog = c;
      if (mem && m) { if (kind === 'hyper') { if (['0', '1', 'ram', 'flash'].includes(String(m.space))) mem.space = String(m.space); } else if (mem.space !== 'ps' && mem.space !== 'sd' && SPACES.includes(m.space)) mem.space = m.space; if (m.addr >= 0) mem.addr = m.addr | 0; if (mem.space === 'hub' && (kind === 'mem' || kind === 'p1mem')) mem.addr &= ~15; }      // (v268-pre8: the hub's top line is always $xxx0 - an address given from outside too, as go() has had it)
      if (kind === 'sd' && window.spin2sd) window.spin2sd.refresh(mem ? mem.addr : 0);
      if (kind === 'eeprom' && window.spin2eeprom) window.spin2eeprom.refresh({ addr: mem.addr, rows: mem.rows });
      if (!el) build();
      if (mem) memCtl();
      el.hidden = false; front(); save();
      if (K.cog) el.querySelector('.xs-cog').value = cog;
      // (v268-pre9; Chip, 31 Dec 2026: "The whole memory display flickers when I select a different variable.") A JUMP INSIDE THE SAME COG'S HUB DOES NOT
      // THROW THE VIEW AWAY: open() drew the window with no view - the caption alone, no table - until the next reading came, at every click on a
      // variable. Now the bytes that are shown stand (hold(), as a move by the wheel or the bar has had it since v265-pre4), are drawn again at once with
      // the new mark, and the real P1 is read at once.
      if (kept && view && !view.error && el._hold) { draw(); el._hold(); if (el._bar) el._bar(); watch(); try { if (window.spin2p1dbg && window.spin2p1dbg.memNow) window.spin2p1dbg.memNow(); } catch {} }
      else { view = null; draw(); watch(); }
    }
    const howOn = k => { try { return (JSON.parse(localStorage.getItem('spin2.winhow') || '{}') || {})[k] !== 0; } catch (e) { return true; } };
    const howSet = (k, on) => { try { const o = JSON.parse(localStorage.getItem('spin2.winhow') || '{}') || {}; if (on) delete o[k]; else o[k] = 0; localStorage.setItem('spin2.winhow', JSON.stringify(o)); } catch (e) {} };
    function build() {
      el = document.createElement('div'); el.className = 'sc-win ps-win xs-win xs-look sy-win sy-' + kind; el.id = 'sy-' + kind;
      el.innerHTML = `<div class="vp2-analog-head"><span class="mon-title">${esc(K.title)}</span>` +
        (K.cog ? `<span class="ps-pick">cog <input class="xs-cog" type="text" inputmode="numeric" spellcheck="false" autocomplete="off" value="${cog}" title="Cog 0..7 (the mouse wheel and the up / down keys step it)"><button class="xs-prev" title="Previous cog">◀</button><button class="xs-next" title="Next cog">▶</button></span>` : '') +
        (kind === 'mem' || p1m ? `<span class="sy-mpick"><select class="sy-mspace" title="${p1m ? 'Which memory: the cog\'s registers or hub RAM' : 'Which memory: the cog\'s registers ($000..$1FF), its LUT RAM ($200..$3FF) or hub RAM'}"><option value="cog">registers</option>${p1m ? '' : '<option value="lut">LUT</option>'}<option value="hub">hub</option></select> at <input class="sy-maddr" spellcheck="false" title="${p1m ? 'The first address, in hex (Enter)' : 'The first address, in hex (Enter). With registers or LUT chosen, $200..$3FF is the LUT'}"><button class="sy-mprev" title="The page before${p1m ? '' : ' (from the LUT\'s start: back into the registers)'}">◀</button><button class="sy-mnext" title="The next page${p1m ? '' : ' (from the registers\' end: on into the LUT)'}">▶</button></span>` : '') +
        (kind === 'sd' ? `<span class="sy-mpick">sector <input class="sy-maddr" spellcheck="false" title="The sector (block) shown at the bottom: decimal, or $hex (Enter)"><button class="sy-mprev" title="The sector before">◀</button><button class="sy-mnext" title="The next sector">▶</button></span>` : '') +
        (kind === 'hyper' ? `<span class="sy-mpick"><select class="sy-mspace" title="Whose memory is shown: chip 1's or chip 2's (as in Chips…, HyperRAM)"><option value="0">chip 1</option><option value="1">chip 2</option></select> at <input class="sy-maddr" spellcheck="false" title="The first address (of bytes), in hex (Enter)"><button class="sy-mprev" title="The page before">◀</button><button class="sy-mnext" title="The next page">▶</button></span>` : '') +
        (kind === 'psram' || kind === 'flash' || kind === 'eeprom' ? `<span class="sy-mpick">at <input class="sy-maddr" spellcheck="false" title="The first address, in hex (Enter)"><button class="sy-mprev" title="The page before">◀</button><button class="sy-mnext" title="The next page">▶</button></span>` : '') +
        (ST ? `<span class="sy-spanpick">the last <select class="sy-span" title="How many clocks the strip shows">${SPANS.map(n => `<option value="${n}">${n.toLocaleString()}</option>`).join('')}</select> clocks</span>` : '') +
        `<span class="sc-state ps-state"></span>${ST || memQ ? '<button class="sy-q" type="button" aria-pressed="true"></button>' : ''}<button class="x" title="Close">✕</button></div>` +
        (kind === 'usbkbd' ? `<div class="uk-type" tabindex="0" title="Click here, then type: every key you press and let go is pressed and let go on the USB keyboard - letters, Shift, Ctrl, the arrows, the function keys. Click anywhere else to stop."><span class="uk-off">Click here, then type: your keys go to the USB keyboard</span><span class="uk-on">Typing on the USB keyboard · click elsewhere to stop</span></div>` : '') +
        `<div class="xs-scene"><div class="xs-cap"></div><div class="sy-body"></div></div>` +
        (ST ? `<div class="sy-strip"><canvas class="ps-cv sy-cv" height="10"></canvas><div class="sy-hint dim"></div></div>` : '') +
        `<div class="sy-more"><table class="ps-tab sy-tab sy-rows"></table></div><div class="ps-foot dim"></div>`;
      const n = Object.keys(KINDS).indexOf(kind);
      // (v260-pre38, the audit's 32) THE "?" OF A WINDOW WITH A STRIP: the paragraph on how to read the drawing, and the footnote's sentence, are shown the first
      // time and folded away by the "?" in the title bar - kept, window by window. They were a quarter to a third of the window's height.
      // (v261-pre1) the memory windows have the "?" too: their paragraph on how to read and change the bytes is five lines, and is the same every time
      if (ST || memQ) { const qb = el.querySelector('.sy-q'), look = () => { const on = howOn(kind); el.classList.toggle('nohow', !on); qb.setAttribute('aria-pressed', on ? 'true' : 'false'); qb.textContent = '?'; qb.title = !ST ? (on ? 'How to read and change this memory is shown under the table. Click: fold it away' : 'Show how to read and change this memory, under the table') : on ? 'How to read this window is shown under the drawing. Click: fold it away (what you point at in the drawing is still told)' : 'Show how to read this window, under the drawing'; };
        qb.addEventListener('mousedown', e => e.stopPropagation()); qb.addEventListener('click', () => { howSet(kind, !howOn(kind)); look(); }); look(); }
      el.style.top = (130 + 34 * n) + 'px'; el.style.right = (120 + 34 * n) + 'px';
      document.body.append(el);
        // (lane 4; his word of 24 Dec 20:58, Q1 and Q3) a row's value flips hex / decimal on a click; a right click on a value, a memory cell, an address or a
        // Pin map's pin gives the value's menu (window.spin2values.menu), not the browser's
        // A ROW THAT IS A COG'S REGISTER can be set: its name is its address in the cog (the name / value / what table's value column only). The write is the
        // Memory window's own (memPoke, the cog's space), so it is one way on the Virtual chips and the real P1; what the chip does not let be written says why.
        const REGS = K.p1 || kind === 'p1mem' ? { PAR: 'PAR is read-only', CNT: 'CNT is read-only', INA: 'INA is read-only', OUTA: 0x1F4, DIRA: 0x1F6, CTRA: 'CTRA is set by the program: not from here', CTRB: 'CTRB is set by the program: not from here', FRQA: 0x1FA, FRQB: 0x1FB, PHSA: 0x1FC, PHSB: 0x1FD, VCFG: 'VCFG is set by the program: not from here', VSCL: 'VSCL is set by the program: not from here' }
          : { IJMP3: 0x1F0, IRET3: 0x1F1, IJMP2: 0x1F2, IRET2: 0x1F3, IJMP1: 0x1F4, IRET1: 0x1F5, PA: 0x1F6, PB: 0x1F7, PTRA: 0x1F8, PTRB: 0x1F9, DIRA: 0x1FA, DIRB: 0x1FB, OUTA: 0x1FC, OUTB: 0x1FD, INA: 'INA is read-only', INB: 'INB is read-only' };
        const regOf = td => { if (!K.cog || td.cellIndex !== 1) return null; const tr = td.closest('tr'), n = tr && tr.querySelector('td.ps-n'), r = n ? REGS[n.textContent.trim()] : undefined; if (r === undefined) return null;
          return typeof r === 'string' ? { why: r } : { why: undefined, write: v => { send({ type: 'memPoke', space: 'cog', cog: cog, addr: r, value: v >>> 0, size: 4 }); watch(); return Promise.resolve(true); } }; };
        vfix = STILL.values(el, { cog: () => (K.cog ? cog : null), redraw: () => draw(), what: regOf });
        el.addEventListener('contextmenu', e => { const M = window.spin2values && window.spin2values.menu; if (!M || !view || view.error) return;
          const td = e.target.closest('.sy-mem td[data-i], .sy-mem td.sy-ma'), pin = e.target.closest('.pm-pin[data-pin]');
          if (pin && el.contains(pin)) { e.preventDefault(); const lv = pin.classList.contains('hi');
            M({ name: 'P' + pin.dataset.pin, text: lv ? 'high' : 'low', why: 'A pin is driven by the program, or from outside by a press on it in the Pins strip' }, e.clientX, e.clientY); return; }
          if (!td || !el.contains(td)) return; e.preventDefault();
          const sp = view.space || (mem && mem.space) || kind, hub = sp === 'hub', cell = td.dataset.i !== undefined, first = cell ? td : td.closest('tr').querySelector('td[data-i]'); if (!first) return;
          const a = (view.addr || 0) + (+first.dataset.i), at$ = '$' + a.toString(16).toUpperCase().padStart(hub ? 5 : 3, '0'), where = hub && mem ? (cell ? 'byte' : 'address') : (sp === 'cog' || sp === 'lut' ? (cell ? (sp === 'lut' ? 'LUT ' : 'register ') : sp + ' address ') : sp + ' ') + at$, w = cell && memMenu ? memMenu(sp, a) : null;      // (a hub address is said by the menu itself)
          // (v263) a cell is a place a write can be watched at (src/writes.js): a hub byte, a cog's register, a LUT long
          const ww = !cell ? undefined : hub && mem ? { space: 'hub', addr: a, unit: 1, len: 1, name: '' } : (sp === 'cog' || sp === 'lut') && Number.isInteger(cog) ? { space: sp === 'lut' ? 'lut' : 'reg', addr: a & 0x1FF, unit: 4, len: 1, cog, name: '' } : undefined;
          M({ name: where, text: cell ? '$' + td.textContent.trim() : undefined, addr: hub && mem ? a : null, size: 0, cog: hub || !K.cog ? undefined : cog, write: w && w.write, watch: ww, over: cell ? td : undefined,
            why: cell ? (w && w.why) || 'It is shown here for reading: the program writes it' : 'An address: the cells beside it hold the values' }, e.clientX, e.clientY); });
      const q = s => el.querySelector(s);
      q('.x').onclick = () => { el.hidden = true; watch(); };
      if (kind === 'usbkbd') {
        // (the keys held are let go when the box loses the keyboard: no key stays down on a chip nobody is typing to)
        const box = q('.uk-type'), held = new Set(), kb = () => window.spin2usbkbd;
        box.addEventListener('keydown', e => { const u = UK_CODE[e.code]; if (u === undefined || !kb()) return; e.preventDefault(); e.stopPropagation(); if (e.repeat || held.has(u)) return; held.add(u); kb().key(u, true); });
        box.addEventListener('keyup', e => { const u = UK_CODE[e.code]; if (u === undefined || !kb()) return; e.preventDefault(); e.stopPropagation(); if (held.delete(u)) kb().key(u, false); });
        box.addEventListener('blur', () => { for (const u of held) kb() && kb().key(u, false); held.clear(); });
        el.addEventListener('mousedown', e => { if (e.target.closest && e.target.closest('.uk-plug') && kb()) { e.preventDefault(); kb().plug(!(view && view.plugged)); } });
      }
      // (v265-pre4 / pre5) WHAT IS SHOWN STANDS UNTIL WHAT WAS ASKED FOR IS HERE - a move in a Memory window, another cog in any window. The view used to be
      // thrown away and the window drawn with none (its head alone) until the answer came: the whole window was drawn twice, at two sizes. If no answer comes
      // in 0.7 s - there is no run to give one - the window says so, as it did at once before.
      let holdT = 0; const hold = el._hold = () => { clearTimeout(holdT); if (!view || view.error) { view = null; draw(); } else { const v0 = view; holdT = setTimeout(() => { if (view === v0) { view = null; draw(); } }, 700); } };
      // (v233-pre10: on the press, not the click - Chip: "they seldom respond to clicks". A live window draws its body
      // anew several times a second, and a click is only a click when the press and the release land on the same
      // element: the button under the press had been drawn over by the release)
      if (K.cog) {
        const setCog = (v, typing) => { if (!(v >= 0 && v <= 7)) return; cog = v | 0; if (!typing) q('.xs-cog').value = cog; save(); hold(); watch(); try { if (window.spin2p1dbg && window.spin2p1dbg.memNow) window.spin2p1dbg.memNow(); } catch {} };      // (v265-pre5; Chip: "when cog is changed, the whole window redraws, like it was before you just fixed it. Changing cog should just change the interior without any flicker." - hold(), as a move does)
        // (v260-pre33: left with a number that took no effect - an 8, nothing - the field says again which cog the window shows; lane 4, K: $7, 0x7 and %111 are read too)
        STILL.numField(q('.xs-cog'), { lo: 0, hi: 7, what: 'A cog', set: setCog, cur: () => cog });
        q('.xs-prev').onclick = () => setCog((cog + 7) % 8);
        q('.xs-next').onclick = () => setCog((cog + 1) % 8);
        q('.xs-cog').addEventListener('wheel', e => { e.preventDefault(); if (e.deltaY) setCog((cog + (e.deltaY < 0 ? 1 : 7)) % 8); }, { passive: false });
      }
      if (ST) {
        const sel = q('.sy-span'), cv = q('.sy-cv');
        sel.value = span;
        sel.onchange = e => { span = +e.target.value; save(); watch(); };
        const wheel = e => { if (!e.deltaY) return; e.preventDefault(); const i = Math.max(0, Math.min(SPANS.length - 1, SPANS.indexOf(span) + (e.deltaY < 0 ? -1 : 1))); if (SPANS[i] !== span) { sel.value = SPANS[i]; sel.dispatchEvent(new Event('change')); } };
        sel.addEventListener('wheel', wheel, { passive: false }); cv.addEventListener('wheel', wheel, { passive: false });
        cv.addEventListener('mousemove', e => { const r = cv.getBoundingClientRect(); hov = { x: e.clientX - r.left, y: e.clientY - r.top }; drawStrip(); });
        cv.addEventListener('mouseleave', () => { hov = null; drawStrip(); });
      }
      if (mem) {
        const hy = kind === 'hyper', ps = mem.space === 'ps' || hy, sdk = mem.space === 'sd', stp = () => sdk ? 1 : pageOf(ps ? 'ps' : mem.space);      // (v242-pre6: the hub is 256 bytes a page)
        // (v228-pre3) A P2 COG'S REGISTERS AND ITS LUT ARE ONE RUN OF ADDRESSES HERE, $000..$3FF (Kaio, 30 Nov 2026: "In the memory view
        // one can not show the LUT area, it shows only the registers of a cog" - it was under the list that reads "registers",
        // and the address box and the arrows stopped at $1FF): an address of $200 or more typed in is the LUT's, ▶ at the
        // registers' end goes on into the LUT and ◀ at the LUT's start goes back. how: 'typed' | 'step' | undefined (as given)
        const cogRun = () => kind === 'mem' && !p1m && (mem.space === 'cog' || mem.space === 'lut');
        let barSync = null, barBusy = false, goT = 0; el._bar = () => { if (barSync && !barBusy) barSync(); };
        const topOf = () => sdk ? 62333951 : hy ? (mem.space === 'flash' ? 0x2000000 : 0x1000000) - stp() : ps ? (kind === 'eeprom' ? 0x8000 : 0x1000000) - stp() : mem.space === 'hub' ? (p1m ? 0x10000 : 0x80000) - stp() : 0x200 - stp();
        const go = (a, how) => {
          if (how && cogRun()) {
            if (how === 'step' && mem.space === 'lut' && a < 0 && mem.addr > 0) a = 0;
            let abs = how === 'typed' ? (a >= 0x200 ? a : mem.space === 'lut' ? 0x200 + a : a) : (mem.space === 'lut' ? 0x200 : 0) + a;
            abs = Math.max(0, Math.min(0x3FF, abs));
            if (how === 'step' && mem.space === 'cog' && abs > 0x200 - stp() && abs < 0x200 && mem.addr < 0x200 - stp()) abs = 0x200 - stp();      // (the registers' last page before the LUT)
            mem.space = abs >= 0x200 ? 'lut' : 'cog'; a = abs & 0x1FF;
          }
          const top = topOf(); mem.addr = Math.max(0, Math.min(top, a)); if (mem.space === 'hub') mem.addr &= ~15; if (ps) mem.addr &= ~15; memCtl(); save(); if (!barBusy && barSync) barSync();
          // (v265-pre4; Chip, 29 Dec 2026, of the real P1's Memory window: "Whenever it redraws, it seems to redraw the entire window, frame included. This window
          // needs to be very stable and only the interior contents should be changing. It needs to be much more responsive to the scroll wheel than it is.")
          // A move THREW THE VIEW AWAY and drew the window with none - the caption's "Reading ... from the real P1", no table, no foot: the window shrank to its
          // head - until the next reading came, and on a real P1 that was the half-second turn of its reader. Now the bytes that are shown STAND until the new
          // ones are here (if none come in 0.7 s - no run to answer - the window says so as before), and the real P1 is read AT ONCE (memNow), not at its turn.
          if (sdk && window.spin2sd) window.spin2sd.refresh(mem.addr);
          else hold();
          if (kind === 'eeprom' && window.spin2eeprom) window.spin2eeprom.refresh({ addr: mem.addr, rows: mem.rows });      // (with no run the page asks for it: the EEPROM is there before a Boot)
          watch(); try { if (window.spin2p1dbg && window.spin2p1dbg.memNow) window.spin2p1dbg.memNow(); } catch {} };
        // THE SCROLL BAR at the table's right ("... and then a scroll bar"): its length is the whole space - the hub's 64 KB (512 KB on the P2), a cog's
        // registers (and the LUT after them on the P2) - and its thumb is where the window is. Dragged, the window goes there; the wheel, the arrows and a typed
        // address move the thumb. A scroller of the app's own slim kind with a tall empty inside, read and set by its scrollTop.
        // (v267-pre3) the memory chips' windows have the same bar - flash, PSRAM, HyperRAM / HyperFlash and the SD card (there its length is the card's sectors)
        { const bar = document.createElement('div'); bar.className = 'sy-vbar'; bar.innerHTML = '<div></div>'; bar.title = 'Where this page is in the whole space - drag to move through it'; q('.xs-scene').appendChild(bar); el.classList.add(memQ ? 'has-vbar' : 'has-vbar-in'); let mute = 0;      // (mute: what the bar says for a moment after IT was set is its own doing - a shorter inside moves its thumb by itself - and no drag)
          const range = () => cogRun() ? 0x400 - stp() : topOf(), pos = () => cogRun() ? (mem.space === 'lut' ? 0x200 : 0) + mem.addr : mem.addr;
          // (a memory chip's window has more than its bytes - commands, notes, buttons: there the bar stands beside the BYTES ALONE, placed at every drawing)
          const barPlace = () => { if (memQ) return; const t = q('.sy-body > table.sy-mem'), sc = q('.xs-scene'); if (!t || !t.offsetHeight) { bar.style.display = 'none'; return; } const a = t.getBoundingClientRect(), b = sc.getBoundingClientRect(), top = Math.round(a.top - b.top) + 'px', hh = Math.round(a.height) + 'px'; bar.style.display = ''; if (bar.style.top !== top) bar.style.top = top; if (bar.style.height !== hh) bar.style.height = hh; };
          barSync = () => { barPlace(); const h = bar.clientHeight; if (!h) return; const R = range(), total = Math.min(1500000, Math.max(h * 2, Math.round(h * (R + stp()) / stp()))); let set = false; if (bar.firstChild.style.height !== total + 'px') { bar.firstChild.style.height = total + 'px'; set = true; }
            const t = Math.round((total - h) * pos() / R); if (Math.abs(bar.scrollTop - t) > 1) { bar.scrollTop = t; set = true; } if (set) mute = performance.now() + 150; };      // (v267-pre3: the mute only when the bar WAS set - a drawing that left it alone, and a running chip draws many times a second, used to mute the user's own drag)
          bar.addEventListener('scroll', () => { if (performance.now() < mute) { clearTimeout(bar._t); bar._t = setTimeout(() => { if (!barBusy) barSync(); }, 160); return; } const max = bar.scrollHeight - bar.clientHeight; if (max <= 0) return;
            let a = Math.round(range() * bar.scrollTop / max); if (cogRun()) { if (a > 0x200 - stp() && a < 0x200) a = 0x200 - stp(); mem.space = a >= 0x200 ? 'lut' : 'cog'; a &= 0x1FF; } else if (mem.space === 'hub' || ps) a &= ~15;
            if (a === mem.addr) return; barBusy = true; try { go(a); } finally { barBusy = false; } }); }
        
        // (v269-pre2; the audit's 13) DRAGGED TALLER, THE WINDOW HAS MORE ROWS. The corner at the lower right is the browser's own grip, as the Scope's and
        // the Knowledge Base's (style.css: .sy-rowsz - resize: vertical). While it is dragged the window is the height the hand gives it, and it is given
        // as many rows as that height holds (4 to 64); a third of a second after the hand rests the height is let go, so the window is exactly its rows
        // again - no band of empty ground under the table. The address stays; at the space's end the view steps back to keep the window full.
        // mem.want is what the person chose; a screen too short for it gives fewer rows (fitMax) without forgetting it.
        if (rowsQ) {
          el.classList.add('sy-rowsz');
          const setRows = (n, mine) => { n = Math.max(ROWS_MIN, Math.min(ROWS_MAX, n | 0)); if (!mine) mem.want = n; if (n === mem.rows) { if (!mine) save(); return false; } mem.rows = n; go(mem.addr); if (view && !view.error) draw(); return true; };
          el._rows = n => setRows(n);
          // one row's height and how many are drawn now (a PSRAM row is a line a chip; the count is of rows of sixteen addresses)
          const drawn = () => { const t = q('.sy-body table.sy-mem'); if (!t || !view || view.error) return null; const tr = [...t.rows].filter(r => r.cells[0] && r.cells[0].tagName === 'TD'); if (!tr.length) return null;
            const n = Array.isArray(view.rows) ? view.rows.length : tr.length, h = tr[tr.length - 1].getBoundingClientRect().bottom - tr[0].getBoundingClientRect().top; return n > 0 && h > 0 ? { n, h: h / n } : null; };
          const need = () => { const cs = getComputedStyle(el), top = el.getBoundingClientRect().top; let bot = 0; for (const c of el.children) { const r = c.getBoundingClientRect(); if (r.height && getComputedStyle(c).position !== 'absolute') bot = Math.max(bot, r.bottom); } return bot - top + el.scrollTop + parseFloat(cs.paddingBottom) + parseFloat(cs.borderBottomWidth); };
          let snapT = 0;
          const fit = () => { if (!el.style.height || el.hidden || el.classList.contains('popped')) return; const d = drawn(); if (!d) return;
            const room = el.getBoundingClientRect().height - need(), n = d.n + (room >= 0 ? Math.floor(room / d.h + 0.05) : -Math.ceil(-room / d.h - 0.05)); setRows(n);
            clearTimeout(snapT); snapT = setTimeout(() => { if (el.style.height) { el.style.height = ''; if (el._bar) el._bar(); } }, 320); };
          // a screen too short for the rows asked for: as many as it holds (the window never scrolls its own rows out of sight)
          el._fitMax = () => { if (el.style.height || el.hidden || el.classList.contains('popped') || el.classList.contains('docked')) return; const over = el.scrollHeight - el.clientHeight; if (over < 2 || mem.rows <= ROWS_MIN) return; const d = drawn(); if (d && d.n === mem.rows) setRows(mem.rows - Math.ceil(over / d.h - 0.05), true); };
          if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { if (el.style.height) fit(); }).observe(el);
          // (v269-pre6; Chip, 31 Dec 2026, of the list for v269: "do 1 through 4" - 1: a detached Memory window that follows its browser window's
          // height) IN A WINDOW OF ITS OWN THE BROWSER WINDOW IS THE FRAME: made taller or shorter by its edge, the window has the rows that height
          // holds. Only a hand's resize counts - not the three seconds in which the new browser window finds its size (src/popout.js fits it to the
          // content, in steps), and not a zoom (the outside stays as it is then; popout fits the window to the zoomed content itself). Shorter, the
          // rows go before a scroll bar comes; taller, they fill what was opened (a band of less than a row may stay at the foot: a browser
          // window is not snapped to a row).
          { let pw = null, born = 0, oh = 0, ow = 0, ih = 0, t = 0;
            const popFit = () => { if (!pw || pw.closed || !el.classList.contains('popped') || el.ownerDocument.defaultView !== pw) return; const d = drawn(); if (!d) return;
              const room = pw.document.documentElement.clientHeight - (el.getBoundingClientRect().top + need()); setRows(d.n + (room >= 0 ? Math.floor(room / d.h + 0.05) : -Math.ceil(-room / d.h - 0.05))); };
            const onSize = () => { if (!pw || pw.closed) return; const o = pw.outerHeight, w2 = pw.outerWidth, i = pw.innerHeight; if (Date.now() - born < 3000) { oh = o; ow = w2; ih = i; return; }
              const zoom = o === oh && w2 === ow, same = i === ih; oh = o; ow = w2; ih = i; if (zoom || same) return; clearTimeout(t); t = setTimeout(popFit, 180); };      // (the same outside and another inside: a zoom)
            if (typeof MutationObserver !== 'undefined') new MutationObserver(() => { const w = el.classList.contains('popped') ? el.ownerDocument.defaultView : null; if (w === pw) return; if (pw) { try { pw.removeEventListener('resize', onSize); } catch (e) {} }
              pw = w; if (pw) { born = Date.now(); oh = pw.outerHeight; ow = pw.outerWidth; ih = pw.innerHeight; pw.addEventListener('resize', onSize); } }).observe(el, { attributes: true, attributeFilter: ['class'] }); }
        }
        if ((!ps || hy) && !sdk) q('.sy-mspace').onchange = e => { mem.space = e.target.value; go(mem.addr); };
        // (v260-pre33) AN ADDRESS TYPED IS GONE TO when the field is left, too - Tab, a click elsewhere: it took Enter alone, and otherwise the field went on
        // showing an address the table was not at. What is no address puts the shown one back.
        // (lane 4, STYLE-GUIDE 11 A and K) Enter goes there, and Tab (it accepts and goes on). LEFT ANY OTHER WAY - a press elsewhere, Esc - THE FIELD SAYS AGAIN
        // WHERE THE TABLE IS AND NOTHING MOVES: leaving writes nothing (pre33 went to the typed address on any leaving). $1F0, 0x1F0, 1F0 and %1_1111_0000 are
        // read (the SD card's sector: a decimal number, or $ and hex); what is no address stays in the field, its edge red, its hover saying why.
        { const f = q('.sy-maddr');
          const typed = () => { const raw = f.value.trim(), a = STILL.num(raw, sdk ? 10 : 16);
            if (a !== null && a >= 0) { STILL.bad(f, ''); go(a, 'typed'); return; }
            if (raw === '') { STILL.bad(f, ''); memCtl(); return; }
            STILL.bad(f, sdk ? 'Not a sector: decimal (100), hex ($64 or 0x64) or binary (%1100100).' : 'Not an address: hex ($1F0, 0x1F0 or 1F0) or binary (%1010).'); };
          const leave = () => { STILL.bad(f, ''); memCtl(); };
          f.onkeydown = e => { if (e.key === 'Enter') typed(); else if (e.key === 'Tab') typed(); else if (e.key === 'Escape' && !STILL.menuUp(f)) { e.preventDefault(); leave(); f.blur(); } };      // (Esc with the field's menu up is the menu's; and the field's Esc is the field's alone - it shut an open Decode or Monitors box too)
          f.oninput = () => STILL.bad(f, '');
          f.addEventListener('blur', e => { if (!STILL.byMenu(f, e, leave)) leave(); }); }
        q('.sy-mprev').onclick = () => go(mem.addr - stp(), 'step');
        q('.sy-mnext').onclick = () => go(mem.addr + stp(), 'step');
        // (v242-pre6) WRITING MEMORY (Chip, 8 Dec 2026: "Is there a way to write to cog/lut/hub memory in the simulator?" - only a
        // program's variables, through the Values mode; "yes, please" to this): a long in the Memory window is pressed, a box
        // opens over it with its value, and Enter writes what was typed - hex, with or without $ and underscores - into the cog's
        // register, its LUT or the hub of the chip as it stands, running or paused (the thread's 'memPoke'). Esc, or a press
        // elsewhere, leaves it. The box is the window's own, not the table's: a live window draws its table anew several times a
        // second. What cannot be written says so in the box's place: the P1's ROM, and those of its registers a write from
        // outside would not reach as the cog's own does (PAR, CNT, INA, the counters' modes, the video pair).
        // (v242-pre7) IN PLACE, AS A HEX EDITOR (Chip, 8 Dec 2026, having typed 12345 into the box of pre6: "Can you make the
        // editing in-place, so when two digits or a space is entered, it goes to the next location, for all memory editors"):
        // the box sits on the value and shows it dimmed until a digit is typed; when the value is full - two digits of a hub
        // byte, eight of a register or a LUT long - it is written and the box moves to the next location; a SPACE (or Tab)
        // writes what has been typed so far (1 then space is $01) and moves on, or just moves on if nothing was typed.
        // Enter writes and closes; Esc closes; Backspace on an empty box and Shift+Tab go back one; the arrows move the box
        // while it is empty. Past the last row the table scrolls a row. Pasted hex fills location after location.
        if (kind === 'mem' || p1m) {
          let ed = null, at = null;      // at: { sp, a } - the space and address being edited
          memMenu = (sp, a) => { const no = noOf(sp, a); return no ? { why: no[0].toUpperCase() + no.slice(1) } : { write: v => { send({ type: 'memPoke', space: sp, cog: cog, addr: a, value: (sp === 'hub' ? v & 0xFF : v) >>> 0, size: sp === 'hub' ? 1 : 4 }); return Promise.resolve(true); } }; };      // (lane 4: the cell's own way to be written, for the value's menu)
          // (v260-pre37) a press outside the window shuts the box too - the blur alone did not, for a press in the program's text moves no focus (see values.js field())
          const outside = e => { if (ed && !el.contains(e.target)) shut(); };
          const shut = () => { removeEventListener('mousedown', outside, true); if (ed) { const x = ed; ed = null; at = null; edPlace = null; x.remove(); } };
          const P1_NO = { 0x1F0: 'PAR is read-only', 0x1F1: 'CNT is read-only', 0x1F2: 'INA is read-only', 0x1F3: 'INB is read-only', 0x1F5: 'the P1 has no OUTB', 0x1F7: 'the P1 has no DIRB', 0x1F8: 'CTRA: not from here', 0x1F9: 'CTRB: not from here', 0x1FE: 'VCFG: not from here', 0x1FF: 'VSCL: not from here' };
          const noOf = (sp, a) => p1m ? (sp === 'hub' ? (a >= 0x8000 ? 'the ROM cannot be written' : '') : P1_NO[a] || '') : '';
          const endOf = sp => sp === 'hub' ? (p1m ? 0x10000 : 0x80000) : 0x200, digits = sp => sp === 'hub' ? 2 : 8, perRow = sp => sp === 'hub' ? 16 : 8;
          // the cell of an address in the table as it is drawn now (null: not on this page, or the view is of something else)
          const cellOf = () => { if (!at || !view || view.error || (view.space || mem.space) !== at.sp) return null; return el.querySelector('.sy-mem td[data-i="' + (at.a - view.addr) + '"]'); };
          const place = () => { if (!ed) return; const td = cellOf(); if (!td) { ed.style.left = '-9999px'; return; }
            const r = td.getBoundingClientRect(), R = el.getBoundingClientRect(), cs = getComputedStyle(td), pl = parseFloat(cs.paddingLeft) || 0, pr = parseFloat(cs.paddingRight) || 0;
            // (v260-pre8; Chip, 22 Dec 2026: "make it so the values being edited are aligned with the characters of the neighboring values, and the box is placed
            // cleanly") THE BOX SITS ON THE VALUE'S OWN CHARACTERS: it starts 3 px left of the cell's text (its 1 px border and 2 px padding bring what is typed
            // onto the very columns the value had), is as wide as that text and no wider (a cell's gap before it - the one after the eighth byte - stays
            // outside), as high as the row, and types in the cell's own font and line.
            const ox = R.left + el.clientLeft - el.scrollLeft, oy = R.top + el.clientTop - el.scrollTop;      // (an absolute box is placed from the window's padding edge, inside its border)
            ed.style.left = (r.left - ox + pl - 3).toFixed(2) + 'px'; ed.style.top = (r.top - oy).toFixed(2) + 'px'; ed.style.width = (r.width - pl - pr + 6).toFixed(2) + 'px'; ed.style.height = r.height.toFixed(2) + 'px';
            if (ed.tagName === 'INPUT') { ed.style.fontFamily = cs.fontFamily; ed.style.fontSize = cs.fontSize; ed.style.letterSpacing = cs.letterSpacing; ed.style.lineHeight = Math.max(8, Math.round(r.height) - 2) + 'px'; }
            if (ed.tagName === 'INPUT') ed.placeholder = td.textContent; };
          const note = (td, text) => { shut(); const r = td.getBoundingClientRect(), R = el.getBoundingClientRect(); const n = document.createElement('div'); n.className = 'sy-edit no'; n.textContent = text; n.style.left = (r.left - R.left - 3) + 'px'; n.style.top = (r.top - R.top - 2) + 'px'; n.style.height = (r.height + 4) + 'px'; el.append(n); ed = n; setTimeout(() => { if (ed === n) shut(); }, 1800); };
          const write = t => { if (!t || !at) return; { const td = cellOf(); if (td) td.textContent = t.toUpperCase().padStart(digits(at.sp), '0'); }      /* (v260-pre31: shown at once - on a real P1 the old value stood there until the next reading came over the wire) */ send({ type: 'memPoke', space: at.sp, cog: cog, addr: at.a, value: parseInt(t, 16) >>> 0, size: at.sp === 'hub' ? 1 : 4 }); };
          // to another location: by d locations (bytes in the hub, longs elsewhere). Off the page: the table scrolls a row
          const move = d => { if (!at) return; const a = at.a + d; if (a < 0 || a >= endOf(at.sp) || noOf(at.sp, a)) { shut(); return; } at.a = a; ed.value = '';
            const row = perRow(at.sp), page = pageOf(at.sp); while (a < mem.addr) go(mem.addr - row); while (a >= mem.addr + page) go(mem.addr + row);      // (by the window's own address: the new view comes a moment later)
            place(); };
          const open = (sp, a) => { shut(); at = { sp, a }; ed = document.createElement('input'); ed.className = 'sy-edit'; ed.spellcheck = false; ed.maxLength = 64;
            ed.title = 'Type hex over the value: when it is full it is written and the box moves on. Space: write what is typed and move on. Enter: write and close. Esc: close. Backspace on an empty box: back one. Arrows: move.';
            el.append(ed); edPlace = place; place(); ed.focus(); addEventListener('mousedown', outside, true);
            ed.addEventListener('input', () => { let t = ed.value.replace(/[^0-9a-fA-F]/g, '').toUpperCase(); const n = digits(at.sp);      // (typed, or pasted: every full value is written and the box moves on)
              while (ed && at && t.length >= n) { write(t.slice(0, n)); t = t.slice(n); move(1); } if (ed && at) ed.value = t; });
            ed.addEventListener('keydown', k => { k.stopPropagation(); const empty = !ed.value, row = perRow(at.sp);
              if (k.key === 'Escape') { shut(); return; }
              if (k.key === 'Enter') { k.preventDefault(); write(ed.value); shut(); return; }
              if (k.key === ' ' || k.key === 'Tab') { k.preventDefault(); if (k.shiftKey) { ed.value = ''; move(-1); } else { write(ed.value); move(1); } return; }
              if (k.key === 'Backspace' && empty) { k.preventDefault(); move(-1); return; }
              if (empty && (k.key === 'ArrowRight' || k.key === 'ArrowLeft' || k.key === 'ArrowDown' || k.key === 'ArrowUp')) { k.preventDefault(); move(k.key === 'ArrowRight' ? 1 : k.key === 'ArrowLeft' ? -1 : k.key === 'ArrowDown' ? row : -row); return; }
              if (k.key.length === 1 && !k.ctrlKey && !k.metaKey && !/[0-9a-fA-F$_]/.test(k.key)) k.preventDefault(); });      // (nothing but hex goes in)
            ed.addEventListener('blur', () => { const mine = ed; setTimeout(() => { if (ed === mine && document.activeElement !== ed) shut(); }, 0); }); };
          el.addEventListener('mousedown', e => { if (e.target.closest('.sy-edit')) return; const td = e.target.closest('.sy-mem td[data-i]'); if (!td || !view || view.error || e.button) { if (ed) shut(); return; } e.preventDefault();
            const sp = view.space || mem.space, a = view.addr + (+td.dataset.i), no = noOf(sp, a); if (no) note(td, no); else open(sp, a); });
          el.addEventListener('wheel', shut, { passive: true });
        }
        // (v242-pre5) THE MOUSE WHEEL, ANYWHERE IN THE WINDOW (Chip, 8 Dec 2026, of the Memory window: "Could you make this page fully
        // responsive to mouse wheel moves?"): over the list of spaces it goes through them; anywhere else - the table, the address
        // box, the caption - it scrolls the memory two rows a notch (a page with Shift held), a cog's registers on into its LUT and
        // back, as the arrows do. The cog box has its own wheel (the cog).
        const rowStep = () => sdk ? 1 : ps ? 16 : mem.space === 'hub' ? 16 : 8;      // (v265-pre5; Chip, 29 Dec 2026: "Shift-scroll moves by $20 bytes. Let's make it move by $10." ONE ROW - it was two: $10 bytes of the hub or a memory chip, 8 longs of a cog)
        el.addEventListener('wheel', e => { if (!e.deltaY || e.target.closest('.xs-cog, .sy-span, .sy-cv') || (kind !== 'mem' && !p1m && !e.target.closest('.sy-mem, .sy-mpick'))) return; e.preventDefault(); const dn = e.deltaY > 0;      // (the flash, PSRAM and SD windows have more in them than the bytes: there only over the bytes and the address)
          const ms = e.target.closest('.sy-mspace'); if (ms) { const i = ms.selectedIndex + (dn ? 1 : -1); if (i >= 0 && i < ms.options.length) {
            // (the hub's view is wider, and a window still where it opened is held by its right edge: the list would slide out from under the wheel. Hold it by its left, on the screen)
            if (!el.classList.contains('docked') && el.style.right && el.style.right !== 'auto') { el.style.left = el.getBoundingClientRect().left + 'px'; el.style.right = 'auto'; setTimeout(() => { const r = el.getBoundingClientRect(); if (r.right > window.innerWidth - 4 && r.left > 4) el.style.left = Math.max(4, window.innerWidth - 4 - r.width) + 'px'; }, 400); }
            ms.selectedIndex = i; ms.dispatchEvent(new Event('change')); } return; }
          // (v261-pre1; Chip, 24 Dec 2026: "The scroll wheel should move a whole page of data per step.") A NOTCH IS A PAGE, as the arrows are; with Shift it is
          // the fine step it used to be, two rows. Every memory window alike: both chips' Memory, the real P1's, the flash, the PSRAM, the HyperRAM, the SD card.
          if (!e.shiftKey) { go(mem.addr + (dn ? stp() : -stp()), 'step'); return; }
          const d = dn ? rowStep() : -rowStep();
          if (cogRun() && mem.space === 'cog' && dn && mem.addr >= 0x200 - stp()) { mem.space = 'lut'; go(0); return; }
          if (cogRun() && mem.space === 'lut' && !dn && mem.addr <= 0) { mem.space = 'cog'; go(0x200 - stp()); return; }
          go(mem.addr + d); }, { passive: false });
      }
      el.addEventListener('click', e => { const sb = e.target.closest('[data-sd]'); if (sb && window.spin2sd) { e.preventDefault(); const a = sb.dataset.sd, S = window.spin2sd;
          if (a === 'files') S.addFiles(false); else if (a === 'folder') S.addFiles(true); else if (a === 'image') S.loadImage(); else if (a === 'save') S.saveImage(false); else if (a === 'savefull') S.saveImage(true);
          else if (a === 'format') sysAsk('Format the simulated SD card?', 'It becomes an empty FAT32 card: every file on it goes.', 'Format it').then(ok => { if (ok) S.format(); }); else if (a === 'get') S.get(sb.dataset.path); else if (a === 'del') { const pth = sb.dataset.path; sysAsk('Delete ' + pth + ' from the card?', '', 'Delete it').then(ok => { if (ok) S.del(pth); }); } return; }
        { const hb = e.target.closest('[data-hy]'); if (hb && window.spin2hyper) { if (hb.classList.contains('fl-erase')) sysAsk('Erase the whole simulated HyperFlash?', 'Every byte of it becomes $FF.', 'Erase it').then(ok => { if (ok) window.spin2hyper.erase(+hb.dataset.hy); }); else if (hb.dataset.fl === 'load') window.spin2hyper.load(+hb.dataset.hy); else window.spin2hyper.save(false, +hb.dataset.hy); return; } }
        // (v269-pre3) the EEPROM window's three: Erase asks first, as the flash's does
        { const eb = e.target.closest('[data-ee]'); if (eb && window.spin2eeprom) { const a = eb.dataset.ee; if (a === 'load') window.spin2eeprom.load(); else if (a === 'save') window.spin2eeprom.save(); else sysAsk('Erase the Virtual P1\'s EEPROM?', 'Every byte of it becomes $FF: no program to boot from.', 'Erase it').then(ok => { if (ok) window.spin2eeprom.erase(); }); return; } }
        { const fb = e.target.closest('.fl-file'); if (fb && window.spin2flash) { const a = fb.dataset.fl; if (a === 'load') window.spin2flash.load(); else window.spin2flash.save(a === 'full'); return; } }
        if (e.target.closest('.fl-erase') && window.spin2flashErase) { sysAsk('Erase the whole simulated flash?', 'Every byte of it becomes $FF.', 'Erase it').then(ok => { if (ok) window.spin2flashErase(); }); return; } const x = e.target.closest('[data-xfr]'); if (x && window.spin2xfr) window.spin2xfr.open(+x.dataset.xfr); });
      const head = q('.vp2-analog-head'); let dx = 0, dy = 0, mv = false;
      el.addEventListener('mousedown', () => front());
      // (v228-pre4; Kaio: the Memory window's registers / LUT / hub list would not open in Firefox and Safari - a press on a
      // <select> here had its default prevented as the start of a drag; Chrome opens the list anyway. The same in the other windows' heads.)
      head.addEventListener('mousedown', e => { if (e.button || e.target.closest('button, input, select, textarea, label, a')) return; const r = el.getBoundingClientRect(); mv = true; dx = e.clientX - r.left; dy = e.clientY - r.top; e.preventDefault(); });
      window.addEventListener('mousemove', e => { if (!mv) return; el.style.left = Math.max(60 - el.offsetWidth, Math.min(window.innerWidth - 60, e.clientX - dx)) + 'px'; el.style.top = Math.max(0, Math.min(window.innerHeight - 40, e.clientY - dy)) + 'px'; el.style.right = 'auto'; });
      window.addEventListener('mouseup', () => { mv = false; });
    }
    let edPlace = null;      // (the Memory window's editing box is put on its location again after every draw)
    function memCtl() { if (!el || !mem) return; if (mem.space === 'sd') { el.querySelector('.sy-maddr').value = String(mem.addr); return; } if (mem.space !== 'ps') el.querySelector('.sy-mspace').value = mem.space; el.querySelector('.sy-maddr').value = '$' + (mem.space === 'lut' ? mem.addr + 0x200 : mem.addr).toString(16).toUpperCase().padStart(kind === 'hyper' ? 7 : kind === 'eeprom' ? 4 : mem.space === 'ps' ? 6 : mem.space === 'hub' ? (p1m ? 4 : 5) : 3, '0'); }
    function take(m) { if (!m.view || m.kind !== kind || (K.cog && m.cog !== cog) || !isOpen()) return; msg = m; view = m.view; if (el && el._bar) setTimeout(el._bar, 0); if (!m.stripKeep) strip = m.strip || null; draw(); }      // (stripKeep: the P1 worker makes a strip less often than a view while running)
    function afterLoad() { view = null; strip = null; for (const k in keep) delete keep[k]; if (isOpen()) { draw(); watch(); } }
    // the strip: the columns' clocks along the bottom (counted back from now), the kind's lanes, the clock pointed at
    function drawStrip() {
      if (!ST || !isOpen()) return;
      const q = s => el.querySelector(s), cv = q('.sy-cv'), S = view && !view.error ? strip : null;
      STILL.hide(q('.sy-strip'), !S); geom = null;
      if (!S) return;
      const LX = 46, W = Math.max(200, cv.parentElement.clientWidth), dpr = window.devicePixelRatio || 1, x1 = W - 6;
      const { lanes, H } = ST.lanes(S, keep), cw = (x1 - LX) / S.span, X = t => LX + (t - S.from) * cw;
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
      const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#0f1217'; ctx.fillRect(0, 0, W, H);
      ctx.font = '10px "Spin2Mono", monospace'; ctx.textBaseline = 'alphabetic';
      geom = { LX, x1, cw, X, lanes, H, from: S.from, to: S.to, span: S.span };
      ST.paint(ctx, S, geom);
      // the clocks: a line every `step` back from now, labelled
      let step = 8; while (step * cw < 44) step *= 2;
      ctx.globalAlpha = 1; ctx.fillStyle = '#6b7484'; ctx.textAlign = 'center'; ctx.strokeStyle = '#ffffff14'; ctx.lineWidth = 1; ctx.beginPath();
      for (let b = step; b < S.span; b += step) { const x = Math.round(X(S.to - b + 1)) + 0.5; ctx.moveTo(x, 2); ctx.lineTo(x, H - 13); ctx.fillText('−' + b, x, H - 3); }
      ctx.stroke();
      ctx.fillStyle = '#f5d742'; ctx.fillRect(x1, 2, 1.5, H - 15); ctx.textAlign = 'right'; ctx.fillText('now', x1, H - 3);
      let tip = ST.hint;
      if (hov && hov.x >= LX && hov.x < x1) {
        const t = Math.min(S.to, S.from + Math.floor((hov.x - LX) / cw)), L = lanes.find(l => hov.y >= l.y - 2 && hov.y < l.y + l.h + 3) || (lanes.length === 1 ? lanes[0] : null);
        ctx.fillStyle = '#ffffff30'; ctx.fillRect(X(t), 2, Math.max(1, cw), H - 15);
        tip = ST.tip(S, t, L);
      }
      { const hEl = q('.sy-hint'), pointed = tip !== ST.hint; STILL.text(hEl, tip); STILL.tog(hEl, 'tip', pointed); }      // (lane 4: written only when it says something else - it was set at every report)      // (v260-pre38: with the window's "?" off the paragraph is away, and what is pointed at lies over what is below - nothing in the window moves)
    }
    let memMenu = null, vfix = null;      // (lane 4: a row's value flips on a click and has the value's menu - STILL.values, made with the window)
    function draw() {
      if (!isOpen()) return;
      const q = s => el.querySelector(s), v = view, stb = q('.ps-state');
      if (!K.p1) drawStrip();      // (v219: a P1 window is as wide as what is in it - its strip is drawn after that, below)
      if (!v || v.error) {
        // (lane 4; the walk, FOR-LANE-4 8) A REAL P1 AT A BREAKPOINT IS READ OVER THE WIRE: for the four or five seconds until its first answer the window said
        // "no run" and "Run a program in the Virtual P1 or P2 ..." - of a chip that is being debugged. It says at once that it is reading.
        let reading = false; if (!v && kind === 'eeprom') reading = true; else if (!v && (K.any || kind === 'p1mem')) { try { reading = !!(window.spin2p1dbg && window.spin2p1dbg.state && window.spin2p1dbg.state()); } catch {} }
        STILL.text(stb, v && v.error ? (v.soft ? 'n/a' : 'error') : reading ? 'reading' : 'no run'); STILL.cls(stb, 'sc-state ps-state');
        { const c = q('.xs-cap'), t = v && v.error ? v.error : reading ? (kind === 'eeprom' ? 'Reading the board\'s EEPROM \u2026' : `Reading ${K.cog ? 'cog ' + cog + ': ' : ''}${K.what} from the real P1 \u2026`) : `Run a program in the Virtual ${K.any ? 'P1 or P2' : K.p1 ? 'P1' : 'P2'}${K.any ? ' (or debug a real P1)' : ''} to see ${K.cog ? 'cog ' + cog + ': ' : ''}${K.what}.`; if (c.textContent !== t || c.firstElementChild) { c.textContent = t; c._html = undefined; } const pl = /\n/.test(t) ? 'pre-line' : ''; if (c.style.whiteSpace !== pl) c.style.whiteSpace = pl; }      // (v265-pre6: a note that is steps is shown as its lines)
        if (kind === 'fifo' && el._fq) { el.classList.remove('fq-wide'); el.style.minHeight = ''; el._fq = null; }      // (no run: the FIFO window's own size again)
        put(q('.sy-body'), ''); put(q('.sy-rows'), ''); put(q('.ps-foot'), ''); if (K.p1) drawStrip(); return;
      }
      { const t = v.off || v.none ? 'no run' : msg.running ? 'live' : 'paused', c = 'sc-state ps-state' + (v.off || v.none ? '' : ' ' + t); if (stb.textContent !== t) stb.textContent = t; if (stb.className !== c) stb.className = c; }
      if (rowsQ && (kind === 'mem' || p1m)) v.show = mem.rows;      // (v269-pre2: drawn with the window's own rows - never more than the view holds)
      if (mem && (kind === 'mem' || p1m) && v.space === 'hub') v.at = mem.addr;      // (the hub's bytes from the window's own address: the thread's 128 longs start a little before it at the top end)
      if (kind === 'hyper' && v && !v.none && mem && (mem.space === 'ram' || mem.space === 'flash')) { mem.space = String(v.chip); memCtl(); }   // (asked for by kind: the chip it found)
      // (lane 4, G "nothing flickers": the size survey, 25 Dec) THE FIFO WINDOW DOES NOT PULSE. A Spin2 program's cog is in hub code one moment (which owns the
      // FIFO) and back in its interpreter the next, with the FIFO not yet set up again: the reports of a running chip, 25 a second, caught now the one and now
      // the other, and the window was its queue (820 wide) and its "idle" words (560) by turns - 12 sizes in three seconds, and docked, the column and the
      // code beside it went 250 px to and fro with it. Now: (1) while the chip RUNS the queue's view is held until its cog's FIFO has been idle for three
      // seconds (a pause or a step shows that instant as it is, as before); (2) the window keeps the queue's width, and the greatest height it has had, from
      // the first queue of a run to the run's end - when the idle words do come (the reports can catch the idle moment for seconds on end) they come into a
      // window that stands still, and nothing under it in the column moves.
      if (kind === 'fifo') { const idle = !v.set && v.exec !== 'hub', now = performance.now(), h = el._fq || (el._fq = { cog: -1, t: -1e9, clk: -1, h: 0 });
        if (typeof v.t === 'number') { if (v.t < h.clk) { el.classList.remove('fq-wide'); el.style.minHeight = ''; h.t = -1e9; h.h = 0; } h.clk = v.t; }      // (the clock has gone back: another run - the window's own size until it has a queue)
        if (!idle) { h.cog = v.cog; h.t = now; if (!el.classList.contains('fq-wide')) el.classList.add('fq-wide'); }
        else if (msg.running && h.cog === v.cog && now - h.t < 3000) return; }
      const r = RENDER[kind](rowsQ && Array.isArray(v.rows) && v.rows.length > mem.rows ? { ...v, rows: v.rows.slice(0, mem.rows) } : v);      // (v269-pre2: a memory chip's rows are cut at once when its window is made shorter)
      { const c = q('.xs-cap'); if (c.style.whiteSpace) c.style.whiteSpace = ''; }
      put(q('.xs-cap'), r.cap, true);
      if (kind === 'p1exec') { const c = q('.xs-cap'), t = c.textContent; if (c.title !== t) { c.title = t; if (c._obs) c._obs.takeRecords(); } }      // (the hover is ours too: put() is not to take it for another's writing and write the caption whole the next time)      // (lane 4: the P1 Executor's caption is ONE line, cut with dots - the file's name and a wait's words made it two, and the window 18 px taller, as the wait came and went; the whole of it is in its hover)
      // (lane 4; his word of 24 Dec 21:59: "off while running okay") THE FIFO'S LONGS SLIDE ONLY WHILE THE CHIP STANDS - a step, a pause - where the slide shows
      // which long left and which way the rest moved. While the chip runs a report comes every 40 ms and a slide takes 350: the longs were always on their way
      // and never in their places, and their styles were written 1,800 times in five seconds. Running, the body is mended in place like every other window's.
      const slide = !!r.flip && !msg.running, body = q('.sy-body'), was = slide ? flipOf(body) : null;
      put(body, /class="xs-flow"|<table|sy-evs|xs-idle|class="pm-map"/.test(r.flow) ? r.flow : r.flow ? `<div class="xs-flow">${r.flow}</div>` : '', !slide, vfix);      // (lane 4: EVERY kind's body is mended in place now, not the memory tables' only - but the FIFO's, whose longs slide by styles of their own, flipTo)
      if (edPlace) edPlace();
      if (was) flipTo(body, was);
      // (v268-pre11) a wave that was just made (src/p1win.js hubBytes) runs on the page's own clock: every wave is in step with every other, and one made
      // again - another row, another variable - goes on where the last one was. One that is already so is left alone.
      if (memQ && body.querySelector('.sy-wave')) { try { for (const a of body.getAnimations({ subtree: true })) if (a.animationName === 'sy-wave' && a.startTime !== 0) a.startTime = 0; } catch {} }
      put(q('.sy-rows'), r.rows.length ? `<tr><th>name</th><th>value</th><th>what it is</th></tr>` + r.rows.map(([n, val, w]) => `<tr><td class="ps-n" style="--c:#8fc3ff">${esc(n)}</td><td class="ps-v">${val}</td><td class="ps-w">${esc(w)}</td></tr>`).join('') : '', true, vfix);
      put(q('.ps-foot'), (typeof v.t === 'number' && isFinite(v.t) ? `clock ${num(v.t)}. ` : '') + (ST || memQ ? `<span class="sy-how">${esc(r.foot)}</span>` : esc(r.foot)), true);      // (lane 4: the foot's clock moves at every report of a running chip - its text alone is written, the sentence after it is left)
      if (kind === 'fifo' && el._fq && el.classList.contains('fq-wide')) { const hh = el.offsetHeight; if (hh > (el._fq.h || 0)) { el._fq.h = hh; el.style.minHeight = `min(${hh}px, calc(100vh - 60px))`; } }
      if (r.w && !el.dataset.userW) { const pad = el.offsetWidth - el.clientWidth + 18; el.style.width = Math.min(window.innerWidth - 32, r.w + pad) + 'px'; }   // (v233-pre29) a window that says how wide its content is
      if (el._fitMax) el._fitMax();
      if (K.p1) drawStrip();
      // (v241-pre9) ... and a P2 window whose content has just changed its width (the FIFO's queue appearing makes it 820
      // wide): the strip was drawn before that, at the old width, and stayed 260 px short until the next report - for
      // good, in a paused run. (The layout audit's "p2 FIFO: picture 260px narrower than the window", every other run.)
      else { const cv = q('.sy-cv'); if (ST && cv && !cv.parentElement.hidden && Math.max(200, cv.parentElement.clientWidth) !== parseFloat(cv.style.width)) drawStrip(); }
    }
    const stripInfo = () => strip && geom ? { data: strip, from: geom.from, to: geom.to, span: geom.span, cw: geom.cw, x: t => geom.X(t), lanes: geom.lanes.map(l => ({ id: l.id, y: l.y, h: l.h, rows: l.rows, rh: QRH })) } : null;
    return { kind, open, front, take, afterLoad, isOpen, redraw: () => { if (isOpen() && view) draw(); }, cog: () => cog, span: () => span, mem: () => mem && { ...mem }, rows: n => { if (!rowsQ) return null; if (n !== undefined && el && el._rows) el._rows(n); else if (n >= ROWS_MIN && n <= ROWS_MAX) { mem.rows = mem.want = n | 0; save(); } return mem.rows; }, strip: stripInfo, view: () => view, el: () => el };
  }
  // the AI's answer (live_p2 / real_board 'pin_map'): the pins with something to say, the cogs, the notes
  function pinmapBrief(v) {
    const M = pinmapOf(v), hx = (a, n) => '$' + ((a || [0, 0])[n] >>> 0).toString(16).toUpperCase().padStart(8, '0');
    return { chip: v.real ? 'real P1' : v.chip.toUpperCase(), ina: hx(v.lvl, 0), inb: v.n > 32 ? hx(v.lvl, 1) : undefined,
      pins: M.pins.filter(P => P.by.length || P.smart || P.flags.length).map(P => ({ pin: P.pin, level: P.level, driven_by: P.by.map(b => ({ cog: b.cog, value: b.val })), smart: P.smart ? SM_P[P.smart] : undefined, flags: P.flags.length ? P.flags.map(f => f.text) : undefined })),
      cogs: M.cogs.map(c => ({ cog: c.cog, kind: c.kind, where: c.where ? whereOf(c.where) : c.note || undefined, drives: c.unknown ? 'unknown: running, read at its next stop' : (pinList(c.drives) || 'none') + (c.stale ? ' (as last read: it has not passed its watch since)' : c.live ? ' (running: read as it passes its watch - a pin it changes may show a level from another moment)' : '') })),
      warnings: M.notes.filter(f => f.warn).map(f => f.text), notes: M.notes.filter(f => !f.warn).map(f => f.text),
      note: 'A pin is the OR of the outputs of every cog whose DIR bit is set on it. Pins not listed are inputs no cog drives (their level is in ina' + (v.n > 32 ? ' / inb' : '') + ').' + (v.real ? ' On the real P1 only stopped Spin cogs, stopped or watched PASM cogs and the debugger\'s kernel (cog 7, P30) can be read. A running Spin cog is listed once it has been met (at a stop, or as it passed a statement when this was asked); one waiting in a long WAITCNT may be missing. pause stops every Spin cog as it comes to its next statement.' : '') };
  }
  return { create, KINDS, pinmapOf, pinmapBrief };
})();

// (v268-pre8; Chip, 31 Dec 2026: "The effect only lasts until something else gets clicked.") the mark on the value a link jumped to (window.spin2memGo,
// set in a Memory window's open) goes at the next press anywhere - a press on a link sets a new one right after, in its click.
if (typeof window !== 'undefined' && typeof addEventListener === 'function') addEventListener('mousedown', () => { if (!window.spin2memGo) return; window.spin2memGo = null; const S = window.spin2sys; if (S && S.redraw) { S.redraw('mem'); S.redraw('p1mem'); } }, true);
