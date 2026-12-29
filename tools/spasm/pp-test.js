// node tools/spasm/pp-test.js: THE PREPROCESSOR. Its rules are the P2 compiler's (his word, 14 Dec 2026); the Bench's P1
// compiler, OpenSpin, has others. Each small program is compiled by this compiler (its PASM run) and by OpenSpin (its
// bytecode run). Where the two rule sets say the same, both must give the same value or both refuse; WHERE THEY PART
// the program is listed in PARTS with what THIS compiler must give (and what OpenSpin gives is only shown with -v).
// EXPECT is for what only the P2 rules have (#PRAGMA EXPORTDEF): the value this compiler must give.
// (The first 136 programs are the ones that were tried on OpenSpin to find out what its preprocessor does.)
const H = require('./harness.js'), { compile } = require('./gen.js');
const val = b => { const p = H.run(b, p => H.long(p, 0x7FF0) === 0x600D, 2e8, 20000); return H.long(p, 0x7FF0) === 0x600D ? H.long(p, 0x7000) : 'no end'; };
let bad = 0, n = 0, parts = 0, lastErr = '', lastOut = null;
const mine = (src, extra) => { try { lastOut = compile(src, 't.spin', { files: extra || {} }); return 'v=' + val(H.compile('o.spin', lastOut.text)); } catch (e) { lastErr = e.message; lastOut = null; return 'refused'; } };
const theirs = (src, extra) => { const files = {}; for (const k in (extra || {})) files[k] = Buffer.from(extra[k], 'latin1'); try { return 'v=' + val(H.compile('t.spin', src, files)); } catch (e) { return 'refused'; } };
// where the P2 compiler's rules part from OpenSpin's: what this compiler gives
const PARTS = {
  'chain A->B->5': 'v=5',                                   // what is put in is looked through again
  'redefine': 'v=5',                                        // the first definition stays
  'leading spaces': 'v=5', 'case of directive': 'v=5', 'ifdef uppercase': 'v=1',      // blanks before the #, the word in any case
  'predef __SPIN__': 'v=2', 'predef __TARGET__': 'v=2',     // nothing is defined beforehand
  'error': 'refused', 'error text effect': 'refused',       // #error stops
  'info': 'refused',                                        // #info is not one of them
  'else without if': 'refused', 'else stray skips?': 'refused',
  'value with comment': 'v=6',                              // a comment after the value is not part of it
  'define to nothing used': 'refused',                      // a name with no value is a flag: it is not taken out of the text
  'define no name': 'refused', 'define $ in name? "#define A$ 1"': 'refused',
  'include missing': 'refused', 'include no ext': 'v=30',
  // the defines are each file's own
  'child sees parent define': 'v=2', 'define P AFTER obj section': 'v=2', 'two kids: 1st defines, 2nd tests': 'v=2', 'grandchild sees top define': 'v=2',
  'include': 'refused', 'include sees earlier define': 'v=2', 'include then define visible': 'v=2', 'top define seen by kid via include in kid': 'v=2',
};
const seen = new Set();
const CHECK = (name, src, extra) => {
  n++; const b = mine(src, extra), a = theirs(src, extra), want = PARTS[name];
  if (want !== undefined) { parts++; seen.add(name); if (b !== want) { bad++; console.log('WRONG  ' + name + ': the P2 rules give ' + want + ', this compiler ' + b + (b === 'refused' ? ' (' + lastErr.slice(0, 90) + ')' : '')); } else if (process.argv.includes('-v')) console.log('  ' + name.padEnd(50) + b + '   (OpenSpin: ' + a + ')'); return; }
  if (a !== b) { bad++; console.log('DIFFERENT  ' + name + ': OpenSpin ' + a + ', this compiler ' + b + (b === 'refused' ? ' (' + lastErr.slice(0, 90) + ')' : '')); } else if (process.argv.includes('-v')) console.log('  ' + name.padEnd(50) + a);
};
const EXPECT = (name, src, extra, want, msg) => {
  n++; const b = mine(src, extra); let ok = b === want; if (ok && msg && !(lastOut && lastOut.messages.some(m => m.text.includes(msg)))) ok = false;
  if (!ok) { bad++; console.log('WRONG  ' + name + ': wanted ' + want + (msg ? ' with the message "' + msg + '"' : '') + ', got ' + b + (b === 'refused' ? ' (' + lastErr.slice(0, 90) + ')' : '')); } else if (process.argv.includes('-v')) console.log('  ' + name.padEnd(50) + b);
};
const body = k => `PUB main\n  long[$7000] := ${k}\n  long[$7FF0] := $600D\n  repeat\n`;
{ // set 1
const T = {
  'bare define value': '#define FAST\n' + body('FAST'),
  'chain A->B->5': '#define A B\n#define B 5\n' + body('A'),
  'chain order B first': '#define B 5\n#define A B\n' + body('A'),
  'undef': '#define A 5\n#undef A\nCON\n#ifdef A\n  K = 1\n#else\n  K = 2\n#endif\n' + body('K'),
  'redefine': '#define A 5\n#define A 6\n' + body('A'),
  'leading spaces': '  #define A 5\n' + body('A'),
  'predef __SPIN__': 'CON\n#ifdef __SPIN__\n  K = 1\n#else\n  K = 2\n#endif\n' + body('K'),
  'predef __propeller__': 'CON\n#ifdef __propeller__\n  K = 1\n#else\n  K = 2\n#endif\n' + body('K'),
  'nested': '#define A\nCON\n#ifdef A\n#ifdef B\n  K = 1\n#else\n  K = 2\n#endif\n#else\n  K = 3\n#endif\n' + body('K'),
  'elseifndef': 'CON\n#ifdef A\n  K = 1\n#elseifndef B\n  K = 2\n#else\n  K = 3\n#endif\n' + body('K'),
  'error': '#error stop here\n' + body('1'),
  'error in false branch': '#ifdef Q\n#error stop here\n#endif\n' + body('1'),
  'warn': '#warn careful\n' + body('1'),
  'info': '#info hello\n' + body('1'),
  'unknown directive': '#frobnicate\n' + body('1'),
  'missing endif': '#ifdef A\n' + body('1'),
  'else without if': '#else\n' + body('1'),
  'define in comment brace': '{\n#define A 5\n}\nCON\n#ifdef A\n  K = 1\n#else\n  K = 2\n#endif\n' + body('K'),
  'define after tick': "' #define A 5\nCON\n#ifdef A\n  K = 1\n#else\n  K = 2\n#endif\n" + body('K'),
  'value with comment': "#define A 5 ' five\n" + body('A + 1'),
  'expr value': '#define A 2 + 3\n' + body('A * 2'),
  'subst in string': '#define AB 5\n' + body('byte[string("AB")]'),
  'subst in tick comment/ident part': '#define AB 5\n' + body('AB + ABC') + 'DAT\nABC long 100\n',
  'case of directive': '#DEFINE A 5\n' + body('A'),
  'ifdef uppercase': '#define A\nCON\n#IFDEF A\n  K = 1\n#ELSE\n  K = 2\n#ENDIF\n' + body('K'),
  'define to nothing used': '#define A\n' + body('A + 4'),
  'hash number not directive': body('lookup(1: #5)'),
  'dollar ok': '#define A $10\n' + body('A'),
  'define keyword-like': '#define long word\n' + body('1') ,
  'self ref': '#define A A + 1\n' + body('A'),
  'define with tab': '#define\tA\t5\n' + body('A'),
  'ifdef with trailing': '#define A\nCON\n#ifdef A junk\n  K = 1\n#else\n  K = 2\n#endif\n' + body('K'),
  'elseifdef after else?': '#define A\nCON\n#ifdef B\n  K = 1\n#elseifdef A\n  K = 2\n#elseifdef A\n  K = 4\n#else\n  K = 3\n#endif\n' + body('K'),
};
for (const k in T) CHECK(k, T[k]);
// files
const kid = 'CON\n#ifdef P\n  V = 1\n#else\n  V = 2\n#endif\n#define KIDDEF 9\nPUB get\n  return V\n';
CHECK('child sees parent define', '#define P\nOBJ\n  ob : "kid"\n' + body('ob.get'), { 'kid.spin': kid });
CHECK('parent sees child define', 'OBJ\n  ob : "kid"\nCON\n#ifdef KIDDEF\n  K = 1\n#else\n  K = 2\n#endif\n' + body('K'), { 'kid.spin': kid });
CHECK('include', '#include "inc.spin"\n' + body('INCV + Q'), { 'inc.spin': '#define Q 7\nCON\n  INCV = 30\n' });
CHECK('include no quotes', '#include inc.spin\n' + body('INCV'), { 'inc.spin': 'CON\n  INCV = 30\n' });
CHECK('include sees earlier define', '#define Z\n#include "inc.spin"\n' + body('INCV'), { 'inc.spin': 'CON\n#ifdef Z\n  INCV = 1\n#else\n  INCV = 2\n#endif\n' });
CHECK('include missing', '#include "nope.spin"\n' + body('1'));
CHECK('include no ext', '#include "inc"\n' + body('INCV'), { 'inc.spin': 'CON\n  INCV = 30\n' });
CHECK('include mid-method', 'PUB main\n#include "inc.spin"\n  long[$7FF0] := $600D\n  repeat\n', { 'inc.spin': '  long[$7000] := 44\n' });
}
{ // set 2
const kidA = 'CON\n#ifdef P\n  V = 1\n#else\n  V = 2\n#endif\nPUB get\n  return V\n';
const kidDef = '#define KIDDEF 9\nPUB get\n  return 5\n';
CHECK('parent + kid that defines (no ifdef)', 'OBJ\n  ob : "kid"\n' + body('ob.get'), { 'kid.spin': kidDef });
CHECK('parent ifdef KIDDEF, obj after', 'CON\n#ifdef KIDDEF\n  K = 1\n#else\n  K = 2\n#endif\nOBJ\n  ob : "kid"\n' + body('K + ob.get * 10'), { 'kid.spin': kidDef });
CHECK('parent ifdef KIDDEF, obj before', 'OBJ\n  ob : "kid"\nCON\n#ifdef KIDDEF\n  K = 1\n#else\n  K = 2\n#endif\n' + body('K + ob.get * 10'), { 'kid.spin': kidDef });
CHECK('parent uses KIDDEF value', 'OBJ\n  ob : "kid"\n' + body('KIDDEF'), { 'kid.spin': kidDef });
CHECK('define P AFTER obj section', 'OBJ\n  ob : "kid"\n#define P\n' + body('ob.get'), { 'kid.spin': kidA });
CHECK('define P then undef before end', '#define P\nOBJ\n  ob : "kid"\n#undef P\n' + body('ob.get'), { 'kid.spin': kidA });
CHECK('two kids: 1st defines, 2nd tests', 'OBJ\n  a : "kd"\n  b : "kt"\n' + body('b.get'), { 'kd.spin': '#define P\nPUB get\n  return 5\n', 'kt.spin': kidA });
CHECK('two kids: 2nd defines, 1st tests', 'OBJ\n  b : "kt"\n  a : "kd"\n' + body('b.get'), { 'kd.spin': '#define P\nPUB get\n  return 5\n', 'kt.spin': kidA });
CHECK('grandchild sees top define', '#define P\nOBJ\n  m : "mid"\n' + body('m.get'), { 'mid.spin': 'OBJ\n  ob : "kid"\nPUB get\n  return ob.get\n', 'kid.spin': kidA });
CHECK('kid redefines value seen by parent?', '#define N 3\nOBJ\n  ob : "kid"\n' + body('N'), { 'kid.spin': '#define N 8\nPUB get\n  return 5\n' });
CHECK('kid undefs parent define', '#define N 3\nOBJ\n  ob : "kid"\n' + body('N'), { 'kid.spin': '#undef N\nPUB get\n  return 5\n' });
CHECK('include then define visible', '#include "inc.spin"\nCON\n#ifdef Q\n  K = 1\n#else\n  K = 2\n#endif\n' + body('K'), { 'inc.spin': '#define Q 7\n' });
CHECK('include nested', '#include "a.spin"\n' + body('AV + BV'), { 'a.spin': 'CON\n  AV = 1\n#include "b.spin"\n', 'b.spin': 'CON\n  BV = 20\n' });
for (const n of ['__SPIN__', '__OPENSPIN__', '__P1__', '__propeller__', '__PROPELLER__', '__TARGET__', '__DATE__', '__FILE__', '__LINE__', '__SPINTOOL__', '__FLEXSPIN__', '__spin__']) CHECK('predef ' + n, 'CON\n#ifdef ' + n + '\n  K = 1\n#else\n  K = 2\n#endif\n' + body('K'));
CHECK('__SPIN__ value', body('__SPIN__ + 0'));
CHECK('else stray skips?', 'CON\n  K = 1\n#else\n  K2 = 5\n#endif\n' + body('K + K2'));
CHECK('else twice', '#define A\nCON\n#ifdef A\n  K = 1\n#else\n  K = 2\n#else\n  K3 = 3\n#endif\n' + body('K'));
CHECK('error text effect', 'CON\n  K = 1\n#error boom\n  K2 = 2\n' + body('K + K2'));
CHECK('define no name', '#define\n' + body('1'));
CHECK('ifdef no name', '#ifdef\n#endif\n' + body('1'));
CHECK('define name digits', '#define A1_b 4\n' + body('A1_b'));
CHECK('subst after dot/hash', '#define X 4\nCON\n  #1, X1, X2\n' + body('X + X2'));
CHECK('subst in char const', '#define a 5\n' + body('"a"'));
CHECK('subst in @ label', '#define tab 5\n' + body('tab') );
CHECK('directive then tick comment', "#define A 5\nCON\n#ifdef A ' yes\n  K = 1\n#else ' no\n  K = 2\n#endif ' end\n" + body('K'));
CHECK('crlf', '#define A 5\r\n' + body('A').replace(/\n/g, '\r\n'));
CHECK('define inside skipped', '#ifdef NO\n#define A 5\n#endif\nCON\n#ifdef A\n  K = 1\n#else\n  K = 2\n#endif\n' + body('K'));
CHECK('brace comment multi-line w/ # inside', '{ start\n#ifdef NO\n}\nCON\n  K = 4\n' + body('K'));
CHECK('doc comment {{ }}', '{{ a\n#define A 5\n}}\nCON\n#ifdef A\n  K = 1\n#else\n  K = 2\n#endif\n' + body('K'));
CHECK('brace opened mid-line then #', 'CON { c\n#define A 5\n}\n#ifdef A\n  K = 1\n#else\n  K = 2\n#endif\n' + body('K'));
CHECK('subst inside brace comment harmless', '#define K2 }\nCON { K2 here }\n  K = 3\n' + body('K'));
}
{ // set 3
const kidA = 'CON\n#ifdef P\n  V = 1\n#else\n  V = 2\n#endif\nPUB get\n  return V\n';
CHECK('kid defines OUTV; parent CON OUTV = 3', 'CON\n  OUTV = 3\nOBJ\n  ob : "kid"\n' + body('OUTV'), { 'kid.spin': '#define OUTV 9\nPUB get\n  return 5\n' });
CHECK('kid defines zz; parent local zz', 'OBJ\n  ob : "kid"\nPUB main | zz\n  zz := 6\n  long[$7000] := zz\n  long[$7FF0] := $600D\n  repeat\n', { 'kid.spin': '#define zz 9\nPUB get\n  return 5\n' });
CHECK('depth first: a(->c defines P), b tests', 'OBJ\n  a : "ka"\n  b : "kt"\n' + body('b.get'), { 'ka.spin': 'OBJ\n  c : "kc"\nPUB get\n  return 5\n', 'kc.spin': '#define P\nPUB get\n  return 5\n', 'kt.spin': kidA });
CHECK('same file twice, define between? (a, d, a2)', 'OBJ\n  a : "kt"\n  d : "kd"\n  a2 : "kt"\n' + body('a.get * 10 + a2.get'), { 'kd.spin': '#define P\nPUB get\n  return 5\n', 'kt.spin': kidA });
CHECK('kt under mid (after kd) and direct first', 'OBJ\n  a : "kt"\n  d : "kd"\n  m : "mid"\n' + body('a.get * 10 + m.get'), { 'kd.spin': '#define P\nPUB get\n  return 5\n', 'mid.spin': 'OBJ\n  ob : "kt"\nPUB get\n  return ob.get\n', 'kt.spin': kidA });
CHECK('ifdef flips in parent by kid, no obj name?', 'CON\n#ifdef KD\n  K = 1\n#else\n  K = 1\n#endif\nOBJ\n  ob : "kid"\n' + body('K'), { 'kid.spin': '#define KD\nPUB get\n  return 5\n' });
CHECK('kid define changes parent expr const', 'CON\n  W = 3\nOBJ\n  ob : "kid"\n' + body('W'), { 'kid.spin': '#define W 3\nPUB get\n  return 5\n' });
CHECK('kid define hits parent method body only', 'OBJ\n  ob : "kid"\nPUB main | q\n  q := 2\n  long[$7000] := q + 1\n  long[$7FF0] := $600D\n  repeat\n', { 'kid.spin': '#define q 40\nPUB get\n  return 5\n' });
CHECK('top define seen by kid via include in kid', '#define P\nOBJ\n  ob : "kid"\n' + body('ob.get'), { 'kid.spin': '#include "kt.spin"\n', 'kt.spin': kidA });
CHECK('else twice K3', '#define A\nCON\n#ifdef A\n  K = 1\n#else\n  K = 2\n#else\n  K3 = 3\n#endif\n' + body('K + K3'));
CHECK('else twice from false', 'CON\n#ifdef A\n  K = 1\n#else\n  K = 2\n#else\n  K3 = 3\n#endif\n' + body('K'));
CHECK('elseifdef after else', '#define B\nCON\n#ifdef A\n  K = 1\n#else\n  K = 2\n#elseifdef B\n  K3 = 3\n#endif\n' + body('K'));
CHECK('nested skip with inner else', 'CON\n#ifdef A\n#ifdef B\n  K = 1\n#else\n  K = 2\n#endif\n#else\n  K = 3\n#endif\n' + body('K'));
CHECK('nested skip inner elseifndef', 'CON\n#ifdef A\n#ifdef B\n  K = 1\n#elseifndef C\n  K = 2\n#endif\n#else\n  K = 3\n#endif\n' + body('K'));
CHECK('include in skipped', '#ifdef NO\n#include "inc.spin"\n#endif\n' + body('1'), { 'inc.spin': 'this is not spin\n' });
CHECK('define value empty then ifdef', '#define A\nCON\n#ifdef A\n  K = 1\n#else\n  K = 2\n#endif\n' + body('K'));
CHECK('ifdef of name defined by value expansion', '#define X Y\nCON\n#ifdef Y\n  K = 1\n#else\n  K = 2\n#endif\n' + body('K'));
CHECK('define name then paren', '#define F(x) 5\n' + body('F'));
CHECK('subst adjacent to dot', '#define q 7\nOBJ\n  ob : "kid"\n' + body('ob.q'), { 'kid.spin': 'PUB q\n  return 3\n' });
CHECK('subst in directive name? ifdef A where A->B', '#define B\n#define A B\nCON\n#ifdef A\n  K = 1\n#else\n  K = 2\n#endif\n' + body('K'));
CHECK('undef undefined', '#undef NOPE\n' + body('1'));
CHECK('hash at col1 enum', 'CON\n#0, AA, BB\n' + body('BB'));
CHECK('define $ in name? "#define A$ 1"', '#define A$ 1\n' + body('1'));
CHECK('long define line continuation backslash', '#define A 1 + \\\n 2\n' + body('A'));
CHECK('tick inside string in value', '#define S "it\'s"\n' + body('byte[string(S)][2]'));
}
{ // set 4
const def = n => `#define ${n}\nPUB get\n  return 5\n`, tst = n => `CON\n#ifdef ${n}\n  V = 1\n#else\n  V = 2\n#endif\nPUB get\n  return V\n`;
const topT = (n, objs) => `CON\n#ifdef ${n}\n  K = 1\n#else\n  K = 2\n#endif\nOBJ\n${objs}` + body('K');
CHECK('top tests X; grandchild defines X', topT('X', '  m : "mid"\n'), { 'mid.spin': 'OBJ\n  ob : "kd"\nPUB get\n  return 1\n', 'kd.spin': def('X') });
CHECK('kid1 tests X; kid2 (later sibling) defines X', 'OBJ\n  a : "kt"\n  b : "kd"\n' + body('a.get'), { 'kt.spin': tst('X'), 'kd.spin': def('X') });
CHECK('top ifndef X; kid defines X', 'CON\n#ifndef X\n  K = 1\n#else\n  K = 2\n#endif\nOBJ\n  ob : "kd"\n' + body('K'), { 'kd.spin': def('X') });
CHECK('top defines+tests P; kid undefs P', '#define P\n' + topT('P', '  ob : "ku"\n'), { 'ku.spin': '#undef P\nPUB get\n  return 5\n' });
CHECK('top tests X in a skipped outer; kid defines X', 'CON\n  K = 5\n#ifdef NO\n#ifdef X\n  K2 = 1\n#endif\n#endif\nOBJ\n  ob : "kd"\n' + body('K'), { 'kd.spin': def('X') });
CHECK('top tests X, no kids define; fine', topT('X', '  ob : "kq"\n'), { 'kq.spin': def('Y') });
CHECK('kid tests X; kid\'s own kid defines X', 'OBJ\n  m : "mid"\n' + body('m.get'), { 'mid.spin': 'CON\n#ifdef X\n  V = 1\n#else\n  V = 2\n#endif\nOBJ\n  ob : "kd"\nPUB get\n  return V\n', 'kd.spin': def('X') });
CHECK('top tests X (true by own define); kid redefines X', '#define X 1\n' + topT('X', '  ob : "kd"\n'), { 'kd.spin': '#define X 2\nPUB get\n  return 5\n' });
CHECK('top elseifdef X; kid defines X', 'CON\n#ifdef NO\n  K = 1\n#elseifdef X\n  K = 2\n#else\n  K = 3\n#endif\nOBJ\n  ob : "kd"\n' + body('K'), { 'kd.spin': def('X') });
CHECK('top tests X; kid defines X then undefs it', topT('X', '  ob : "kdu"\n'), { 'kdu.spin': '#define X\n#undef X\nPUB get\n  return 5\n' });
CHECK('top no OBJ after; tests X; nothing', 'CON\n#ifdef X\n  K = 1\n#else\n  K = 2\n#endif\n' + body('K'));
CHECK('top tests X; kid defines X; top has no CON use', '#ifdef X\n#endif\nOBJ\n  ob : "kd"\n' + body('ob.get'), { 'kd.spin': def('X') });
CHECK('top plain; kid has ifdef own define', 'OBJ\n  ob : "kk"\n' + body('ob.get'), { 'kk.spin': '#define X\nCON\n#ifdef X\n  V = 1\n#else\n  V = 2\n#endif\nPUB get\n  return V\n' });
CHECK('top defines X AFTER testing it; kid nothing', 'CON\n#ifdef X\n  K = 1\n#else\n  K = 2\n#endif\n#define X\nOBJ\n  ob : "kq"\n' + body('K'), { 'kq.spin': def('Y') });
CHECK('top defines X after testing; NO objects', 'CON\n#ifdef X\n  K = 1\n#else\n  K = 2\n#endif\n#define X\n' + body('K'));
}
{ // set 5
const top = 'CON\n#ifdef X\n  K = 1\n#else\n  K = 2\n#endif\nOBJ\n  ob : "kq"\n' + body('K');
CHECK('kid plain', top, { 'kq.spin': 'PUB get\n  return 5\n' });
CHECK('kid #define Y line 1', top, { 'kq.spin': '#define Y\nPUB get\n  return 5\n' });
CHECK('kid #define Y line 3', top, { 'kq.spin': 'PUB get\n  return 5\n#define Y\n' });
CHECK('kid #ifdef Y only', top, { 'kq.spin': '#ifdef Y\n#endif\nPUB get\n  return 5\n' });
CHECK('kid #warn', top, { 'kq.spin': '#warn hi\nPUB get\n  return 5\n' });
CHECK('top ifdef true (own define), kid #define Y', '#define X\n' + top, { 'kq.spin': '#define Y\nPUB get\n  return 5\n' });
CHECK('top only #define, kid #define Y', '#define X\nOBJ\n  ob : "kq"\n' + body('3'), { 'kq.spin': '#define Y\nPUB get\n  return 5\n' });
CHECK('top ifdef no else, kid #define Y', 'CON\n  K = 2\n#ifdef X\n  K2 = 1\n#endif\nOBJ\n  ob : "kq"\n' + body('K'), { 'kq.spin': '#define Y\nPUB get\n  return 5\n' });
CHECK('top ifndef taken, kid #define Y', 'CON\n#ifndef X\n  K = 2\n#endif\nOBJ\n  ob : "kq"\n' + body('K'), { 'kq.spin': '#define Y\nPUB get\n  return 5\n' });
CHECK('top ifdef AFTER obj, kid #define Y', 'OBJ\n  ob : "kq"\nCON\n#ifdef X\n  K = 1\n#else\n  K = 2\n#endif\n' + body('K'), { 'kq.spin': '#define Y\nPUB get\n  return 5\n' });
CHECK('top ifdef in PUB after, kid #define Y', 'OBJ\n  ob : "kq"\nPUB main\n#ifdef X\n  long[$7000] := 1\n#else\n  long[$7000] := 2\n#endif\n  long[$7FF0] := $600D\n  repeat\n', { 'kq.spin': '#define Y\nPUB get\n  return 5\n' });
CHECK('mid as that top, under plain top', 'OBJ\n  m : "mid"\n' + body('m.get'), { 'mid.spin': 'CON\n#ifdef X\n  K = 1\n#else\n  K = 2\n#endif\nOBJ\n  ob : "kq"\nPUB get\n  return K\n', 'kq.spin': '#define Y\nPUB get\n  return 5\n' });
CHECK('top with skipped lines but 2 kids define', top.replace('  ob : "kq"\n', '  ob : "kq"\n  j : "kr"\n'), { 'kq.spin': '#define Y\nPUB get\n  return 5\n', 'kr.spin': 'PUB get\n  return 5\n' });
}
{ // set 6: what only the P2 rules have
const kidP = 'CON\n#ifdef P\n  V = 1\n#else\n  V = 2\n#endif\nPUB get\n  return V\n', kidN = 'PUB get\n  return N\n';
EXPECT('exportdef: an object sees an exported flag', '#define P\n#pragma exportdef P\nOBJ\n  ob : "kid"\n' + body('ob.get'), { 'kid.spin': kidP }, 'v=1');
EXPECT('exportdef: an object sees an exported value', '#define N 44\n#PRAGMA EXPORTDEF N\nOBJ\n  ob : "kid"\n' + body('ob.get'), { 'kid.spin': kidN }, 'v=44');
EXPECT('exportdef: an included file sees it', '#define Z\n#pragma exportdef Z\n#include "inc.spin"\n' + body('INCV'), { 'inc.spin': 'CON\n#ifdef Z\n  INCV = 1\n#else\n  INCV = 2\n#endif\n' }, 'v=1');
EXPECT('exportdef: an object\'s own object sees it', '#define P\n#pragma exportdef P\nOBJ\n  m : "mid"\n' + body('m.get'), { 'mid.spin': 'OBJ\n  ob : "kid"\nPUB get\n  return ob.get\n', 'kid.spin': kidP }, 'v=1');
EXPECT('exportdef: from an object to the object after it', 'OBJ\n  a : "kd"\n  b : "kid"\n' + body('b.get'), { 'kd.spin': '#define P\n#pragma exportdef P\nPUB get\n  return 5\n', 'kid.spin': kidP }, 'v=1');
EXPECT('exportdef: not back to the file that names the object', 'OBJ\n  a : "kd"\nCON\n#ifdef P\n  KK = 1\n#else\n  KK = 2\n#endif\n' + body('KK'), { 'kd.spin': '#define P\n#pragma exportdef P\nPUB get\n  return 5\n' }, 'v=2');
EXPECT('exportdef of a name that is not defined', '#pragma exportdef NOPE\n' + body('1'), {}, 'refused');
EXPECT('a #pragma that is not exportdef', '#pragma once\n' + body('1'), {}, 'refused');
EXPECT('an include\'s define does not come back', '#include "inc.spin"\nCON\n#ifdef Q\n  KK = 1\n#else\n  KK = 2\n#endif\n' + body('KK + INCV'), { 'inc.spin': '#define Q 7\nCON\n  INCV = 30\n' }, 'v=32');
EXPECT('the name of an #ifdef in any case', '#define Fast\nCON\n#ifdef FAST\n  KK = 1\n#else\n  KK = 2\n#endif\n' + body('KK'), {}, 'v=1');
EXPECT('the name in the text by its case only', '#define Count 5\n' + body('Count + COUNT') + 'DAT\nCOUNT long 100\n', {}, 'v=105');
EXPECT('by its case: another case is another word', '#define Five 5\nCON\n  FIVE_ = 100\n' + body('Five + FIVE_'), {}, 'v=105');
EXPECT('looked through again, three deep', '#define A B + 1\n#define B C * 2\n#define C 5\n' + body('A'), {}, 'v=11');
EXPECT('#warn: a message, and the compiling goes on', '#warn mind the pins\n' + body('7'), {}, 'v=7', 'mind the pins');
EXPECT('#error in a part that is left out', '#ifdef NO\n#error never\n#endif\n' + body('7'), {}, 'v=7');
EXPECT('a # line in a { } comment is a comment', '{\n#error not this\n#define A 5\n}\nCON\n#ifdef A\n  KK = 1\n#else\n  KK = 2\n#endif\n' + body('KK'), {}, 'v=2');
EXPECT('not in a string, not in a comment', '#define AB 5\n' + body('AB + byte[string("AB")] \' AB') , {}, 'v=70');
EXPECT('#include must be a .spin file', '#include "inc.txt"\n' + body('1'), { 'inc.txt': 'CON\n  INCV = 30\n' }, 'refused');
EXPECT('files that include one another', '#include "a.spin"\n' + body('1'), { 'a.spin': '#include "b.spin"\n', 'b.spin': '#include "a.spin"\n' }, 'refused');
}
console.log(n + ' programs (' + parts + ' where the P2 rules and OpenSpin part), ' + bad + ' wrong');
if (Object.keys(PARTS).some(k => !seen.has(k))) console.log('NOT FOUND among the programs: ' + Object.keys(PARTS).filter(k => !seen.has(k)).join(', '));
