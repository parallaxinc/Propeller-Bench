// Lane 11 (27 Dec 2026): THE XBYTE GUIDE AND ITS PROGRAMS.
// guides/xbyte-engine-design.md (docs/kb-pages/, how to build a bytecode engine around XBYTE: from the Knowledge Base,
// refaQtor's BenchLift and thirteen programs run in the simulator) and guides/xbyte-engine-programs.md (bench/xbyte-*.spin2,
// one after another). Both are made into src/kb-examples.js by tools/gen-kb-examples.js.
// What is held here: the pages are what the files say (the generator was run); search finds them; the instruction pages
// point at the guide; each program, READ FROM THE PAGE BY ITS OWN LINE, runs and passes; and every figure the guide gives
// as measured in the simulator ([SIM]) is measured again and stands in the guide's text.
// Called from run.js; also alone: node tests/lane-11-xbyte-guide-checks.js   (the part in the page needs dist/: npm run build:web)
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..'), rd = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const GUIDE = 'guides/xbyte-engine-design.md', PROGS = 'guides/xbyte-engine-programs.md';
const NAMES = ['xbyte-two-banks', 'xbyte-flags-oneshot', 'xbyte-bounded-table', 'xbyte-skip-vectors', 'xbyte-branch-loop', 'xbyte-checked-return', 'xbyte-overlay',
  'xbyte-service-cog', 'xbyte-service-cog-timed', 'xbyte-tinyvm', 'xbyte-dispatch-xbyte', 'xbyte-dispatch-execf', 'xbyte-dispatch-jmp'];
const num = n => String(n).replace(/\B(?=(\d{3})+$)/g, ',');                     // 8206 -> 8,206, as the guide writes it

