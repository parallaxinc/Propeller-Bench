// The { scope } block (v185): a program carries the Scope's settings in its source. The block sets the Scope when the
// program is run (and opens its window) and when it is edited; the window writes its changes back into the block;
// "Source" puts one into a program that has none.
// Called from run.js; also alone: node tests/scope-block-checks.js
const path = require('path');
module.exports = async function scopeBlockChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const perr = []; pg.on('pageerror', e => perr.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2 && window.spin2project && window.spin2scope && window.Scope);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  // ── the words ──
  const w = await e(() => {
    const b = Scope.findBlock("' a program\n{ scope\n  ch1 P16 1V/div pos -3   ' the pin\n  ch3 dac 300mV, pos 1.5\n  time 150us/div\n  trig ch3 falling 1.2V pre 20% normal\n  wibble 3\n  ch2 P99\n}\nPUB go()\n");
    const p = Scope.parseBlock(b.text), again = Scope.parseBlock(Scope.findBlock(Scope.formatBlock(p.cfg, b.text)).text);
    return { p, text: Scope.formatBlock(p.cfg, b.text), same: JSON.stringify(again.cfg) === JSON.stringify(p.cfg), none: Scope.findBlock('PUB go()\n  repeat\n') || Scope.findBlock("' see the { scope } block\nPUB go()\n"), two: !!Scope.findBlock('{{ Scope\n ch1 3\n}}') };
  });
  const c = w.p.cfg;
  check('scope block, the words: channels by pin or node, volts / div and time / div to the nearest step (300 mV -> 200 mV... 500, 150 us -> 100 or 200), pos in divisions, the trigger\'s channel, edge, level, pre and mode; unnamed channels off; what is wrong is listed; written out and read again it is the same, and a line keeps its note',
    c.ch[0].on && c.ch[0].pin === 16 && c.ch[0].vdiv === 1 && c.ch[0].off === 3 && !c.ch[1].on && c.ch[2].on && c.ch[2].pin === 'dac' && (c.ch[2].vdiv === 0.2 || c.ch[2].vdiv === 0.5) && Math.abs(c.ch[2].off + 1.5 * c.ch[2].vdiv) < 1e-9 && !c.ch[3].on
    && (c.tdiv === 100e-6 || c.tdiv === 200e-6) && c.trig.ch === 2 && c.trig.edge === 'fall' && c.trig.level === 1.2 && c.pre === 20 && c.mode === 'normal'
    && w.p.errors.length === 2 && /wibble/.test(w.p.errors[0]) && /P99/.test(w.p.errors[1]) && w.same && /ch1 +P16 +1V\/div +pos -3 +' the pin/.test(w.text) && /trigger +ch3 falling 1\.2V +pre 20 +normal/.test(w.text) && w.none === null && w.two, w);
  // ── a run sets the Scope and opens it ──
  const PROG = n => `{ scope
  ch1      P4      2V/div     pos -2           ' the square wave
  ch2      P5      1V/div     pos 1
  time     ${n}/div
  trigger  ch1 falling 1V  pre 30  normal
}
CON _clkfreq = 20_000_000
PUB go()
  repeat
    pintoggle(4)
    waitus(50)
`;
  await e(() => { const db = document.getElementById('bp-debug'); if (db.checked) db.click(); spin2scope.set({ ch: [{ on: true, pin: 0, vdiv: 0.5, off: 1.65 }, { on: false }, { on: true, pin: 9 }, { on: false }], tdiv: 1e-3, trig: { ch: 0, edge: 'rise', level: 1.65 }, pre: 50, mode: 'auto' }); spin2scope.close(); });
  await e(t => spin2project.openFile({ name: 'sq.spin2' }, new TextEncoder().encode(t), { asTop: true }), PROG('20us'));
  await e(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.seconds > 0.002, null, { timeout: 30000 });
  await pg.waitForFunction(() => spin2scope.capture && spin2scope.capture.trig !== null, null, { timeout: 15000 }).catch(() => {});
  const r1 = await e(() => ({ cfg: spin2scope.config, open: spin2scope.open_, trig: spin2scope.capture && spin2scope.capture.trig !== null, pin: document.querySelector('#sc-win .sc-row[data-i="0"] .sc-pin').value, off: document.querySelector('#sc-win .sc-row[data-i="0"] .sc-off').value, src: !!document.querySelector('#sc-win .sc-src') }));
  check('scope block, a run: Simulate takes the block\'s settings over whatever the Scope had (CH1 P4 2 V/div at -2, CH2 P5, CH3 off, 20 us/div, falling 1 V, pre 30, normal), opens the window with them, and it triggers',
    r1.open && r1.trig && r1.cfg.ch[0].pin === 4 && r1.cfg.ch[0].vdiv === 2 && r1.cfg.ch[0].off === 4 && r1.cfg.ch[1].on && r1.cfg.ch[1].pin === 5 && r1.cfg.ch[1].off === -1 && !r1.cfg.ch[2].on && r1.cfg.tdiv === 20e-6 && r1.cfg.trig.edge === 'fall' && r1.cfg.trig.level === 1 && r1.cfg.pre === 30 && r1.cfg.mode === 'normal' && r1.pin === 'P4' && r1.off === '-2' && r1.src && !perr.length, { r1, perr });
  // ── the window writes into the block ──
  await e(() => { const q = s => document.querySelector('#sc-win ' + s); const t = q('.sc-tdiv'); t.value = String(50e-6); t.dispatchEvent(new Event('change'));
    const v = q('.sc-row[data-i="1"] .sc-vdiv'); v.value = '0.5'; v.dispatchEvent(new Event('change')); const o = q('.sc-row[data-i="2"] .sc-on'); o.checked = true; o.dispatchEvent(new Event('change')); });
  await pg.waitForTimeout(600);
  const r2 = await e(() => ({ text: spin2project.top.buf.text, cfg: spin2scope.config, n: document.querySelectorAll('#sc-win').length }));
  check('scope block, from the window: time / div, a channel\'s volts / div and a channel switched on are written into the block (its notes kept, the program below untouched, the position kept in divisions), and the Scope is not set again by its own writing',
    /time +50us\/div/.test(r2.text) && /ch2 +P5 +500mV\/div +pos 1\n/.test(r2.text) && /ch1 +P4 +2V\/div +pos -2 +' the square wave/.test(r2.text) && /ch3 +P2 +500mV\/div +pos -3\.3\n/.test(r2.text) && /\}\nCON _clkfreq = 20_000_000\nPUB go\(\)/.test(r2.text) && (r2.text.match(/\{ scope/g) || []).length === 1 && r2.cfg.tdiv === 50e-6 && r2.n === 1, r2);
  // ── editing the block sets the Scope; nonsense is said ──
  await e(() => { const t = spin2project.top.buf.text.replace(/time +50us\/div/, 'time     2ms/div').replace('falling 1V', 'either 2.5V'); window.editor.setText(t); });
  await pg.waitForTimeout(700);
  const r3 = await e(() => spin2scope.config);
  await e(() => { window.editor.setText(spin2project.top.buf.text.replace(/time +2ms\/div/, 'time     fast')); }); await pg.waitForTimeout(700);
  const st = await e(() => { const el = document.querySelector('#build-status, .build-status, #status'); return (window.spin2build && spin2build.statusText) || (el && el.textContent) || document.body.innerText.match(/\{ scope \} block:[^\n]*/)?.[0] || ''; });
  check('scope block, edited: changing the block\'s time and trigger sets the Scope at once (2 ms/div, either edge, 2.5 V); a setting that cannot be read is named in the status line',
    r3.tdiv === 2e-3 && r3.trig.edge === 'either' && r3.trig.level === 2.5 && /scope \} block: time: "fast"\?/.test(st), { tdiv: r3.tdiv, trig: r3.trig, st });
  // ── a program without a block leaves the Scope alone; Source gives it one ──
  await e(() => spin2project.openFile({ name: 'plain.spin2' }, new TextEncoder().encode('CON _clkfreq = 20_000_000\nPUB go()\n  repeat\n    pintoggle(7)\n    waitus(20)\n'), { asTop: true }));
  await e(() => spin2scope.set({ tdiv: 5e-6, ch: [{ on: true, pin: 7, vdiv: 1, off: 2 }, { on: false }, { on: false }, { on: false }], trig: { ch: 0, edge: 'rise', level: 1.5 }, pre: 40, mode: 'auto' }));
  await e(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.seconds > 0.001, null, { timeout: 30000 });
  const r4 = await e(() => ({ cfg: spin2scope.config, text: spin2project.top.buf.text }));
  await e(() => document.querySelector('#sc-win .sc-src').click()); await pg.waitForTimeout(500);
  const r5 = await e(() => spin2project.top.buf.text);
  check('scope block, none: a program without one leaves the Scope as it was and is not written to; the window\'s Source button puts a block with the present settings at its top',
    r4.cfg.tdiv === 5e-6 && r4.cfg.ch[0].pin === 7 && !/scope/.test(r4.text) && /^\{ scope[^\n]*\n  ch1 +P7 +1V\/div +pos -2\n  time +5us\/div\n  trigger +ch1 rising 1\.5V +pre 40 +auto\n\}\nCON _clkfreq/.test(r5) && !perr.length, { tdiv: r4.cfg.tdiv, r5: r5.slice(0, 300), perr });
  // ── an example brings its Scope ──
  const EX = require('../src/bb-examples.js'), all = [...EX, ...EX.P1].map(v => ({ file: v.file, text: v.text }));
  const ex = await e(list => list.filter(v => /\{ scope/.test(v.text)).map(v => { const p = Scope.parseBlock(Scope.findBlock(v.text).text); return [v.file, p.errors.length, p.cfg.ch.filter(c => c.on).length]; }), all);
  check('scope block, the examples: seven breadboard examples carry one (the PWM filter, the Schmitt oscillator, the boost converter; the P1\'s duty DAC, transistor, boost converter and sample-and-hold), each read without a complaint',
    ex.length === 7 && ex.every(v => v[1] === 0 && v[2] >= 1) && ['bb_pwm_filter.spin2', 'bb_schmitt_osc.spin2', 'bb_smps_boost.spin2', 'bb_duty_dac.spin', 'bb_transistor_leds.spin', 'bb_boost.spin', 'bb_sample_hold.spin'].every(f => ex.some(v => v[0] === f)), ex);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1500, height: 950 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 1500))); };
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } finally { await b.close(); }
  console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
