// (v242-pre8) ADD-ON STATUS AND NOTES. Chip, 8 Dec 2026: "Add-ons need to carry internal state variables, so that the AI
// writing code for the P1/P2 can know whether the attached add-on is in the state it should be in, long before some
// eventual progress would be indicated over an I/O pin response from the add-on." - and of requiring them: "I don't
// think we need to make them a requirement, but any new add-on is going to have them."
// An add-on declares status: { NAME: { is, values, get(state) } }; the simulator reads it after every call, logs each
// change with its time and each { note } the add-on answers; an AI reads the status at any time, the log, and checks them.
// Called from run.js; also alone: node tests/status-checks.js
const path = require('path'), fs = require('fs'), os = require('os');
module.exports = async function statusChecks(ctx, DIST, check) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-status-')), bench = require(path.join(__dirname, '..', 'tools', 'bench-headless.js')).create({ dir }), VA = require('../src/addons.js');
  const AD = n => fs.readFileSync(path.join(__dirname, 'addons', n), 'utf8'), GATE = fs.readFileSync(path.join(__dirname, 'fixtures', 'gate_test.addon.txt'), 'utf8');      // (v250: a test's own add-on, kept out of tests/addons, which is what Add-ons.zip carries)
  const P1H = 'CON _clkmode = xtal1 + pll16x\n    _xinfreq = 5_000_000\n', P2H = 'CON _clkfreq = 20_000_000\n';

  // ── 1. the whole way, both chips: a small lock (gate_test.addon.txt) - three clocks with EN low open it ──
  { const put = await bench.tool('addon', { action: 'put', source: GATE }), use = await bench.tool('addon', { action: 'use', name: 'gate' }), R = {};
    // the program: one clock while EN is still high (a mistake: noted), then EN low and four clocks (the fourth: noted, it is open)
    const p2 = '{ addon gate G CLK=P0 EN=P1 OUT=P2 }\n' + P2H + 'PUB go()\n  pinh(1)\n  pinl(0)\n  pinh(0)\n  pinl(0)\n  waitms(1)\n  pinl(1)\n  repeat 4\n    pinh(0)\n    pinl(0)\n    waitms(1)\n  repeat\n';
    const p1 = '{ addon gate G CLK=P0 EN=P1 OUT=P2 }\n' + P1H + 'PUB go\n  outa[1]~~\n  dira[0..1]~~\n  outa[0]~~\n  outa[0]~\n  waitcnt(clkfreq/1000 + cnt)\n  outa[1]~\n  repeat 4\n    outa[0]~~\n    outa[0]~\n    waitcnt(clkfreq/1000 + cnt)\n  repeat\n';
    const EXP = [{ addon: 'G', status: 'phase', is: 'open' }, { addon: 'G', status: 'count', min: 3, max: 3 }, { addon: 'G', status: 'phase', reaches: 'counting', by_s: 1 }, { addon: 'G', note: 'EN high' }, { addon: 'G', status: 'phase', is: 'locked', at_s: 0 },
      { addon: 'G', notes: 0 }, { addon: 'G', status: 'phase', is: 'locked' }, { addon: 'G', status: 'count', reaches: 9 }, { addon: 'G', status: 'nope', is: 1 }, { addon: 'nobody', status: 'phase', is: 1 }];
    for (const chip of ['p2', 'p1']) { const r = await bench.tool('test_program', { source: chip === 'p2' ? p2 : p1, chip, clocks: chip === 'p2' ? 20e6 * 0.03 : 80e6 * 0.02, expect: EXP }), a = (r.addons || [])[0] || {};
      const q = await bench.tool('inspect_run', { what: 'addon', name: 'G' }), two = (q.history || []).find(h => h.name === 'count' && h.to === 2) || {}, mid = await bench.tool('inspect_run', { what: 'addon', name: 'g', at_s: two.t, from_s: two.t, max: 2 });
      const ck = await bench.tool('check_run', { expect: [{ addon: 'G', status: 'count', is: 2, at_s: two.t }, { addon: 'G', status: 'count', is: 3, at_s: two.t }] });
      R[chip] = { e: r.error || r.addonsBlockErrors || null, status: a.status, notes: (a.notes || []).map(n => n.note), hist: a.history, ex: (r.expect.results || []).map(x => (x.ok ? 'ok ' : 'NO ') + (x.problem || x.expected + ' | ' + x.measured)), passed: r.expect.passed, failed: r.expect.failed,
        log: (q.history || []).map(h => h.note ? 'note ' + h.note : h.name + ' ' + h.from + '>' + h.to).join('; '), declared: (q.declared || []).map(d => d.name + (d.values ? ':' + d.values.join('/') : '')).join(' '), ordered: (q.history || []).every((h, i, L) => !i || h.t >= L[i - 1].t),
        mid: mid.status, midN: (mid.history || []).length, midMore: mid.more, ck: ((ck.expect && ck.expect.results) || []).map(x => x.ok) }; }
    const ok = q => q && !q.e && q.status && q.status.phase === 'open' && q.status.count === 3 && q.notes.length === 2 && /EN high: ignored/.test(q.notes[0]) && /already open/.test(q.notes[1]) && q.hist && q.hist.notes === 2 && q.hist.changes >= 5
      && q.passed === 5 && q.failed === 5 && q.ex.slice(0, 5).every(x => /^ok /.test(x)) && /NO G makes no notes \| 2 notes - at .*s: a clock edge with EN high: ignored; at .*already open/.test(q.ex[5]) && /NO G's phase is "locked" at the end \| "open"/.test(q.ex[6])
      && /NO G's count reaches 9 \| never: it was 0 -> 1 -> 2 -> 3/.test(q.ex[7]) && /G has no status called nope \(it has: phase, count\)/.test(q.ex[8]) && /no add-on on the board is called nobody \(there: G\)/.test(q.ex[9])
      && /phase locked>counting; count 0>1; count 1>2; phase counting>open; count 2>3; note already open/.test(q.log) && q.declared === 'phase:locked/counting/open count' && q.ordered
      && q.mid && q.mid.phase === 'counting' && q.mid.count === 2 && q.midN === 2 && q.midMore >= 1 && q.ck[0] === true && q.ck[1] === false;
    check('ADD-ON STATUS AND NOTES (v242-pre8; Chip, 8 Dec 2026: "Add-ons need to carry internal state variables, so that the AI writing code for the P1/P2 can know whether the attached add-on is in the state it should be in, long before some eventual progress would be indicated over an I/O pin"), on the Virtual P2 and the Virtual P1 alike. An add-on declares status: { phase: { is, values }, count: { is, get } } and answers { note } when it ignores something; the simulator reads the status after every call into it and logs each change and each note with its time. A lock that three clocks open: the test run\'s result has its status now (phase open, count 3), its two notes (a clock with EN high, a clock when already open) and the log\'s size; inspect_run what addon gives the declared variables, every change in order (locked>counting, 0>1, 1>2, counting>open, 2>3) with the notes among them, the status AS IT WAS at a time in the middle (counting, 2) and the log from there, cut to the number asked; and expect checks them - is, min / max, reaches by a time, at a time, a note with some text in it: passed - and says what was measured where it fails: the notes it did make with their times, the value it has, the values it went through ("never: it was 0 -> 1 -> 2 -> 3"), the variables it does have, the add-ons there are. addon use lists the variables',
      put && !put.error && ok(R.p2) && ok(R.p1) && use.status && use.status.map(x => x.name).join() === 'phase,count' && /test_program/.test(use.statusNote || ''), { put: put && put.error, R, use: use && use.status }); }

  // ── 2. the add-ons that come with the app have status and notes, and are checked by them ──
  { const R = {}; for (const f of ['74HC595', 'NCV7724B', 'leds', 'motor', 'keypad4x4']) { const r = await bench.tool('addon', { action: 'put', source: AD(f + '.addon.txt') }); if (!r || r.error || (r.warnings || []).some(w => /no status/.test(w))) R['put ' + f] = r; }
    const run = async (src, chip, clocks, expect, extra) => { const r = await bench.tool('test_program', { source: src, chip, clocks, expect, ...(extra || {}) }); return { e: r.error || r.addonsBlockErrors || null, a: (r.addons || [])[0] || {}, ex: r.expect && (r.expect.results || []).map(x => x.ok), all: r }; };
    // the 74HC595: its demo ($A5 shifted in and latched), by its status alone - on both chips
    for (const [chip, file, clocks] of [['p2', '74HC595_LEDs_demo.spin2', 20e6 * 0.1], ['p1', '74HC595_LEDs_demo.spin', 80e6 * 0.1]]) {
      const r = await run(AD(file), chip, clocks, [{ addon: '74HC595', status: 'outputs', is: 0xA5 }, { addon: '74HC595', status: 'register', is: 0xA5 }, { addon: '74HC595', status: 'since', is: 0 }, { addon: '74HC595', status: 'since', reaches: 8 }, { addon: '74HC595', status: 'enabled', is: true }, { addon: '74HC595', notes: 0 }]);
      R['595 ' + chip] = { e: r.e, ex: r.ex, st: r.a.status }; }
    // the NCV7724B: a good frame, then a frame of 12 clocks (ignored: noted), then a frame with EN low (asleep: noted)
    { const frame = (n, v) => `  pinl(8)\n  repeat i from ${n - 1} to 0\n    pinw(10, (${v} >> i) & 1)\n    pinh(9)\n    pinl(9)\n  pinh(8)\n`;
      const src = '{ breadboard\n  r m1 m2 60\n}\n{ addon NCV7724B CSB=P8 SCLK=P9 SI=P10 SO=P11 EN=P12 PWM1=P13 PWM2=P14 OUT1..OUT8=m1 vs=24 }\n' + P2H + 'PUB go() | i\n  pinh(8)\n  pinl(9)\n  pinh(12)\n  waitms(1)\n' + frame(16, '$0182') + '  waitms(2)\n' + frame(12, '$0FFF') + '  waitms(1)\n  pinl(12)\n  waitms(1)\n' + frame(16, '$0182') + '  repeat\n';
      const r = await run(src, 'p2', 20e6 * 0.05, [{ addon: 'NCV7724B', status: 'frames', is: 1 }, { addon: 'NCV7724B', status: 'last', reaches: '$0182' }, { addon: 'NCV7724B', status: 'driving', reaches: 'HL------' }, { addon: 'NCV7724B', status: 'frame', reaches: 16 }, { addon: 'NCV7724B', note: 'a frame of 12 clocks ignored' }, { addon: 'NCV7724B', note: 'while EN is low' }, { addon: 'NCV7724B', status: 'awake', is: false }, { addon: 'NCV7724B', status: 'driving', is: '--------' }]);
      const q0 = await bench.tool('inspect_run', { what: 'addon', name: 'NCV7724B' }), t1 = ((q0.history || []).find(h => h.name === 'frames' && h.to === 1) || {}).t, q = await bench.tool('inspect_run', { what: 'addon', name: 'NCV7724B', at_s: t1 + 0.0005 });      // (half a millisecond after its first frame)
      R.ncv = { e: r.e, ex: r.ex, notes: (r.a.notes || []).map(n => n.note), at4ms: q.status && [q.status.awake, q.status.frames, q.status.last, q.status.enabled, q.status.high, q.status.driving, q.status.fault].join(' ') }; }
    // the LED strings: the demo's frames by status; then a frame one LED too long, and one a bit short - each noted
    { const r = await run(AD('leds_demo.spin2'), 'p2', 3000000, [{ addon: 'A', status: 'frames', min: 1 }, { addon: 'A', status: 'phase', reaches: 'receiving' }, { addon: 'A', status: 'shown', is: 20 }, { addon: 'A', status: 'first', is: '#00FF00' }, { addon: 'A', notes: 0 }, { addon: 'B', status: 'shown', is: 64 }]);
      R.leds = { e: r.e, ex: r.ex, st: r.a.status, names: (r.all.addons || []).map(a => a.name).join() }; }
    // the motor: its demo reads the angle - seen on the sensor's bus long before any angle is used; a wrong address is noted
    { const r = await run(AD('motor_demo.spin2'), 'p2', 20e6 * 0.05, [{ addon: 'M', status: 'i2c', reaches: 'read' }, { addon: 'M', status: 'pointer', reaches: 12 }, { addon: 'M', status: 'angle_read', is: true }, { addon: 'M', status: 'driver', is: 'driving' }, { addon: 'M', status: 'phases', is: 'ABC' }, { addon: 'M', notes: 0 }]);
      R.motor = { e: r.e, ex: r.ex, st: r.a.status }; }
    const ok = R['595 p2'].ex && R['595 p2'].ex.every(Boolean) && R['595 p1'].ex && R['595 p1'].ex.every(Boolean) && R.ncv.ex && R.ncv.ex.every(Boolean) && R.ncv.at4ms === 'true 1 $0182 3 1 HL------ none' && R.leds.ex && R.leds.ex.every(Boolean) && R.motor.ex && R.motor.ex.every(Boolean) && !Object.keys(R).some(k => /^put /.test(k));
    check('add-ons, THE ONES THAT COME WITH THE APP HAVE STATUS AND NOTES and their demos are checked by them, nothing else: the 74HC595 (outputs and register $A5, since 0 after the latch and 8 before it, enabled - both chips), the NCV7724B (after one good frame: frames 1, last $0182, driving HL------, and half a millisecond after it awake, enabled 3, high 1, fault none; a frame of 12 clocks is NOTED as ignored and a frame sent with EN low as taken by nobody; then asleep, driving nothing), the LED strings (frames, receiving, 20 LEDs shown, the first one #00FF00, no notes; the panel 64), the motor (its sensor\'s bus reaches read with the pointer at $0C, the angle has been read, the driver drives all three phases, no notes). None of them warns of having no status',
      ok, R); }

  // ── 3. the library: what is said of a declaration, the log's size, a copy's log ──
  { const mk = (status, extra) => `addon({ about: { name: 'x', describes: 'x', use: 'x' }, pins: [{ name: 'A', dir: 'in' }], ${status ? 'status: ' + status + ',' : ''} make() { return { n: 0, o: { a: 1 } }; }, edge(s, t, pin, level) { s.n++; ${extra || ''} }, view(s) { return s; } });`;
    const C = t => VA.check(t), none = C(mk('')), good = C(mk('{ n: { is: "edges" } }')), helper = C(mk('').replace('make()', 'status(s) { return 1; }, make()'));
    const bad = { list: C(mk('[1]')).problems.join(), name: C(mk('{ "a b": { is: "x" } }')).problems.join(), get: C(mk('{ n: { is: "x", get: 3 } }')).problems.join(), obj: C(mk('{ o: { is: "x" } }')).problems.join(), miss: C(mk('{ zz: { is: "x" } }')).problems.join(),
      throws: C(mk('{ n: { is: "x", get(s) { return s.q.w; } } }')).problems.join(), noIs: C(mk('{ n: {} }')).warnings.join(), off: C(mk('{ n: { is: "x", values: [7, 8] } }')).warnings.join(), note: C(mk('{ n: { is: "x" } }', 'return [{ note: 5 }];')).problems.join() };
    // the log: 50,000 changes - the newest 20,000 or so are kept, what went is folded into where it starts
    const d = { ao: { status: { n: { is: 'x' } } }, st: { n: 0 } }; VA.statusStart(d); for (let i = 1; i <= 50000; i++) { d.st.n = i; VA.track(d, i * 1e-6, i % 1000 === 0 ? [{ note: 'same' }] : null); }
    const H = VA.history(d, null, null, 5), early = VA.statusAt(d, 0.000001), midT = VA.statusAt(d, 0.045), nowS = VA.statusAt(d, null);
    // a copy (a checkpoint): it shares the entries, and each goes its own way after
    const c2 = { ao: d.ao, st: { n: d.st.n }, slog: d.slog.cowClone() }, n0 = d.slog.n; d.st.n = 60000; VA.track(d, 1, null); c2.st.n = 70000; VA.track(c2, 2, [{ note: 'the copy' }]);
    const tail = L => { const x = L.items[L.n - 1]; return x[1] === null ? 'note ' + x[2] : x[1] + ' ' + x[2]; };
    check('add-ons, STATUS IS LOOKED OVER LIKE THE REST (check): an add-on with none passes and is WARNED ("no status: declare its internal state ...": not required, but every new add-on has it); a good one has no such warning and its variables are listed; a function called status is the add-on\'s own helper, not a declaration (the NCV7724B had one). Refused: a list, a name with a space, a get that is not a function, a variable that is an object ("several values are several variables"), one with no get and no such field in the state, a get that throws, a note that is not text; warned of: no "is", a value that is not among its values. THE LOG is kept to 20,000 entries: of 50,000 changes the newest are there, the status at a time before them is where the log now starts, and how many went is said; the same note straight after itself is logged once. A COPY of the simulator (for a look ahead) shares the log and each goes its own way after',
      none.ok && none.warnings.some(w => /^no status: declare its internal state/.test(w)) && good.ok && !good.warnings.some(w => /status/.test(w)) && good.status[0].name === 'n' && good.has.status === true && helper.ok && helper.has.status === false
      && /status is an object/.test(bad.list) && /not a name/.test(bad.name) && /get must be a function/.test(bad.get) && /several values are several variables/.test(bad.obj) && /no get\(state\) and the state has no field called zz/.test(bad.miss) && /status\.n\.get\(state\) threw/.test(bad.throws) && /answered a note that is not text/.test(bad.note)
      && /status\.n has no is/.test(bad.noIs) && /not among its values/.test(bad.off)
      && d.slog.n <= VA.LOG_CAP + 1 && H.notKept >= 30000 && H.changes === 50000 && H.notes === 1 && H.keptFrom > 0.03 && early.n === H.entries[0].from && midT.n === 45000 && nowS.n === 50000
      && d.slog.n === n0 + 1 && c2.slog.n === n0 + 2 && tail(d.slog) === 'n 60000' && tail(c2.slog) === 'n 70000' && c2.slog.items[c2.slog.n - 2][2] === 'the copy' && VA.statusAt(c2, null).n === 70000 && d.slog.items !== c2.slog.items,
      { none: none.warnings, good: good.warnings, helper: helper.problems, bad, H: { ...H, entries: H.entries.slice(0, 2) }, early, midT, nowS, n: [d.slog.n, c2.slog.n, n0], tails: [tail(d.slog), tail(c2.slog)] }); }

  // ── 4. the person sees it: the plain window's status table and notes; under an add-on's own window, a status line ──
  if (ctx) {
    const pg = await ctx.newPage(); await pg.setViewportSize({ width: 1500, height: 900 }); await pg.addInitScript(() => { window.__noDock = true; });
    await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2build && window.spin2addons);
    const e = (f, a) => pg.evaluate(f, a);
    await e(s => PropellerBench.tool('addon', { action: 'put', source: s }), GATE); await e(s => PropellerBench.tool('addon', { action: 'put', source: s }), AD('74HC595.addon.txt'));
    await e(s => PropellerBench.open('gate.spin2', s, { top: true, replace: true }), '{ addon gate G CLK=P0 EN=P1 OUT=P2 }\n{ addon 74HC595 SER=P8 SRCLK=P9 RCLK=P10 OE=P11 QHS=P12 Q0..Q7=P16 }\n' + P2H + 'PUB go() | i\n  pinl(8 addpins 3)\n  pinh(1)\n  pinl(0)\n  pinh(0)\n  pinl(0)\n  pinl(1)\n  repeat 3\n    pinh(0)\n    pinl(0)\n  repeat i from 7 to 0\n    pinw(8, ($C3 >> i) & 1)\n    pinh(9)\n    pinl(9)\n  pinh(10)\n  repeat\n    waitms(50)\n');
    await e(async () => { for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
    await e(() => spin2vp2.simulate()); await pg.waitForTimeout(1500);
    await e(() => PropellerBench.tool('addon', { action: 'window', name: 'G' })); await e(() => PropellerBench.tool('addon', { action: 'window', name: '74HC595' }));
    await pg.waitForFunction(() => { const w = spin2addons.win('74HC595'); return w && !w.hidden && w.querySelector('iframe') && !w.querySelector('.ao-st').hidden; }, null, { timeout: 20000 }).catch(() => {});
    const W = await e(() => { const g = spin2addons.win('G'), u = spin2addons.win('74HC595'), t = x => x ? x.textContent.replace(/\s+/g, ' ').trim() : null;
      return { table: t(g && g.querySelector('.ao-status')), tip: g && g.querySelector('.ao-status .ps-n') && g.querySelector('.ao-status .ps-n').title, notes: t(g && g.querySelector('.ao-notes')), gStrip: g && g.querySelector('.ao-st').hidden,
        strip: t(u && u.querySelector('.ao-st')), stripTip: u && u.querySelector('.ao-st span[title]') && [...u.querySelectorAll('.ao-st span[title]')].map(x => x.title).join(' | '), data: (() => { const d = spin2addons.data('74HC595'); return d && d.status && [d.status.outputs, d.statusIs.length, d.mode].join(' '); })() }; });
    if (process.env.SHOT) for (const [n, f] of [['G', '/tmp/st-plain.png'], ['74HC595', '/tmp/st-own.png']]) { const h = await pg.evaluateHandle(n => spin2addons.win(n), n); await h.asElement().screenshot({ path: f }); }
    await e(() => spin2vp2.stop()); await pg.waitForTimeout(600);
    const after = await e(() => { const u = spin2addons.win('74HC595'); return u && u.querySelector('.ao-st').hidden; });
    check('add-ons, THE PERSON SEES THE STATUS TOO: a plain window (an add-on with no page of its own) has a table of its status - phase open, count 3, each name\'s tip saying what it means and the values it can have - and its notes with their times; under an add-on\'s OWN window the app puts a line "status register 195 outputs 195 enabled true since 0" (each with its meaning as a tip), so every add-on shows its state without its author drawing it; the window\'s page is given status, statusIs, notes and history with its data; with the run stopped (setup) the line is gone',
      W && /phase ?open/.test(W.table || '') && /count ?3/.test(W.table || '') && /where the lock is \(locked, counting, open\)/.test(W.tip || '') && /s a clock edge with EN high: ignored/.test(W.notes || '') && W.gStrip === true
      && /^status ?register 195 ?outputs 195 ?enabled true ?since 0$/.test(W.strip || '') && /since: bits shifted in since the last latch/.test(W.stripTip || '') && W.data === '195 4 live' && after === true, { W, after });
    await pg.close();
  }
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { }
};
if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name.slice(0, 160) + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 7000))); };
  let b = null, ctx = null; if (!process.env.NO_PAGE) { const { chromium } = require('playwright'); b = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}); ctx = await b.newContext(); }
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); if (b) await b.close(); process.exit(bad ? 1 : 0);
})();
