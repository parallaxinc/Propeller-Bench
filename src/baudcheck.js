// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
//  THE TERMINAL NOTICES A BAUD MISMATCH (v252). Christof Eb. (the forum #572) typed into a program whose receiver ran at
//  737,280 baud while the Terminal sent at 921,600: garbage came back, with no hint why. Chip, 14 Dec 2026: "Make the
//  Terminal notice a baud mismatch."
//
//  Two ways of knowing:
//   - The Virtual P2 KNOWS: its worker reads P63's async receiver and P62's async transmitter (each smart pin's bit
//     period) and the program's clock record, and says when they and the Terminal differ (src/p2sim-worker.js
//     baudNotes; the page shows them: src/vp2.js).
//   - A real board, and the Virtual P1 (whose Terminal decodes P30 at its own rate): what arrives is looked at. Text at
//     the wrong rate is bytes with the top bit set and control codes, and framing errors. When most of a stretch is
//     like that, the Terminal says so, with the rate the program's source seems to use and a button to switch to it.
//  BaudCheck.watch({ onGarble(info) }) -> { feed(bytes), framing(n), reset() }; BaudCheck.guess(source) -> baud | 0.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
(function () {
  'use strict';
  const COMMON = [300, 1200, 2400, 4800, 9600, 14400, 19200, 28800, 38400, 57600, 76800, 115200, 230400, 250000, 460800, 500000,
    921600, 1000000, 1500000, 2000000, 2500000, 3000000, 4000000];
  // the rate a program's source seems to use: DEBUG_BAUD, else a usual rate written as a number in it (the first one
  // in a CON block or a call such as ser.start(rx, tx, mode, 115_200)); 0 if none
  function guess(source) {
    const s = String(source || '').replace(/'.*$/gm, '').replace(/\{[^}]*\}/g, '');
    const db = /\bdebug_baud\s*=\s*([\d_]+)/i.exec(s);
    if (db) return +db[1].replace(/_/g, '');
    for (const m of s.matchAll(/(?<![\w$%.])(\d{1,3}(?:_?\d{3})+|\d{3,7})(?![\w.])/g)) {
      const v = +m[1].replace(/_/g, '');
      if (COMMON.includes(v) && v >= 1200) return v;
    }
    return 0;
  }
  // garbled or not: of the last WINDOW bytes, how many are not what text is made of. Text: printable ASCII, tab, CR,
  // LF, backspace, form feed, and a P1's Parallax Serial Terminal codes (0..16: home, clear, cursor moves). Bytes of
  // $80 and up are the usual sign of a wrong rate (a start bit read in the middle of a byte), and so is $00 / $FF.
  const WINDOW = 96, NEED = 48, SHARE = 0.3;
  function watch(opts) {
    const ring = new Uint8Array(WINDOW); let n = 0, at = 0, bad = 0, said = false, frames = 0, okRun = 0;
    const isBad = (c, pst) => c >= 0x80 || c === 0 || (c < 32 && !(c === 9 || c === 10 || c === 13 || c === 8 || c === 12 || (pst && c <= 16)));
    return {
      feed(bytes, pst) {
        if (said) return;
        for (const c of bytes) {
          const b = isBad(c, pst) ? 1 : 0;
          if (n === WINDOW) bad -= ring[at]; else n++;
          ring[at] = b; bad += b; at = (at + 1) % WINDOW;
          okRun = b ? 0 : okRun + 1;
        }
        if (n >= NEED && bad / n >= SHARE) { said = true; opts.onGarble({ share: bad / n, bytes: n, frames }); }
      },
      framing(k = 1) { if (said) return; frames += k; if (frames >= 4) { said = true; opts.onGarble({ share: n ? bad / n : 0, bytes: n, frames }); } },
      reset() { n = 0; at = 0; bad = 0; said = false; frames = 0; okRun = 0; ring.fill(0); },
      get said() { return said; },
    };
  }
  const fmt = b => (+b).toLocaleString('en-US');
  // the words for the status line: what is wrong, and what to do (a button is the caller's)
  function garbleText(termBaud, progBaud, why) {
    const head = `The Terminal's text looks garbled${why ? ' (' + why + ')' : ''}: most likely the baud rates differ.`;
    if (progBaud && progBaud !== termBaud) return `${head} The Terminal is at ${fmt(termBaud)} baud; the program seems to use ${fmt(progBaud)}.`;
    return `${head} The Terminal is at ${fmt(termBaud)} baud: try the rate the program sets up its serial port with.`;
  }
  function shortText(termBaud, progBaud) {
    return progBaud && progBaud !== termBaud ? `The Terminal's text looks garbled: the Terminal is at ${fmt(termBaud)} baud, the program seems to use ${fmt(progBaud)}.`
      : `The Terminal's text looks garbled: probably the wrong baud (the Terminal is at ${fmt(termBaud)}).`;
  }
  // a button in a status line (src/compile.js setStatus writes html): its action is kept here by number, and one click
  // listener on the status line runs it. act('Use 230,400 baud', fn, 'tooltip') -> html
  const acts = new Map(); let actN = 0;
  function act(label, fn, title) {
    const id = ++actN; acts.set(id, fn); if (acts.size > 40) acts.delete(acts.keys().next().value);
    const e = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    return `<button class="st-act" data-act="${id}"${title ? ` title="${e(title)}"` : ''}>${e(label)}</button>`;
  }
  if (typeof document !== 'undefined') document.addEventListener('click', ev => {
    const b = ev.target && ev.target.closest && ev.target.closest('button.st-act[data-act]'); if (!b) return;
    const f = acts.get(+b.dataset.act); if (f) { ev.preventDefault(); try { f(); } catch (err) { console.warn(err); } }
  });
  // a choice in a <select>, made if it is missing (a rate the list lacks), then picked as a person would: 'change' fires
  function pick(sel, value) {
    if (!sel) return;
    const v = String(value);
    if (![...sel.options].some(o => (o.value || o.text) === v)) { const o = document.createElement('option'); o.textContent = v; o.value = v; sel.appendChild(o); }
    sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true }));
  }
  const api = { watch, guess, garbleText, shortText, fmt, COMMON, act, pick };
  if (typeof window !== 'undefined') window.BaudCheck = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
