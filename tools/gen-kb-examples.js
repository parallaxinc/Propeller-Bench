// The example programs the app's own guides name (bench/hdmi-audio.spin2 ...) as pages of the app's Knowledge Base,
// so kb_read and the Knowledge Base window can open them. (v224; findings 7: the guides said "bench/hdmi-audio.spin2 is
// the example" and the file was nowhere in the page.)   node tools/gen-kb-examples.js   writes src/kb-examples.js
// (lane 11, 27 Dec 2026) Two more kinds of page, made here so that no new file has to be named in index.html or in
// tools/bench-headless.js:
//   GUIDE PAGES KEPT AS TEXT   docs/kb-pages/NAME.md -> guides/NAME.md, as it stands
//   A PAGE OF PROGRAMS         guides/xbyte-engine-programs.md: the bench/xbyte-*.spin2 programs one after another, each
//                              whole and unindented, with a list at the top that says where each begins (kb_read's from
//                              and chars), so one program is read alone and is ready for test_program as read
//                              (lane 1, 28 Dec 2026) guides/never-wait-task-polling-programs.md: bench/never-wait-serial.spin2 and
//                              bench/turn-cost.spin2, the same way
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const rd = rel => fs.readFileSync(path.join(ROOT, rel), 'latin1').replace(/\r\n/g, '\n');
const NAMES = ['hdmi-audio', 'converter-modes', 'streamer-modes', 'smart-pin-modes'];
const out = {};
for (const n of NAMES) {
  const text = rd('bench/' + n + '.spin2');
  out['bench/' + n + '.spin2'] = `' bench/${n}.spin2 - an example program of Propeller Bench, named in its guides. Category: Example program.\n` + text;
}
// guide pages kept as text
const PAGES = path.join(ROOT, 'docs', 'kb-pages');
for (const f of fs.readdirSync(PAGES).filter(f => /\.md$/.test(f)).sort()) out['guides/' + f] = rd('docs/kb-pages/' + f);
// the XBYTE programs: [file name, what it shows, clocks, expect] - the guide's section 20 has the same table
const XBYTE = [
  ['xbyte-two-banks', 'two dispatch tables that stay: a bytecode switches between them', 2000000, '[{ pin: 0, edges: 2 }]'],
  ['xbyte-flags-oneshot', 'the flag bit (four bytecodes, one routine) and a table for one bytecode (SETQ2)', 1000000, '[{ pin: 1, edges: 2 }]'],
  ['xbyte-bounded-table', 'the 16-entry mode with a fault vector in every unused entry', 1000000, '[{ pin: 1, edges: 2 }, { pin: 2, edges: 0 }]'],
  ['xbyte-skip-vectors', 'one routine for three bytecodes: a skip pattern in each vector', 1000000, '[{ pin: 1, edges: 2 }]'],
  ['xbyte-branch-loop', 'a branch bytecode (RFVARS, PB, RDFAST) and what a taken branch costs', 1000000, '[{ pin: 1, edges: 2 }]'],
  ['xbyte-checked-return', 'one checked way back to XBYTE and what it costs', 1000000, '[{ pin: 1, edges: 2 }]'],
  ['xbyte-overlay', 'two images of code taking turns in one LUT window', 1000000, '[{ pin: 1, edges: 2 }]'],
  ['xbyte-service-cog', 'a request to a second XBYTE cog and its answer', 2000000, '[{ pin: 0, edges: 2 }]'],
  ['xbyte-service-cog-timed', 'the same, with P1 high across each request', 2000000, '[{ pin: 0, edges: 2 }]'],
  ['xbyte-tinyvm', 'a small stack machine: bounded table, operands, branch, calls in hub RAM, a service to the Spin2 owner', 2000000, '[{ pin: 0, edges: 2 }, { pin: 1, edges: 0 }]'],
  ['xbyte-dispatch-xbyte', 'the smallest loop with XBYTE: 8 clocks a bytecode', 1000000, '[{ pin: 1, edges: 2 }]'],
  ['xbyte-dispatch-execf', 'the same in software with EXECF: 13 clocks', 1000000, '[{ pin: 1, edges: 2 }]'],
  ['xbyte-dispatch-jmp', 'the same in software with JMP: 15 clocks', 1000000, '[{ pin: 1, edges: 2 }]'],
];
{
  const progs = XBYTE.map(([n]) => rd('bench/' + n + '.spin2').replace(/\n*$/, '\n'));
  const bar = n => `\n===== bench/${n}.spin2 =====\n`;
  const pad = (v, w) => String(v).padStart(w);
  const head = rows => `# Programs for guides/xbyte-engine-design.md: thirteen XBYTE programs, each whole and ready to run

Category: Example program. Aliases: xbyte example, xbyte demo, bytecode engine example, dispatch table example, skip vector
example, bytecode branch example, LUT overlay example, service cog example, TinyVM, two banks, bounded table.

What each one shows and what was measured is section 20 of guides/xbyte-engine-design.md. TO READ ONE PROGRAM ALONE use
its line below: kb_read { path: "guides/xbyte-engine-programs.md", from, chars } returns exactly the program's text.
Run it as read: test_program { source, chip: "p2", debug: false, clocks, expect } with the clocks and expect of its line.

${rows.join('\n')}
`;
  const row = (i, from) => `${XBYTE[i][0].padEnd(24)} from ${pad(from, 6)}  chars ${pad(progs[i].length, 5)}  clocks ${pad(XBYTE[i][2], 7)}  expect ${XBYTE[i][3]}\n${' '.repeat(24)} ${XBYTE[i][1]}`;
  // the list's own length does not depend on the numbers (they are padded), so the places are found in one pass
  const h0 = head(XBYTE.map((x, i) => row(i, 0))); let at = h0.length; const from = [];
  for (let i = 0; i < XBYTE.length; i++) { at += bar(XBYTE[i][0]).length; from.push(at); at += progs[i].length; }
  const page = head(XBYTE.map((x, i) => row(i, from[i]))) + XBYTE.map((x, i) => bar(x[0]) + progs[i]).join('');
  for (let i = 0; i < XBYTE.length; i++) if (page.substr(from[i], progs[i].length) !== progs[i]) throw new Error('place of ' + XBYTE[i][0]);
  out['guides/xbyte-engine-programs.md'] = page;
}
// (lane 1, 28 Dec 2026) the two programs of guides/never-wait-task-polling.md (its sections 8 and 9), the same way: [file name, what it shows,
// clocks, the DEBUG line it ends with]. They are run with DEBUG ON - what they measured is in that one line.
const NEVERWAIT = [
  ['never-wait-serial', 'three serial receivers and a worker in one cog (P0 to P1, P4 to P5, P6 to P7): two tasks, one for each baud rate, look only when a character can be there', 60000000,
    'Cog0  MODE = 0, @got = 500 500 40, @gaps = 0 0 0, @looks = 718 718 60, @worst = 980 931, worked = 8_071, t1 = 9_339_216'],
  ['turn-cost', 'what one turn of a cooperative task costs: TASKS tasks take turns for RUN clocks and main prints the turns each had', 30000000,
    'Cog0  TASKS = 2, KIND = 0, @n = 35_715 35_716'],
];
{
  const progs = NEVERWAIT.map(([n]) => rd('bench/' + n + '.spin2').replace(/\n*$/, '\n'));
  const bar = n => `\n===== bench/${n}.spin2 =====\n`;
  const pad = (v, w) => String(v).padStart(w);
  const head = rows => `# Programs for guides/never-wait-task-polling.md: the serial program and the turn-cost program, each whole and ready to run

Category: Example program. Aliases: never wait example, task polling example, cooperative polling example, several serial
ports in one cog example, non-blocking serial example, TASKNEXT cost program, POLLCT cost program, task turn cost program.

What each one shows and what was measured is in guides/never-wait-task-polling.md (sections 4 to 6, 8 and 9). TO READ ONE
PROGRAM ALONE use its line below: kb_read { path: "guides/never-wait-task-polling-programs.md", from, chars } returns
exactly the program's text. Run it as read: test_program { source, chip: "p2", debug: true, clocks } with the clocks of
its line (200 MHz is the programs' own clock). As printed, its DEBUG output ends with the line after "ends".

${rows.join('\n')}
`;
  const row = (i, from) => `${NEVERWAIT[i][0].padEnd(24)} from ${pad(from, 6)}  chars ${pad(progs[i].length, 5)}  clocks ${pad(NEVERWAIT[i][2], 8)}\n${' '.repeat(24)} ${NEVERWAIT[i][1]}\n${' '.repeat(24)} ends ${NEVERWAIT[i][3]}`;
  const h0 = head(NEVERWAIT.map((x, i) => row(i, 0))); let at = h0.length; const from = [];
  for (let i = 0; i < NEVERWAIT.length; i++) { at += bar(NEVERWAIT[i][0]).length; from.push(at); at += progs[i].length; }
  const page = head(NEVERWAIT.map((x, i) => row(i, from[i]))) + NEVERWAIT.map((x, i) => bar(x[0]) + progs[i]).join('');
  for (let i = 0; i < NEVERWAIT.length; i++) if (page.substr(from[i], progs[i].length) !== progs[i]) throw new Error('place of ' + NEVERWAIT[i][0]);
  out['guides/never-wait-task-polling-programs.md'] = page;
}
fs.writeFileSync(path.join(ROOT, 'src', 'kb-examples.js'),
  '// MADE BY tools/gen-kb-examples.js - do not edit: change the programs in bench/ (or the pages in docs/kb-pages/) and run it.\n' +
  `Object.assign(window.P2KB_EXTRA, ${JSON.stringify(out)});\n`);
console.log('wrote src/kb-examples.js', Object.entries(out).map(([k, v]) => k + ' ' + v.length).join(', '));
