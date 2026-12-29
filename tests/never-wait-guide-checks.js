// Lane 1 (28 Dec 2026): THE "NEVER WAIT" GUIDE AND ITS TWO PROGRAMS, put in the way lane 11 put the XBYTE guide in.
// guides/never-wait-task-polling.md (docs/kb-pages/: tasks that look at a port only when a character can be there - refaQtor's idea, POLLCT for the
// test) and guides/never-wait-task-polling-programs.md (bench/never-wait-serial.spin2 and bench/turn-cost.spin2, one after the other). Both are made
// into src/kb-examples.js by tools/gen-kb-examples.js. The whole addendum as written for the P2 Knowledge Base is docs/P2KB-addendum-never-wait-task-polling.md.
// What is held here: the pages are what the files say; the app's page differs from the addendum only in its STATUS paragraph and section 10; the two
// programs are the addendum's sections 8 and 9 with the 4-space indent removed and nothing else changed; each, READ FROM THE PAGE BY ITS OWN LINE, runs
// on the Virtual P2 at 200 MHz with DEBUG on and ends with the line the page prints; search finds the guide; TASKSPIN, TASKNEXT and POLLCT point at it.
// THE FIGURES ARE THE SIMULATOR'S AND THE CHIP'S ALIKE (the page of 28 Dec after the chip test: 26,666 bytes; the three-port program sends on P0, P4, P6
// and receives on P1, P5, P7). If a run here gives others, that is a finding to report: the page is not changed to match.
// Called from run.js; also alone: node tests/never-wait-guide-checks.js   (the part in the page needs dist/: npm run build:web)
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..'), rd = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const GUIDE = 'guides/never-wait-task-polling.md', PROGS = 'guides/never-wait-task-polling-programs.md', WHOLE = 'docs/P2KB-addendum-never-wait-task-polling.md';
const ENDS = { 'never-wait-serial': 'Cog0  MODE = 0, @got = 500 500 40, @gaps = 0 0 0, @looks = 718 718 60, @worst = 980 931, worked = 8_071, t1 = 9_339_216', 'turn-cost': 'Cog0  TASKS = 2, KIND = 0, @n = 35_715 35_716' };
const ALLOW = { 'never-wait-serial': 60000000, 'turn-cost': 30000000 };