module.exports = async function lane11XbyteGuideChecks(ctx, DIST, check) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-lane11-')), bench = require(path.join(ROOT, 'tools', 'bench-headless.js')).create({ dir });
  const T = (name, a) => bench.tool(name, a);
  const whole = async p => { let t = '', from = 0, r; do { r = await T('kb_read', { path: p, chip: 'p2', from, chars: 12000 }); t += r.text; from += r.text.length; } while (r.more && r.text.length); return { t, length: r.length }; };

  // ── the pages are the files ──
  const g = await whole(GUIDE), p = await whole(PROGS), gfile = rd('docs/kb-pages/xbyte-engine-design.md');
  check('xbyte guide: kb_read gives guides/xbyte-engine-design.md whole, and it is docs/kb-pages/xbyte-engine-design.md as it stands (tools/gen-kb-examples.js was run); plain text - no backtick, nothing but ASCII; headed with Category and Aliases',
    g.t === gfile && g.length === gfile.length && !/`/.test(g.t) && !/[^\x00-\x7e]/.test(g.t) && /^# Building on XBYTE[^\n]*\n\nCategory: Guides\. Aliases: /.test(g.t), { read: g.t.length, file: gfile.length });
  // each line of the programs page's list: name, from, chars, clocks, expect
  const rows = [...p.t.matchAll(/^(xbyte-[a-z-]+) +from +(\d+) +chars +(\d+) +clocks +(\d+) +expect (\[.*\])$/gm)].map(m => ({ name: m[1], from: +m[2], chars: +m[3], clocks: +m[4], expect: (0, eval)('(' + m[5] + ')') }));
  const read = {}; for (const r of rows) read[r.name] = (await T('kb_read', { path: PROGS, chip: 'p2', from: r.from, chars: r.chars })).text;
  const differs = rows.filter(r => read[r.name] !== rd('bench/' + r.name + '.spin2').replace(/\n*$/, '\n')).map(r => r.name);
  check('xbyte programs: guides/xbyte-engine-programs.md lists the thirteen programs, and kb_read with a line\'s from and chars returns exactly that program - bench/NAME.spin2 as it stands, beginning with its {Spin2_v47} line',
    rows.length === 13 && NAMES.every((n, i) => rows[i] && rows[i].name === n) && !differs.length && rows.every(r => read[r.name].startsWith('{Spin2_v47}\n')), { rows: rows.map(r => r.name), differs });
  const named = [...new Set(g.t.match(/xbyte-(?:two-banks|flags-oneshot|bounded-table|skip-vectors|branch-loop|checked-return|overlay|service-cog-timed|service-cog|tinyvm|dispatch-(?:xbyte|execf|jmp))\b/g) || [])];
  check('xbyte guide: every program it names is on the programs page, and its table names all thirteen', named.every(n => NAMES.includes(n)) && NAMES.every(n => g.t.includes('| ' + n + ' |')), { named });

  // ── found by search; the instruction pages point at it ──
  const top = async q => ((await T('kb_search', { query: q, chip: 'p2', max: 6 })).results || []).map(x => x.path);
  const Q = ['xbyte bytecode engine', 'bytecode interpreter virtual machine', 'dispatch table bank switching', 'LUT overlay', 'skip pattern vector', 'service cog mailbox'], found = {};
  for (const q of Q) found[q] = (await top(q)).indexOf(GUIDE);
  const x = await top('xbyte');
  check('xbyte guide, kb_search: it is among the first three for "xbyte bytecode engine", "bytecode interpreter virtual machine", "dispatch table bank switching", "LUT overlay", "skip pattern vector" and "service cog mailbox"; for "xbyte" alone architecture/xbyte_engine.yaml and the guide lead',
    Q.every(q => found[q] >= 0 && found[q] < 3) && x.slice(0, 3).includes('architecture/xbyte_engine.yaml') && x.slice(0, 3).includes(GUIDE), { found, x });
  const see = {}; for (const i of ['execf', 'rdfast', 'setluts', 'skipf']) see[i] = /see_also: guides\/xbyte-engine-design\.md/.test((await T('kb_read', { path: 'language/pasm2/' + i + '.yaml', chip: 'p2', chars: 60000 })).text);
  const old = await T('kb_read', { path: 'bench/hdmi-audio.spin2', chip: 'p2', chars: 200 });
  check('xbyte guide: the EXECF, RDFAST, SETLUTS and SKIPF pages each end with a see_also to it (its title names them); the example pages that were there before are as they were (bench/hdmi-audio.spin2 begins with its Category line)',
    Object.values(see).every(Boolean) && /^' bench\/hdmi-audio\.spin2 - an example program of Propeller Bench, named in its guides\. Category: Example program\.\n/.test(old.text), { see, old: old.text.slice(0, 90) });

  // ── every program, as read from the page, runs and passes ──
  const run = async (source, clocks, expect) => T('test_program', { source, chip: 'p2', debug: false, clocks, expect });
  const span = (r, pin) => { const q = (r.pins || []).find(z => z.pin === pin); return q && q.span ? q.span[1] - q.span[0] : null; };
  const highs = async pin => { const e = ((await T('inspect_run', { what: 'pins', pins: [pin], max: 40 })).edges || {})['P' + pin] || [], h = []; for (let i = 0; i + 1 < e.length; i++) if (e[i][1] === 1) h.push(e[i + 1][0] - e[i][0]); return h; };
  const R = {}, M = {};
  for (const r of rows) {
    const res = await run(read[r.name], r.clocks, r.expect); R[r.name] = res;
    if (r.name === 'xbyte-overlay') M.overlay = await highs(2);
    if (r.name === 'xbyte-service-cog-timed') M.timed = await highs(1);
  }
  const bad = rows.filter(r => { const z = R[r.name]; return !(z && z.compiled && z.finished && z.expect && z.expect.failed === 0 && z.expect.passed === r.expect.length && !(z.warnings || []).length); }).map(r => ({ name: r.name, errors: R[r.name] && R[r.name].errors, expect: R[r.name] && R[r.name].expect }));
  check('xbyte programs: each of the thirteen, read from the page and run on the private Virtual P2 for the clocks of its line with DEBUG off, compiles with no warning, ends, and meets the expect of its line (the pulse that comes only on the right result)', !bad.length, bad);

  // ── the guide's measured figures, measured again ──
  const S = n => read[n], sw = (s, a, b) => { if (!s.includes(a)) throw new Error('lane 11: the program no longer has: ' + a); return s.replace(a, b); };
  M.xbyte = span(R['xbyte-dispatch-xbyte'], 0); M.execf = span(R['xbyte-dispatch-execf'], 0); M.jmp = span(R['xbyte-dispatch-jmp'], 0);
  M.execf4096 = span(await run(sw(sw(S('xbyte-dispatch-execf'), '##1024', '##4096'), 'byte 1[1024]', 'byte 1[4096]'), 1000000, [{ pin: 1, edges: 2 }]), 0);
  check('xbyte guide, section 1: the smallest loop takes 8 clocks a bytecode with XBYTE, 13 in software with EXECF and 15 with JMP - P0 spans of 8,206, 13,325 and 15,373 clocks for 1,024 adds, and 53,261 for 4,096 with EXECF (so 13 each: the difference over 3,072)',
    M.xbyte === 8206 && M.execf === 13325 && M.jmp === 15373 && M.execf4096 === 53261 && (M.execf4096 - M.execf) / 3072 === 13, M);
  const sk = S('xbyte-skip-vectors'), add = sw(sw(sk, 'program byte 1,10, 1,5, 2,3, 3,$FF, 0', 'program word $0101[1024]\n        byte 0'), 'expect  long 243', 'expect  long 1024'), xor = sw(sw(add, 'word $0101[1024]', 'word $0103[1024]'), 'expect  long 1024', 'expect  long 0');
  const ra = await run(add, 1000000, [{ pin: 1, edges: 2 }]), rx = await run(xor, 1000000, [{ pin: 1, edges: 2 }]); M.skipAdd = span(ra, 0); M.skipXor = span(rx, 0);
  check('xbyte guide, section 6: the instructions a vector\'s skip pattern steps over cost nothing - 1,024 ADDs and 1,024 XORs through the one routine both take 12,302 clocks (12 a bytecode: operand, one instruction, RET), and both give the right total',
    M.skipAdd === 12302 && M.skipXor === 12302 && ra.expect.failed === 0 && rx.expect.failed === 0, { add: M.skipAdd, xor: M.skipXor });
  const br = S('xbyte-branch-loop'), gp = sw(sw(br, "        add pb,pa                       ' the target\n", "        getptr pb\n        add pb,pa\n"), 'byte 2,$7E', 'byte 2,$7D'), np = sw(gp, 'loopOp  rfvars pa', 'loopOp  nop\n        rfvars pa');
  const rg = await run(gp, 1000000, [{ pin: 1, edges: 2 }]), rn = await run(np, 1000000, [{ pin: 1, edges: 2 }]);
  M.branch = span(R['xbyte-branch-loop'], 0); M.branchGetptr = span(rg, 0); M.branchNop = span(rn, 0);
  check('xbyte guide, section 7: a loop through RDFAST runs in steps of 8 clocks - 1,024 passes take 32,803 clocks (32 a pass, 24 for the branch bytecode); with GETPTR put in it is 40 a pass, and with a NOP more still 40; each still counts right',
    M.branch === 32803 && Math.floor(M.branchGetptr / 1024) === 40 && Math.floor(M.branchNop / 1024) === 40 && rg.expect.failed === 0 && rn.expect.failed === 0, { branch: M.branch, getptr: M.branchGetptr, nop: M.branchNop });
  M.checked = span(R['xbyte-checked-return'], 0);
  check('xbyte guide, sections 8, 9 and 12: the checked way back makes an add 38 clocks (38,947 for 1,024); loading the 215-long image into the LUT keeps P2 high 230 and 231 clocks and the 1-long image 19 (the load plus DRVL\'s 2); a request to the service cog keeps P1 high 140 and 144 clocks',
    M.checked === 38947 && JSON.stringify(M.overlay) === '[230,19,231]' && JSON.stringify(M.timed) === '[140,144]', { checked: M.checked, overlay: M.overlay, timed: M.timed });
  // the faults the guide says were provoked
  const bt = await run(sw(S('xbyte-bounded-table'), 'program byte $01,$11,$21,$F1,$00', 'program byte $01,$11,$E7,$01,$00'), 1000000, [{ pin: 1, edges: 0 }, { pin: 2, edges: 2 }]);
  const vm = S('xbyte-tinyvm'), F = [{ pin: 0, edges: 0 }, { pin: 1, edges: 2 }];
  const f1 = await run(sw(vm, "after1  byte B_DROP  ", "after1  byte 12      "), 2000000, F), f2 = await run(sw(vm, 'after2  byte B_SVC', 'after2  byte B_RET'), 2000000, F),
    f3 = await run(sw(vm, 'again   byte B_SWAP, B_LIT,7, B_ADD, B_SWAP', 'again   byte B_LIT,7, B_LIT,7'), 2000000, F), wrong = await run(sw(vm, 'B_LIT,7, B_ADD', 'B_LIT,8, B_ADD'), 2000000, [{ pin: 0, edges: 0 }, { pin: 1, edges: 0 }]);
  check('xbyte guide, sections 5 and 20: a byte that lands on an unused entry of the bounded table takes the fault vector ($E7: P2 pulses, P1 does not); TinyVM ends with status 2 and its fault pulse for bytecode 12, for a RET with no call outstanding and for a guest stack pushed full, and gives no pulse at all for a wrong result',
    [bt, f1, f2, f3, wrong].every(z => z.compiled && z.expect.failed === 0), { bounded: bt.expect, unused: f1.expect, ret: f2.expect, full: f3.expect, wrong: wrong.expect });
  // and the guide says those figures
  const says = ['8,206', '13,325', '53,261', '15,373', '12,302', '32,803', '38,947', '230, 19 and 231', '140 and 144', '228 and 229', '7056'], missing = says.filter(s => !g.t.includes(s));
  const meas = [M.xbyte, M.execf, M.execf4096, M.jmp, M.skipAdd, M.branch, M.checked].map(num).filter(s => !g.t.includes(s));
  check('xbyte guide: every figure measured above stands in its text as measured (8,206 / 13,325 / 53,261 / 15,373 / 12,302 / 32,803 / 38,947, P2 high 230, 19 and 231, P1 high 140 and 144; 228 and 229 for the load alone)', !missing.length && !meas.length, { missing, meas });

  // ── the same pages in the built page ──
  if (ctx && DIST) {
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.P2KB_EXTRA);
    const got = await pg.evaluate(async ([G, P]) => {
      const a = await PropellerBench.tool('kb_read', { path: G, chars: 500 }), b = await PropellerBench.tool('kb_read', { path: P, chars: 500 }), s = await PropellerBench.tool('kb_search', { query: 'xbyte bytecode engine', max: 4 });
      return { g: a.length, p: b.length, head: a.text.slice(0, 20), first: ((s.results || [])[0] || {}).path };
    }, [GUIDE, PROGS]);
    check('xbyte guide, in the page: kb_read gives both pages at their whole lengths and kb_search "xbyte bytecode engine" puts the guide first; no page error',
      got.g === gfile.length && got.p === p.t.length && got.head === '# Building on XBYTE:' && got.first === GUIDE && !errs.length, { got, errs });
    await pg.close();
  }
};
if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 3000))); };
  const dist = path.join(ROOT, 'dist', 'p2-bench.html'); let b = null, ctx = null;
  if (fs.existsSync(dist)) { const { chromium } = require('playwright'); b = await chromium.launch(); ctx = await b.newContext({ viewport: { width: 1600, height: 1000 } }); }
  else console.log('(no dist/p2-bench.html: the part in the page is left out - npm run build:web)');
  await module.exports(ctx, ctx && 'file://' + dist, check); console.log(`${n - bad} of ${n}`); if (b) await b.close(); process.exit(bad ? 1 : 0);
})();
