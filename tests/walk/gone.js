// LANE 7: WHICH LINES HAVE GONE. Two FINDINGS-7.md - the one handed in before and the new one - are read lane by lane and
// table by table; a line is known by its first columns (the window, the target or what was tried, the fault's kind, the chip).
//     node tests/walk/gone.js OLD-FINDINGS-7.md NEW-FINDINGS-7.md      -> on the screen: by lane, the lines that went, the
//     lines that are new, and for the stillness tables the counts that changed (old -> new). For the batch's note.
const fs = require('fs'), [A, B] = process.argv.slice(2).filter(f => !/^--/.test(f)).map(f => fs.readFileSync(f, 'utf8'));
const cut = t => { const L = {}; let lane = null, sub = null; for (const line of t.split('\n')) { const m = /^## FOR LANE (\d|\?):/.exec(line); if (m) { lane = m[1]; L[lane] = {}; sub = null; continue; } if (/^## /.test(line)) { lane = null; continue; } if (lane === null) continue;
    const h = /^### (.*)$/.exec(line); if (h) { sub = h[1].replace(/ - AS MEASURED.*$/, '').replace(/ - \d+ faults in \d+ lines$/, '').replace(/ - what is not so.*$/, '').replace(/ of batch \d+.*$/, ' (an earlier batch)').replace(/ and the right click \(rule C\)$/, '').replace(', what is typed', ' and what is typed').slice(0, 60); L[lane][sub] = L[lane][sub] || []; continue; }
    if (!sub || !/^\|/.test(line) || /^\|[-|]+\|$/.test(line)) continue; const c = line.split(/(?<!\\)\|/).slice(1, -1).map(x => x.trim()); if (/^(window|fault|what was set up)$/.test(c[0])) continue; L[lane][sub].push(c); } return L; };
const key = (sub, c) => /^Stillness/.test(sub) ? (c.length === 5 ? ['canvas', c[0], c[1], c[2], c[3]] : [c[0], c[1], c[4] && c[4].length < 2 ? '' : '']).join(' | ') : /^Targets \(/.test(sub) ? [c[0].replace(/\(\d+ windows\)/, ''), c[1].replace(/\$[0-9A-F]+/g, '$#'), c[2].replace(/\*\*/g, '').split(':')[0]].join(' | ') : /^The random walk/.test(sub) ? [c[0], c[1].replace(/\d+/g, '#')].join(' | ') : /^Many/.test(sub) ? [c[0].replace(/\d+/g, '#'), c[2]].join(' | ') : [c[0], c[1].replace(/\d+/g, '#'), (c[2] || '').replace(/\d+/g, '#').slice(0, 40)].join(' | ');
const num = (sub, c) => /^Stillness/.test(sub) ? +(String(c.length === 5 ? c[4] : c[2]).replace(/\*/g, '')) : null;
const a = cut(A), b = cut(B), SUM = process.argv.includes('--sum'), tab = []; let gone = 0, fresh = 0;      // (--sum: only the count of each table, lane by lane - for the batch's note)
for (const lane of ['2', '3', '4', '5', '6', '?']) { const subs = new Set([...Object.keys(a[lane] || {}), ...Object.keys(b[lane] || {})]); const out = [];
  for (const sub of subs) { if (/earlier batch/.test(sub)) continue; const oa = new Map((a[lane] && a[lane][sub] || []).map(c => [key(sub, c), c])), ob = new Map((b[lane] && b[lane][sub] || []).map(c => [key(sub, c), c]));
    const g = [...oa.keys()].filter(k => !ob.has(k)), f = [...ob.keys()].filter(k => !oa.has(k)), ch = [...oa.keys()].filter(k => ob.has(k) && num(sub, oa.get(k)) !== null && num(sub, oa.get(k)) !== num(sub, ob.get(k)) && Math.abs(num(sub, oa.get(k)) - num(sub, ob.get(k))) > Math.max(3, 0.15 * num(sub, oa.get(k))));
    tab.push(`| ${lane} | ${sub.replace(/\|/g, '/')} | ${a[lane] && a[lane][sub] ? oa.size : '-'} | ${b[lane] && b[lane][sub] ? ob.size : (a[lane] && a[lane][sub] ? 0 : '-')} | ${g.length} | ${f.length} |`);
    if (!(a[lane] && a[lane][sub]) && ob.size) { out.push(`  ${sub}: a new table (${ob.size} lines)`); continue; }
    if (!(b[lane] && b[lane][sub])) { if (oa.size) out.push(`  ${sub}: ${oa.size} lines before - NO SUCH TABLE NOW (all gone, or the survey was not run)`); continue; }
    if (g.length || f.length || ch.length) out.push(`  ${sub}: ${oa.size} lines before, ${ob.size} now`); gone += g.length; fresh += f.length;
    for (const k of g) out.push('    GONE  ' + k.slice(0, 230)); for (const k of f) out.push('    NEW   ' + k.slice(0, 230)); for (const k of ch) out.push(`    ${String(num(sub, oa.get(k))).padStart(5)} -> ${String(num(sub, ob.get(k))).padEnd(5)} ` + k.slice(0, 200)); }
  if (out.length && !SUM) { console.log(`LANE ${lane}`); for (const l of out) console.log(l); } }
if (SUM) { console.log('| lane | table | lines before | lines now | gone | new |'); console.log('|---|---|---|---|---|---|'); for (const l of tab) console.log(l); }
console.log(`${gone} lines gone, ${fresh} new`);
