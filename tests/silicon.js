// The simulator against Chip's P2 Edge: each bench/*.spin2 batch, compiled at each of its BENCH-CLOCKS, simulated,
// and compared line by line with what the chip printed (tests/silicon/NAME-<MHz>.txt, captured by tools/p2run.py).
//   node tests/silicon.js
// Some lines can't match and are left out:
//   bench6 @ 160 MHz  silicon itself varies by an edge there (the jumper delay sits right on a clock)
//   bench7  the "probe" and "debug" lines print absolute CT values, and silicon's CT runs from power-up
//   bench14  DACs seen through the jumpers: routing and levels match; analog settling is an estimate (open)
//   bench15 the two "late WYPIN" words: timing matches, the stale bits left in the shifters differ (open, minor)
//   (bench16 @ 20 MHz, the 3-clock B pulse, is compared since v92: the pulse pin's train started 8 clocks early)
//   (bench18's SINC2 run and the first window of the run after it are compared since v136: the SINC mode applies
//   from a command's first term)
//   bench20, bench21, bench22  the ADC, scope pins and a DAC pin's own ADC: recorded, not compared (silicon's readings carry a count or two of noise; the simulator
//           matches GIO, VIO and the DAC levels to within a few counts); bench48 (the ADC's curve at every gain and the
//           pin's drive in ADC mode) likewise: tests/run.js holds the simulator to it within tolerances
//   bench41 @ 200 MHz  the first USB enable of each speed: the lines float high (pull-ups) and the SE1 error the
//           receiver latches as the pads pull them down depends on the line's analog discharge, an estimate (open);
//           the next tests' hand-off phase follows from it
//   bench40, bench42 "cutpoll", bench47 "ch"  a new cog's DEBUG INIT line, character by character as another cog's
//           RQPIN sees pin 62 go busy: silicon's characters start 1-5 clocks later (the next hub access absorbs it:
//           the lock's release and the cog's first instruction match to the clock; open)
//   bench52-54  the pad's input modes (thresholds, delays, feedback oscillators): analog, held within tolerances below
//           (bench52: each sweep's midpoint within 4 mV (the comparator lines 8 mV: the two DACs used differ);
//           the neighbour's (-b-fb) 10 mV: its own receiver; bench53: every delay within a clock, the 15k / 1.5k RC ones within 20%; bench54: the oscillators with a
//           hysteresis or a clock within 10% (frequency) and 3% (duty), the clocked ones exact)
//   bench58  the OTHER output: noise can't match line by line (silicon's generator state is its own), so each run's
//           facts are compared: the seven cogs' GETRNDs agree on one 64-bit x, every even pin's noise bit is x[pin]
//           (or !x[pin]) at a fixed lag behind GETRND (the same lag in the simulator), the generator's state worked
//           back from x predicts every captured clock, odd pins are NOT their neighbour every clock; the diff lines
//           exact (smart-pin flags and noise bits masked); the ADC readings within 60 counts (noise: 100, a logic noise pin 450)
//   bench60  the DAC modes: levels within 40 counts, output resistances (against P2's drives) within 40, a DAC pin's
//           own ADC within 50 (with Chip's per-pin spread), a BIT_DAC step into the jumpered logic pin within a clock or 8%
//   bench61  the weak drives in the logic modes and ADC mode against a 990R / 124R DAC at 9 levels: within 60 counts
//           (the 1 mA drive 150: its knee)
//   bench62  per-pin spread: every pin's ADC references (25 counts) and its own ADC reading its DAC (60), a DAC pin's own
//           IN never following its level, P0..P3's logic (9 mV), Schmitt and level (4 mV) thresholds
//   bench63  (line by line) the replay-vs-sim findings: async TX RDPIN = the shifter, IN only on a load (never at DIRH
//           or after an ack), clock sweeps of IN and Z; the repository's ack lag; a pulse pin re-armed mid-train
//           counted by P_REG_UP_DOWN and P_COUNT_RISES
//   bench64  BIT_DAC with both nibbles non-zero: static levels within 40 counts, OUT-stepped settles within a clock or
//           8%, NCO / PWM / OTHER-switched edges into the jumpered logic pin each within a clock (OTHER via 990R / 600R: 2);
//           bench65 the same on P1 -> P3, stepped by OUT, by OTHER (P0) and by P1's own NCO (static: P3's ADC, 70)
//   bench66  the level comparator's rise / fall (64 .. 192), level-sync, compare and logic, on P2's own pin and via B,
//           at 16 clock rates (100 .. 250 MHz), 8 edges each: within a clock of silicon's min .. max; the repeater's
//           1k5 / level-fb RC edges within 20%, 15k 25% (the sim ~15-18% slow there: open)
//   bench59  a pin as an analog node: each weak drive's edge into the bare pad and the jumpered pair within 3 clocks or
//           8%; DACs moving on their own (NCO / PWM-driven BIT_DAC, the smart DAC noise and dither modes) read by the
//           jumpered ADC within 40 counts (noise 80)
//   bench67  the 10 uA drive: edges through P2's level comparator at 32 .. 248 (10 uA, 100 uA, 150k) within 11% or 3
//           clocks (the sim's node C ~4% low; 100 uA 14%), statics against P2's 1x ADC input and drives within 120 counts
//   bench68  the ADC's input resistance per gain: P0's dithered DAC through 990R / 124R (and the 2 V 600R / 75R) into P2 at
//           1x .. 100x: each gain's slope ratio 990R / 124R within 0.003 + 5% of its excess, each (gain, DAC) group's lines,
//           less the group's mean (the DACs' offsets amplified), within 100 + 15 x gain; GIO / VIO / FLOAT unmoved within 60
//   bench69  the node C: 150k / 15k / 100 uA / 10 uA edges on a bare pin (P10, P11's comparator listening) and on the
//           jumpered pair (P1 listening, or P2 on its own pin) within 6% or 6 clocks (C_PIN / C_JMP +4%, v81)
//   bench70  the 1x ADC's transfer: a 124R dithered DAC swept 0 .. 3.3 V into P2 / P3, P0..P3's GIO / VIO, within 90 (of 4
//           conversions; the ~5 mV bow near GND, v81)
//   bench71  (line by line) XZERO / XCONT to an idle streamer: they start a clock after the instruction, as XINIT does,
//           and an idle XCONT carries the NCO's leftover phase on (cog_xfr.sv; found by the Streamer window's replay, v82)
//   bench72  (line by line) an immediate mode run past its long's samples repeats the top group (imm2's shift keeps it;
//           the simulator sign-filled before v82), 4 / 2 / 8-bit on P40..P47
//   bench73  (line by line) the scope / ADC capture modes (1a, 8p1a, 2a, 16p2a, 4a) and GETSCP: scope and SINC2 pins on
//           logic inputs (a cog's counter), every byte of every sample at 1, ~6 and 16 clocks a sample; SETSCP's latency
//           and its hold while off (v84: scope A a clock later, SINC A 2 sooner, the SINC result a clock later on the bus)
//   bench74  (line by line) SETXFRQ under a running command (XINIT, XINIT + buffered XCONT / XZERO) at 4 rates and 40
//           offsets, and SETQ + a buffered XCONT / XZERO: the NCO takes the new frq 2 clocks after the instruction,
//           a buffered command's frequency loads as it starts, and POLLXRO keeps a rollover seen the clock after it (v85)
//   bench75  (line by line) a POLLXMT / JXMT loop keeping the streamer's buffer full at 8 rates and 4 poll periods:
//           silicon never stalls; an XMT the clock after POLLXMT / JXMT stays (the simulator lost it and waited forever:
//           bench/streamer-modes.spin2 at a non-power-of-2 XFRQ went idle, v88)
//   bench76  the pin comparator (P2: its pin > P3) against a DAC on the adjacent node (990R / 124R / 600R / 75R at 3
//           thresholds, on P1 or P3) beside the level comparator at the same thresholds, 16 clock rates, 8 edges each:
//           within a clock of silicon's min .. max (990R / 600R are ~2.5 ns slower: the edge kicks the reference node,
//           cmpKick, v91); P0's 1k5 edges within 15%
//   bench77  (line by line) a pulse / transition pin's WYPIN against its base period (B = 3 .. 12, the WYPIN swept across
//           one), a second WYPIN from inside a train to past its end, with counts left, after a WAITCT1, and bench63's
//           re-armed count in PASM: P40's pin and IN flag, a bit per clock (v92: the new count is there from the first
//           period starting more than 9 clocks on; a train re-armed after its end leaves a gap; WYPIN acks IN, seen 4 on)
//   bench63  its "updown" counts are line by line again (v95: they come through Spin2 code, whose timing bench78 holds)
//   bench78  (line by line) clocks from a Spin2 PINSTART's DIRH to inline PASM, six statement sequences at 8 hub phases
//           (the hub-exec handlers' RDLONGs behind the FIFO's fill, v95), and the measuring pin alone; not its row 7
//           (RDPIN 2 clocks after DIRH: silicon's level counter already reads 1, the simulator's 0: open, the count's
//           first clock)
//   bench79  (line by line) the hub FIFO against RDLONG / WRLONG (cog_mem.sv): RDFAST's 10 .. 17 clocks by hub phase; a
//           RDLONG 2 .. 28 clocks after a RDFAST at every slot (the FIFO's 19 reads in its way: + 8); after 6 / 7 RFLONGs;
//           hub-exec RDLONG / WRLONG / SETQ + RDLONG 0 .. 15 NOPs after a branch into hub; nine RDLONGs in a row in hub// (bench4/8/24, the USB logger hand-off, came right with LOCKTRY seeing a release only from the releasing cog's
// sys slot (bench46) and USB pins keeping their last result while off (bench41); bench10's int-atn with v46's sys
// slots; bench33's cut-off INIT lines were a one-off on silicon: a rerun printed them whole, as the simulator does)
const fs = require('fs'), path = require('path');
const { variants, compile, simulate, lines } = require('../tools/bench-jobs.js');

