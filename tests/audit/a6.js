// A6: the windows' views through the worker, by history. The reference for a clock t: a fresh load, paused, the
// windows watching from the start, stepped by Clock to t. Against it: the windows opened at t (paused), opened while
// running, a run paused wherever it was, Back and on again, two spans on one pin / cog, the Streamer window closed.
const { PROGS, worker, diff } = require('./lib.js');
const W = worker();
const pick = process.argv.slice(2);
const CASES = {
  smart: { pins: [0, 2, 4, 6, 8, 5], cogs: [], T: 260000 },
  xfr: { pins: [8, 16], cogs: [0], T: 240000 },
  csc: { pins: [16], cogs: [0], T: 240000 },
  rgb8: { pins: [16], cogs: [0], T: 240000 },
  smiley: { pins: [], cogs: [0, 1], T: 1200000 },
  modes: { pins: [56], cogs: [0, 1], T: 600000 },
};
const watchMsgs = (cs, span = 128) => [
  { type: 'pinState', watch: cs.pins.map(pin => ({ pin, span })) },
  { type: 'xfrState', watch: cs.cogs.map(cog => ({ cog, span })) },
  { type: 'cscState', watch: cs.cogs.map(cog => ({ cog, span })) },
];
const loadMsg = (bin, cs, watched, extra = {}) => ({ type: 'load', run: ++runId, image: bin, lineMap: null, breakpoints: [], paused: true,
  pinWatch: watched ? cs.pins.map(pin => ({ pin, span: 128 })) : [], xfrWatch: watched ? cs.cogs.map(cog => ({ cog, span: 128 })) : [], cscWatch: watched ? cs.cogs.map(cog => ({ cog, span: 128 })) : [], ...extra });
