// node tools/spasm/table.js survey.json behave.json judge.json > tools/spasm/t/propeller-tool-survey.txt
// The table of the Propeller Tool's P1 programs through the compiler, from the three runs' results:
//   survey.js (does it compile and assemble, how big, which form), behave.js (the pins, seen from outside) and
//   judge.js (what each Spin cog does, action by action, and the memory left at rest).
// A program counts as PROVED when one of the two comparisons can tell and finds it the same.
'use strict';
const fs = require('fs');
const [S, B, J] = [2, 3, 4].map(k => JSON.parse(fs.readFileSync(process.argv[k], 'utf8')));
const by = a => { const m = new Map(); for (const r of a) m.set(r.file.replace(/\\/g, '/'), r); return m; }, bm = by(B), jm = by(J);
const NOTES = process.argv[5] ? JSON.parse(fs.readFileSync(process.argv[5], 'utf8')) : {};          // (what was found by hand for a file: { "file": "words" })
const rows = [], count = {};
const add = k => { count[k] = (count[k] || 0) + 1; };
for (const s of S) {
  const f = s.file.replace(/\\/g, '/'), b = bm.get(f) || {}, j = jm.get(f) || {};
  const size = `${s.bytecode || '-'} -> ${s.pasm || '-'}`, cogs = (s.cogs || []).map(c => c.root + ':' + c.longs + (c.hub ? '+' + c.hub : '')).join(' ');
  const form = s.fit && s.fit.dense ? `form ${s.fit.dense} (${s.fit.first ? s.fit.first.over + ' longs over in the standard form' : 'made smaller'})` : '';
  let kind, pins = '', acts = '';
  if (s.original) { kind = 'NOT A PROGRAM'; pins = 'the Propeller Tool\'s compiler refuses it by itself: ' + s.original.replace(/^OpenSpin: /, '').slice(0, 90); }
  else if (s.refused || s.crash) { kind = 'REFUSED'; pins = (s.refused || s.crash).slice(0, 120); }
  else if (s.assemble) { kind = /exceeds/.test(s.assemble) ? 'TOO BIG' : 'DOES NOT ASSEMBLE'; pins = /exceeds/.test(s.assemble) ? `still ${s.fit ? s.fit.over : '?'} longs over the 32 KB in the smallest form (${s.fit && s.fit.first ? s.fit.first.over : '?'} in the standard form)` : s.assemble.slice(0, 120); }
  else {
    // the pins, from outside
    const ser = (b.serial || []).filter(x => x.same), nser = ser.reduce((n, x) => n + Math.min(x.bytes[0], x.bytes[1]), 0);
    const pinSame = b.diff && !b.diff.length && !b.skip, pinSaid = b.skip ? 'not run (' + String(b.skip).slice(0, 60) + ')' : pinSame ? (nser ? `${nser} serial bytes the same on P${ser.map(x => x.pin).join(', P')}` : b.steps && b.steps[0] > 1 ? `${Math.min(b.steps[0], b.steps[1]) - 1} pin changes in the same order` : 'no pin changes in either') : 'the order of the pins\' changes differs (speed)';
    // each cog's actions
    const v = j.verdict, n = j.actions || 0, ncog = (j.cogs || []).length, tol = j.tolerated || {}, tt = (tol.timed || 0) + (tol.clock || 0);
    const rest = j.rest && j.rest.bytes ? (j.rest.differ ? `; at rest ${j.rest.differ} of ${j.rest.bytes} bytes differ` : `; at rest all ${j.rest.bytes} bytes of VAR and DAT the same`) : '';
    const said = j.skip ? 'not run (' + String(j.skip).slice(0, 60) + ')' : v === 'SAME' ? `${n} actions the same in ${ncog} cog${ncog > 1 ? 's' : ''}${tt ? ` (${tt} of them measured times)` : ''}${rest}` : v === 'NOTHING' ? 'its Spin cogs write no memory, pin or counter' + rest
      : v === 'TIMED' ? `${n} actions the same, then a measured time decides the way` : v === 'COLLIDES' ? `it uses memory at $${j.collide.at.toString(16).toUpperCase()} that it does not reserve: the compiled program, being bigger, lies there` : v === 'WRECKED' ? `${n} actions the same, then the bytecode writes over its own program` : v === 'DIFFERENT' ? `${n} actions the same, then: ${(j.diff || [''])[0].slice(0, 150)}` : '?';
    const pinTold = pinSame && (nser > 0 || (b.steps && Math.min(b.steps[0], b.steps[1]) > 1));          // (one 'change' is the pins' first state)          // (the pins did something, and the same)
    const proved = (v === 'SAME' && !(j.rest && j.rest.differ)) || (pinTold && v !== 'DIFFERENT' && v !== 'COLLIDES');
    kind = NOTES[f] && NOTES[f].kind ? NOTES[f].kind : v === 'COLLIDES' ? 'NEEDS ROOM' : v === 'DIFFERENT' || (v === 'SAME' && j.rest && j.rest.differ) ? (pinTold ? 'SAME AT THE PINS' : 'DIFFERENT') : proved ? 'SAME' : v === 'TIMED' ? 'SAME UNTIL TIMED' : v === 'NOTHING' ? 'NOTHING TO COMPARE' : 'NOT JUDGED';
    pins = pinSaid; acts = said;
  }
  add(kind);
  rows.push(`${f} | ${kind}${form ? ', ' + form : ''} | pins: ${pins}${acts ? ' | cogs: ' + acts : ''}${NOTES[f] && NOTES[f].note ? ' | NOTE: ' + NOTES[f].note : ''} | ${size} | ${cogs}`);
}
const n = k => String(count[k] || 0).padStart(5);
const out = [];
out.push('THE PROPELLER TOOL\'S P1 PROGRAMS THROUGH THE SPIN-TO-PASM COMPILER (14 Dec 2026)', '',
  'Every .spin file under Documents\\Propeller Tool (Library, Library\\_Demos, Examples\\AppNotes, Examples\\PE Kit,',
  'Examples\\Help, Templates): ' + S.length + ' files, each taken as a top file the way the Propeller Tool would (objects are',
  'looked for beside the file, then in Library). Made by tools/spasm/survey.js, behave.js, judge.js and table.js.', '',
  'THE COUNT',
  n('SAME') + '  SAME: compile, assemble, and do the same as the bytecode does - at their pins, or action for action in',
  '       every Spin cog (see below), or both',
  n('SAME UNTIL TIMED') + '  SAME UNTIL TIMED: the same action for action until a time the program has measured (from CNT or a',
  '       counter) decides which way it goes: from there the two cannot be alike, the compiled one being faster',
  n('SAME AT THE PINS') + '  SAME AT THE PINS, with a difference inside that is explained in its NOTE',
  n('NOTHING TO COMPARE') + '  NOTHING TO COMPARE: compile, assemble and run, but their Spin cogs do nothing that can be seen (an object',
  '       whose first method only works something out, run as a program), and their pins do not tell',
  n('NEEDS ROOM') + '  NEEDS ROOM: the program uses memory at a fixed address without reserving it (_STACK / _FREE); as bytecode',
  '       it is small enough to miss it, compiled it is not',
  n('DIFFERENT') + '  DIFFERENT, each with its NOTE',
  n('NOT JUDGED') + '  not judged',
  n('TOO BIG') + '  TOO BIG as PASM for the 32 KB even in the smallest form',
  n('NOT A PROGRAM') + '  not a program by itself',
  n('REFUSED') + '  refused, ' + (count['DOES NOT ASSEMBLE'] || 0) + ' with PASM that does not assemble', '',
  'THE TWO COMPARISONS. Both forms run in the P1 simulator for the same simulated time; nothing is connected to the pins.',
  '  pins: (behave.js) the bytes sent on every pin that carries serial data, and the order of the other pins\' changes.',
  '        It cannot tell when video, a counter or several cogs are at the pins: the compiled program is faster, so the',
  '        changes fall in another order.',
  '  cogs: (judge.js) what each Spin cog does, one cog at a time, so the speed does not matter: every write it makes',
  '        to VAR, DAT and the memory beyond the program, every change it makes to its OUTA and DIRA, every write to',
  '        its counter and video registers, every cog it starts - in order. "At rest": both came to a stop having done',
  '        the same, and the memory they leave is compared byte for byte (what the PASM drivers drew is in it).',
  '        A value that holds a measured time is passed when the source says it can (the compiler works that out).',
  'THE FORMS. form 1: cog 0\'s own program is the last thing in the file, under the program\'s stack and free memory.',
  '  form 2: also, a file used for several objects has its methods once for all of them. form 3: also, no loop is',
  '  loaded into the cog. A form is used only when the one before does not fit in the 32 KB.', '',
  'FILE | RESULT | what the comparisons found | bytes as bytecode -> bytes as PASM | the cogs (longs of 496, + longs of code in the hub)');
for (const r of rows) out.push(r);
process.stdout.write(out.join('\n') + '\n');
process.stderr.write(JSON.stringify(count) + '\n');
