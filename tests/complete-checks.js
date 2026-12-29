// v226: completion in the editor (Kaio, forum #303: the PUB methods of an object after "obj.", with the comments their
// author wrote, as SpinTools does). Called from run.js; also alone.
const path = require('path');
module.exports = async function completeChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} });
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.editor.buf && window.PropellerBench && window.spin2complete);
  const CH = `CON
  BUF_SIZE = 64, MODE_INV = %01
  #0, IDLE, BUSY

VAR
  long cog

PUB null()
'' This is not a top-level object

PUB start(rxpin, txpin, mode, baud) : okay | x
'' Start simple serial coms on rxpin and txpin at baud
'' -- rxpin... receive pin (-1 if not used)
'' -- txpin... transmit pin (-1 if not used)

  okay := 1

PUB stop()
{{ Stop the driver
   and free its cog }}
  cog := 0

PUB tx(b)   ' send one byte
  cog := b

PRI hidden(a)
  return a
`, TOP = `OBJ
  term : "ser"
  gone : "not_here"
VAR
  long count
PUB main() | t
  count := 1
  
PRI helper(a, b) : r
  r := a + b
`;
  const open = (n, t, top) => pg.evaluate(([n, t, top]) => PropellerBench.open(n, t, { replace: true, top }), [n, t, top]);
  await open('ser.spin2', CH, false); await open('top.spin2', TOP, true); await pg.waitForTimeout(400);
  const at = (line, ch) => pg.evaluate(([l, c]) => { editor.setSelection({ line: l, ch: c }); editor.ta.focus(); }, [line, ch]);
  const st = () => pg.evaluate(() => ({ open: spin2complete.open, items: spin2complete.items.map(x => x.name), sel: spin2complete.sel, doc: document.querySelector('.s2e-ac-doc').innerText, shown: !document.querySelector('.s2e-ac').hidden, line: editor.buf.lines[editor.sel.head.line], head: editor.sel.head,
    box: (() => { const r = document.querySelector('.s2e-ac').getBoundingClientRect(), e = document.getElementById('editor').getBoundingClientRect(); return { below: r.top - e.top, left: r.left - e.left, w: r.width }; })() }));
  await at(7, 2); await pg.keyboard.type('term.'); await pg.waitForTimeout(150); const a = await st();
  await pg.keyboard.type('st'); await pg.waitForTimeout(120); const b = await st();
  await pg.keyboard.press('ArrowDown'); await pg.waitForTimeout(60); const c = await st();
  await pg.keyboard.press('ArrowUp'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(120); const d = await st();
  check('Completion (v226): typing "." after an object\'s name lists its PUB methods (not its PRI) and its constants, read from the object\'s own file in another tab, under the caret; beside the list is the chosen method\'s declaration and the comment its author wrote under it (\'\' lines, a {{ }} block, or a comment on the PUB line); typing narrows the list, the arrows choose, and Enter puts the name in with its "(" - the caret after it, the list shut',
    a.open && a.shown && a.items.join() === 'null,start,stop,tx,BUF_SIZE,MODE_INV,IDLE,BUSY' && /^PUB null\(\)\nThis is not a top-level object/.test(a.doc) && a.box.below > 150 && a.box.below < 260 && a.box.left > 40
    && b.items.join() === 'start,stop' && /PUB start\(rxpin, txpin, mode, baud\) : okay\nStart simple serial coms on rxpin and txpin at baud\n-- rxpin\.\.\. receive pin \(-1 if not used\)\n-- txpin/.test(b.doc) && c.sel === 1 && /PUB stop\(\)\nStop the driver\nand free its cog/.test(c.doc)
    && !d.open && !d.shown && d.line === '  term.start(' && d.head.ch === 13 && !errs.length, { a, b, c, d, errs });
  await pg.keyboard.type('1, 2, 0, 115200)'); await pg.keyboard.press('Enter'); await pg.keyboard.type('term.B'); await pg.waitForTimeout(150); const e = await st();
  await pg.keyboard.press('Escape'); await pg.keyboard.type('U'); await pg.waitForTimeout(120); const f = await st();
  await pg.keyboard.press('Control+Space'); await pg.waitForTimeout(120); const g = await st(); await pg.keyboard.press('Tab'); await pg.waitForTimeout(100); const h = await st();
  await pg.keyboard.press('Enter'); await pg.keyboard.type('term.tx'); await pg.waitForTimeout(120); await pg.keyboard.press('ArrowDown'); const i0 = await st(); await pg.keyboard.press('Enter'); await pg.waitForTimeout(100); const i = await st();
  await pg.keyboard.type('65)'); await pg.keyboard.press('Enter'); await pg.keyboard.type('term.stop'); await pg.waitForTimeout(100); await pg.keyboard.press('Tab'); await pg.waitForTimeout(100); const j = await st();
  check('Completion (v226): a constant of the object is listed with its value and put in as it is; Esc shuts the list and typing on does not bring it back, Ctrl+Space does; Tab puts a name in as Enter does; a method with no parameters gets "()"; with one name left the arrows stay on it',
    e.open && e.items.join() === 'BUF_SIZE,BUSY' && /^BUF_SIZE = 64/.test(e.doc) && !f.open && f.line === '  term.BU' && g.open && g.items.join() === 'BUF_SIZE,BUSY' && !h.open && h.line === '  term.BUF_SIZE'
    && i0.items.join() === 'tx' && i0.sel === 0 && /send one byte/.test(i0.doc) && i.line === '  term.tx(' && j.line === '  term.stop()' && !errs.length, { e, f, g, h, i0, i, j, errs });
  await pg.keyboard.press('Enter'); await pg.keyboard.type('he'); await pg.waitForTimeout(100); const k0 = await st(); await pg.keyboard.press('Control+Space'); await pg.waitForTimeout(120); const k = await st(); await pg.keyboard.press('Enter'); await pg.waitForTimeout(100); const l = await st();
  await pg.keyboard.type('1, 2)'); await pg.keyboard.press('Enter'); await pg.keyboard.type('gone.'); await pg.waitForTimeout(150); const m = await st(); await pg.keyboard.press('Escape');
  await pg.keyboard.press('Enter'); await pg.keyboard.type("' term."); await pg.waitForTimeout(120); const n = await st(); await pg.keyboard.press('Enter'); await pg.keyboard.type('count.'); await pg.waitForTimeout(120); const o = await st();
  const hov = await pg.evaluate(() => { const L = 7, t = editor.lex[L].tokens.find(t => editor.buf.lines[L].slice(t.s, t.e) === 'start'); return editor.hover.info(L, t); });
  const comp = await pg.evaluate(() => PropellerBench.tool('compile', {}));
  check('Completion (v226): Ctrl+Space on a word lists this file\'s own names that begin with it (its PRI method, with its declaration) - not by itself while typing; an object whose file is not open or added says so and how to add it; nothing opens inside a comment, nor after a name that is not an object; hovering obj.method shows the method\'s declaration and comment too; the program so written compiles',
    !k0.open && k.open && k.items.join() === 'helper' && /^PRI helper\(a, b\) : r/.test(k.doc) && l.line === '  helper(' && m.open && !m.items.length && /not_here\) is not open and has not been added/.test(m.doc) && !n.open && !o.open
    && hov.detail[0] === 'PUB start(rxpin, txpin, mode, baud) : okay' && /Start simple serial coms/.test(hov.detail[1]) && !errs.length, { k0, k, l, m, n, o, hov, comp: comp.ok, errs });
  // a P1: "#" lists the object's constants, "." its methods only
  await open('ser1.spin', `CON
  SIZE = 16
  #1, ALPHA, BETA
PUB start(pin) : ok
'' Start it on pin
  ok := pin
PUB stop
'' Stop it
`, false);
  await open('top1.spin', `OBJ
  s : "ser1"
PUB main | t
  t := 1
  
`, true); await pg.waitForTimeout(400);
  await at(4, 2); await pg.keyboard.type('s.'); await pg.waitForTimeout(150); const p = await st(); await pg.keyboard.type('sto'); await pg.waitForTimeout(100); const q0 = await st(); await pg.keyboard.press('Enter'); await pg.waitForTimeout(100); const q = await st();
  await pg.keyboard.press('Enter'); await pg.keyboard.type('t := s#'); await pg.waitForTimeout(150); const r = await st(); await pg.keyboard.type('B'); await pg.waitForTimeout(100); await pg.keyboard.press('Tab'); await pg.waitForTimeout(100); const s = await st();
  check('Completion (v226, a P1 program): "obj." lists the object\'s PUB methods only (one that takes nothing is put in by its name alone, as the P1\'s Spin calls it) and "obj#" its constants, as the P1\'s Spin writes them; no page errors',
    p.open && p.items.join() === 'start,stop' && /^PUB start\(pin\) : ok\nStart it on pin/.test(p.doc) && q.line === '  s.stop' && /^PUB stop\nStop it/.test(q0.doc) && r.open && r.items.join() === 'SIZE,ALPHA,BETA' && s.line === '  t := s#BETA' && !errs.length, { p, q, r, s, errs });
  // (v226; Chip: "Does it handle spin2 structures, as well?") a structure variable's members, and a member's own
  await open('st.spin2', `CON
  STRUCT point(x, y)
  STRUCT seg(point a, point b, byte colour, word tags[4])
VAR
  point p
  seg s
  long plain
PUB go() | seg sg, t
  t := 1
  
`, true); await pg.waitForTimeout(400);
  await at(9, 2); await pg.keyboard.type('p.'); await pg.waitForTimeout(150); const u = await st(); await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(100); const u2 = await st();
  await pg.keyboard.type(' := s.'); await pg.waitForTimeout(150); const v = await st(); await pg.keyboard.type('b'); await pg.waitForTimeout(100); await pg.keyboard.press('Tab'); await pg.waitForTimeout(100); await pg.keyboard.type('.'); await pg.waitForTimeout(150); const w = await st();
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(100); const w2 = await st(); await pg.keyboard.press('Enter'); await pg.keyboard.type('sg.a.'); await pg.waitForTimeout(150); let x = await st(); for (let q = 0; q < 20 && !x.open; q++) { await pg.waitForTimeout(100); x = await st(); }      /* (v230-pre9: a local structure's list was once not open 150 ms after its dot, in a whole suite - it is given up to 2 s) */ await pg.keyboard.press('Escape');
  await pg.keyboard.press('Enter'); await pg.keyboard.type('plain.'); await pg.waitForTimeout(150); const y = await st();
  check('Completion (v226, Spin2 structures): "." after a structure variable lists the members its STRUCT gives it (p.: x, y, each a long); a member that is itself a structure lists its own (s.: a, b, colour, tags - "point a", "byte colour", "word tags[4]"; s.b.: x, y), a local structure variable too (sg.a.); a name is put in as it is, with no parenthesis; after a variable that is not a structure nothing opens',
    u.open && u.items.join() === 'x,y' && /^long x\nmember · STRUCT point, line 2/.test(u.doc) && u2.line === '  p.y' && v.items.join() === 'a,b,colour,tags' && /^point a\na point structure/.test(v.doc) && w.open && w.items.join() === 'x,y' && w2.line === '  p.y := s.b.x'
    && x.open && x.items.join() === 'x,y' && !y.open && !errs.length, { u, u2, v, w, w2, x, y, errs });
  // (v226) a listing for a P1 program, made by the app (OpenSpin writes none)
  await open('child.spin', `CON
  K = 5
VAR
  long v
PUB start(p) : ok
  v := p
  ok := cognew(@entry, @v)
DAT
        org 0
entry   mov     dira, mask
:loop   xor     outa, mask
        jmp     #:loop
mask    long    1 << 4
name    byte    "hello", 0
tab     word    1, 2, 3
`, false);
  await open('ltop.spin', `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
OBJ
  c : "child"
VAR
  long n
PUB main | t
  c.start(4)
  repeat
    n++
    waitcnt(cnt + clkfreq / 10)
PRI helper(a) : r
  r := a * 2
`, true); await pg.waitForTimeout(400);
  await pg.click('#tb-compile'); await pg.waitForFunction(() => spin2build.last && spin2build.last.chip === 'p1' && spin2build.last.ok, null, { timeout: 30000 });
  const L = await pg.evaluate(() => { const b = document.getElementById('bp-listing'); const en = !b.disabled; b.click(); return { en, text: spin2build.last.listing, shown: [...document.querySelectorAll('pre')].some(p => p.offsetParent !== null && /Propeller 1 listing/.test(p.textContent)) }; });
  const T = L.text || '', has = re => re.test(T);
  check('A P1 listing (v226; Chip: "Can we get a listing from OpenSpin?" - it writes none, so the app makes one from its binary and source map): after Compile the Listing tab is there for a .spin program and shows the header (clkfreq 80,000,000, the five pointers), the objects as they lie in memory, and each object\'s source line by line with, beside the lines that made something, the hub address and the code - a PASM line\'s long with its cog register (entry at 000: A0BFEC03, the jmp at 002: 5C7C0001), data as bytes (name: 68 65 6C 6C 6F 00), a Spin statement\'s bytecodes; ORG and a plain REPEAT, which make nothing, show the address alone',
    L.en && L.shown && has(/^Propeller 1 listing - made by Propeller Bench from OpenSpin [\d.]+'s binary/) && has(/clkfreq 80,000,000 Hz {4}clkmode \$6F/) && has(/PBASE \$0010 {3}VBASE \$[0-9A-F]{4} {3}DBASE/) && has(/\$0010\.\.\$[0-9A-F]{4}  ltop\.spin   2 methods, 1 object/) && has(/child\.spin   1 method, 0 objects/)
    && has(/^ [0-9A-F]{4}  000  A0BFEC03 +10  entry   mov     dira, mask$/m) && has(/^ [0-9A-F]{4}  002  5C7C0001 +12          jmp     #:loop$/m) && has(/^ [0-9A-F]{4}  004  68 65 6C 6C 6F 00 +14  name    byte    "hello", 0$/m) && has(/^ [0-9A-F]{4} {7}9          org 0$/m.source ? /^ [0-9A-F]{4} +9          org 0$/m : /x/)
    && has(/^ [0-9A-F]{4} +10    repeat$/m) && has(/^ [0-9A-F]{4} {7}42 2E +11      n\+\+$/m) && has(/^ +1  CON$/m) && !errs.length, { en: L.en, shown: L.shown, text: T.slice(0, 2600), errs });
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1400, height: 900 } }); let n = 0, bad = 0;
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, got) => { n++; if (!ok) { bad++; console.log('  ✗ ' + name + '\n      ' + JSON.stringify(got).slice(0, 5000)); } else console.log('  ✓ ' + name.slice(0, 110)); });
  console.log(`${n - bad} passed, ${bad} failed`); await b.close(); process.exit(bad ? 1 : 0);
})();