let runId = 0;
// the views now (paused): the last message of each kind per pin / cog, and the state
async function views(cs) {
  await W.settle(); await W.wait(20);
  const M = W.msgs(), out = { now: W.now(), pin: {}, xfr: {}, csc: {}, state: null };
  for (const m of M) {
    if (m.run !== runId) continue;
    if (m.type === 'pinState' && m.view && !m.running && m.done) out.pin[m.view.pin + ':' + m.span] = m.view;
    else if (m.type === 'xfrState' && !m.running) out.xfr[m.cog + ':' + m.span] = m.view;
    else if (m.type === 'cscState' && !m.running) out.csc[m.cog + ':' + m.span] = m.view;
    else if (m.type === 'state' && !m.running) out.state = { out: m.out, dir: m.dir, inp: m.inp, smart: m.smart, cogs: m.cogs, seconds: m.seconds, instructions: m.instructions, dac: m.dac };
  }
  return out;
}
const clockTo = async (t) => { const n = t - W.now(); if (n > 0) { W.send({ type: 'clock', n }); } };
async function ref(bin, cs, t, span) {
  W.take(); W.send(loadMsg(bin, cs, true)); if (span) for (const m of watchMsgs(cs, span)) W.send(m);
  await clockTo(t); const v = await views(cs); W.send({ type: 'stop' }); return v;
}
// fields that say how a view was made (they may differ; a view that says exact must then agree in the rest)
const HOW = new Set(['from', 'exact', 'seeded', 'how', 'data']);
function cmp(name, a, b, note) {
  const res = [];
  for (const kind of ['pin', 'xfr', 'csc']) for (const k of Object.keys(a[kind])) {
    const x = a[kind][k], y = b[kind][k];
    if (!y) { res.push(`${kind} ${k}: no view`); continue; }
    if (x && x.error || y && y.error) { res.push(`${kind} ${k}: ERROR ${x.error || ''} | ${y.error || ''}`); continue; }
    const d = diff(x, y).filter(s => !HOW.has(s.split(':')[0].split('.')[0]));
    const how = kind === 'pin' ? `exact ${y.exact}${y.seeded ? ' seeded' : ''}` : kind === 'xfr' ? `how ${y.how} exact ${y.exact} data ${y.data}` : `exact ${y.exact} data ${y.data}`;
    if (d.length) res.push(`${kind} ${k} (${how}): ${d.length} differences: ${d.slice(0, 4).join(' ; ')}`);
  }
  const ds = diff(a.state, b.state); if (ds.length) res.push(`state: ${ds.slice(0, 4).join(' ; ')}`);
  console.log(`  ${name}${note ? ' [' + note + ']' : ''} @${b.now}: ${res.length ? 'DIFFERS\n      ' + res.join('\n      ') : 'same'}`);
  return res.length;
}
(async () => {
  for (const name of Object.keys(CASES)) if (!pick.length || pick.includes(name)) {
    const cs = CASES[name], r = await PROGS[name](), bin = r.binary, T = cs.T;
    console.log(name);
    const R = await ref(bin, cs, T);
    // 0. the reference again: the same
    cmp('again (reference twice)', R, await ref(bin, cs, T));
    // 1. the windows opened at T (paused), nothing watched before
    { W.take(); W.send(loadMsg(bin, cs, false)); W.send({ type: 'pinState', watch: [] }); W.send({ type: 'xfrState', watch: [] }); W.send({ type: 'cscState', watch: [] });
      await clockTo(T); await W.wait(10); W.take(); for (const m of watchMsgs(cs)) W.send(m); cmp('opened at T, paused', R, await views(cs)); W.send({ type: 'stop' }); }
    // 2. stepped there in pieces (Clock 1, 7, 1000, ... ) with the windows watching
    { W.take(); W.send(loadMsg(bin, cs, true)); await clockTo(T - 2500); for (const n of [1, 1, 7, 1, 990, 500, 999, 1]) { W.send({ type: 'clock', n }); await W.settle(); } W.take(); W.send({ type: 'inspect', cog: 0 }); cmp('stepped by Clock in pieces', R, await views(cs)); W.send({ type: 'stop' }); }
    // 3. run (slow enough to stop before T), paused wherever, then Clock to T
    { W.take(); W.send({ ...loadMsg(bin, cs, true), paused: false }); W.send({ type: 'speed', speed: T / 2e8 / 2 }); await W.wait(700); W.send({ type: 'pause' }); await W.settle();
      const tp = W.now(); if (tp >= T) console.log('   (ran past T: ' + tp + ')'); await clockTo(T); W.take(); W.send({ type: 'inspect', cog: 0 }); cmp('run, paused at ' + tp + ', Clock to T', R, await views(cs)); W.send({ type: 'stop' }); }
    // 4. run, the windows opened while running, paused, then Clock to T
    { W.take(); W.send({ ...loadMsg(bin, cs, false), paused: false }); W.send({ type: 'pinState', watch: [] }); W.send({ type: 'xfrState', watch: [] }); W.send({ type: 'cscState', watch: [] });
      W.send({ type: 'speed', speed: T / 2e8 / 2 }); await W.wait(400); for (const m of watchMsgs(cs)) W.send(m); await W.wait(300); W.send({ type: 'pause' }); await W.settle();
      const tp = W.now(); await clockTo(T); W.take(); W.send({ type: 'inspect', cog: 0 }); cmp('opened while running, paused at ' + tp + ', Clock to T', R, await views(cs)); W.send({ type: 'stop' }); }
    // 7. a second span on the same pins / cogs: each as its own reference
    { const R16 = await ref(bin, cs, T, 16);
      W.take(); W.send(loadMsg(bin, cs, true));
      W.send({ type: 'pinState', watch: cs.pins.flatMap(pin => [{ pin, span: 128 }, { pin, span: 16 }]) }); W.send({ type: 'xfrState', watch: cs.cogs.flatMap(cog => [{ cog, span: 128 }, { cog, span: 16 }]) }); W.send({ type: 'cscState', watch: cs.cogs.flatMap(cog => [{ cog, span: 128 }, { cog, span: 16 }]) });
      await clockTo(T); const v = await views(cs); W.send({ type: 'stop' });
      cmp('two windows on each (span 128)', R, { ...v, pin: pickSpan(v.pin, 128), xfr: pickSpan(v.xfr, 128), csc: pickSpan(v.csc, 128) });
      cmp('two windows on each (span 16)', R16, { ...v, pin: pickSpan(v.pin, 16), xfr: pickSpan(v.xfr, 16), csc: pickSpan(v.csc, 16) }); }
    // 8. only the Colour converter windows (no Streamer window), from the load
    if (cs.cogs.length) { W.take(); W.send(loadMsg(bin, cs, true)); W.send({ type: 'xfrState', watch: [] }); W.send({ type: 'pinState', watch: [] }); await clockTo(T); const v = await views(cs); W.send({ type: 'stop' });
      cmp('converter windows alone', { ...R, pin: {}, xfr: {} }, v); }
  }
})().catch(e => console.log('ERR', e.stack));
function pickSpan(o, span) { const r = {}; for (const k of Object.keys(o)) if (k.endsWith(':' + span)) r[k] = o[k]; return r; }
