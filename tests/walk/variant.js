// LANE 7: THE SURVEYS AGAIN AT ANOTHER PAGE SIZE OR IN ANOTHER THEME (STYLE-GUIDE 9: "the app must work on a 1366 x 768
// laptop (1366 x 640 inside the browser)"; 6: "look at your work in Light too").
// The target survey is run a second time with WALK_W / WALK_H / WALK_THEME set and WALK_OUT pointing beside the usual
// out/ (see its head); this reads both and keeps ONLY WHAT IS NOT SO at 1920 x 1080 in the Dark theme:
//   a target with a fault it does not have there (cut off, covered, off the page, a dead margin, smaller than 20)
//   a window partly off the page, a sideways scroll bar, the page itself scrolling (the walk's questions, each scene)
//   words that are hard to read there (contrast under 3 : 1 against their ground) and are not hard to read in Dark
//     node tests/walk/variant.js DIR "LABEL"      e.g.  node tests/walk/variant.js tests/walk/out/at-1366x640 "at 1366 x 640"
//     -> tests/walk/out/variant-<dir's name>.json, which tests/walk/report.js puts under each lane
const path = require('path'), fs = require('fs'), W = require('./lib');
const dir = path.resolve(process.argv[2] || ''), label = process.argv[3] || path.basename(dir), CH = { p2: 'VP2', p1: 'VP1', real: 'real P1' };
const rd = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const norm = w => w.replace(/\.(on|sel|off|na|hot|lit|live|paused|top|docked|open|cur|path|last|pri|pub|p1-only|p2-only)\b/g, '');
const key = t => [t.win, norm(t.what), t.text, t.kind].join('|');
const G = new Map(), H = new Map(), C = new Map(); let nT = 0, nNew = 0; const said = [];
for (const chip of ['p2', 'p1', 'real']) {
  const base = rd(path.join(W.OUT, `targets-${chip}.json`)), v = rd(path.join(dir, `targets-${chip}.json`)); if (!base || !v) continue;
  const B = new Map(); for (const t of base.targets) B.set(key(t), t); nT += v.targets.length;
  for (const t of v.targets) { const b = B.get(key(t)); for (const f of t.faults) {
      if (b && b.faults.some(x => x.f === f.f)) continue;                                   // (so at 1920 x 1080 in Dark as well: it is in the lane's own table)
      if (!b && f.f === 'small') { const twin = base.targets.find(x => x.win === t.win && norm(x.what) === norm(t.what) && x.faults.some(q => q.f === 'small')); if (twin) continue; }      // (the same kind of small thing under another caption)
      nNew++; const pw = t.pw || t.w, ph = t.ph || t.h, k = [t.lane, t.shared ? 'every window\'s title bar' : t.win, /covered/.test(f.f) ? t.kind : norm(t.what).replace(/#[\w-]+/, ''), f.f, /covered/.test(f.f) ? '' : (f.note || f.by || '').replace(/\d+/g, '#').slice(0, 40)].join('|');      // (what covers a thing differs from chip to chip: one line for the covered things of a window)
      const g = G.get(k) || { lane: t.lane, win: t.shared ? 'every window\'s title bar' : t.win, what: norm(t.what), f: f.f, note: f.note || (f.by ? `${f.at ? 'at ' + f.at + ': ' : ''}under ${f.by}` : ''), texts: new Set(), chips: new Set(), ws: [], hs: [], scene: t.scene, chip, there: b ? `there it is ${Math.round(b.pw || b.w)} x ${Math.round(b.ph || b.h)} with no such fault` : 'not met there' };
      g.texts.add(t.text || t.what); g.chips.add(CH[chip]); g.ws.push(Math.round(pw)); g.hs.push(Math.round(ph)); G.set(k, g); } }
  const BH = new Set((base.health || []).map(h => [h.rule, h.what, String(h.note).replace(/\d+/g, '#')].join('|')));
  for (const h of v.health || []) { const k = [h.rule, h.what, String(h.note).replace(/\d+/g, '#')].join('|'); if (BH.has(k)) continue; const o = H.get(k) || { ...h, chips: new Set(), scenes: new Set(), chip }; o.chips.add(CH[chip]); o.scenes.add(h.scene); H.set(k, o); }
  const BC = new Set((base.contrast || []).map(c => [c.win, norm(c.what), c.text].join('|')));
  for (const c of v.contrast || []) { if (BC.has([c.win, norm(c.what), c.text].join('|'))) continue; const k = [c.lane, c.win, norm(c.what).replace(/#[\w-]+/, ''), c.fg, c.bg].join('|'), o = C.get(k) || { ...c, what: norm(c.what), texts: new Set(), chips: new Set(), worst: 99, chip }; o.texts.add(c.text); o.chips.add(CH[chip]); o.worst = Math.min(o.worst, c.ratio); C.set(k, o); }
  said.push(`${CH[chip]}: ${v.targets.length} targets at ${v.view ? v.view.width + ' x ' + v.view.height : '?'}, ${v.theme || 'Dark'}`);
}
const rng = a => { const lo = Math.min(...a), hi = Math.max(...a); return lo === hi ? String(lo) : lo + '..' + hi; }, rows = [];
const W4 = /^(FIFO|PSRAM|Flash|SD card|Hub|Memory|CORDIC|Streamer|Colorspace|Smart pin|Events|Executor|Pin map|Counters|Video|HyperRAM|USB keyboard|Scope|Decode|Listen|EEPROM)/;
for (const h of H.values()) { const lane = h.lane || (W4.test(h.what) ? 4 : /^Monitor/.test(h.what) ? 3 : /add-on|Breadboard/.test(h.what) ? 5 : /Getting Started|Knowledge|AI|box /.test(h.what) ? 6 : /Diagram|Styles|Find/.test(h.what) ? 2 : 0);
  rows.push({ lane, win: h.what, what: `the window or part itself (scene${h.scenes.size > 1 ? 's' : ''}: ${[...h.scenes].slice(0, 6).join(', ')})`, fault: `**${h.rule}**: ${h.note}`, size: '', chips: [...h.chips].join(', '), pic: '' }); }
for (const g of [...G.values()].sort((a, b) => a.lane - b.lane || a.win.localeCompare(b.win))) { const tx = [...g.texts].filter(Boolean), src = path.join(dir, 'targets-' + g.chip, g.scene.replace(/[^\w.-]+/g, '_') + '.png'), has = fs.existsSync(src);
  rows.push({ lane: g.lane, win: g.win, what: (/covered/.test(g.f) && tx.length > 1 ? '' : '`' + g.what + '` ') + tx.slice(0, 6).map(t => '"' + t + '"').join(', ') + (tx.length > 6 ? ` ... (${tx.length})` : ''), fault: `**${g.f}**${g.note ? ': ' + g.note : ''} (${g.there})`, size: rng(g.ws) + ' x ' + rng(g.hs), chips: [...g.chips].join(', '), pic: has ? `${path.basename(dir)}-${g.chip}-${path.basename(src)}` : '', picFrom: has ? src : '' }); }
for (const c of [...C.values()].sort((a, b) => a.lane - b.lane || a.worst - b.worst)) { const tx = [...c.texts], src = path.join(dir, 'targets-' + c.chip, 'contrast-' + c.scene.replace(/[^\w.-]+/g, '_') + '.png'), has = fs.existsSync(src);
  rows.push({ lane: c.lane, win: c.win, what: '`' + c.what + '` ' + tx.slice(0, 6).map(t => '"' + t + '"').join(', ') + (tx.length > 6 ? ` ... (${tx.length})` : ''), fault: `**hard to read**: words ${c.fg} on a ground ${c.bg} - contrast ${c.worst} : 1 (3 : 1 is the least for large words, 4.5 for small)`, size: '', chips: [...c.chips].join(', '), pic: has ? `${path.basename(dir)}-${c.chip}-${path.basename(src)}` : '', picFrom: has ? src : '' }); }
const outF = path.join(W.OUT, `variant-${path.basename(dir)}.json`);
fs.writeFileSync(outF, JSON.stringify({ label, dir, when: new Date().toISOString(), said: said.join('; ') + ` - ${rows.length} lines that are not so at 1920 x 1080 in Dark`, rows }, null, 1));
console.log(`${label}: ${nT} targets, ${nNew} faults that are not there at 1920 x 1080 in Dark, in ${G.size} lines; ${H.size} windows or parts with a new complaint -> ${outF}`);
for (const r of rows) console.log(`  [${r.lane}] ${r.win} | ${r.what.slice(0, 70)} | ${r.fault.slice(0, 110)} | ${r.size} | ${r.chips}`);
