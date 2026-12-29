// v219: the P1's windows (Chip, 25 Nov 2026: "Start the P1 windows") - Counters, Video generator, Hub, Memory, each a
// picture of the Virtual P1's state now (src/p1win.js, shown by src/syswin.js; the worker's sysView). tests/p1/p1win.spin
// sets up counters in four modes, a lock, a second Spin cog and a PASM cog driving the video generator.
// Called from run.js; also alone.
const path = require('path'), fs = require('fs');
const SRC = fs.readFileSync(path.join(__dirname, 'p1', 'p1win.spin'), 'utf8');
module.exports = async function p1WindowsChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2 && window.spin2sys && window.PropellerBench);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  const btn = await e(src => { PropellerBench.open('p1win.spin', src, { replace: true }); const ids = ['vp2-p1ctr', 'vp2-p1vid', 'vp2-p1hub', 'vp2-p1mem'], vis = id => { const b = document.getElementById(id); return !!b && getComputedStyle(b).display !== 'none'; };
    const o = { p1: ids.map(vis), p2old: ['vp2-hub', 'vp2-mem', 'vp2-fifo'].map(vis), kinds: spin2sys.kinds.filter(k => /^p1/.test(k)) };
    PropellerBench.open('other.spin2', 'PUB go()\n  repeat\n', { top: true, replace: true }); o.onP2 = ids.map(vis).concat(vis('vp2-hub'));
    spin2project.setTop(spin2project.docs.find(d => d.name === 'p1win.spin')); spin2project.activate(spin2project.top); o.back = ids.map(vis); return o; }, SRC);
  check('P1 windows, the buttons: a .spin program\'s Tools area has Counters, Video generator, Hub and Memory under "inside the chip" (and none of the P2\'s FIFO / Hub / Memory); a .spin2 program has the P2\'s and not these',
    btn.p1.every(Boolean) && !btn.p2old.some(Boolean) && btn.kinds.length === 5 && !btn.onP2.slice(0, 4).some(Boolean) && btn.onP2[4] && btn.back.every(Boolean), btn);
  // run it for 30 ms of its own time, then pause: every window read at the same stop
  await e(() => document.getElementById('vp2-run').click());
  await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.chip === 'p1' && spin2vp2.state.seconds > 0.03, null, { timeout: 90000 }).catch(() => {});
  await e(() => document.getElementById('vp2-run').click());
  await pg.waitForFunction(() => spin2vp2.state && !spin2vp2.state.running, null, { timeout: 20000 }).catch(() => {});
  const view = async (kind, cog, mem) => { await e(([k, c, m]) => spin2sys.open(k, c, m), [kind, cog, mem]);
    await pg.waitForFunction(([k, c]) => { const v = spin2sys.view(k); return v && !v.error && (c === undefined || c === null || v.cog === c); }, [kind, cog], { timeout: 10000 }).catch(() => {});
    await pg.waitForTimeout(120);
    return e(k => ({ v: spin2sys.view(k), text: document.getElementById('sy-' + k).innerText.replace(/\s+/g, ' '), state: document.querySelector('#sy-' + k + ' .ps-state').textContent }), kind); };
  // (v219-pre3) the stop was wherever the pause fell: about one time in thirty cog 0 was caught between two WAITCNTs, in
  // "ticks++", and the Hub check below wants it waiting. Clocked on from there until it waits with clocks to spare
  for (let i = 0; i < 8; i++) {
    const hv = await view('p1hub'), m = /cog 0 Spin \$[0-9A-F]+ p1win\.spin line \d+ WAITCNT: ([\d,]+) clocks to go/.exec(hv.text);
    if (m && +m[1].replace(/,/g, '') > 5000) break;
    await e(async () => { const t0 = spin2sys.view('p1hub').t; document.getElementById('vp2-clock-n').value = 4000; document.getElementById('vp2-clock').click(); for (let k = 0; k < 80 && spin2sys.view('p1hub').t === t0; k++) await new Promise(r => setTimeout(r, 50)); });
  }
  await e(() => { const x = document.querySelector('#sy-p1hub .x'); if (x) x.click(); });
  // counters
  const c0 = await view('p1ctr', 0), c1 = await view('p1ctr', 1);
  check('P1 Counters, cog 0: CTRA is "NCO single-ended" on P16 - FRQA $0000D1B7 added every clock, a square wave at 1 kHz (999.99.. Hz) on a pin that is an output; CTRB is "POSEDGE detector" on P5, FRQB added at each rising edge of A, not being added now, PHSB the count (0: nothing drives P5); the window says paused',
    c0.v && c0.v.on && c0.v.a.ctr >>> 26 === 4 && (c0.v.a.ctr & 31) === 16 && /CTRA · NCO single-ended/.test(c0.text) && /a square wave at (1 kHz|999\.9\d* Hz)/.test(c0.text) && /P16 = [01]/.test(c0.text) && /CTRB · POSEDGE detector/.test(c0.text) && /at each rising edge of A/.test(c0.text) && /not added now/.test(c0.text) && c0.v.b.phs === 0 && /P5 reads 0/.test(c0.text) && c0.state === 'paused',
    { a: c0.v && c0.v.a, b: c0.v && c0.v.b, text: c0.text.slice(0, 700), state: c0.state });
  check('P1 Counters, cog 1 (the Spin method started with COGNEW): CTRA is "PLL single-ended" - NCO 8 MHz, PLL 128 MHz, tap / 4 = 32 MHz on P18; CTRB is "DUTY single-ended" at 25.000% (0.825 V through a filter) on P19, flagged "not an output" because that cog never set DIRA[19]',
    c1.v && c1.v.on && c1.v.spin && /CTRA · PLL single-ended/.test(c1.text) && /NCO 8 MHz/.test(c1.text) && /PLL 128 MHz/.test(c1.text) && /tap 32 MHz/i.test(c1.text) && !/out of range/.test(c1.text) && /P18 = [01]/.test(c1.text) && /CTRB · DUTY single-ended/.test(c1.text) && /high 25\.000% of the clocks: 0\.825 V/.test(c1.text) && /P19 not an output/.test(c1.text),
    { a: c1.v && c1.v.a, b: c1.v && c1.v.b, text: c1.text.slice(0, 800) });
  // video
  const v2 = await view('p1vid', 2), v0 = await view('p1vid', 0);
  check('P1 Video generator, cog 2 (PASM): VGA, four colours, VGroup 2, VPins %11111100; CTRA "PLL internal" gives PLLA 25.15.. MHz, a pixel every 1 of its clocks and 32 a frame; the colours $C0 $0C $30 $FC and the pixels of the frame in hand are shown; the cog is waiting in WAITVID with colours $FC300CC0 (or, caught on its JMP, said to be elsewhere); pins P23..P16; cog 0\'s is off',
    v2.v && v2.v.on && !v2.v.spin && (v2.v.vcfg >>> 29 & 3) === 1 && /cog 2: VGA/.test(v2.text) && /PLLA 25\.1\d* MHz/.test(v2.text) && /a frame of 32 pixels/.test(v2.text) && /four colours/.test(v2.text) && /VGroup 2/.test(v2.text) && /VPins %11111100/.test(v2.text) &&
    /\$C0/.test(v2.text) && /\$0C/.test(v2.text) && /\$30/.test(v2.text) && /\$FC/.test(v2.text) && (v2.v.waitvid ? /waiting colours \$FC300CC0/.test(v2.text) : /the cog is elsewhere/.test(v2.text)) && /P23\.\.P16/.test(v2.text) && v2.v.colors === 0xFC300CC0 && [0xC0, 0x0C, 0x30, 0xFC].includes(v2.v.discrete) && /video generator is off/.test(v0.text),
    { v: v2.v, text: v2.text.slice(0, 900), off: v0.text.slice(0, 120) });
  // hub
  const h = await view('p1hub');
  const hc = h.v ? h.v.cogs : [];
  check('P1 Hub: 3 cogs running - cog 0 Spin at p1win.spin line 18 or 19 in WAITCNT (clocks to go), cog 1 Spin waiting in WAITPEQ on P7, cog 2 PASM at its WAITVID line (35, waiting) or the JMP after it (36), PAR pointing at ticks; cogs 3..7 stopped; lock 0 checked out and set; the clock 80 MHz from the PLL x 16 on a 5 MHz crystal (CLK $6F); a hub turn shown; cog 0 uses CTRA and CTRB, cog 2 video',
    h.v && hc.filter(c => c.run).length === 3 && hc[0].spin && hc[0].where && /p1win/.test(hc[0].where.file) && [18, 19].includes(hc[0].where.line) && hc[1].spin && hc[1].wait === 'waitpeq' && !hc[2].spin && hc[2].where && (hc[2].where.line === 35 ? hc[2].wait === 'waitvid' || hc[2].wait === '' /* (v223) caught on line 35 in the clocks before its WAITVID begins: seen once */ : hc[2].where.line === 36 && hc[2].wait === '') && hc[2].par > 0 && hc.slice(3).every(c => !c.on) &&
    (h.v.lockE & 1) === 1 && (h.v.lockState & 1) === 1 && h.v.cfg === 0x6F && /80 MHz/.test(h.text) && /the PLL x 16/.test(h.text) && /5 MHz/.test(h.text) && h.v.turn >= 0 && h.v.turn <= 7 && /3 cogs running/.test(h.text) && /WAITCNT: [\d,]+ clocks to go/.test(h.text) && /WAITPEQ: INA & \$00000080 = \$00000080/.test(h.text) && /CTRA, CTRB/.test(h.text) && /video/.test(h.text) && hc[0].ctra === 1 && hc[2].vid === 1,
    { cogs: hc.map(c => [c.id, c.on, c.run, c.spin, c.wait, c.where, c.par]), lockE: h.v && h.v.lockE, lockState: h.v && h.v.lockState, cfg: h.v && h.v.cfg, turn: h.v && h.v.turn, text: h.text.slice(0, 500) });
  // memory
  const m2 = await view('p1mem', 2, { space: 'cog', addr: 0x180 });
  const par = hc[2] ? hc[2].par : 0;
  const mh = await view('p1mem', 0, { space: 'hub', addr: par & ~0x1FF });
  const rom = await view('p1mem', 0, { space: 'hub', addr: 0xFFFF });
  const ix = n => n - 0x180, tk = mh.v ? mh.v.longs[((par - mh.v.addr) >> 2)] : -1;
  await e(() => document.getElementById('vp2-clock') && 0);
  check('P1 Memory: cog 2\'s registers from $180 - $1F0 PAR is the address given to COGNEW, $1F6 DIRA $00FC0000, $1F8 CTRA, $1FE VCFG and $1FF VSCL $00001020 as the cog reads them (the registers, not the RAM under them), named in the window; hub memory at PAR holds ticks (about 30 after 30 ms); an address past the end is brought back to the last 128 longs of the ROM ($FE00), shown as ROM; no LUT space is offered',
    m2.v && m2.v.space === 'cog' && m2.v.addr === 0x180 && m2.v.longs[ix(0x1F0)] === par && m2.v.longs[ix(0x1F6)] === 0x00FC0000 && m2.v.longs[ix(0x1F8)] === ((1 << 26 | 5 << 23) >>> 0) && m2.v.longs[ix(0x1FF)] === 0x1020 && m2.v.longs[ix(0x1FE)] === ((1 << 29 | 1 << 28 | 2 << 9 | 0xFC) >>> 0) &&
    mh.v && mh.v.space === 'hub' && tk >= 25 && tk <= 40 && rom.v && rom.v.addr === 0xFE00 && /the ROM/.test(rom.text) && /hub RAM/.test(mh.text) && await e(() => [...document.querySelectorAll('#sy-p1mem .sy-mspace option')].map(o => o.value).join()) === 'cog,hub',
    { m2: m2.v && { addr: m2.v.addr, par: m2.v.longs[ix(0x1F0)], dira: m2.v.longs[ix(0x1F6)], ctra: m2.v.longs[ix(0x1F8)], vcfg: m2.v.longs[ix(0x1FE)], vscl: m2.v.longs[ix(0x1FF)] }, par, tk, rom: rom.v && rom.v.addr, text: rom.text.slice(0, 160) });
  // ── the strips (v219-pre3): the last clocks, a column a clock, under Counters, Video generator and Hub ──
  const strip = async (kind, cog) => { await e(([k, c]) => spin2sys.open(k, c), [kind, cog]);
    await pg.waitForFunction(([k, c]) => { const s = spin2sys.strip(k); return s && s.data && s.data.kind === k && (c === undefined || c === null || s.data.cog === c); }, [kind, cog], { timeout: 10000 }).catch(() => {});
    await pg.waitForTimeout(120);
    return e(k => { const s = spin2sys.strip(k), d = s && s.data; if (!d) return null; const A = x => x ? Array.from(x) : null;
      return { from: s.from, to: s.to, span: s.span, since: d.since, n: d.n, lanes: s.lanes.map(l => l.id), clk: spin2sys.view(k).t, hint: document.querySelector('#sy-' + k + ' .sy-hint').textContent,
        phsA: A(d.phsA), phsB: A(d.phsB), bits: A(d.bits), ctrA: d.ctrA ? d.ctrA[d.n - 1] : 0, pins: A(d.pins), col: A(d.col), flags: A(d.flags), set: A(d.set), turn: A(d.turn), st: A(d.st), lockS: A(d.lockS), lockE: A(d.lockE) }; }, kind); };
  // the hint with the pointer on a clock of a lane
  const tipAt = (kind, lane, back) => e(([k, lane, back]) => { const s = spin2sys.strip(k), L = s.lanes.find(l => l.id === lane) || s.lanes[0], cv = document.querySelector('#sy-' + k + ' .sy-cv'), r = cv.getBoundingClientRect();
    cv.dispatchEvent(new MouseEvent('mousemove', { clientX: r.left + s.x(s.to - back) + s.cw / 2, clientY: r.top + L.y + 3, bubbles: true }));
    const t = document.querySelector('#sy-' + k + ' .sy-hint').textContent; cv.dispatchEvent(new MouseEvent('mouseleave')); return t; }, [kind, lane, back]);
  const sc = await strip('p1ctr', 0), tc = sc ? await tipAt('p1ctr', 'Ap', 10) : '';
  const wav = await e(() => ({ n: document.querySelectorAll('#sy-p1ctr .p1w-wave').length, text: document.getElementById('sy-p1ctr').innerText.replace(/\s+/g, ' ') }));
  check('P1 Counters, the strip: the last 256 clocks of cog 0, ending at the window\'s clock - PHSA goes up by FRQA ($D1B7) every clock and ends on the window\'s value, "+FRQA" is lit in every one, P16 is PHSA\'s bit 31; CTRB (POSEDGE on P5, which nothing drives) adds nothing and PHSB stays 0; pointing at a clock gives its numbers; the NCO\'s little waveform is drawn with its period (1 ms)',
    sc && sc.span === 256 && sc.n === 256 && sc.to === sc.clk && sc.lanes.join() === 'Aa,A+,Ap,Ba,B+,Bp' && sc.phsA.every((p, i) => i === 0 || ((p - sc.phsA[i - 1]) >>> 0) === 0xD1B7) && sc.phsA[255] === c0.v.a.phs
    && sc.bits.every((b, i) => (b >> 2 & 1) === 1 && (b & 1) === (sc.phsA[i] >>> 31) && (b >> 5 & 1) === 0 && (b >> 3 & 1) === 0) && sc.phsB.every(p => p === 0) && /A column a clock, now at the right/.test(sc.hint)
    && /cog 0 · clock [\d,]+, 10 before now · CTRA NCO single-ended: PHSA \$[0-9A-F]{8} \(bit 31 = [01]\), FRQA \$0000D1B7 added this clock · P16 = [01] · CTRB POSEDGE detector: PHSB \$00000000 \(bit 31 = 0\), FRQB \$00000001 not added this clock · P5 = 0/.test(tc)
    && wav.n === 1 && /period (1 ms|999\.9\d* us)/.test(wav.text), { sc: sc && { span: sc.span, n: sc.n, to: sc.to, clk: sc.clk, lanes: sc.lanes, phs: sc.phsA.slice(250), bits: sc.bits.slice(250) }, tc, wav: wav.n, text: wav.text.slice(0, 500) });
  const sv = await strip('p1vid', 2), tv = sv ? await tipAt('p1vid', 'colour', 5) : '';
  const starts = sv ? sv.flags.map((f, i) => f & 2 ? i : -1).filter(i => i >= 0) : [];
  check('P1 Video generator, the strip: cog 2\'s last 256 clocks - a frame begins every 101 or 102 of them (32 PLLA clocks at 25.16 MHz on an 80 MHz clock) and the cog is in WAITVID at each; the colour byte is one of the four ($C0 $0C $30 $FC) and the group\'s pins P23..P19 are that byte\'s top five bits (P18 has cog 1\'s PLL on it as well, P17 and P16 are cog 0\'s); pointing at a clock says so',
    sv && sv.n === 256 && sv.lanes.join() === 'wait,frame,colour,pins' && starts.length >= 2 && starts.length <= 3 && starts.every((s, i) => i === 0 || (s - starts[i - 1] >= 101 && s - starts[i - 1] <= 103)) && starts.every(i => i === 0 || (sv.flags[i - 1] & 1))
    && sv.col.every(c => [0xC0, 0x0C, 0x30, 0xFC].includes(c)) && sv.pins.every((p, i) => (p & 0xF8) === (sv.col[i] & 0xF8)) && sv.flags.some(f => f & 1) && sv.flags.some(f => !(f & 1))
    && /cog 2 · clock [\d,]+, 5 before now · the cog (waits in WAITVID|is elsewhere).* · colour byte \$(C0|0C|30|FC) · P23\.\.P16 = %[01]{8} · \d+ of PLLA's clocks left in the frame/.test(tv), { starts, n: sv && sv.n, lanes: sv && sv.lanes, col: sv && [...new Set(sv.col)], tv });
  const sh = await strip('p1hub'), th = sh ? await tipAt('p1hub', 'c1', 3) : '', tl = sh ? await tipAt('p1hub', 'l0', 3) : '';
  const st = (i, c) => sh.st[i * 8 + c];
  check('P1 Hub, the strip: the turn goes round the eight cogs, two clocks each, the same every 16; cog 0 is in WAITCNT and cog 1 in WAITPEQ throughout, cog 2 runs and waits in WAITVID by turns, cogs 3..7 have no lane; lock 0 is checked out and set; pointing at cog 1\'s lane and at the lock\'s says so',
    sh && sh.n === 256 && sh.lanes.join() === 'turn,c0,c1,c2,l0' && sh.turn.every((t, i) => i < 16 || t === sh.turn[i - 16]) && [0, 1, 2, 3, 4, 5, 6, 7].every(c => sh.turn.slice(32, 48).filter(t => t === c).length === 2) && sh.turn.every((t, i) => i < 2 || t === (sh.turn[i - 2] + 1) % 8)
    && sh.turn.every((_, i) => st(i, 0) === 4 && st(i, 1) === 5 && (st(i, 2) === 2 || st(i, 2) === 6) && st(i, 3) === 0 && st(i, 7) === 0) && sh.turn.some((_, i) => st(i, 2) === 2) && sh.turn.some((_, i) => st(i, 2) === 6) && sh.lockE.every(x => x === 1) && sh.lockS.every(x => x === 1)
    && /clock [\d,]+, 3 before now · cog \d's hub turn · cog 1: in WAITPEQ \/ WAITPNE/.test(th) && /lock 0: checked out, set/.test(tl), { n: sh && sh.n, lanes: sh && sh.lanes, turn: sh && sh.turn.slice(0, 20), c2: sh && [...new Set(sh.turn.map((_, i) => st(i, 2)))], th, tl });
  // the span chosen; a Clock step moves every strip on by exactly that; Memory has no strip (as the P2's has none)
  const sp = await e(async () => { const sel = document.querySelector('#sy-p1hub .sy-span'); sel.value = '1024'; sel.dispatchEvent(new Event('change', { bubbles: true })); for (let i = 0; i < 60 && !(spin2sys.strip('p1hub') && spin2sys.strip('p1hub').span === 1024); i++) await new Promise(r => setTimeout(r, 50));
    const a = spin2sys.strip('p1hub'), c0 = spin2sys.strip('p1ctr'), o = { span: a.span, n: a.data.n, to: a.to, ctrTo: c0.to, ctrLast: c0.data.phsA[c0.data.n - 1] };
    document.getElementById('vp2-clock-n').value = 7; document.getElementById('vp2-clock').click(); for (let i = 0; i < 60 && spin2sys.strip('p1ctr').to === o.ctrTo; i++) await new Promise(r => setTimeout(r, 50));
    const c1 = spin2sys.strip('p1ctr'), h1 = spin2sys.strip('p1hub'); o.ctrTo2 = c1.to; o.ctrLast2 = c1.data.phsA[c1.data.n - 1]; o.hubTo2 = h1.to; o.mem = spin2sys.strip('p1mem'); o.memEl = !!document.querySelector('#sy-p1mem .sy-strip');
    sel.value = '256'; sel.dispatchEvent(new Event('change', { bubbles: true })); return o; });
  check('P1 strips: "the last 1,024 clocks" makes the Hub\'s strip that long; Clock 7 moves the Counters\' and the Hub\'s strips on by exactly 7 clocks (PHSA by 7 x FRQA); the Memory window has no strip',
    sp.span === 1024 && sp.n === 1024 && sp.ctrTo2 === sp.ctrTo + 7 && sp.hubTo2 === sp.to + 7 && ((sp.ctrLast2 - sp.ctrLast) >>> 0) === 7 * 0xD1B7 && sp.mem === null && !sp.memEl, sp);
  // live: running again the windows follow (CNT moves, the badge says live); the assistant's hands open them by name
  const cnt0 = h.v ? h.v.cnt : 0;
  await e(() => document.getElementById('vp2-run').click());
  await pg.waitForFunction(c => { const v = spin2sys.view('p1hub'); return v && v.cnt !== c && document.querySelector('#sy-p1hub .ps-state').textContent === 'live'; }, cnt0, { timeout: 20000 }).catch(() => {});
  const live = await e(() => ({ cnt: spin2sys.view('p1hub').cnt, badge: document.querySelector('#sy-p1hub .ps-state').textContent }));
  const opened = await e(async () => { for (const k of ['p1ctr', 'p1vid', 'p1hub', 'p1mem']) document.querySelector('#sy-' + k + ' .x').click(); const o = {};
    for (const w of ['counters', 'video', 'hub', 'memory']) o[w] = await PropellerBench.tool('live_p2', { action: 'open', window: w });
    o.shown = ['p1ctr', 'p1vid', 'p1hub', 'p1mem'].map(k => spin2sys.isOpen(k)); o.p2hub = spin2sys.isOpen('hub'); return o; });
  check('P1 windows, live: with the program running again the Hub window follows it (CNT moved on, the badge says live); the assistant\'s live_p2 open \'counters\', \'video\', \'hub\' and \'memory\' put the P1\'s four windows up (not the P2\'s Hub)',
    live.cnt !== cnt0 && live.badge === 'live' && opened.shown.every(Boolean) && !opened.p2hub && opened.counters.open && opened.memory.open, { live, cnt0, opened });
  await e(() => { spin2vp2.stop(); for (const k of ['p1ctr', 'p1vid', 'p1hub', 'p1mem']) { const x = document.querySelector('#sy-' + k + ' .x'); if (x) x.click(); } });
  check('P1 windows: no page errors', !errs.length, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 2600)); } else pass++; };
  const { chromium } = require('playwright'); const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (err) { console.log(err); fail++; }
  await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
