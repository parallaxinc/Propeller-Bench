// (v227-pre25) THE STATE BADGE - Chip, 30 Nov 00:43: "In the P1 debugger and the virtual debuggers, it seems hard to know if
// you are running or stopped, at a breakpoint, etc. Could you add some visual indicators to help the user see what kind of
// state he is in and what his options are?"
//
// One row over each debugger's bar: a coloured pill that NAMES the state (its colour and its moving or still mark say it
// before the words are read), where the cog is, and - after it, dim - what can be done now.
//   running  green, a beating dot          keep     green, a beating dot, "showing each stop" (the real P1's Auto-continue)
//   break    red, a still dot              paused   amber, the two bars of a pause
//   busy     blue, a turning ring          idle / ended   gray, a square
// The same row and the same words for the Virtual P1 / P2 (src/vp2.js: runState) and the real P1's debugger
// (src/p1debug-ui.js: showState). set() writes only when something changed (it is called on every frame).
(function () {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function set(row, s) {
    if (!row) return;
    const key = s ? [s.kind, s.label, s.where || '', s.hint || '', s.note || ''].join('\u0001') : '';
    if (row._rs === key) return; row._rs = key;
    if (!s) { row.hidden = true; row.innerHTML = ''; row.dataset.state = ''; return; }
    row.hidden = false; row.dataset.state = s.kind;
    row.innerHTML = `<span class="run-state rs-${s.kind}" role="status"${s.hint ? ` title="${esc(s.hint)}"` : ''}><i></i><b>${esc(s.label)}</b>${s.where ? `<span>${esc(s.where)}</span>` : ''}</span>${s.note ? `<span class="rs-note" title="${esc(s.noteTip || s.note)}">${esc(s.note)}</span>` : ''}<span class="rs-hint">${esc(s.hint || '')}</span>`;
    row.title = (s.label + (s.where ? ' - ' + s.where : '') + (s.note ? '\n' + (s.noteTip || s.note) : '') + (s.hint ? '\n' + s.hint : ''));
  }
  // (v262, lane 3; HIS WORD OF 25 DEC 22:39, reading 6) CODE EDITED WHILE ITS PROGRAM RUNS: a short note says "edited since this run began" - and THE RUN IS NOT RESTARTED.
  // WHERE IT STANDS: in this row, right after the pill that names the run's state - the one place that says what the run IS, on the Virtual P2, the Virtual P1 and the real
  // P1 alike (s.note; its hover s.noteTip says what it means and what to press). It goes when the text is the run's text again (an undo is enough).
  // A chip window that wants the same: window.spin2runstate.EDITED (the words) and .editedTip(again) (the hover; again = what to press, "Run P2 (F9)").
  const EDITED = 'edited since this run began';
  const editedTip = again => 'The code was edited after this run began. What runs is still the program as it was: its lines and values may not match the text now. ' + again + ' runs the code as it is.';
  window.spin2runstate = { set, EDITED, editedTip };
})();
