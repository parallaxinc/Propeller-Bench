// The Virtual P2's timing against a P2, number for number (v234). node tests/tq.js
// tests/tq holds: a user's report (USER-REPRO.md: HubTimingProbe - 129,168 clocks in v233, 131,208 on a P2 - and his other
// programs AS HE COMPILED THEM, the two-cog JSON workload among them) and the benches made to follow it up, each run on Chip's
// P2 Edge by the jobs watcher (NAME.p2.txt is what the chip printed):
//   tq1 .. tq28   gen-a / gen-b / gen-c.js: timed Spin2 loops at varied bytecode alignments (the hub FIFO against RDxxxx / WRxxxx)
//   tq31 .. tq36  gen-d.js: thirty kinds of Spin2 operation; tq41 .. tq43: bit fields (gen-d-bitfields.json)
//   tq51          the user's JSON workload, one cog, each stage timed; tq61 .. tq68 (gen-e.js): the same programs in cogs 1, 2, 3, 5
//   tq72 .. tq107 gen-f / gen-g.js: sixty more kinds (pins, smart pins, floats, CORDIC, method pointers, SEND, strings, inline PASM,
//                 CASE / CASE_FAST, ABORT, block fills and moves ...), in cog 0 and in cogs 2 and 6
//   tq152 .. tq167 gen-h.js: gen-f's and gen-g's programs with a CT1 INTERRUPT running in the Spin2 cog every 997 / 1499 clocks
//   tq171 .. tq188 gen-i.js: ONE interrupt landing at each clock of a Spin2 loop - eight bodies, then one at eight alignments
//   tqx11 .. 13   gen-x11.js: TWO interrupts (priority, a routine interrupted), STALLI / ALLOWI, TRGINT1, NIXINT1 at every clock - in
//                 cog 0 and cog 5. THE P2 HANGS at "nix 7" (NIXINT1 in the cycle the CALLD is fetched in: the routine is entered
//                 with the state 00, the source still up enters it again from inside, IRET1 is lost) AND SO DOES THE SIMULATOR:
//                 the rows up to there are held, and that there are no more
//   tqx35 .. 39   more of the interrupts: tqx35 (gen-x35.js) THREE at once, each swept in turn; tqx36 (gen-x36.js) the sources SE2 rise,
//                 SE3 fall, SE4 transition, SE1 low, PAT, ATN made by cog 1 at each of 60 clocks; tqx37 (gen-x37.js) the sources a cog
//                 makes itself - QMT, LUT read / write, FBW, the streamer's XFI; tqx40, tqx41 (gen-x40.js) the hub-lock events
//                 (a lock must come from LOCKNEW), the streamer's XMT and XRO; tqx42 (gen-x42.js) XRL and XRO at every clock; tqx38 (gen-x38.js) an interrupt at every clock of HUB code under SKIPF / SKIP; tqx39 the
//                 DEBUG interrupt against INT1
//   tqx34         gen-x34.js: SKIPF / SKIP patterns on the ways into and around hub code - hub to hub by JMP, CALL / RET, _RET_, DJNZ;
//                 hub to a cog routine and back; hub to cog code; cog to hub - all 64 patterns of six bits each
//   tqx14 .. 33   THE NIXINT HAZARD in full (docs/P2-NIXINT-hazard.md): the routine reports its own state, entries and passes and gets
//                 out by itself. tqx14: INT1; tqx15 .. 20 (gen-x15.js): INT1 / 2 / 3, cog and hub code, CT1 passed / a pin's rise /
//                 a pin high (driven by cog 1), the event at each of 40 clocks, the hazard and four ways round it; tqx21: a WAITX
//                 in front of the NIXINT, and a lower interrupt coming inside the routine;
//                 tqx22 .. 33: REP - no way round with the NIXINT LAST in the block (the window grows), one with it not last
//   tqx10         gen-x10.js: an interrupt at every clock of a run of mixed instructions (hub, CORDIC, WAITX, REP, AUGS), cog and hub
//   tqx9          gen-x9.js: the same with a CT1 INTERRUPT landing at every clock (cog.sv's int_state and isr_busy; the source
//                 left up, so the ISR is entered again after each instruction; a WAITX in the way)
//   tqx1 .. tqx8  PASM: SKIPF / EXECF patterns across CALL, JMP, into hub code - every instruction a GETCT (gen-x6 / gen-x8.js;
//                 skip-model.js is cog.sv's skip logic by itself, skip-model-check.js holds it to tqx6's 136 rows)
// Every number is a GETCT difference. ALL OF IT IS HELD: no number may differ.
const fs = require('fs'), path = require('path'), P2 = require('../src/p2sim.js'), D = path.join(__dirname, 'tq');
const sim = (bin, lim = 6e8) => { const p = new P2(); let out = ''; p.onSerial = (pin, b) => { if (pin === 62) out += String.fromCharCode(b); }; p.load(new Uint8Array(bin)); while (!/BENCH DONE|CONCURRENT/.test(out) && p.now < lim && !(/hubx 31 /.test(out))) { p.run(p.now + 2e6); p.log.length = 0; } return out; };
const nums = o => o.split('\n').filter(l => !/INIT|p2run|P2 ROM/.test(l)).join(' ').replace(/_/g, '').match(/[=\s]\d+(?=\s|,|$)/g).map(x => +x.slice(1));
// (TQ n row a b c d: four loop timings; row 99 is gen-h's count of interrupts, which holds DEBUG's own time - not compared.
//  TQI n q :: eight loop timings, gen-i)
const tqn = o => o.split('\n').map(l => l.replace(/_/g, '')).filter(l => /TQI? \d/.test(l) && !/TQ \d+ 99 /.test(l)).flatMap(l => l.replace(/^Cog\d\s+TQI? \d+ \d+ (:: )?/, '').trim().split(/[\s,]+/).map(Number));
let fail = 0; const say = (ok, s) => { console.log((ok ? 'ok   ' : 'FAIL ') + s); if (!ok) fail++; };
for (const n of ['HubTimingProbe', 'TimingRepro', 'LongAccessTiming', 'LongStoreCopyTiming', 'ArrayTiming1', 'ArrayTiming2']) {
  const want = nums(fs.readFileSync(path.join(D, n + '.p2.txt'), 'latin1')), got = nums(sim(fs.readFileSync(path.join(D, n + '.binary'))));
  say(JSON.stringify(want) === JSON.stringify(got), `tq: ${n} (a user's program) - every number as on the P2 (${want.length})` + (JSON.stringify(want) === JSON.stringify(got) ? '' : '\n       P2  ' + want.join(' ') + '\n       sim ' + got.join(' ')));
}
let off = 0, all = 0; const where = [];
for (const f of fs.readdirSync(D).filter(f => /^tq\d+\.binary$/.test(f)).sort((a, b) => parseInt(a.slice(2)) - parseInt(b.slice(2)))) {
  const n = f.replace('.binary', ''), want = tqn(fs.readFileSync(path.join(D, n + '.p2.txt'), 'latin1')), got = tqn(sim(fs.readFileSync(path.join(D, f)))); let b = 0;
  want.forEach((w, i) => { all++; if (got[i] !== w) { off++; b++; } }); if (b) where.push(n + ':' + b);
}
say(off === 0, `tq: the Spin2 benches (tq1 .. tq188) - ${off} of ${all} loop timings differ from the P2${where.length ? ' (' + where.join(' ') + ')' : ''}`);
// the skip benches: every row the chip printed, as printed (tqx4: its 32 patterns; tqx8 hubx 20 runs off its sequence's end - its clocks are from an unset start)
const rows = (o, tag) => o.split('\n').filter(l => l.includes(tag)).map(l => l.replace(/^Cog\d\s+/, '').trim());
for (const [n, tag, keep, lim] of [['tqx1', 'TQX1', null], ['tqx2', 'TQX2', null], ['tqx4', 'TQX4', r => +r.split(' ')[1] < 32], ['tqx6', 'TQX6', null], ['tqx8', 'TQX8', r => !/hubx 20 /.test(r)], ['tqx9', 'TQX9', null], ['tqx10', 'TQX10', null], ['tqx11', 'TQX11', null, 1e8], ['tqx12', 'TQX12', null, 1e8], ['tqx13', 'TQX13', null, 1e8], ['tqx14', 'TQX14', null], ['tqx15', 'TQX15', null], ['tqx16', 'TQX16', null], ['tqx17', 'TQX17', null], ['tqx18', 'TQX18', null], ['tqx19', 'TQX19', null], ['tqx20', 'TQX20', null], ['tqx21', 'TQX21', null], ['tqx22', 'TQX22', null], ['tqx23', 'TQX23', null], ['tqx24', 'TQX24', null], ['tqx25', 'TQX25', null], ['tqx26', 'TQX26', null], ['tqx27', 'TQX27', null], ['tqx28', 'TQX28', null], ['tqx29', 'TQX29', null], ['tqx30', 'TQX30', null], ['tqx31', 'TQX31', null], ['tqx32', 'TQX32', null], ['tqx33', 'TQX33', null], ['tqx34', 'TQX34', null], ['tqx35', 'TQX35', null], ['tqx36', 'TQX36', null], ['tqx37', 'TQX37', null], ['tqx38', 'TQX38', null], ['tqx39', 'TQX39', null], ['tqx40', 'TQX40', null], ['tqx41', 'TQX41', null], ['tqx42', 'TQX42', null]]) {
  let want = rows(fs.readFileSync(path.join(D, n + '.p2.txt'), 'latin1'), tag), gotAll = rows(sim(fs.readFileSync(path.join(D, n + '.binary')), lim), tag), got = gotAll.slice(0, want.length);
  if (keep) { got = got.filter((r, i) => keep(want[i])); want = want.filter(keep); }
  const bad = want.filter((w, i) => w !== got[i]); if (lim && gotAll.length !== want.length) bad.push(`(the P2 stopped after ${want.length} rows - it hangs there - and the simulator printed ${gotAll.length})`);
  say(!bad.length, `tq: ${n} (PASM rows: skip patterns, interrupts) - ${want.length - bad.length} of ${want.length} rows as on the P2` + (bad.length ? '\n       P2  ' + bad[0] + '\n       sim ' + got[want.indexOf(bad[0])] : ''));
}
process.exit(fail ? 1 : 0);
