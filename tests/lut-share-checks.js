// (v259-pre6) LUT SHARING AGAINST THE STREAMER (src/p2sim.js lutShared, xLut). Chip, 21 Dec 2026: "What happens when LUT sharing is turned
// on and one cog is doing the SETQ2+RDLONG to fill the other cog's LUT RAM, but the other cog's streamer is trying to access its LUT at
// the same time?" cog.sv: the write takes the LUT's second port for that clock, at any address; the streamer is not stalled and gets what
// the port gives: THE LONG IT READ LAST, AGAIN - measured on his P2 Edge that night with bench/lut_clash.spin2 (the record is below). Here a cog streams LUT[i] = i to
// P0..P7, a long a clock, and its pair writes into that LUT meanwhile.
// Called from run.js; also alone: node tests/lut-share-checks.js
module.exports = async function lutShareChecks(ctx, DIST, check) {
  const { compile, P2Sim } = require('./simrun.js');
  const run = async (snd, share, stream) => {
    const r = await compile(`CON _clkfreq = 200_000_000
PUB go()
  long[@ramp_] := @ramp
  coginit(1, @rx, 0)
  coginit(0, @tx, 0)
DAT
      org
tx    mov pr3, ##$1E0
      waitx ##20000
      cogatn #2
      ${snd}
      jmp #$
      org
rx    mov pr0, #0
.f    wrlut pr0, pr0
      incmod pr0, ##511 wc
  if_nc jmp #.f
      setluts #${share ? 1 : 0}
      dirh #0 addpins 7
      setxfrq ##$8000_0000
      setq ##$8000_0000
      rdfast #0, ramp_
      waitatn
      xinit ##${stream || '$7088_0000 | 120'}, #0
      waitx #300
      jmp #$
ramp_ long 0
      orgh
ramp  byte ${Array.from({ length: 128 }, (_, i) => i).join(', ')}
`);
    const p = new P2Sim(), S = [], was = P2Sim.prototype.xLut; p.load(r.binary); p.cogs[1].xrec = new Map();
    P2Sim.prototype.xLut = function (c, a, X) { const v = was.call(this, c, a, X); S.push([X, a, v]); return v; };
    try { for (let g = 0; g < 400 && S.length < 120; g++) p.run(p.now + 5000); } finally { P2Sim.prototype.xLut = was; }
    const v = S.slice(0, 120).map(x => x[2]), w = p.xfrReplay(1, S[119][0] + 6, 200), N = P2Sim.XFR_SPAN, win = [];
    for (let i = 0; i < 119; i++) win.push(w.rows.oLo[(S[i][0] + 2) % N] & 255);
    const at = t => { let o = 0; for (const e of p.log) { if (e.t > t) break; o = e.o0 & 255; } return o; }, lag = p.pinLag();
    const pins = S.slice(0, 119).map(x => at(x[0] + lag));
    return { v, clash: p.cogs[1].lutClash, win, pins };
  };
  const wrong = v => v.map((x, i) => x === i ? -1 : i).filter(i => i >= 0);
  const none = await run('waitx #100', true), off = await run('waitx #20\n      setq2 #32-1\n      rdlong $180, #0', false), blk = await run('waitx #20\n      setq2 #32-1\n      rdlong $180, #0', true), wr = await run('waitx #40\n      rep #1, #8\n      wrlut #0, pr3', true);
  const b = wrong(blk.v), w = wrong(wr.v);
  check('a cog streams its LUT, its pair writes nothing, or writes with sharing off: every sample is right', !wrong(none.v).length && !none.clash && !wrong(off.v).length && !off.clash, { none: none.clash, off: off.clash });
  check('the pair fills 32 longs with SETQ2 + RDLONG at addresses the stream does not read: 32 samples in a row are lost, each the long read last; the stream is not stalled and is right again after them',
    blk.clash === 32 && b.length === 32 && b[31] === b[0] + 31 && b.every(i => blk.v[i] === b[0] - 1) && blk.v[119] === 119, { clash: blk.clash, b });
  check('eight WRLUTs by the pair, one each two clocks: every other sample is lost', wr.clash === 8 && w.length === 8 && w.every((i, k) => i === w[0] + 2 * k && wr.v[i] === i - 1), { clash: wr.clash, w });
  check('the pins and the Streamer window show the same as the simulator\'s stream', [none, blk, wr].every(r => r.pins.join() === r.v.slice(0, 119).join() && r.win.join() === r.v.slice(0, 119).join()), { pins: blk.pins.slice(20, 60), win: blk.win.slice(20, 60), v: blk.v.slice(20, 60) });
  const dds = await run('waitx #20\n      setq2 #32-1\n      rdlong $180, #0', true, '$F007_0000 | 200');
  check('the DDS mode reads the same port: 32 of its reads are lost too', dds.clash === 32, dds.clash);
  // his board's own record, 60 bytes of each line at 20 MHz. Outside, P0 was joined to P2 and P1 to P3 there: join() does the same to the
  // Virtual P2's
  const join = v => { const a = (v | v >> 2) & 1, b = (v >> 1 | v >> 3) & 1; return v & 0xF0 | a | a << 2 | b << 1 | b << 3; };
  const REAL = {A:'00 00 00 00 00 00 00 00 00 05 0A 0F 05 05 0F 0F 0A 0F 0A 0F 0F 0F 0F 0F 10 15 1A 1F 15 15 1F 1F 1A 1F 1A 1F 1F 1F 1F 1F 20 25 2A 2F 25 25 2F 2F 2A 2F 2A 2F 2F 2F 2F 2F 30 35 3A 3F',
B:'00 00 00 00 00 00 00 00 00 05 0A 0F 05 05 0F 0F 0A 0F 0A 0F 0F 0F 0F 0F 10 15 1A 1F 15 15 1F 1F 1A 1F 1A 1F 1F 1F 1F 1F 1F 1F 1F 1F 1F 1F 1F 1F 1F 1F 1F 1F 1F 1F 1F 1F 30 35 3A 3F',
C:'00 00 00 00 00 00 00 00 00 05 0A 0F 05 05 0F 0F 0A 0F 0A 0F 0F 0F 0F 0F 10 15 1A 1F 15 15 1F 1F 1A 1F 1F 1F 1F 1F 1F 1F 1F 25 25 2F 2F 25 25 2F 2F 2F 2A 2F 2F 2F 2F 2F 30 35 3A 3F'};
  const Bh = require('../tools/bench-headless.js').create({ dir: require('os').tmpdir() }), fs = require('fs'), path = require('path');
  const prog = async (source, seconds) => (await Bh.tool('test_program', { source, chip: 'p2', debug: true, seconds })).debugOutput || '';
  const got = ((await prog(fs.readFileSync(path.join(__dirname, '..', 'bench', 'lut_clash.spin2'), 'utf8'), 0.05)).match(/(\$[0-9A-F]{2}[ ,]+){100,}\$[0-9A-F]{2}/g) || []).map(l => l.match(/[0-9A-F]{2}/g).map(x => join(parseInt(x, 16))));
  const offs = 'ABC'.split('').map((k, i) => REAL[k].split(' ').findIndex((x, j) => !got[i] || got[i][j] !== parseInt(x, 16)));
  check('bench/lut_clash.spin2 on his P2 Edge (21 Dec 2026) and on the Virtual P2: nothing written, a SETQ2 block of 16 and 8 WRLUTs - every byte of the three records is the same', got.length === 3 && offs.every(x => x < 0), offs);
  // what that record found besides: a wait that is tried again takes no clocks of its own and does not end a REP
  const wt = await prog(`CON _clkfreq = 20_000_000
VAR long a, c[8]
PUB go() | n
  repeat n from 0 to 7
    par[1] := n
    coginit(1, @rx, @a)
    waitms(1)
    coginit(2, @tx, @par)
    waitms(1)
    c[n] := a - long[@par][2]
    cogstop(1)
    cogstop(2)
  debug(sdec_long_array_(@c, 8))
  coginit(1, @loop, @a)
  waitms(1)
  coginit(2, @three, 0)
  waitms(1)
  debug(sdec_long(a))
DAT
par   long 0[4]
      org
rx    setq ##$8000_0000
      waitatn
      getct pr0
      wrlong pr0, ptra
      jmp #$
      org
tx    add ptra, #4
      rdlong pr1, ptra++
      waitx #40
      waitx pr1
      getct pr2
      cogatn #%10
      wrlong pr2, ptra
      jmp #$
      org
loop  mov pr0, #0
      rep @.e, #3
      waitatn
      add pr0, #1
.e    wrlong pr0, ptra
      jmp #$
      org
three rep @.x, #3
      cogatn #%10
      waitx #50
.x    jmp #$
`, 0.1);
  check('SETQ + WAITATN (a wait with a timeout) wakes on the same clock whenever the attention comes (it was up to 3 late), and a WAITATN in a REP leaves the REP running: three rounds, three attentions', /6 6 6 6 6 6 6 6|(6, ){7}6/.test(wt) && /a = 3\b/.test(wt), wt.slice(-300));
};
if (require.main === module) (async () => { let n = 0, bad = 0;
  const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 1500))); };
  await module.exports(null, null, check); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0); })();
