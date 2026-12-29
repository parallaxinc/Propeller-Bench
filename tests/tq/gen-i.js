// gen-i: ONE INTERRUPT LANDING AT EACH CLOCK OF A SPIN2 LOOP. The loop (2 passes of a body) is timed N times; before pass q a one-shot
// CT1 interrupt is set q clocks further on (call(#isr_start), pr6 = 30 + q), so each time printed holds one entry: the
// instruction of the interpreter the CALLD followed and what the FIFO and the hub did after it.
// A row: the body's number, q of the first value, then 8 loop times.
// node tests/tq/gen-i.js <outdir> <first number> [one body | -] [N] [passes] [pads: k++ in front, to move the loop's bytecodes]
const path = require('path'), fs = require('fs'); const { compile } = require(path.resolve(__dirname, '..', 'simrun.js'));
const bodies = [
 ['k := (i < 5) ? k + 1 : k - 1', 'k := k signx 7'],
 ['a, b := polxy(i * 50, i << 24)', 'k := a - b'],
 ['strcopy(@destData, @str1, 20)', 'k += byte[@destData + (i & 7)]'],
 ['case_fast i & 3', '  0: k += 3', '  1: k -= 2', '  2: k ^= 5', '  3: k++'],
 ['longfill(@destData, i, 12)', 'longmove(@sourceData + 4, @destData, 11)'],
 ['bytemove(@destData + 3, @destData, 61)'],
 ['k := Helper3(i, k, @sourceData)', 'sq.[5..2] := k'],
 ['f := float(i) *. 1.5 +. f', 'k := trunc(f)', 'sourceData[i & 15] := destData[i & 7]++'],
];
const N = +process.argv[5] || 960, PASSES = +process.argv[6] || 2, PADS = +process.argv[7] || 0, ONLY = process.argv[4] === undefined || process.argv[4] === '-' ? -1 : +process.argv[4];
function src(b, num) {
  let s = `{Spin2_v45}\nCON\n  _clkfreq = 200_000_000\nVAR\n  LONG sourceData[80], destData[80], k, a, b, j, f, sq, cnt\n  LONG tm[${N}]\n\nPUB Main() | q, t, i, n\n  n := ${PASSES}\n${'  k++\n'.repeat(PADS)}  repeat q from 0 to ${N - 1}\n    pr6 := 30 + q\n    call(#isr_start)\n    t := getct()\n    repeat i from 1 to n\n`;
  for (const l of bodies[b]) s += '      ' + l + '\n';
  s += `    tm[q] := getct() - t\n  repeat q from 0 to ${N - 1} step 8\n    debug("TQI ${num} ", udec_(q), " :: ", udec_long_array_(@tm[q], 8))\n  debug("BENCH DONE")\n\n`;
  s += 'PRI Helper3(x, y, z) : r\n  r := x * 5 + long[z][x & 7] - y\n\nDAT\nstr1 byte "Propeller 2 timing",0\n';
  s += `\n        org     $100\nisr_start\n        stalli\n        setint1 #0\n        nixint1\n        mov     ijmp1, #isr\n        getct   pr7\n        addct1  pr7, pr6\n        setint1 #1\n        allowi\n        ret\nisr     setint1 #0\n        add     pr5, #1\n        reti1\nisr_end\n`;
  return s.replace('PUB Main() | q, t, i, n\n', 'PUB Main() | q, t, i, n\n  regexec(@chunk)\n').replace('\n        org     $100\n', '\nchunk   word    isr_start, isr_end - isr_start - 1\n        org     $100\n'); }
(async () => { const out = process.argv[2], first = +process.argv[3] || 171; for (let b = 0; b < bodies.length; b++) { if (ONLY >= 0 && b !== ONLY) continue; const n = first + (ONLY >= 0 ? 0 : b), s = src(b, n); fs.writeFileSync(path.join(out, `tq${n}.spin2`), s); try { const r = await compile(s, { debug: true }); fs.writeFileSync(path.join(out, `tq${n}.binary`), Buffer.from(r.binary)); console.log('tq' + n, r.binary.length); } catch (e) { console.log('tq' + n, 'ERR', e.message.slice(0, 300)); } } })();
