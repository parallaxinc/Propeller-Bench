// (v252) REAL I/O UNDER WAY: the effect around the status line while a transfer to or from a real board is going on
// (src/iofx.js). Chip, 14 Dec 2026: "animated squigly green lines emanating from the serial message area ... not
// necessary for terminal activity, but definitely for things like downloading and programming"; "about 5 times larger";
// on a light theme "ripples on a pond ... and then gently stills when the download is over".
// Called from run.js; also alone: node tests/iofx-checks.js
const path = require('path');
module.exports = async function iofxChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.addInitScript({ path: path.join(__dirname, 'fake-p2.js') });
  await pg.addInitScript(() => { window.__fakeP2.granted = true; });
  await pg.goto(DIST); await pg.waitForFunction(() => window.spin2ioFx && window.spin2download && window.PropellerBench && window.spin2build);
  // the switch, watched: download.js calls window.spin2ioFx(true / false)
  await pg.evaluate(() => { const f = window.spin2ioFx; window.__fx = []; window.spin2ioFx = Object.assign(on => { window.__fx.push(on ? 1 : 0); return f(on); }, f); });
  await pg.evaluate(() => PropellerBench.open('fx.spin2', "CON _clkfreq = 200_000_000\nPUB go()\n  debug(\"hello\")\n  repeat\n", { top: true, replace: true }));
  // (watched every frame while it is on: a quick load can start and end between two samples)
  await pg.evaluate(() => { window.__fxMax = 0; const look = () => { const s = window.spin2ioFx.state(); if (s.on) window.__fxMax = Math.max(window.__fxMax, s.lines); requestAnimationFrame(look); }; requestAnimationFrame(look); });
  await pg.evaluate(() => spin2download.loadRam()); await pg.waitForTimeout(1200);
  const seen = [{ on: true, lines: await pg.evaluate(() => window.__fxMax) }];
  const a = await pg.evaluate(() => ({ calls: window.__fx.slice(), st: window.spin2ioFx.state(), cv: (document.getElementById('io-fx') || {}).style && document.getElementById('io-fx').style.display }));
  const busy = seen.filter(s => s.on && s.lines >= 10);
  check('a download to a real board (Load RAM, the fake board) switches the effect on as the transfer starts and off as it ends: lines squirm around the status line meanwhile (on, ten and more), and after it the drawing stops and its canvas is hidden',
    a.calls[0] === 1 && a.calls[a.calls.length - 1] === 0 && busy.length >= 1 && !a.st.on && a.st.level === 0 && a.cv === 'none', { calls: a.calls, busy: busy.length, st: a.st, cv: a.cv });
  // the Terminal's traffic is not a transfer: typing and the program's text leave it off
  await pg.evaluate(() => { window.__fx.length = 0; const t = document.getElementById('term-out'); t.focus(); });
  await pg.keyboard.type('abc'); await pg.waitForTimeout(600);
  const t = await pg.evaluate(() => window.__fx.slice());
  check('the Terminal\'s own traffic (keys typed, the program\'s text) does not switch it on', t.length === 0, t);
  // the dark theme: lines reach up to 20 character widths; on and off fade in 0.3 s
  const dark = await pg.evaluate(async () => { spin2build.setStatus('Programming the flash: sector 3 of 10', 'busy'); spin2ioFx.reset(); window.spin2ioFx(true); await new Promise(r => setTimeout(r, 900));
    const s = spin2ioFx.state(), cv = document.getElementById('io-fx').getBoundingClientRect(), st = document.getElementById('bp-status').getBoundingClientRect();
    window.spin2ioFx(false); await new Promise(r => setTimeout(r, 700)); return { s, after: spin2ioFx.state(), reach: Math.round(st.top - cv.top), fps: s.frames }; });
  check('the dark theme: green lines from the message - its canvas reaches well past the line (about 20 character widths above it), and they fade away when it ends',
    dark.s.on && dark.s.lines >= 10 && dark.reach >= 120 && dark.after.level === 0 && !dark.after.on, dark);
  // the light theme: ripples on a pond, the message bobbing; when it ends the ripples already out roll on and the pond stills
  const light = await pg.evaluate(async () => {
    document.documentElement.classList.add('app-light'); spin2ioFx.reset(); window.spin2ioFx(true); await new Promise(r => setTimeout(r, 1300));
    const st = document.getElementById('bp-status'), on = { ...spin2ioFx.state(), tf: st.style.transform };
    window.spin2ioFx(false); await new Promise(r => setTimeout(r, 500)); const soon = { ...spin2ioFx.state(), tf: st.style.transform };
    await new Promise(r => setTimeout(r, 3200)); const late = { ...spin2ioFx.state(), tf: st.style.transform, cv: document.getElementById('io-fx').style.display };
    document.documentElement.classList.remove('app-light'); return { on, soon, late }; });
  check('the light theme: ripples roll out from the message and it bobs; when the transfer ends the ripples already out roll on and the bobbing eases off (half a second later both are still there), and the pond is still a few seconds later, the message back in place',
    light.on.rings >= 2 && light.on.lines === 0 && /translate/.test(light.on.tf) && light.soon.rings >= 1 && light.soon.calm > 0 && light.late.rings === 0 && light.late.calm === 0 && light.late.tf === '' && light.late.cv === 'none', light);
  check('no page errors', !errs.length, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  process.env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  const { chromium } = require('playwright'); const b = await chromium.launch(); const ctx = await b.newContext();
  let fails = 0; const check = (name, ok, info) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) { fails++; console.log('   ', JSON.stringify(info).slice(0, 1500)); } };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check);
  await b.close(); process.exit(fails ? 1 : 0);
})();