const dir = path.join(__dirname, 'silicon');
const keep = {
  bench7: l => / hub \d+ ::/.test(l),
  bench15: l => !/ 1 ::/.test(l),
  bench42: l => !/ cutpoll /.test(l),
  bench47: l => !/ ch \d+ ::/.test(l),
  bench41: (l, v) => !(v.name === 'bench41-200' && /(full-speed setup [012]|low-speed setup [01]) /.test(l)),
};
// parts of lines left out of the comparison
// (bench78's "dirh 7" lines - a level counter read two clocks after DIRH - were skipped as open until v119)
// (bench99's "mode-change" line was skipped as open until v119: the pin.sv port runs such a pin now)
const trim = {};
const skip = new Set(['bench49-200', 'bench50-20', 'bench50-80', 'bench50-140', 'bench50-200', 'bench50-260', 'bench51-20', 'bench51-200', 'bench48-200', 'bench20-200', 'bench21-200', 'bench22-200', 'bench14-20', 'bench14-200', 'bench6-160', 'bench40-20', 'bench40-200', 'bench52-200', 'bench53-20', 'bench53-80', 'bench53-200', 'bench54-20', 'bench54-200', 'bench55-20', 'bench55-200', 'bench56-20', 'bench56-200', 'bench57-20', 'bench57-80', 'bench57-200', 'bench58-20', 'bench58-80', 'bench58-200', 'bench59-20', 'bench59-80', 'bench59-200', 'bench60-20', 'bench60-80', 'bench60-200', 'bench61-20', 'bench61-80', 'bench61-200', 'bench62-200', 'bench64-20', 'bench64-80', 'bench64-200', 'bench65-20', 'bench65-80', 'bench65-200', ...variants('bench66').map(v => v.name), ...variants('bench67').map(v => v.name), ...variants('bench68').map(v => v.name), ...variants('bench69').map(v => v.name), ...variants('bench70').map(v => v.name), ...variants('bench76').map(v => v.name)]);