module.exports = async function neverWaitGuideChecks(ctx, DIST, check) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-neverwait-')), bench = require(path.join(ROOT, 'tools', 'bench-headless.js')).create({ dir });
  const T = (name, a) => bench.tool(name, a);
  const whole = async p => { let t = '', from = 0, r; do { r = await T('kb_read', { path: p, chip: 'p2', from, chars: 12000 }); t += r.text; from += r.text.length; } while (r.more && r.text.length); return { t, length: r.length }; };

  // ── the pages are the files; the addendum is kept whole ──
  const g = await whole(GUIDE), p = await whole(PROGS), gfile = rd('docs/kb-pages/never-wait-task-polling.md'), add = rd(WHOLE);
  check('never-wait guide: kb_read gives guides/never-wait-task-polling.md whole, and it is docs/kb-pages/never-wait-task-polling.md as it stands (tools/gen-kb-examples.js was run); plain text - no backtick, nothing but ASCII; its title is the addendum\'s and ends "(TASKSPIN, TASKNEXT, POLLCT)"; headed with Category and Aliases',
    g.t === gfile && g.length === gfile.length && !/`/.test(g.t) && !/[^\x00-\x7e]/.test(g.t) && g.t.split('\n')[0] === add.split('\n')[0] && /\(TASKSPIN, TASKNEXT, POLLCT\)$/.test(g.t.split('\n')[0]) && /^# Never wait:[^\n]*\n\nCategory: Guides\. Aliases: /.test(g.t), { read: g.t.length, file: gfile.length });
  // the app's page against the addendum: all but the STATUS paragraph and section 10 is the same text
  const cut = t => { const a = t.indexOf('\n\n', t.indexOf('Aliases:')) + 2, b = t.indexOf('\n\n', a), c = t.indexOf('## 10. '), d = t.indexOf('## 11. '); return a > 1 && b > a && c > b && d > c ? [t.slice(0, a), t.slice(b, c), t.slice(d)] : null; };
  const ca = cut(add), cg = cut(gfile);
  check('never-wait guide: docs/P2KB-addendum-never-wait-task-polling.md is the addendum whole, as it was written for the P2 Knowledge Base (26,666 bytes, ASCII, its STATUS paragraph and its section 10 "Where each part belongs in the knowledge base"); the app\'s page differs from it in those two places and nowhere else, says the page is here until the Knowledge Base has it, and names the programs\' page',
    fs.statSync(path.join(ROOT, WHOLE)).size === 26666 && !/[^\x00-\x7e]/.test(add) && /\nSTATUS: an addendum, written 28 Dec 2026, to be merged into the P2 Knowledge Base\./.test(add) && add.includes('## 10. Where each part belongs in the knowledge base') && !!ca && !!cg && ca.every((s, i) => s === cg[i])
    && !/STATUS:/.test(gfile) && /until it has it, it is here/.test(gfile) && gfile.includes(PROGS) && /One P2 was used; its figures matched the simulator's exactly/.test(gfile), { same: ca && cg && ca.map((s, i) => s === cg[i]), bytes: fs.statSync(path.join(ROOT, WHOLE)).size });
  // the programs: lifted from sections 8 and 9, the indent removed and nothing else
  const lift = (from, to) => { const L = add.split('\n'), i = L.indexOf(from), j = L.indexOf(to), body = L.slice(i, j), k = body.indexOf('    {Spin2_v47}'), prog = body.slice(k); while (prog.length && prog[prog.length - 1] === '') prog.pop(); return { text: prog.map(l => l.slice(4)).join('\n') + '\n', indented: prog.every(l => l === '' || l.startsWith('    ')) }; };
  const s8 = lift('## 8. The program', '## 9. The turn-cost program'), s9 = lift('## 9. The turn-cost program', '## 10. Where each part belongs in the knowledge base');
  check('never-wait programs: bench/never-wait-serial.spin2 and bench/turn-cost.spin2 are the addendum\'s sections 8 and 9 with the 4-space indent removed and nothing else changed',
    s8.indented && s9.indented && rd('bench/never-wait-serial.spin2') === s8.text && rd('bench/turn-cost.spin2') === s9.text, { serial: rd('bench/never-wait-serial.spin2').length, s8: s8.text.length, turn: rd('bench/turn-cost.spin2').length, s9: s9.text.length });
  const rows = [...p.t.matchAll(/^([a-z-]+) +from +(\d+) +chars +(\d+) +clocks +(\d+)\n[^\n]*\n +ends ([^\n]+)$/gm)].map(m => ({ name: m[1], from: +m[2], chars: +m[3], clocks: +m[4], ends: m[5] }));
  const read = {}; for (const r of rows) read[r.name] = (await T('kb_read', { path: PROGS, chip: 'p2', from: r.from, chars: r.chars })).text;
  const differs = rows.filter(r => read[r.name] !== rd('bench/' + r.name + '.spin2').replace(/\n*$/, '\n')).map(r => r.name);
  check('never-wait programs: guides/never-wait-task-polling-programs.md lists the two, each with its clocks (60,000,000 and 30,000,000) and the DEBUG line it ends with, and kb_read with a line\'s from and chars returns exactly that program - bench/NAME.spin2 as it stands, beginning with its {Spin2_v47} line',
    rows.length === 2 && rows[0].name === 'never-wait-serial' && rows[1].name === 'turn-cost' && !differs.length && rows.every(r => read[r.name].startsWith('{Spin2_v47}\n') && r.clocks === ALLOW[r.name] && r.ends === ENDS[r.name]), { rows: rows.map(r => [r.name, r.from, r.chars, r.clocks]), differs });

  // ── found by search; the method pages point at it ──
  const top = async q => ((await T('kb_search', { query: q, chip: 'p2', max: 6 })).results || []).map(x => x.path);
  const Q = ['never wait', 'cooperative polling', 'several serial ports in one cog', 'task turn cost', 'non-blocking serial receive'], found = {};
  for (const q of Q) found[q] = (await top(q)).indexOf(GUIDE);
  const see = {}; for (const i of ['taskspin', 'tasknext', 'pollct']) see[i] = /see_also: guides\/never-wait-task-polling\.md/.test((await T('kb_read', { path: 'language/spin2/methods/' + i + '.yaml', chip: 'p2', chars: 60000 })).text);
  const old = await T('kb_read', { path: 'guides/xbyte-engine-design.md', chip: 'p2', chars: 200 });
  check('never-wait guide, kb_search: it is among the first three for "never wait", "cooperative polling", "several serial ports in one cog", "task turn cost" and "non-blocking serial receive"; the TASKSPIN, TASKNEXT and POLLCT pages each end with a see_also to it (its title names them); the XBYTE guide is as it was',
    Q.every(q => found[q] >= 0 && found[q] < 3) && Object.values(see).every(Boolean) && /^# Building on XBYTE:/.test(old.text), { found, see });

  // ── each program, as read from the page, on the Virtual P2 at 200 MHz with DEBUG on, ends with the line the page prints ──
  const R = {};
  for (const r of rows) { const z = await T('test_program', { source: read[r.name], chip: 'p2', debug: true, clocks: r.clocks }); const lines = String(z.debugOutput || '').split('\n').filter(Boolean);
    R[r.name] = { compiled: z.compiled, warnings: (z.warnings || []).length, errors: z.errors, freq: z.freq, debug: z.debug, cut: !!z.debugOutputTruncated, last: lines[lines.length - 1] || '', lines: lines.length }; }
  for (const n of Object.keys(ENDS)) { const z = R[n] || {};
    check(`never-wait programs: ${n}, read from the page and run on the private Virtual P2 at 200 MHz with DEBUG on for ${ALLOW[n].toLocaleString('en-US')} clocks, compiles with no warning and its DEBUG output ends with the page's line - "${ENDS[n]}" (the simulator's figure, and the same on Chip's P2 - every figure of the page was run on the chip, 28 Dec 2026, and matched; another figure here is a finding to report, not a reason to change the page)`,
      z.compiled === true && z.warnings === 0 && z.freq === 200000000 && z.debug === true && !z.cut && z.last === ENDS[n], z);
    check(`never-wait guide: the line ${n} ends with stands in the guide's text and in the addendum, as printed`, g.t.includes('\n    ' + ENDS[n] + '\n') && add.includes('\n    ' + ENDS[n] + '\n'), { guide: g.t.includes(ENDS[n]), addendum: add.includes(ENDS[n]) }); }

  // ── the same pages in the built page ──
  if (ctx && DIST) {
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.P2KB_EXTRA);
    const got = await pg.evaluate(async ([G, P]) => {
      const a = await PropellerBench.tool('kb_read', { path: G, chars: 500 }), b = await PropellerBench.tool('kb_read', { path: P, chars: 500 }), s = await PropellerBench.tool('kb_search', { query: 'never wait task polling', max: 4 });
      return { g: a.length, p: b.length, head: a.text.slice(0, 13), first: ((s.results || [])[0] || {}).path };
    }, [GUIDE, PROGS]);
    check('never-wait guide, in the page: kb_read gives both pages at their whole lengths and kb_search "never wait task polling" puts the guide first; no page error',
      got.g === gfile.length && got.p === p.t.length && got.head === '# Never wait:' && got.first === GUIDE && !errs.length, { got, errs });
    await pg.close();
  }
};
if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name.slice(0, 200) + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 3000))); };
  const dist = path.join(ROOT, 'dist', 'p2-bench.html'); let b = null, ctx = null;
  if (fs.existsSync(dist)) { const { chromium } = require('playwright'); b = await chromium.launch(); ctx = await b.newContext({ viewport: { width: 1600, height: 1000 } }); }
  else console.log('(no dist/p2-bench.html: the part in the page is left out - npm run build:web)');
  await module.exports(ctx, ctx && 'file://' + dist, check); console.log(`${n - bad} of ${n}`); if (b) await b.close(); process.exit(bad ? 1 : 0);
})();
