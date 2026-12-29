// (v238) THE TOP BAR IN TWO FRAMES, VIRTUAL AND REAL (Chip, 5-6 Dec 2026): the chip the app is set for under the title, a
// Board menu in each frame, the serial port as a button, the captions as switches for their sides (hiding does not stop
// the chip; Stop does not hide), the Tools bar named for the virtual chip, AI Access in the mark's colours when on - and
// no Assistant pane. Called from run.js; also alone: node tests/topbar-checks.js
const path = require('path');
module.exports = async function topbarChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.addInitScript(() => {                    // a stand-in serial port: the browser's list is a click away in a real page
    const fake = { getInfo: () => ({ usbVendorId: 0x0403, usbProductId: 0x6015 }), open: async () => {}, close: async () => {}, readable: null, writable: null, setSignals: async () => {} };
    Object.defineProperty(navigator, 'serial', { value: { requestPort: async () => { window.__asked = (window.__asked || 0) + 1; return fake; }, getPorts: async () => [], addEventListener() {} }, configurable: true });
    try { localStorage.setItem('p2-bench.anthropicKey', 'sk-test-old-key'); } catch (e) {}
  });
  // (lane 10, 25 Dec 2026: FAILED BESIDE helper-checks, 2 of 10 - AND MADE helper-checks FAIL, 10 of 10) THIS PAGE MUST FIND NO
  // HELPER, AND THE MACHINE MAY HAVE ONE: with "This page" ticked (below) the page dials 127.0.0.1:47810..47814, the helper's
  // five ports, which every page on the machine shares. Beside helper-checks it found THAT unit's helper: here "AI connected:
  // another editor." was read where "waiting" is wanted, and there the helper took this page for its own and sent it the
  // program ("the top file is linked.spin2" in a page that had been sent sendtop.spin2). So this page's sockets to those
  // ports are shut as they are opened - what the page sees when no helper is running, which is what its check is about -
  // and nothing of this page reaches a real helper.
  await pg.routeWebSocket(/^ws:\/\/127\.0\.0\.1:478\d\d\//, ws => ws.close());
  await pg.setViewportSize({ width: 1600, height: 800 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2ailink && window.spin2build);
  const ev = (f, a) => pg.evaluate(f, a);
  const P2 = 'PUB go()\n  repeat\n    pintoggle(56)\n    waitms(1)\n', P1 = 'CON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nPUB main\n  dira[16]~~\n  repeat\n    !outa[16]\n';

  // ── the title: the version, and the chip under it at the right; a hover that says what it means ──
  await ev(s => PropellerBench.open('tb.spin2', s, { top: true, replace: true }), P2); await pg.waitForTimeout(200);
  const chip = async () => ev(() => { const v = e => e && getComputedStyle(e).display !== 'none', a = document.querySelector('.brand-chip .p2-only'), b = document.querySelector('.brand-chip .p1-only'), ver = document.querySelector('.brand-ver'), t = document.querySelector('.brand-txt > span');
    return { shown: v(a) ? a.textContent : v(b) ? b.textContent : '', tip: (v(a) ? a : b).title, ver: ver.textContent, vtip: ver.title, under: ver.getBoundingClientRect().top >= t.getBoundingClientRect().bottom - 1, right: (v(a) ? a : b).getBoundingClientRect().left > ver.getBoundingClientRect().right }; });
  const c2 = await chip(); await ev(s => PropellerBench.open('tb.spin', s, { top: true, replace: true }), P1); await pg.waitForTimeout(200); const c1 = await chip();
  check('the top bar (v238): the version is under the title and the chip the app is set for - P2 for a .spin2 top file, P1 for a .spin - at the right of that line; its hover says what it means and that the TOP file chooses it; .brand-ver is still the bare version',
    c2.shown === 'P2' && c1.shown === 'P1' && c2.under && c2.right && /Propeller 2/.test(c2.tip) && /TOP file/.test(c2.tip) && /Propeller 1/.test(c1.tip) && /Load binary file/.test(c1.tip) && /^v\d+/.test(c2.ver) && !/P[12]/.test(c2.ver) && !/HANDOFF/i.test(c2.vtip) && (/-pre/.test(c2.ver) ? /^Test build \d+ of the coming release v\d+\. Not a release\.$/.test(c2.vtip) : c2.vtip === 'Propeller Bench release ' + c2.ver + '.'), { c2, c1 });

  // ── a Board menu in each frame; Load binary file… in both, one act ──
  await ev(s => PropellerBench.open('tb.spin2', s, { top: true, replace: true }), P2); await pg.waitForTimeout(200);
  const vis = sel => ev(sel => [...document.querySelectorAll(sel)].filter(e => e.offsetParent !== null).map(e => e.textContent.trim()), sel);
  await pg.click('#tbm-vboard .tb-menu-btn'); const vb = await vis('#tbm-vboard .tb-menu-pop button');
  const [fc] = await Promise.all([pg.waitForEvent('filechooser', { timeout: 4000 }).catch(() => null), pg.click('#tb-loadbin-v')]);
  await pg.click('#tbm-board .tb-menu-btn'); const rb = await vis('#tbm-board .tb-menu-pop button'), inFrames = await ev(() => [!!document.querySelector('#tbg-virtual #tbm-vboard'), !!document.querySelector('#tbg-real #tbm-board')]);
  await pg.keyboard.press('Escape'); await pg.mouse.click(700, 500);
  check('the top bar (v238): each frame has its own Board menu - VIRTUAL\'s: Chips, Boot from (Motor… went with v239-pre21: an add-on) (LEDs… went with v239-pre17: the strings are an add-on), Run binary file…, Load binary file…; REAL\'s: Load Flash, Load binary file…, Board memory…, Terminal… - and Load binary file… in the virtual one opens the file chooser, as the real one\'s does',
    vb.length === 4 && vb[2] === 'Run binary file…' && vb[3] === 'Load binary file…' && !vb.some(x => /^(LEDs|Motor)/.test(x)) && JSON.stringify(rb) === JSON.stringify(['Load Flash', 'Load binary file…', 'Board memory…', 'Terminal']) && !!fc && inFrames[0] && inFrames[1], { vb, rb, fc: !!fc, inFrames });

  // ── the port button ──
  const p0 = await ev(() => { const b = document.getElementById('tb-realport'); return { tag: b.tagName, text: b.textContent, st: b.dataset.st || '' }; });
  await pg.click('#tb-realport'); await pg.waitForTimeout(1200);
  const p1 = await ev(() => { const b = document.getElementById('tb-realport'); return { text: b.textContent, st: b.dataset.st, tip: b.title, asked: window.__asked || 0, term: document.getElementById('term-port').textContent }; });
  check('the top bar (v238): the serial port is a button in the REAL frame - "no port" until one is chosen; a click asks the browser for a port (as Port… in the Terminal does) and it then shows the adapter\'s kind, with the rest in its hover',
    p0.tag === 'BUTTON' && /^no port/.test(p0.text) && p0.st === '' && p1.asked === 1 && /^Prop Plug(?! \()/.test(p1.text) /* (v262-pre4; Chip, 25 Dec 22:39, rule 1: the button says the short name, the hover the rest - it said "Prop Plug (FTDI)") */ && p1.st === 'chosen' && /Prop Plug \(FTDI\) 0403:6015/.test(p1.tip) && /COM number/.test(p1.tip) && /Prop Plug/.test(p1.term), { p0, p1 });

  // ── the captions are switches: VIRTUAL hides and shows its side and does not stop the chip; Stop does not hide; REAL is the Terminal ──
  const st = () => ev(() => { const shown = s => { const e = document.querySelector(s); return !!e && (e.offsetParent !== null || (getComputedStyle(e).position === 'fixed' && getComputedStyle(e).display !== 'none')); };
    return { panel: shown('#vp2'), tools: shown('#vp2-tools'), term: shown('#bp-term'), scope: shown('.sc-win'), V: !document.querySelector('#tbg-virtual .cap').classList.contains('off'), R: !document.querySelector('#tbg-real .cap').classList.contains('off'), running: !!(spin2vp2.state && spin2vp2.state.running), secs: spin2vp2.state ? +spin2vp2.state.seconds : null, head: (document.querySelector('.vp2-tools-h') || {}).innerText }; });
  const s0 = await st();
  await pg.click('[data-cmd="simToggle"]'); await pg.waitForFunction(() => spin2vp2.active && spin2vp2.state && spin2vp2.state.seconds > 0.01, null, { timeout: 20000 });
  await pg.click('#vp2-scope'); await pg.waitForTimeout(700); const s1 = await st();
  await pg.click('#tbg-virtual .cap'); await pg.waitForTimeout(700); const s2 = await st(); await pg.waitForTimeout(700); const s2b = await st();
  await pg.click('#tbg-real .cap'); await pg.waitForTimeout(600); const s3 = await st();
  await pg.click('#tbg-real .cap'); await pg.waitForTimeout(600); const s4 = await st();
  await pg.click('#tbg-virtual .cap'); await pg.waitForTimeout(700); const s5 = await st();
  await pg.click('[data-cmd="simToggle"]'); await pg.waitForTimeout(900); const s6 = await st();
  await pg.click('#tbg-virtual .cap'); await pg.waitForTimeout(600); const s7 = await st();
  await pg.click('[data-cmd="simToggle"]'); await pg.waitForFunction(() => spin2vp2.active && spin2vp2.state && spin2vp2.state.seconds > 0.01, null, { timeout: 20000 }); await pg.waitForTimeout(700); const s8 = await st();
  await ev(() => spin2vp2.stop());
  check('the top bar (v238): the captions are switches - VIRTUAL dim with nothing shown; a run lights it (the panel, the Tools bar headed VIRTUAL P2 TOOLS); a click on it hides the panel, the Tools bar and the Scope window AND THE CHIP RUNS ON; REAL shows and hides the Terminal; VIRTUAL again brings its side back, the Scope too; Stop stops the chip and leaves the side shown; hidden, a new run shows it again',
    !s0.V && !s0.R && !s0.panel && s1.V && s1.panel && s1.tools && s1.scope && s1.running && /^VIRTUAL P2$/.test(s1.head) /* (v263: "VIRTUAL P2"; it was VIRTUAL P2 TOOLS) */
    && !s2.V && !s2.panel && !s2.tools && !s2.scope && s2.running && s2b.secs > s2.secs && s3.R && s3.term && !s3.V && !s3.scope && !s4.R && !s4.term
    && s5.V && s5.panel && s5.tools && s5.scope && s5.running && !s6.running && s6.V && s6.panel && s6.tools && !s7.V && !s7.panel && !s7.tools && !s7.scope && s8.V && s8.panel && s8.tools && s8.scope && s8.running && !errs.length,
    { s0, s1, s2, s2b: s2b.secs, s3, s4, s5, s6, s7, s8, errs });

  // ── AI Access: lit in the mark's colours when on; how to connect while it waits; no pane, no key left in the browser ──
  const a0 = await ev(() => { const b = document.getElementById('tb-ailink'); return { text: b.textContent, bg: getComputedStyle(b.querySelector('.bd')).fill, pic: !!b.querySelector('svg.tb-brain-pic'), box: getComputedStyle(b).borderTopWidth + ' ' + getComputedStyle(b).backgroundColor, h: b.querySelector('svg').getBoundingClientRect().height, others: [...document.querySelectorAll('#toolbar .tb-face img')].map(i => i.getBoundingClientRect().height) }; });
  await pg.click('#tb-ailink'); await pg.click('#aia-page'); await pg.waitForTimeout(900);
  const a1 = await ev(() => { const b = document.getElementById('tb-ailink'), how = document.getElementById('aia-how'); return { text: b.textContent, bg: getComputedStyle(b.querySelector('.bd')).fill, fg: getComputedStyle(b, '::before').opacity, shown: getComputedStyle(b.querySelector('.tb-brain-txt')).width, tip: b.title, label: b.getAttribute('aria-label'), how: !how.hidden && how.textContent, key: localStorage.getItem('p2-bench.anthropicKey'), pane: !!document.getElementById('aipanel') || !!document.getElementById('tb-ai') || [...document.querySelectorAll('#toolbar button')].some(x => x.textContent.trim() === 'Assistant'), mark: !!document.getElementById('tb-aimark') }; });
  await pg.click('#aia-page'); await pg.keyboard.press('Escape');
  check('AI Access (v238; v243-pre9: a brain, no box, no words to be seen, bigger than the three picture buttons beside it): grey and named "AI Access" when off; "This page" ticked, it waits in dull rose (v244-pre2: the brain is pink; dark green before) with no halo, its hover tip one short line (v243-pre12), named so for a screen reader, and the panel says how to connect an AI (the helper, the .mcpb, one page at a time); there is no Assistant pane or button, no AI OK mark, and the old API key is gone from the browser\'s storage',
    a0.text === 'AI Access' && a0.bg === 'rgb(134, 140, 152)' && a0.pic && /^0px rgba\(0, 0, 0, 0\)$/.test(a0.box) && a0.others.length === 3 && a0.others.every(h => a0.h > h + 3) && /waiting/.test(a1.text) && /waiting/.test(a1.label) && a1.bg === 'rgb(143, 63, 104)' && a1.fg === '0' && a1.tip === 'AI Access is on. Waiting for an AI to connect.' && a1.shown === '1px' && /Propeller_Bench\.mcpb/.test(a1.how || '') && /connected last/.test(a1.how || '') && /no helper is running yet/.test(a1.how || '') && a1.key === null && !a1.pane && !a1.mark, { a0, a1 });
  // (v244-pre3; Chip: "when it starts a glow cycle, it always goes to completion") the pulse ends only at the end of a cycle
  await pg.bringToFront();      // (v245: with the page not in front its animations do not turn - 0 turns, and the timer took the pulse off)
  // (lane 10) THE BRAIN IS HELD 'on' AS IT IS TAKEN OFF, NOT 5 ms LATER. The page's own state here is "not linked", and its
  // 0.7 s timer (src/ailink.js show) takes 'on' off again and again; this check put it back on a 5 ms timer of its own. When a
  // frame fell into those 5 ms the animation was ended and begun anew, and a pulse that begins anew every 0.7 s never turns:
  // "0 turns", about one run in three ALONE, which the check let pass unjudged (and on a page whose pulse ends 0.3 s late it
  // passed for that reason, one run in three). A MutationObserver puts 'on' back before the browser has drawn anything
  // without it, so the animation runs on - and a judged run must now have turned: 0 turns is a failure.
  const pu = await ev(async () => { const e = document.querySelector('#tb-ailink'), hold = new MutationObserver(() => { if (!e.classList.contains('on')) e.classList.add('on'); }); e.classList.add('on'); hold.observe(e, { attributes: true, attributeFilter: ['class'] });
    // (v245) THE TEST BROWSER MAKES FRAMES ONLY WHEN ASKED: without this loop the animation's clock lagged now and then (50 ms
    // of it in 300 ms), no turn came in 2.6 s and the timer took the pulse off - a failure of the check, not of the brain
    // (lane 10, 25 Dec 2026: FAILED BESIDE OTHERS, 2 of 9) WHAT FAILED WAS { turns: 1, after_ms: 2064 }: the page's timer had taken
    // the pulse off, not a turn of the animation. The page keeps that timer for when nothing turns (src/ailink.js: 2.6 s after
    // the last call; the turn that ends the pulse is due at most 2.0 s after it), and beside other units this browser made NO
    // FRAME for more than those 0.6 s - an animation's turn is told to the page only as a frame is made, so the timer came first,
    // as it is meant to. Such a run says nothing of the claim, either way. So every frame's time is noted, each run says its
    // longest stretch without one (gap_ms), and a run in which the frames stood for 0.3 s or more, or whose second call came
    // late, is MEASURED AGAIN (up to 12 times) - by those two alone, whatever the run's own result was. With the frames flowing
    // the numbers are certain (the arithmetic is in LANES/LANE-10-REPORT.md): one call is 1 turn, two calls are 2, each taken
    // off within the turn's own moment. That is what is held to now - more than before, when 0 turns passed unjudged. A unit
    // in which the frames never flowed fails, saying so (gap_ms).
    let frames = true; const ft = []; (function f() { if (frames) { ft.push(performance.now()); requestAnimationFrame(f); } })();
    // (counted in turns of the animation, not in milliseconds: beside other units the clock runs late)
    // one measurement: the calls made (the first at once, the others after their milliseconds), the turns counted until 'act'
    // comes off, and how long after the last turn that was. late: a later call that came after the first turn or after the
    // pulse's end (its timer ran late) - then the run was not the one meant.
    const nap = ms => new Promise(r => setTimeout(r, ms));
    const run = async calls => { let turns = 0, last = 0, off = null, at = 0, late = false, left = calls.length; const it = ev2 => { if (ev2.animationName === 'tb-brain-p' && off === null) { turns++; last = performance.now(); } }; e.addEventListener('animationiteration', it, true);
      const call = first => { if (!first && (off !== null || turns > 0)) late = true; spin2ailink.busy(); left--; };
      const t0 = performance.now(); call(true);      // ('act' is on before anything is watched: a change of the class before the first call was read as the pulse's end, with 0 turns)
      const mo = new MutationObserver(() => { if (!e.classList.contains('act') && off === null) { off = turns; at = performance.now() - last; } }); mo.observe(e, { attributes: true });
      for (const c of calls.slice(1)) setTimeout(() => call(false), c); while ((off === null || left > 0) && performance.now() - t0 < 9000) await nap(50);
      mo.disconnect(); e.removeEventListener('animationiteration', it, true);
      const t1 = performance.now(); let gap = 0, p = t0; for (const x of ft.filter(x => x > t0 && x < t1).concat(t1)) { gap = Math.max(gap, x - p); p = x; }
      for (let k = 0; k < 120 && e.classList.contains('act'); k++) await nap(50);      // (a late call has begun a pulse of its own: it runs out before the next measurement)
      return { turns: off, after_ms: Math.round(at), gap_ms: Math.round(gap), late }; };
    const fair = async calls => { let r, n = 0; do { r = await run(calls); n++; } while ((r.gap_ms >= 300 || r.late) && n < 12); r.runs = n; return r; };
    const one = await fair([0]), two = await fair([0, 600]); hold.disconnect(); frames = false; e.classList.remove('on'); return { one, two }; });
  check('the brain\'s working pulse (v244-pre3) ends only at the end of a glow cycle: one call is one whole cycle, taken off as the animation turns, and a second call 0.6 s into it carries the pulse on to the end of the next', [pu.one, pu.two].every(r => r.gap_ms < 300 && !r.late && r.after_ms < 60) && pu.one.turns === 1 && pu.two.turns === 2, pu);      // (and in some loads of the page NEITHER run turns at all - the brain is held 'on' here by force, against the page's own state, and the animation seems to start over; then nothing is judged. A BETTER CHECK would connect a real helper, as helper-checks does.)      // (v245: what is held to is that the pulse comes off AS THE ANIMATION TURNS. How many turns that is depends on the test browser's animation clock against its timers, which drift here: 0 turns - the clock stood and the timer took it off - is not judged)      // (lane 10, 25 Dec 2026: 0 TURNS IS JUDGED NOW, and the two notes before this one are history - the frames are watched, the brain is held on without the animation beginning anew, and the turns are 1 and 2 exactly: above)
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}), ctx = await b.newContext();
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 3000))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
