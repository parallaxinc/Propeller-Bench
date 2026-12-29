// Lane 9, the newcomer: the walk a person makes in the first ten minutes, as checks that can be run again.
//   node tests/newcomer/walk.js            (build first: npm run build:web; it runs alone and is not registered)
// It opens the page AS A PERSON'S BROWSER DOES - navigator.webdriver false - because under a test's browser the
// page starts differently (src/app.js: another starter program; src/help.js: Getting Started does not open), so
// no other test sees the newcomer's first page. A fresh profile each time, 1366 x 768, real mouse and keys;
// evaluate() only MEASURES. It prints a table: a line that says FAULT is a thing FINDINGS-9.md names, and turns
// to ok when a lane has cured it. This script changes nothing in the app.
const path = require('path');
const { chromium } = require('playwright');
const PAGE = 'file://' + path.resolve(__dirname, '../../dist/p2-bench.html');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rows = [];
const say = (ok, what, seen) => { rows.push([ok ? 'ok   ' : 'FAULT', what, seen]); };

(async () => {
  const browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'], args: ['--disable-blink-features=AutomationControlled'] });
  const fresh = async (w = 1366, h = 768) => { const ctx = await browser.newContext({ viewport: { width: w, height: h } }); const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); await p.goto(PAGE); const t0 = Date.now(); await p.waitForSelector("#gs-win", { timeout: 8000 }).catch(() => {}); p.guideAfter = Date.now() - t0; await sleep(600); return p; };
  const box = (p, sel, text) => p.evaluate(([sel, text]) => { const e = [...document.querySelectorAll(sel)].find(e => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden" && (!text || e.innerText.trim() === text)); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, t: e.innerText }; }, [sel, text || '']);
  const press = async (p, sel, text, o) => { const b = await box(p, sel, text); if (!b) throw new Error('not on the screen: ' + sel + ' ' + (text || '')); await p.mouse.move(b.x + b.w / 2, b.y + b.h / 2, { steps: 5 }); await p.mouse.click(b.x + b.w / 2, b.y + b.h / 2, o); await sleep(500); return b; };
  const over = (a, b) => { if (!a || !b) return 0; const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return w > 0 && h > 0 ? w * h / (a.w * a.h) : 0; };
  const pct = v => Math.round(v * 100) + '%';

  // 1. the first open
  let p = await fresh();
  const gs = await box(p, '#gs-win');
  const tabs = await p.evaluate(() => [...document.querySelectorAll('.tab .tab-name')].map(e => e.innerText).join(', '));
  say(!!gs, 'Getting Started opens by itself on the first visit', gs ? 'after ' + p.guideAfter + ' ms, at ' + Math.round(gs.x) + ',' + Math.round(gs.y) + ' ' + Math.round(gs.w) + 'x' + Math.round(gs.h) : 'not open');
  say(tabs === 'blink.spin2, blink.spin', 'the two starter programs are the tabs', tabs);
  say(gs && gs.w <= 1366 * 0.4, 'the guide leaves the app most of a laptop\'s page (at most 40% of 1366)', gs ? pct(gs.w / 1366) + ' of the width' : '-');

  // 1b. Esc leaves the one thing on top (rule A): a menu's Esc is not the guide's
  await press(p, '.tb-menu-btn'); await p.keyboard.press('Escape'); await sleep(300);
  say(await p.evaluate(() => window.spin2help.isOpen), 'one Esc closes the File menu and leaves the guide open', (await p.evaluate(() => window.spin2help.isOpen)) ? 'the guide is still open' : 'the guide closed with the menu');
  // 1c. F9, which step 2 offers, with the keyboard where a reader has it: in the guide
  await p.mouse.click(1000, 600); await p.keyboard.press('F9'); await sleep(1200);
  const f9 = (await box(p, '.tb-sim')).t.trim();
  say(/Stop/.test(f9), 'step 2\'s "(or press F9)" works with the keyboard in the guide window', 'after F9 the button still reads "' + f9 + '"');
  if (/Stop/.test(f9)) { await press(p, '.tb-sim'); await sleep(500); }
  // 2. topic 1, step 2 and 3: Run, and the panel the step speaks of
  await press(p, '.tb-sim'); await sleep(1200);
  const pins = await box(p, '.vp2-main');
  const gs2 = await box(p, '#gs-win');
  say(over(pins, gs2) < 0.1, 'after Run P2 the guide does not stand on the pins it tells you to look at', pct(over(pins, gs2)) + ' of the pins pane is under the guide');
  const shows = await p.evaluate(() => [...document.querySelectorAll('#gs-win a.gs-show')].map(a => { const r = a.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }));
  await p.mouse.click(shows[1][0], shows[1][1]); await sleep(500);
  const ring = await box(p, '.gs-ring'), gs3 = await box(p, '#gs-win');   // the guide may have moved off what is ringed
  say(ring && over(ring, gs3) < 0.05, 'step 3\'s ring is not drawn across the guide itself', ring ? pct(over(ring, gs3)) + ' of the ring lies on the guide' + (gs3.y !== gs2.y || gs3.h !== gs2.h ? ' (the guide moved out of its way: now ' + Math.round(gs3.w) + ' x ' + Math.round(gs3.h) + ')' : '') : 'no ring');
  // 3. step 4: "click Run P2 again"
  const runBtn = await box(p, '.tb-sim');
  const step4 = await p.evaluate(() => { const st = window.spin2help.topics[0].steps[3]; return String(Array.isArray(st) ? st[0] : st).replace(/<[^>]+>/g, ''); });
  say(/Run P2/.test(runBtn.t) || /Stop P2.*Run P2|Restart/.test(step4), 'step 4 can be done as written while the program runs (the button reads "' + runBtn.t.trim() + '")', 'the step: "' + step4.slice(0, 90) + '"');
  // 4. step 5 / topic 4: the Scope the guide has you open
  await press(p, '.tb-sim'); await press(p, '.tb-sim'); await sleep(1000);
  await press(p, 'button', 'Scope…').catch(() => press(p, 'button', 'Scope...')); await sleep(900);
  const scope = await p.evaluate(() => { const w = [...document.querySelectorAll('.sc-win')].find(w => w.getClientRects().length && w.id !== "gs-win"); if (!w) return null; const r = w.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, docked: w.classList.contains('docked') }; });
  const gs4 = await box(p, '#gs-win');
  say(scope && over(scope, gs4) < 0.25, 'the Scope opens where it can be seen with the guide open', scope ? pct(over(scope, gs4)) + ' of it is under the guide' + (scope.docked ? ' (it opens docked)' : '') : 'no Scope');
  // 5. the stopped panel's words
  await press(p, '.tb-sim'); await sleep(700);
  const idle = await p.evaluate(() => document.querySelector('#vp2') ? document.querySelector('#vp2').innerText : '');
  say(!/Press Virtual P2 \(or Run\)/.test(idle), 'the stopped panel names the button as the top bar does (Run P2)', (idle.match(/Press [^.]*\./) || ['-'])[0]);
  say(!(/NOT RUNNING/.test(idle) && /running in real time/.test(idle)), 'a stopped run is not also called "running in real time"', /running in real time/.test(idle) ? 'NOT RUNNING beside "running in real time"' : 'fine');
  // 6. Values on the P2 starter
  await press(p, '.tb-sim'); await sleep(1200); await press(p, 'button', 'Values'); await sleep(900);
  const boxes = await p.evaluate(() => ((window.editor && window.editor._valRects) || []).length);   // the boxes are painted, not elements: the editor keeps their places
  const why = await p.evaluate(() => (document.body.innerText.match(/nothing to show[^\n]*|no variables? in this[^\n]*/i) || [''])[0]);
  say(boxes > 0, 'Values shows a value on the starter program the guide gave (blink.spin2)', boxes + ' boxes' + (boxes ? '' : ' (the P2 starter has no variable)') + (boxes ? '' : why ? '; the page now says: "' + why + '"' : '; and no word why'));   // (a count of 0 with words why is still a fault of the walk: the step has nothing to show)
  await p.context().close();

  // 7. the docked guide
  p = await fresh();
  // since v261 the guide opens docked on a first visit: press Dock only if it floats (a press on a docked one floats it)
  if (!(await p.evaluate(() => document.querySelector('#gs-win').classList.contains('docked')))) await press(p, '#gs-win .dock-btn');
  const dk = await box(p, '#gs-win');
  say(dk.w <= 1366 * 0.4, 'docked, the guide takes at most 40% of 1366', Math.round(dk.w) + ' px = ' + pct(dk.w / 1366) + '; the code is left ' + Math.round((await box(p, '#editor')).w) + ' px');
  const grip = await box(p, '#dock-grip');
  await p.mouse.move(grip.x + 3, 300); await p.mouse.down(); await p.mouse.move(930, 300, { steps: 12 }); await p.mouse.up(); await sleep(500);
  const x = await box(p, '#gs-win .x'), nx = await box(p, '#gs-win .gs-next');
  say(x && x.x + x.w <= 1366 && nx && nx.x + nx.w <= 1366, 'a docked guide made 430 px wide keeps its Close and Next on the screen', 'Close ends at x=' + Math.round(x.x + x.w) + ', Next at x=' + Math.round(nx.x + nx.w) + ' of 1366');
  await p.context().close();

  // 8. "follows the file in front" (topic 2's note, topic 9)
  p = await fresh();
  await press(p, '#gs-win .x');
  await press(p, '.tab .tab-name', 'blink.spin');
  const chip = await p.evaluate(() => { const e = document.querySelector('.brand-chip'); return e ? e.innerText.trim() : '?'; });
  const front = await p.evaluate(() => (JSON.stringify(window.spin2help.topics).replace(/<[^>]+>/g, '').match(/[^."]*(follows the file in front|program in front is for|file in front makes)[^."]*/) || [''])[0]);
  say(chip === 'P1' || !front, 'the guide and the app agree on which file is built (blink.spin in front: the mark reads ' + chip + ')', front ? 'the guide still says: "' + front.trim() + '"' : 'the guide says the TOP file');
  // 9. an empty top file
  await p.keyboard.press('Control+KeyM').catch(() => {});
  await p.keyboard.press('Escape');
  await press(p, '.tb-menu-btn', 'File ▾').catch(() => press(p, '.tb-menu-btn'));
  await press(p, 'button, .menu-item, [role="menuitem"]', 'New .spin (P1)'); await sleep(500);
  await press(p, '.tab .tab-name', 'blink.spin');
  await press(p, '.tb-sim'); await sleep(1500);
  const msg = await p.evaluate(() => (document.body.innerText.match(/Untitled\.spin: [^\n]*|This file is empty[^\n]*/) || ['(nothing said)'])[0]);
  say(/empty/i.test(msg), 'Run with an empty top file says the file is empty (and that it, not the tab in front, is the top file)', msg);
  await p.context().close();

  // 10. a program written from nothing (the first hour's first task)
  p = await fresh();
  await press(p, '#gs-win .x');
  await press(p, '.tb-menu-btn', 'File \u25be').catch(() => press(p, '.tb-menu-btn'));
  await press(p, 'button, .menu-item, [role="menuitem"]', 'New .spin2 (P2)'); await sleep(400);
  await p.keyboard.type('pub go()\n  repeat\n  pintogle(56)\nwaitms(250)', { delay: 10 });
  await press(p, '#tb-compile'); await sleep(1200);
  const head = await p.evaluate(() => document.getElementById('bp-status').innerText.replace(/\s+/g, ' ').trim());
  say(/Untitled\S* \u2014 1 error/.test(head), 'a new file written from nothing is the one Compile compiles (it has a mistake in it)', 'Compile says: ' + head.slice(0, 150));
  // 11. a hover with markup in it
  await press(p, '.tb-sim'); await sleep(1200);
  const sp = await p.evaluate(() => { const s = document.querySelector('#vp2-speed'); let n = s; while (n && !n.getAttribute('title')) n = n.parentElement; return n ? n.getAttribute('title') : ''; });
  say(!/data-|=|<|>/.test(sp), 'the hover of Speed is words only', '"' + sp + '"');
  say(p.errs.length === 0, 'no error on the page in the whole walk', p.errs.join(' | ') || 'none');
  await browser.close();

  const w = Math.max(...rows.map(r => r[1].length));
  console.log('\nTHE NEWCOMER\'S WALK (1366 x 768, a fresh profile, a person\'s browser)\n');
  for (const r of rows) console.log(r[0] + '  ' + r[1].padEnd(w) + '  | ' + r[2]);
  console.log('\n' + rows.filter(r => r[0] === 'FAULT').length + ' of ' + rows.length + ' are faults a newcomer meets. See LANES/FINDINGS-9.md.');
})().catch(e => { console.error('THE WALK STOPPED: ' + e.message); for (const r of rows) console.log(r.join('  ')); process.exit(1); });
