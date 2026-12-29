// gen-h: gen-f's and gen-g's programs WITH A CT1 INTERRUPT RUNNING IN THE SPIN2 COG (a PASM ISR put in by REGEXEC, as Chip's
// interrupt-driven video drivers do), every PERIOD clocks: each loop's time then holds every entry's clock - which
// instruction of the interpreter the CALLD followed, the FIFO's and the hub's phase after it.
// (The CT1 timer is set again before each timed loop - call(#isr_start) - because the time DEBUG takes between them is not held
// to the clock here.)
// node tests/tq/gen-h.js <dir with tqN.spin2 of gen-f / gen-g (cog 0)> <outdir> <N> <newN> <period>
const fs = require('fs'), path = require('path'); const { compile } = require(path.resolve(__dirname, '..', 'simrun.js'));
(async () => { const [src, out, n, m, per] = process.argv.slice(2);
  let s = fs.readFileSync(path.join(src, `tq${n}.spin2`), 'latin1');
  s = s.replace('PUB Main() | r, n\n', `PUB Main() | r, n\n  pr6 := ${per}\n  regexec(@chunk)\n`).replace(new RegExp(`TQ ${n} `, 'g'), `TQ ${m} `);
  s = s.replace(/  t := getct\(\)\n/g, '  call(#isr_start)\n  t := getct()\n');
  s = s.replace('  debug("BENCH DONE")', '  debug("TQ ' + m + ' 99 ", udec_(pr5), " 0 0 0")\n  debug("BENCH DONE")');
  s += `\nchunk   word    isr_start, isr_end - isr_start - 1\n        org     $100\nisr_start\n        stalli\n        setint1 #0\n        nixint1\n        mov     ijmp1, #isr\n        getct   pr7\n        addct1  pr7, pr6\n        setint1 #1\n        allowi\n        ret\nisr     addct1  pr7, pr6\n        add     pr5, #1\n        reti1\nisr_end\n`;
  fs.writeFileSync(path.join(out, `tq${m}.spin2`), s);
  try { const r = await compile(s, { debug: true }); fs.writeFileSync(path.join(out, `tq${m}.binary`), Buffer.from(r.binary)); console.log('tq' + m, r.binary.length); } catch (e) { console.log('tq' + m, 'ERR', e.message.slice(0, 300)); } })();
