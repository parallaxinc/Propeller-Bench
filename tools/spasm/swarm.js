// starswarm_p1.spin as bytecode and as PASM: the buttons pressed by the frame number, the game's variables compared
// at the same frames. node tools/spasm/swarm.js [frames]
const H = require('./harness.js'), { compile } = require('./gen.js'), fs = require('fs');
const src = fs.readFileSync(__dirname + '/t/starswarm_p1.spin', 'latin1').replace('rnd := cnt', 'rnd := 12345'), out = compile(src, 's.spin'); fs.writeFileSync('/tmp/swarm.pasm.spin', out.text, 'latin1');
const FR = +(process.argv[2] || 300), V = out.vars, names = Object.keys(V).sort((a, b) => V[a] - V[b]);
const SKIP = new Set(['vline', 'fcount', 'p_text', 'p_font', 'p_spr', 'p_lbuf', 'voice', 'lbuf', 'pads', 'padsold', 'padsnew', 'frame']);
// the buttons (active low on P4..P7: left, right, fire, start) for a frame
const pads = f => { let b = 0; if (f >= 20 && f < 26) b |= 8; if (f > 40 && f % 6 < 2) b |= 4; if (f > 40 && (f >> 5) & 1) b |= 1; if (f > 40 && !((f >> 5) & 1) && (f >> 4) & 1) b |= 2; return b; };
function go(bin, vbase, tag) {
  const p = new H.P1(); p.setRom(H.rom); H.start(p, bin); const A = n => vbase + V[n] - 0x18, L = a => H.long(p, a), snaps = [];
  p.inMask = 0xF0; p.inBits = 0xF0; let seen = -1, due = Infinity, next = 0, lastH = 0, lastCh = 0, busy = []; const t = Date.now(); let passClk = [], last = 0;
  while (snaps.length < FR / 30 && p.clk < FR * 1.4e6 * 3) {
    p.run(64); const f = L(A('frame')); { let h = 0; for (let q = 0; q < 24; q++) h = (Math.imul(h, 31) + L(A('oxy') + 4 * q)) | 0; if (h !== lastH) { lastH = h; lastCh = p.clk; } }
    if (f !== seen) { if (lastCh > last && seen > 45) busy.push(lastCh - last); seen = f; due = p.clk + 20000; passClk.push(p.clk - last); last = p.clk; if (f && f % 30 === 0) { const s = {}; for (let k = 0; k < names.length; k++) { const n = names[k]; if (SKIP.has(n)) continue; const end = k + 1 < names.length ? V[names[k + 1]] : V[n] + 4; const a = []; for (let q = V[n]; q < end; q += 4) a.push(L(vbase + q - 0x18)); s[n] = a.join(','); } snaps.push({ f, s }); } }
    if (p.clk >= due) { due = Infinity; p.inBits = (~pads(seen + 1) & 15) << 4; }
  }
  console.log(tag, 'frames', seen, 'clocks', p.clk, 'ms', Date.now() - t, 'a pass every', Math.round(passClk.slice(5).reduce((a, b) => a + b, 0) / Math.max(1, passClk.length - 5)), 'clocks; the game\'s work in a pass (to its last change of the things on screen):', Math.round(busy.reduce((a, b) => a + b, 0) / Math.max(1, busy.length)), 'clocks');
  return snaps;
}
const b1 = H.compile('s.spin', src), b2 = H.compile('s.spin', out.text);
const s2 = go(b2, 0x18, 'pasm    '), s1 = go(b1, b1[8] | b1[9] << 8, 'bytecode');
let bad = 0; for (let k = 0; k < Math.min(s1.length, s2.length); k++) { const reloc = n => { const x = s1[k].s[n].split(',').map(Number), y = s2[k].s[n].split(',').map(Number), dd = new Set(x.map((v, q) => v - y[q]).filter((v, q) => x[q] || y[q])); return dd.size <= 1 && x.every((v, q) => !!v === !!y[q]); };      // (osp holds sprite addresses: the two programs' DAT is in different places)
  const d = Object.keys(s1[k].s).filter(n => s1[k].s[n] !== s2[k].s[n] && !(n === 'osp' && reloc(n))); console.log('frame', s1[k].f, s2[k].f, d.length ? 'DIFFERENT: ' + d.map(n => `${n} ${s1[k].s[n]} / ${s2[k].s[n]}`).join('; ').slice(0, 400) : 'same', ' score', s1[k].s.score, 'state', s1[k].s.gstate, 'alive', s1[k].s.alive); if (d.length) bad++; }
console.log(bad ? 'DIFFERENT' : 'THE SAME at every snapshot');
