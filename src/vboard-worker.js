// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
//  THE BOARD'S THREAD (v242-pre10, stage 1): several chips in one thread, stepped together by src/vboard.js.
//
//  The thread holds both simulators' libraries once (p2ops, bbparts, addons, p2sim, p1rom, p1sim, p1circuit, p1mon)
//  and the two simulator THREAD files as text (self.BOARD_SRC = { p1, p2 }: the page and the helper put it there).
//  A chip is one copy of its kind's thread file, run as a function with a self, a postMessage and an onmessage of
//  its own - so each has its own run (the file's ai, S, serial ...) while the simulator classes are shared - and
//  started as an assistant's private run ('ai-run') of its program. The board then drives its boardChip.
//
//  Messages (answers are { type: 'ai', id, result }, as the simulators' own):
//    { type: 'board-run', id, text, images: { chip's name (lower case; or its file's): { kind, image, lineMap, map, debug } }, seconds, maxMs, uart }
//        a new board from its description and its programs, run for `seconds` of the board's time
//    { type: 'board-run', id, more: true, seconds, maxMs, uart }      the board there is, run on
//    { type: 'board-query', id, chip, q }                             an 'ai-query' of one chip's run
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
let BOARD = null;      // { board, desc, chips: { NAME: boardChip } }

function boardChipOf(kind, im) {
  const me = Object.create(self); let last = null;
  me.postMessage = m => { last = m; };
  // (indexedDB is kept from it: in a page the thread files wait for the kept flash / SD card / EEPROM before they take a
  // message - a board's chips start at once, with those empty, and keep nothing)
  const f = new Function('self', 'postMessage', 'importScripts', 'onmessage', 'indexedDB', self.BOARD_SRC[kind] + '\nreturn m => onmessage(m);');
  const on = f(me, me.postMessage, () => { }, null, undefined);
  const image = kind === 'p2' ? new Uint8Array(im.image) : (im.image.buffer ? im.image.buffer.slice(im.image.byteOffset, im.image.byteOffset + im.image.byteLength) : im.image);
  on({ data: { type: 'ai-run', id: 1, image, lineMap: im.lineMap, map: im.map || null, debug: !!im.debug, clocks: 1, maxMs: 15000, baud: 115200 } });
  const r = last && last.result; if (r && r.error) throw new Error(r.error);
  if (!r) throw new Error('its simulator gave no answer' + (last ? ' (' + JSON.stringify(last).slice(0, 200) + ')' : ''));
  return me.boardChip;
}

function boardAnswer(m, done, ms) {
  const B = BOARD.board, st = B.state(), chips = {};
  for (const c of B.chips) {
    const s = c.api.summary() || {}, o = { kind: c.kind, file: c.file, id: c.id, seconds: s.seconds, clocks: s.clocks, freq: s.freq || s.clkfreq };
    if (s.halted) o.halted = s.halted;
    if (s.debugOutput) { o.debug_text = s.debugOutput; if (s.debugOutputTruncated) o.debug_text_truncated = true; }
    if (s.serial) o.serial = s.serial; if (s.otherSerial && Object.keys(s.otherSerial).length) o.serial_out = s.otherSerial;
    if (s.error) o.error = s.error;
    o.cogs = (s.cogs || []).filter(x => x.running).map(x => x.id);
    chips[c.name] = o;
  }
  const out = { compiled: true, seconds: st.seconds, ran_ms: ms, wire_delay: st.delay, chips, wires: st.wires, contention: { count: st.contentionCount, list: st.contention } };
  if (!done) out.stopped = 'the time allowed ran out at ' + st.seconds + ' s of the board\'s time: continue it (continue: true) for more';
  if (m.uart && m.uart.length) { out.uart = {};
    for (const u of m.uart) { const r = B.said(u.wire, u.baud); out.uart[u.wire] = r ? (r.length > 200 ? { first: r.slice(0, 200), more: r.length - 200 } : r) : { error: 'there is no wire called ' + u.wire }; } }
  for (const w of B.wires) if (w.logFull) (out.notes || (out.notes = [])).push('wire ' + w.name + ' changed more often than is kept (400,000 changes): its decoding stops there');
  return out;
}

function boardMessage(m) {
  const say = result => postMessage({ type: 'ai', id: m.id, result });
  try {
    if (m.type === 'board-query') {
      if (!BOARD) return say({ error: 'no board has run yet: test_board first' });
      const c = BOARD.board.chips.find(x => x.name.toLowerCase() === String(m.chip || '').toLowerCase());
      if (!c) return say({ error: 'there is no chip called ' + m.chip + ' on the board (there: ' + BOARD.board.chips.map(x => x.name).join(', ') + ')' });
      return say(c.api.query(m.q));
    }
    if (m.type === 'board-run') {
      if (!m.more) {
        const D = VBoard.parse(m.text); if (D.errors.length) return say({ error: 'the board: ' + D.errors.map(e => 'line ' + e.line + ': ' + e.msg).join('; ') });
        const chips = {};
        for (const c of D.chips) { const im = m.images[c.name.toLowerCase()] || m.images[c.file.toLowerCase()];      // (v245: an image a chip - its symbols; by the file as before) if (!im) return say({ error: 'no program was given for ' + c.file });
          try { chips[c.name] = boardChipOf(c.kind, im); } catch (e) { return say({ error: 'chip ' + c.name + ' (' + c.file + ') did not start: ' + e.message }); } }
        BOARD = { desc: D, chips, board: new VBoard.Board(D, chips) };
      } else if (!BOARD) return say({ error: 'there is no board to continue: give the board' });
      const t0 = Date.now(), done = BOARD.board.run(Math.max(0, +m.seconds || 0), m.maxMs || 30000);
      return say(boardAnswer(m, done, Date.now() - t0));
    }
  } catch (e) { say({ error: 'the board failed: ' + (e && e.message || e) }); }
}
onmessage = e => { const m = e.data; if (m && (m.type === 'board-run' || m.type === 'board-query')) boardMessage(m); };
