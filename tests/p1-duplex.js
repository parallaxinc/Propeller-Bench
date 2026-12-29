// THE KNOCK (v230-pre5): every request heard at its first sending, proved on the simulated chip, bit for bit, with no app in between.
//   node tests/p1-duplex.js [requests a case, default 600]
// A program prints flat out through FullDuplexSerial (so the kernel is sending text nearly all the time). Requests are put
// on the line at SWEPT PHASES of the kernel's byte - each one a few clocks later in the bit than the last - and EVERY ONE
// must be answered at its first sending: its own mark, the right bytes, LF (CR would say "this was the request again").
// The text meanwhile must come through whole: every line in turn, none lost, none twice, none broken - and its bytes 2 and
// 16, which go marked (16, then the byte with bit 6 turned), must come back as they were printed.
// Cases: each clock tier of linkFor, and the PC's baud 2 % off either way (the chip model reads and writes at that rate).
const fs = require('fs'), path = require('path');
const { make } = require('../tools/p1debug/harness.js');
const N = +process.argv[2] || 600, KNOCK = process.argv[3] === undefined ? 3 : +process.argv[3];      // (the $FF bytes in front of each request)
const FDS = fs.readFileSync(path.join(__dirname, 'p1', 'FullDuplexSerial.spin'), 'utf8');
const prog = (clk, xin) => `CON
  _clkmode = ${clk}
  _xinfreq = ${xin}
OBJ
  ser : "FullDuplexSerial"
VAR
  long n
PUB main | d, v, s
  ser.start(31, 30, 0, 115200)
  repeat
    n++
    ser.tx("n")
    v := n
    d := 100_000
    s := false
    repeat 6
      if v => d or s or d == 1
        ser.tx(v / d + "0")
        v //= d
        s := true
      d /= 10
    ser.tx(2)
    ser.tx(16)
    ser.tx(n & $FF)
    ser.tx(13)
`;
async function one(name, clk, xin, skew, o = {}) {
  const H = await make({ 'flat.spin': prog(clk, xin), 'FullDuplexSerial.spin': FDS }, 'flat.spin', { pasm: o.pasm, freq: undefined, latency: 0.2 });
  // the chip model at a baud a little off: both what it reads and what it writes
  const chip = H.chip, cpb0 = chip.cpb;
  await H.s.start([]); await H.sleep(50); H.stop();                 // (the session only to say "begin"; from here the line is ours)
  const P1Chip = require('./lib/p1chip.js');
  // a second model on the same P1 would lose the wave: instead, the skew is put into the bytes we write and read ourselves
  const p = chip.p, cpb = cpb0 * (1 + skew);
  let rxEnd = 0; const write = bytes => { let t = Math.max(p.clk + 2, rxEnd); const put = (at, v) => p.rxWave.push([Math.round(at), v]);
    for (const b of bytes) { put(t, 0); for (let k = 0; k < 8; k++) put(t + cpb * (k + 1), b >> k & 1); put(t + cpb * 9, 1); t += cpb * 10; } rxEnd = Math.ceil(t); if (p.rxWaveI > 4096) { p.rxWave.splice(0, p.rxWaveI); p.rxWaveI = 0; } };
  // our own reader of P30, at the skewed rate (the model's own goes on beside it, unused)
  let level = 1, frame = null; const got = [], prev = p.onPins;
  const flush = now => { while (frame && now >= frame.t0 + cpb * 9.5) { const fr = frame, lvl = t => { let v = 1; for (const [c, x] of fr.edges) { if (c > t) break; v = x; } return v; };
    let b = 0; for (let k = 0; k < 8; k++) b |= lvl(fr.t0 + cpb * (1.5 + k)) << k; if (lvl(fr.t0 + cpb * 9.5)) got.push(b); else got.push(-1);
    const after = fr.edges.filter(([c]) => c > fr.t0 + cpb * 9.5); frame = null; level = 1; for (const [c, x] of after) edge(c, x); } };
  function edge(t, x) { flush(t); if (frame) frame.edges.push([t, x]); else if (level === 1 && x === 0) frame = { t0: t, edges: [[t, 0]] }; level = x; }
  let last = 1; p.onPins = (clk, out, dir) => { if (prev) prev(clk, out, dir); const tx = (dir >>> 30 & 1) ? (out >>> 30 & 1) : 0; if (tx !== last) { last = tx; edge(clk, tx); } };
  const run = clocks => { p.run(clocks); flush(p.clk); return got.splice(0); };

  // the line's sorter: text (unmarked), and frames by their marks
  let text = [], esc = false, fr = null, answers = [], bad = [], framing = 0;
  const feed = bytes => { for (const c of bytes) {
    if (c < 0) { framing++; continue; }
    if (!fr) { if (c === 2) fr = { b: [] }; else if (esc) { esc = false; text.push(c ^ 0x40); } else if (c === 16) esc = true; else text.push(c); continue; }      // (an STX is a frame's start even between a 16 and its byte)
    fr.b.push(c);
    if (fr.b.length === 1 && c === 0x21) { bad.push('stop news: none is expected here'); fr = null; continue; }
    if (fr.b.length === 6) { answers.push(fr.b); fr = null; }      // mark, four bytes, the end
  } };
  const req = (mark, pieces) => { const n = pieces.length, b = [2, mark, n + 1, ...pieces, 0]; let sum = n + 1; for (const x of pieces) sum += x; b.push(-sum & 255); return b; };
  const want = [p.hub ? 0 : 0]; const f = chip.freq, expect = [f & 255, f >> 8 & 255, f >> 16 & 255, f >>> 24];      // the long at 0: the clock's frequency
  const bit = cpb0, byteT = bit * 10, step = Math.max(3, Math.round(byteT * 1.618 / N * 8) | 1);                    // phases: across the byte many times over, a few clocks apart
  // (our reader joined in the middle of text that has no gap between its bytes, and can be out of step for a while: a first request, whose
  // answer comes after a pause in the text, puts it in step - and only from there on is anything counted)
  feed(run(Math.round(f / 50))); write([...Array(KNOCK).fill(255), ...req(96, [0x80, 0x00, 4])]); feed(run(Math.round(byteT * 60))); framing = 0; text = []; esc = false; fr = null; answers = []; bad = [];                                                                                    // 20 ms: the text is flowing
  let firsts = 0, repeats = 0, none = 0, wrong = 0, worst = 0, mark = 97;
  for (let i = 0; i < N; i++) {
    feed(run(Math.round(f * (o.pasm ? 0.07 : 0.03) + byteT * 3 + (i * step) % Math.round(byteT * 2.5))));      // (30 ms on - 70 with the PASM parts, whose idle loop is longer: the kernel keeps the text back for 25 ms and more after an answer, the USB adapter's due, and it is flowing again)
    mark = 97 + (mark - 97 + 1) % 26; answers = [];
    const t0 = p.clk; write([...Array(KNOCK).fill(255), ...req(mark, [0x80, 0x00, 4])]);
    const limit = t0 + Math.round(byteT * (40 + KNOCK));                                                                    // 8 bytes in, 7 out, and a text byte's worth: 40 byte times is ample
    while (!answers.length && p.clk < limit) feed(run(Math.round(bit * 2)));
    if (!answers.length) { none++; if (bad.length < 5) bad.push(`request ${i}: no answer (sent ${(t0 % Math.round(byteT))} clocks into a byte time)`); feed(run(Math.round(byteT * 30))); continue; }
    const a = answers[0]; worst = Math.max(worst, p.clk - t0);
    if (a[0] !== mark || a.slice(1, 5).join() !== expect.join()) { wrong++; if (bad.length < 5) bad.push(`request ${i}: answered ${a.join(' ')}`); }
    else if (a[5] === 13) repeats++; else if (a[5] === 10) firsts++; else { wrong++; if (bad.length < 5) bad.push(`request ${i}: ended with ${a[5]}`); }
  }
  feed(run(Math.round(byteT * 30)));
  // the text: n<number> 2 16 <n & 255> CR, every number in turn
  let lines = 0, tbad = 0, at = 0, prevN = null, firstBad = '';
  const T = text; let i0 = T.indexOf(13); at = i0 + 1;                                                             // (from the first whole line)
  while (at < T.length) { const e = T.indexOf(13, at + 4); if (e < 0) break; const L = T.slice(at, e); at = e + 1;
    // (its own bytes may be 13: the line is n, digits, 2, 16, one byte - so the end is the 13 after those)
    let k = 1, num = 0; while (k < L.length && L[k] >= 48 && L[k] <= 57) num = num * 10 + L[k++] - 48;
    let ok = L[0] === 110 && k > 1 && L[k] === 2 && L[k + 1] === 16;
    if (ok && L.length === k + 2 && (num & 255) === 13) { at = e + 2; }                                           // the byte itself was the 13 we stopped at: the true end is the next
    else ok = ok && L.length === k + 3 && L[k + 2] === (num & 255);
    if (ok && prevN !== null && num !== prevN + 1) ok = false;
    if (!ok && prevN === null && !lines) continue;      // (not in step with the lines yet)
    if (!ok) { tbad++; if (!firstBad) firstBad = `after n=${prevN}: ${L.slice(0, 16).join(' ')}`; prevN = null; } else { prevN = num; lines++; }
  }
  const ok = firsts === N && !repeats && !none && !wrong && !tbad && !framing && lines > 100 && !bad.length;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${chip.freq / 1e6} MHz, ${Math.round(chip.freq / cpb0)} baud${skew ? ' (the PC ' + (skew > 0 ? 'slow' : 'fast') + ' by ' + Math.abs(skew * 100) + ' %)' : ''}${o.pasm ? ', PASM build' : ''} - ${N} requests (${KNOCK} knocks) while it prints flat out: ${firsts} answered at once, ${repeats} as repeats, ${none} not at all, ${wrong} wrong; the slowest answer ${(worst / chip.freq * 1000).toFixed(2)} ms after its first bit; text: ${lines} lines in turn, ${tbad} broken, ${framing} bytes out of frame` + (ok ? '' : '\n     ' + bad.concat(firstBad ? ['text: ' + firstBad] : []).join('\n     ')));
  return ok;
}
(async () => {
  let all = true;
  const cases = [['80 MHz', 'xtal1 + pll16x', '5_000_000', 0], ['80 MHz', 'xtal1 + pll16x', '5_000_000', 0.02], ['80 MHz', 'xtal1 + pll16x', '5_000_000', -0.02],
    ['40 MHz', 'xtal1 + pll8x', '5_000_000', 0], ['40 MHz', 'xtal1 + pll8x', '5_000_000', 0.02], ['40 MHz', 'xtal1 + pll8x', '5_000_000', -0.02],
    ['20 MHz', 'xtal1 + pll4x', '5_000_000', 0], ['10 MHz', 'xtal1 + pll2x', '5_000_000', 0], ['5 MHz', 'xtal1 + pll1x', '5_000_000', 0]];
  for (const c of cases) all = await one(...c) && all;
  all = await one('80 MHz', 'xtal1 + pll16x', '5_000_000', 0, { pasm: true }) && all;
  all = await one('40 MHz', 'xtal1 + pll8x', '5_000_000', 0, { pasm: true }) && all;
  process.exit(all ? 0 : 1);
})().catch(e => { console.log('ERROR', e.stack || e); process.exit(2); });
