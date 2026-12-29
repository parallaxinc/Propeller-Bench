// the smallest sub-expression of a differing program's first differing statement that still differs
const { both } = require('./diff.js'); const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'latin1'), r = both(src);
if (r.error) { console.log(r.error); process.exit(); } if (r.ok) { console.log('SAME'); process.exit(); }
const lines = src.split('\n'), end = lines.findIndex(l => /\$7FF0/.test(l)), tail = lines.slice(end);
// the first statement line (from the top) such that the program cut after it still differs
let cut = -1; for (let k = 5; k < end; k++) { if (/^  \S/.test(lines[k + 1] || '') || k + 1 === end) { const t = lines.slice(0, k + 1).concat(['  long[$7FE0] := a', '  long[$7FE4] := b', '  long[$7FE8] := c', '  long[$7FEC] := d', '  long[$7FDC] := gl', '  long[$7FD8] := gw', '  long[$7FD4] := gb'], tail).join('\n'); const q = both(t); if (!q.ok) { cut = k; console.log('first differing after line', k + 1, (q.error || q.diffs.slice(0, 2).join(' | '))); break; } } }
if (cut < 0) process.exit();
let st = cut; while (!/^  \S/.test(lines[st])) st--;
console.log(lines.slice(st, cut + 1).join('\n'));
const line = lines[cut], subs = new Set(); for (let i = 0; i < line.length; i++) if (line[i] === '(') { let d = 0; for (let j = i; j < line.length; j++) { if (line[j] === '(') d++; if (line[j] === ')') { d--; if (!d) { subs.add(line.slice(i, j + 1)); break; } } } }
for (const e of [...subs].sort((a, b) => a.length - b.length)) { const t = lines.slice(0, st).concat([`  long[$7FC0] := ${e}`, '  long[$7FE0] := a', '  long[$7FE4] := b', '  long[$7FE8] := c', '  long[$7FEC] := d', '  long[$7FDC] := gl', '  long[$7FD8] := gw', '  long[$7FD4] := gb'], tail).join('\n'); const q = both(t); if (q.invalid) continue; if (!q.ok) { console.log('SMALLEST:', e, '\n ', q.error || q.diffs.slice(0, 3).join(' | ')); fs.writeFileSync('/tmp/red.spin', t); fs.writeFileSync('/tmp/red.pasm.spin', q.pasm || ''); break; } }