(async () => {
  let pass = 0, fail = 0;
  const files = fs.readdirSync(path.join(__dirname, '..', 'bench')).filter(f => /^bench\d+\.spin2$/.test(f)).map(f => f.replace('.spin2', ''));
  for (const f of files) for (const v of variants(f)) {
    const res = path.join(dir, v.name + '.txt');
    if (skip.has(v.name) || !fs.existsSync(res)) continue;
    if (process.env.SILICON_ONLY && !new RegExp('^(?:' + process.env.SILICON_ONLY + ')$').test(f)) continue;   // (v245: SILICON_ONLY='bench93|bench77' runs those batches alone)
    const pick = keep[f] ? l => keep[f](l, v) : () => true;
    const tr = trim[f] || (l => l);
    const want = lines(fs.readFileSync(res, 'latin1')).filter(pick).map(tr);
    const got = lines(simulate(await compile(v), v)).filter(pick).map(tr);
    const n = Math.max(want.length, got.length), bad = [];
    for (let i = 0; i < n; i++) if (want[i] !== got[i]) bad.push([want[i], got[i]]);
    const ok = want.length > 0 && !bad.length;
    console.log(`${ok ? 'ok  ' : 'FAIL'} silicon: ${v.name} matches the P2 (${n - bad.length} of ${n} lines)`);
    for (const [a, b] of bad.slice(0, 3)) console.log('       P2  ' + a + '\n       SIM ' + b);
    ok ? pass++ : fail++;
  }
  // (11 Dec 2026) SILICON_ONLY ends here unless it names one of the benches below: they were all run whatever it said,
  // minutes of them - asking for bench115 alone looked like a run that never finished.
  if (process.env.SILICON_ONLY && !['bench52', 'bench53', 'bench54', 'bench55', 'bench56', 'bench57', 'bench58', 'bench59', 'bench60', 'bench61', 'bench62', 'bench64', 'bench65', 'bench66', 'bench67', 'bench68', 'bench69', 'bench70', 'bench76'].some(f => new RegExp('^(?:' + process.env.SILICON_ONLY + ')$').test(f))) {
    console.log(`\n${pass} passed, ${fail} failed (only ${process.env.SILICON_ONLY})`); process.exit(fail ? 1 : 0); }
  // the pads (bench52-54), within tolerances
  const nums =l => l.split('::')[1].trim().split(/\s+/).map(x => +x.replace(/_/g, ''));
  const name = l => l.split('::')[0].trim();
  for (const f of ['bench52', 'bench53', 'bench54', 'bench66', 'bench76']) for (const v of variants(f)) {
    const res = path.join(dir, v.name + '.txt'); if (!fs.existsSync(res)) continue;
    const want = lines(fs.readFileSync(res, 'latin1')), got = lines(simulate(await compile(v), v)), bad = [];
    for (let i = 0; i < want.length; i++) {
      const a = want[i], b = got[i] || '', n = name(a).replace(/^BENCH\d+ /, ''); if (!b || name(b) !== name(a)) { bad.push([a, b]); continue; }
      const x = nums(a), y = nums(b); let ok = true;
      // bench66: silicon's min .. max of 8 edges; the comparators / logic within a clock of it, the repeater's RC
      // edges (1k5 / 15k / level fb through 1k5) within 20% of their time past the fast repeater's (open: ~15% slow)
      if (f === 'bench66') ok = /^rep .*(1k5|15k|level)/.test(n) ? Math.abs(y[0] - x[0]) <= Math.max(3, (/15k/.test(n) ? 0.25 : 0.2) * (x[0] - 16)) : y[0] >= x[0] - 1 && y[0] <= x[1] + 1;
      // bench76: the pin comparator against a DAC on the adjacent node, the level comparator beside it: within a clock
      // of silicon's min .. max; the 1k5 edges within 15% of their time past the fast edge's
      else if (f === 'bench76') ok = /1k5/.test(n) ? Math.abs(y[0] - x[0]) <= Math.max(2, 0.15 * (x[0] - 14)) : y[0] >= x[0] - 1 && y[0] <= x[1] + 1;
      else if (f === 'bench52') ok = n === 'full' ? x[0] === y[0] : x[1] < 0 ? y[1] < 0 : Math.abs(x[1] - y[1]) <= (/compare|-b-fb/.test(n) ? 200 : 80);
      else if (f === 'bench53') ok = /15k|level128-fb/.test(n) ? Math.abs(y[0] - x[0]) <= Math.max(1, 0.2 * (x[0] - 15)) + 2 : Math.abs(y[0] - x[0]) <= 1;
      else {
        const fq = (u, w) => Math.abs(u - w) <= 0.1 * w, du = (u, w) => Math.abs(u - w) <= 0.03 * x[0];
        if (/keeper/.test(n)) ok = y[1] === 0 && x[1] === 0;
        else if (/sync fast/.test(n) || (v.clk === 20e6 && /-sync/.test(n) && !/150k/.test(n))) ok = Math.abs(y[1] - x[1]) <= 16 && du(y[2], x[2]);
        else if (/schmitt (150k|15k|10ua|100ua|150k-15k)$|schmitt-sync 150k|compare 150k/.test(n) || (v.clk === 200e6 && /level-fbn (64|192)|compare 15k/.test(n))) ok = fq(y[1], x[1]) && du(y[2], x[2]);
        else if (v.clk === 200e6 && /level-fbn/.test(n)) ok = Math.abs(y[1] - x[1]) <= 0.15 * x[1] && du(y[2], x[2]);
        else continue;                                 // (no hysteresis, or a loop faster than the clock: aliased noise on silicon too)
      }
      if (!ok) bad.push([a, b]);
    }
    const ok = !bad.length;
    console.log(`${ok ? 'ok  ' : 'FAIL'} silicon: ${v.name} (pads) within tolerances (${want.length - bad.length} of ${want.length} lines)`);
    for (const [a, b] of bad.slice(0, 4)) console.log('       P2  ' + a + '\n       SIM ' + b);
    ok ? pass++ : fail++;
  }
  // the ADC (bench55-57, with the per-pin spread of Chip's chip): references per pin, nulls per gain, step edges
  const hexes = l => l.split('::')[1].trim().split(/\s+/).map(x => parseInt(x.replace(/[$_]/g, ''), 16) >>> 0);
  const bitsOf = longs => { const o = []; for (const L of longs) for (let b = 0; b < 32; b++) o.push((L >>> b) & 1); return o; };   // (oldest first)
  const edgeAt = (x, lo, hi, W = 8) => {             // the clock where an 8-clock density crosses half way, between lo and hi
    let pre = 0, post = 0; for (let i = lo - 512; i < lo; i++) pre += x[i]; for (let i = hi; i < hi + 512; i++) post += x[i]; pre /= 512; post /= 512;
    const th = (pre + post) / 2; if (Math.abs(post - pre) < 0.1) return null;
    for (let i = lo; i < hi; i++) { let d = 0; for (let j = 0; j < W; j++) d += x[i + j]; d /= W; if (post > pre ? d > th : d < th) return i + W / 2; }
    return null;
  };
  const caps = (ls, tag, per) => { const m = {}; for (const l of ls) { const r = new RegExp(`^BENCH5\\d ${tag} (\\S+) (\\d+) ::`).exec(l); if (r) (m[r[1]] = m[r[1]] || [])[+r[2]] = hexes(l); } for (const k in m) m[k] = per(m[k].flat()); return m; };
  const nearEdge = (a, b) => a === null ? b === null || true : b !== null && Math.abs(a - b) <= Math.max(7, 0.25 * Math.abs(a - Math.round(a / 32 / 32) * 1024));
  for (const f of ['bench55', 'bench56', 'bench57']) for (const v of variants(f)) {
    const res = path.join(dir, v.name + '.txt'); if (!fs.existsSync(res)) continue;
    const want = lines(fs.readFileSync(res, 'latin1')), got = lines(simulate(await compile(v), v)), bad = []; let n = 0;
    if (f === 'bench55') for (let i = 0; i < want.length; i++) {
      if (!/ ref /.test(want[i])) continue; n++;
      const x = nums(want[i].replace(/[a-z]+ /g, '')), y = nums((got[i] || '::').replace(/[a-z]+ /g, '')), tol = v.clk === 20e6 ? 60 : 15;
      if (name(want[i]) !== name(got[i] || '') || [1, 3, 5].some(j => !(Math.abs(x[j] - y[j]) <= tol))) bad.push([want[i], got[i]]);
    }
    if (f === 'bench56') for (let i = 0; i < want.length; i++) {
      const r = / null \d \d (\S+) ::/.exec(want[i]); if (!r) continue; n++;
      const tol = { '1x': 160, '3x': 50, '10x': 20, '30x': 12, '100x': 12 }[r[1]];
      if (name(want[i]) !== name(got[i] || '') || !(Math.abs(nums(want[i])[0] - nums(got[i])[0]) <= tol)) bad.push([want[i], got[i]]);
    }
    if (f !== 'bench57') {                            // (step edges: within 7 clocks, or 25% of a long recovery)
      const A = caps(want, 'step', bitsOf), B = caps(got, 'step', bitsOf);
      for (const k in A) { n++; for (const [lo, hi] of [[62 * 32, 72 * 32], [158 * 32, 168 * 32]]) { const a = edgeAt(A[k], lo, hi), b = B[k] ? edgeAt(B[k], lo, hi) : null; if (a !== null && !nearEdge(a, b)) bad.push([`${k} edge ${a}`, `${k} edge ${b}`]); } }
    } else {                                          // (the digital edge within 4 clocks - see OPEN below; the ADC's lag behind it within 6 clocks or 15%)
      const two = w => { const a = [], d = []; for (let i = 0; i < w.length; i += 2) { a.push(w[i]); d.push(w[i + 1]); } return [bitsOf(a), bitsOf(d)]; };
      const A = caps(want, 'cap', two), B = caps(got, 'cap', two);
      for (const k in A) { n++; for (const [lo, hi] of [[46 * 32, 56 * 32], [94 * 32, 104 * 32]]) {
        const da = edgeAt(A[k][1], lo, lo + 6 * 32), db = B[k] ? edgeAt(B[k][1], lo, lo + 6 * 32) : null, aa = edgeAt(A[k][0], lo, hi), ab = B[k] ? edgeAt(B[k][0], lo, hi) : null;
        // (open: after a WRPIN GIO <-> VIO under the running raw pin, silicon's down-step edge lands a window early,
        // which pin.sv doesn't explain; the ADC's lag behind it still checked)
        // (OPEN since v110: the digital edge was exact while the simulator acked at once. Silicon's ack takes 3 clocks
        // in this mode too (bench89 "ack raw"), and the capture cog's AKPIN / TESTP falls straight through on silicon
        // (bench92: 0 passes of its wait loop) - with that modelled the edge lands 2 .. 4 clocks from silicon's, for a
        // reason not found yet (not SNC_DIR: 5 fits this and breaks bench56). Within 4 clocks until it is.)
        // (v118: settled - the windows start 5 clocks after DIRH, and the ref runs' "window early" is a window lost to
        // the WRPIN's acknowledge. The digital edge is exact again, in every run, and so is the whole P4 capture: below)
        if (da !== db) { bad.push([`${k} digital edge ${da}`, `${k} digital edge ${db}`]); continue; }
        if (aa === null) continue;                    // (still recovering at the capture's end: 10x at 200 MHz)
        if (ab === null || Math.abs((aa - da) - (ab - db)) > Math.max(6, 0.15 * (aa - da))) bad.push([`${k} adc - digital ${aa - da}`, `${k} adc - digital ${ab === null ? null : ab - db}`]);
      } }
    }
    if (f === 'bench57') {                            // (the digital pin's 128 windows: bit for bit the P2's)
      const dig = ls => { const m = {}; for (const l of ls) { const r = /^BENCH57 cap (\S+) (\d+) ::/.exec(l); if (r) (m[r[1]] = m[r[1]] || [])[+r[2]] = hexes(l).filter((x, i) => i & 1).join(); } return m; };
      const A = dig(want), B = dig(got);
      for (const k in A) { n++; for (let i = 0; i < A[k].length; i++) if (A[k][i] !== (B[k] || [])[i]) { bad.push([`${k} ${i} P4 ${A[k][i]}`, `${k} ${i} P4 ${(B[k] || [])[i]}`]); break; } }
    }
    const ok = n > 0 && !bad.length;
    console.log(`${ok ? 'ok  ' : 'FAIL'} silicon: ${v.name} (ADC) within tolerances (${n} items, ${bad.length} off)`);
    for (const [a, b] of bad.slice(0, 4)) console.log('       P2  ' + a + '\n       SIM ' + b);
    ok ? pass++ : fail++;
  }
  // the OTHER output (bench58): the generator's facts, the diff captures, the DACs read by the ADCs
  const P2 = require('../src/p2sim.js');
  const rndFacts = ls => {                            // per rnd run: cogs consistent, pins vs x, prediction from the worked-back state
    const M = (1n << 64n) - 1n, rl = (x, k) => ((x << BigInt(k)) | (x >> BigInt(64 - k))) & M;
    const step = ([a, b]) => { const x = a ^ b; return [rl(a, 24) ^ x ^ ((x << 16n) & M), rl(x, 37)]; };
    const scr = s0 => (9n * rl((5n * s0) & M, 7)) & M;
    const inv = a => { let x = a; for (let i = 0; i < 7; i++) x = (x * (2n - a * x)) & M; return x; }, I9 = inv(9n), I5 = inv(5n);
    const unscr = x => (rl((x * I9) & M, 57) * I5) & M;
    const R = {}, out = [];
    for (const l of ls) { let m = /^BENCH58 rnd (\d) (ina|inb|cog) (\d+) ::/.exec(l); if (!m) continue; const r = R[m[1]] = R[m[1]] || { ina: [], inb: [], cog: [] }; r[m[2]][+m[3]] = hexes(l); }
    const pinv = k => ((P2.RND_PIN_INV[k >> 5] >>> (k & 31)) & 1);
    for (const k of Object.keys(R).sort()) {
      const d = R[k], ina = d.ina.flat(), inb = d.inb.flat(), n = ina.length, lv = (i, p) => p < 32 ? (ina[i] >>> p) & 1 : (inb[i] >>> (p - 32)) & 1;
      const xs = []; let conflicts = 0;
      for (let j = 0; j < 16; j++) { const v = new Array(64).fill(-1); for (let c = 1; c <= 7; c++) for (let b = 0; b < 32; b++) { const e = P2.RND_COG[c][b], x = ((d.cog[c][j] >>> b) & 1) ^ (e >>> 6); if (v[e & 63] >= 0 && v[e & 63] !== x) conflicts++; v[e & 63] = x; } xs.push(v); }
      let odd = 0; const ods = [1]; for (let p = 5; p <= 57; p += 2) ods.push(p); for (let i = 0; i < n; i++) for (const p of ods) if (lv(i, p) === lv(i, p - 1)) odd++;
      const ev = [0]; for (let p = 4; p <= 56; p += 2) ev.push(p);
      let best = null; for (let o = -20; o < 60; o++) { let bad = 0; for (let j = 0; j < 16; j++) for (const p of ev) if ((xs[j][p] ^ pinv(p)) !== lv(2 * j + o, p)) bad++; if (!best || bad < best[1]) best = [o, bad]; }
      let pred = -1;
      if (xs.every(v => v.every(b => b >= 0))) {
        const xv = xs.map(v => v.reduceRight((a, b) => (a << 1n) | BigInt(b), 0n)), s0 = xv.map(unscr);
        // s1 from s0 two, four and six clocks on (GF(2) elimination)
        const rows = []; for (const kk of [1, 2, 3]) { let st = [s0[0], 0n]; for (let i = 0; i < 2 * kk; i++) st = step(st);
          const cols = []; for (let b = 0; b < 64; b++) { let s = [0n, 1n << BigInt(b)]; for (let i = 0; i < 2 * kk; i++) s = step(s); cols.push(s[0]); }
          const rhs = s0[kk] ^ st[0]; for (let r = 0; r < 64; r++) { let m = 0n; for (let b = 0; b < 64; b++) if ((cols[b] >> BigInt(r)) & 1n) m |= 1n << BigInt(b); rows.push([m, (rhs >> BigInt(r)) & 1n]); } }
        let rank = 0; const piv = [];
        for (let b = 0; b < 64; b++) { const i = rows.findIndex((x, j) => j >= rank && (x[0] >> BigInt(b)) & 1n); if (i < 0) continue; [rows[rank], rows[i]] = [rows[i], rows[rank]];
          for (let j = 0; j < rows.length; j++) if (j !== rank && (rows[j][0] >> BigInt(b)) & 1n) { rows[j][0] ^= rows[rank][0]; rows[j][1] ^= rows[rank][1]; } piv.push(b); rank++; }
        if (rank === 64 && rows.slice(64).every(x => !x[1])) {
          let s1 = 0n; for (let i = 0; i < 64; i++) if (rows[i][1]) s1 |= 1n << BigInt(piv[i]);
          let s = [s0[0], s1]; pred = 0; const xAt = []; for (let t = 0; t < n + 80; t++) { xAt.push(scr(s[0])); s = step(s); }
          for (let j = 0; j < 16; j++) if (xAt[2 * j] !== xv[j]) pred++;
          for (let i = best[0]; i < n; i++) for (const p of ev) if ((Number((xAt[i - best[0]] >> BigInt(p)) & 1n) ^ pinv(p)) !== lv(i, p)) pred++;
        }
      }
      let ch = 0; for (let i = 1; i < n; i++) ch += lv(i, 4) !== lv(i - 1, 4);
      out.push({ conflicts, odd, lag: best[0], lagBad: best[1], pred, rate: ch / (n - 1) });
    }
    return out;
  };
  for (const v of variants('bench58')) {
    const res = path.join(dir, v.name + '.txt'); if (!fs.existsSync(res)) continue;
    const want = lines(fs.readFileSync(res, 'latin1')), got = lines(simulate(await compile(v), v)), bad = []; let n = 0;
    const A = rndFacts(want), B = rndFacts(got);
    for (let i = 0; i < A.length; i++) {
      n++; const a = A[i], b = B[i] || {};
      if (a.conflicts || a.odd || a.lagBad || a.pred !== 0 || b.conflicts || b.odd || b.lagBad || b.pred !== 0 || a.lag !== b.lag || Math.abs(a.rate - 0.5) > 0.1 || Math.abs(b.rate - 0.5) > 0.1) bad.push([`rnd ${i} ${JSON.stringify(a)}`, `rnd ${i} ${JSON.stringify(b)}`]);
    }
    // diff kinds 0..2: P0..P3 exact (silicon's undriven pins hold their last level, the simulator's read 0); kind 3: P9
    // (NOT the P8 NCO) the same waveform within a phase shift (open: the NCO sits 8 clocks later against the CT-timed
    // capture at every clock rate; P9 follows the simulator's P8 exactly)
    const diffs = (ls, k) => ls.filter(l => new RegExp(`^BENCH58 diff ${k} `).test(l)).flatMap(hexes);
    for (const k of [0, 1, 2, 3]) {
      const a = diffs(want, k), b = diffs(got, k); if (!a.length) continue; n++;
      if (k < 3) { if (a.length !== b.length || a.some((x, i) => (x & 15) !== (b[i] & 15))) bad.push([`diff ${k} P0..P3 ${a.slice(0, 40).map(x => x & 15).join('')}`, `diff ${k} P0..P3 ${b.slice(0, 40).map(x => x & 15).join('')}`]); continue; }
      const p9 = v => v.map(x => (x >>> 9) & 1);
      const A9 = p9(a), B9 = p9(b), shiftOk = o => A9.slice(30, 220).every((x, i) => x === B9[i + 30 + o]);
      if (!shiftOk(0)) /* exact since v95: the Spin2 code between the NCO's start and the capture is timed right */ bad.push([`diff 3 P9 ${A9.join('').slice(0, 60)}`, `diff 3 P9 ${B9.join('').slice(0, 60)}`]);
    }
    for (let i = 0; i < want.length; i++) {
      if (!/^BENCH58 dac /.test(want[i])) continue; n++;
      const x = nums(want[i].replace(/p[23] /g, '')), y = nums((got[i] || '::').replace(/p[23] /g, ''));
      // (noise into the ADC: each conversion sees its own noise, on silicon and in the simulator alike: a DAC's $88 / $FF
      // dither ~30 counts rms, a logic pin's 0 / 3.3 V ~70, and silicon's runs scatter more (one read 8606 against ~8330))
      const tol = / logic-noise /.test(want[i]) ? 450 : / noise-/.test(want[i]) ? 100 : 60;
      if (name(want[i]) !== name(got[i] || '') || [1, 3].some(j => !(Math.abs(x[j] - y[j]) <= tol))) bad.push([want[i], got[i]]);   // (the second conversions: the first one's window starts before the pin did at 20 / 80 MHz)
    }
    const ok = n > 0 && !bad.length;
    console.log(`${ok ? 'ok  ' : 'FAIL'} silicon: ${v.name} (OTHER, generator) within tolerances (${n} items, ${bad.length} off)`);
    for (const [a, b] of bad.slice(0, 4)) console.log('       P2  ' + a + '\n       SIM ' + b);
    ok ? pass++ : fail++;
  }
  // a pin as an analog node (bench59): weak drives into the pad's capacitance, DACs moving on their own
  for (const v of variants('bench59')) {
    const res = path.join(dir, v.name + '.txt'); if (!fs.existsSync(res)) continue;
    const want = lines(fs.readFileSync(res, 'latin1')), got = lines(simulate(await compile(v), v)), bad = [];
    for (let i = 0; i < want.length; i++) {
      const a = want[i], b = got[i] || ''; if (name(a) !== name(b)) { bad.push([a, b]); continue; }
      const x = nums(a), y = nums(b);
      const ok = / drive /.test(a) ? x.every((u, j) => Math.abs(u - y[j]) <= Math.max(3, 0.08 * u)) : Math.abs(x[0] - y[0]) <= (/ noise :/.test(a) ? 80 : 40);
      if (!ok) bad.push([a, b]);
    }
    const ok = want.length > 0 && !bad.length;
    console.log(`${ok ? 'ok  ' : 'FAIL'} silicon: ${v.name} (analog pins) within tolerances (${want.length - bad.length} of ${want.length} lines)`);
    for (const [a, b] of bad.slice(0, 4)) console.log('       P2  ' + a + '\n       SIM ' + b);
    ok ? pass++ : fail++;
  }
  // the DAC modes (bench60): levels, output resistance, a DAC pin's own ADC, a step into the jumpered pin
  for (const v of variants('bench60')) {
    const res = path.join(dir, v.name + '.txt'); if (!fs.existsSync(res)) continue;
    const want = lines(fs.readFileSync(res, 'latin1')), got = lines(simulate(await compile(v), v)), bad = [];
    let n = 0;
    for (let i = 0; i < want.length; i++) {
      const a = want[i], b = got[i] || ''; if (name(a) !== name(b)) { bad.push([a, b]); continue; }
      const x = nums(a), y = nums(b); n++;
      const tol = / settle /.test(a) ? Math.max(1, 0.08 * Math.abs(x[0])) : / own /.test(a) || / 100ua-/.test(a) ? 50 : / 1ma-/.test(a) ? 60 : 40;   // (1 mA: its knee; 100 uA: fitted on bench61's 990R / 124R, 44 counts on 600R at 20 MHz)
      if (!x.every((u, j) => Math.abs(u - y[j]) <= tol)) bad.push([a, b]);
    }
    const ok = n > 0 && !bad.length;
    console.log(`${ok ? 'ok  ' : 'FAIL'} silicon: ${v.name} (DAC modes) within tolerances (${n - bad.length} of ${n} lines)`);
    for (const [a, b] of bad.slice(0, 4)) console.log('       P2  ' + a + '\n       SIM ' + b);
    ok ? pass++ : fail++;
  }
  // the weak drives in the logic modes and in ADC mode (bench61): static points against a 990R / 124R DAC, read by
  // the DAC pin's own ADC
  for (const v of variants('bench61')) {
    const res = path.join(dir, v.name + '.txt'); if (!fs.existsSync(res)) continue;
    const want = lines(fs.readFileSync(res, 'latin1')), got = lines(simulate(await compile(v), v)), bad = [];
    for (let i = 0; i < want.length; i++) {
      const a = want[i], b = got[i] || ''; if (name(a) !== name(b)) { bad.push([a, b]); continue; }
      const tol = / 1ma /.test(a) ? 150 : 60;          // (the 1 mA drive's knee is round on silicon, a corner in the model)
      if (Math.abs(nums(a)[0] - nums(b)[0]) > tol) bad.push([a, b]);
    }
    const ok = want.length > 0 && !bad.length;
    console.log(`${ok ? 'ok  ' : 'FAIL'} silicon: ${v.name} (logic-mode drives) within tolerances (${want.length - bad.length} of ${want.length} lines)`);
    for (const [a, b] of bad.slice(0, 4)) console.log('       P2  ' + a + '\n       SIM ' + b);
    ok ? pass++ : fail++;
  }
  // per-pin spread (bench62, with Chip's per-pin spread): each pin's ADC references and its own ADC's reading of its
  // DAC, a DAC pin's own IN (never follows its level), P0..P3's receivers' thresholds
  for (const v of variants('bench62')) {
    const res = path.join(dir, v.name + '.txt'); if (!fs.existsSync(res)) continue;
    const want = lines(fs.readFileSync(res, 'latin1')), got = lines(simulate(await compile(v), v)), bad = [];
    for (let i = 0; i < want.length; i++) {
      const a = want[i], b = got[i] || ''; if (name(a) !== name(b)) { bad.push([a, b]); continue; }
      const x = nums(a)[0], y = nums(b)[0];
      // (refs: the references drift ~16 counts since bench55; thresholds in DAC16 counts (50 uV): the simulator's
      // dithered DAC flips between two 8-bit levels, so a logic threshold lands on that 12.9 mV grid: 9 mV; the rest 4 mV)
      const tol = / ref /.test(a) ? 25 : / dac /.test(a) ? 60 : / thr /.test(a) ? 0 : / logic /.test(a) ? 180 : 80;
      if (Math.abs(x - y) > tol) bad.push([a, b]);
    }
    const ok = want.length > 0 && !bad.length;
    console.log(`${ok ? 'ok  ' : 'FAIL'} silicon: ${v.name} (per-pin spread) within tolerances (${want.length - bad.length} of ${want.length} lines)`);
    for (const [a, b] of bad.slice(0, 4)) console.log('       P2  ' + a + '\n       SIM ' + b);
    ok ? pass++ : fail++;
  }
  // BIT_DAC with both nibbles non-zero (bench64): static levels, OUT-stepped settles, and NCO / PWM / OTHER-switched
  // edges into the jumpered logic pin (each edge's clock)
  for (const v of [...variants('bench64'), ...variants('bench65')]) {
    const res = path.join(dir, v.name + '.txt'); if (!fs.existsSync(res)) continue;
    const want = lines(fs.readFileSync(res, 'latin1')), got = lines(simulate(await compile(v), v)), bad = [];
    for (let i = 0; i < want.length; i++) {
      const a = want[i], b = got[i] || ''; if (name(a) !== name(b)) { bad.push([a, b]); continue; }
      const x = nums(a), y = nums(b);
      // (a BIT_DAC stepped through OTHER by its neighbour P0: the neighbour's edge kicks the node (dacXtalk), within 2
      // clocks; P3's ADC (bench65 static) reads the 600R levels ~60 counts high at 20 MHz)
      const tol = / static /.test(a) ? 70 : / other (990|600)/.test(a) ? 2 : / settle /.test(a) ? Math.max(1, 0.08 * Math.abs(x[0])) : 1;
      if (!x.every((u, j) => (u === 0) === (y[j] === 0) && Math.sign(u) === Math.sign(y[j]) && Math.abs(u - y[j]) <= tol)) bad.push([a, b]);
    }
    const ok = want.length > 0 && !bad.length;
    console.log(`${ok ? 'ok  ' : 'FAIL'} silicon: ${v.name} (BIT_DAC) within tolerances (${want.length - bad.length} of ${want.length} lines)`);
    for (const [a, b] of bad.slice(0, 4)) console.log('       P2  ' + a + '\n       SIM ' + b);
    ok ? pass++ : fail++;
  }
  // the 10 uA drive's current and knee (bench67): edges from the fast opposite level through P2's level comparator
  // at 32 .. 248 (10 uA, 100 uA, 150k), and static points against P2's ADC input and its 150k / 15k / 1k5 drives
  for (const v of variants('bench67')) {
    const res = path.join(dir, v.name + '.txt'); if (!fs.existsSync(res)) continue;
    const want = lines(fs.readFileSync(res, 'latin1')), got = lines(simulate(await compile(v), v)), bad = [];
    for (let i = 0; i < want.length; i++) {
      const a = want[i], b = got[i] || ''; if (name(a) !== name(b)) { bad.push([a, b]); continue; }
      const x = nums(a)[0], y = nums(b)[0];
      // (edges: the sim's node C is ~4% low, the knee a corner where silicon's is round: 11% or 3 clocks; statics: P2's
      // ADC reads ~30 counts high at GND on silicon, the 100 uA knee against 150k 110: 120 counts)
      // (100 uA's edges run 9-13% fast at 200 MHz: its dynamic current looks ~105 uA against bench61's static 111; open)
      const tol = / edge /.test(a) ? Math.max(3, (/ 100ua /.test(a) ? 0.14 : 0.11) * x) : 120;
      if (Math.abs(x - y) > tol) bad.push([a, b]);
    }
    const ok = want.length > 0 && !bad.length;
    console.log(`${ok ? 'ok  ' : 'FAIL'} silicon: ${v.name} (10 uA drive) within tolerances (${want.length - bad.length} of ${want.length} lines)`);
    for (const [a, b] of bad.slice(0, 4)) console.log('       P2  ' + a + '\n       SIM ' + b);
    ok ? pass++ : fail++;
  }
  // the node capacitance (bench69): the same weak-drive edges on a bare pin (P10, timed by P11's comparator on its
  // neighbour) and on the jumpered pair (P0, timed by P1 the same way or by P2 on its own pin)
  for (const v of variants('bench69')) {
    const res = path.join(dir, v.name + '.txt'); if (!fs.existsSync(res)) continue;
    const want = lines(fs.readFileSync(res, 'latin1')), got = lines(simulate(await compile(v), v)), bad = [];
    for (let i = 0; i < want.length; i++) {
      const a = want[i], b = got[i] || ''; if (name(a) !== name(b)) { bad.push([a, b]); continue; }
      const x = nums(a), y = nums(b);
      // (6% or 6 clocks: the falls through 191 run up to 6 clocks short, the comparator's recovery from far past it)
      if (!x.every((u, j) => Math.abs(u - y[j]) <= Math.max(6, 0.06 * u))) bad.push([a, b]);
    }
    const ok = want.length > 0 && !bad.length;
    console.log(`${ok ? 'ok  ' : 'FAIL'} silicon: ${v.name} (node capacitance: bare pin vs jumpered pair) within tolerances (${want.length - bad.length} of ${want.length} lines)`);
    for (const [a, b] of bad.slice(0, 4)) console.log('       P2  ' + a + '\n       SIM ' + b);
    ok ? pass++ : fail++;
  }
  // the 1x ADC's transfer over the whole range (bench70): a 124R dithered DAC swept into P2 and P3, and P0..P3's references
  for (const v of variants('bench70')) {
    const res = path.join(dir, v.name + '.txt'); if (!fs.existsSync(res)) continue;
    const want = lines(fs.readFileSync(res, 'latin1')), got = lines(simulate(await compile(v), v)), bad = [];
    for (let i = 0; i < want.length; i++) {
      const a = want[i], b = got[i] || ''; if (name(a) !== name(b)) { bad.push([a, b]); continue; }
      // (four conversions summed: within 90, the upper half's per-pin gain differences up to ~70)
      if (Math.abs(nums(a).pop() - nums(b).pop()) > 90) bad.push([a, b]);
    }
    const ok = want.length > 0 && !bad.length;
    console.log(`${ok ? 'ok  ' : 'FAIL'} silicon: ${v.name} (1x ADC transfer, near GND) within tolerances (${want.length - bad.length} of ${want.length} lines)`);
    for (const [a, b] of bad.slice(0, 4)) console.log('       P2  ' + a + '\n       SIM ' + b);
    ok ? pass++ : fail++;
  }
  // the ADC's input resistance in each gain (bench68): the slope of the reading against P0's DAC level through 990R
  // over that through 124R is (Rin + 990) / (Rin + 124)
  for (const v of variants('bench68')) {
    const res = path.join(dir, v.name + '.txt'); if (!fs.existsSync(res)) continue;
    const want = lines(fs.readFileSync(res, 'latin1')), got = lines(simulate(await compile(v), v)), bad = [];
    const G = { '1x': 1, '3x': 3, '10x': 10, '30x': 30, '100x': 100 };
    const pts = (L, g, r) => L.map(l => / adc (\S+) (\S+) ([\d_]+) :: ([\d_]+)/.exec(l)).filter(m => m && m[1] === g && m[2] === r).map(m => [+m[3].replace(/_/g, ''), +m[4].replace(/_/g, '')]).filter(p => p[1] > 500 && p[1] < 65000);
    const slope = P => { const n = P.length, mx = P.reduce((s, p) => s + p[0], 0) / n, my = P.reduce((s, p) => s + p[1], 0) / n; let a = 0, b = 0; for (const [x, y] of P) { a += (x - mx) * (y - my); b += (x - mx) ** 2; } return a / b; };
    // (lines: each (gain, DAC) group less its mean difference - the DACs' level offsets amplified up to 100x, which
    // bench56 / bench70 hold - within 100 + 15 x gain; clipped readings (0 / 65535) left out; GIO / VIO / FLOAT within 60)
    const grp = l => (/ adc (\S+ \S+)/.exec(l) || [])[1], mean = {};
    for (let i = 0; i < want.length; i++) { const k = grp(want[i]), x = nums(want[i]).pop(), y = nums(got[i] || '').pop(); if (!k || !(x > 500 && x < 65000)) continue; (mean[k] = mean[k] || []).push(y - x); }
    for (const k in mean) mean[k] = mean[k].reduce((s, d) => s + d, 0) / mean[k].length;
    for (let i = 0; i < want.length; i++) {
      const a = want[i], b = got[i] || ''; if (name(a) !== name(b)) { bad.push([a, b]); continue; }
      const x = nums(a).pop(), y = nums(b).pop(), k = grp(a);
      if (k ? x > 500 && x < 65000 && Math.abs(y - x - mean[k]) > 100 + 15 * G[k.split(' ')[0]] : Math.abs(x - y) > 60) bad.push([a, b]);
    }
    const rho = {};
    for (const g in G) {
      const si = slope(pts(want, g, '124r')) / slope(pts(want, g, '990r')), sm = slope(pts(got, g, '124r')) / slope(pts(got, g, '990r'));
      rho[g] = [+si.toFixed(4), +sm.toFixed(4)];
      if (!(Math.abs(sm - si) <= 0.003 + 0.05 * (si - 1))) bad.push(['slope ratio ' + g + ' ' + si.toFixed(5), 'slope ratio ' + g + ' ' + sm.toFixed(5)]);
    }
    const ok = want.length > 0 && !bad.length;
    console.log(`${ok ? 'ok  ' : 'FAIL'} silicon: ${v.name} (ADC input resistance per gain) within tolerances (${want.length - bad.length} of ${want.length} lines; 124R / 990R slope ratios P2, sim: ${JSON.stringify(rho)})`);
    for (const [a, b] of bad.slice(0, 4)) console.log('       P2  ' + a + '\n       SIM ' + b);
    ok ? pass++ : fail++;
  }
  console.log(`\n${pass} passed, ${fail} failed`);  process.exit(fail ? 1 : 0);
})();
