const W = require('./interp.json'); const D = require('/home/claude/work/pb/src/p1disasm.js');
const N = 496, I = W.map(w => D.disasm(w));
const refS = Array.from({ length: 512 }, () => []), refD = Array.from({ length: 512 }, () => []), jt = Array.from({ length: 512 }, () => []);
const JMPOPS = new Set(['JMP', 'CALL', 'JMPRET', 'DJNZ', 'TJZ', 'TJNZ', 'RET']);
I.forEach((d, i) => { const mn = d.parts.mn; if (d.cond === 0) return; if (!d.imm) refS[d.s].push(i); else if (JMPOPS.has(mn)) jt[d.s].push(i); refD[d.d].push(i); });
// which longs look like code that is executed: reachable by flow from 0 and from every immediate jump target; table targets unknown
const code = new Uint8Array(512); const q = [0]; for (let i = 0; i < 512; i++) if (jt[i].length) q.push(i);
while (q.length) { let p = q.pop(); while (p < N && !code[p]) { code[p] = 1; const d = I[p], mn = d.parts.mn; if (d.cond === 15 && (mn === 'JMP' || mn === 'RET') ) break; p++; } }
const lines = [];
for (let i = 0; i < N; i++) { const d = I[i]; lines.push(i.toString(16).toUpperCase().padStart(3, '0') + (code[i] ? ' c ' : ' . ') + W[i].toString(16).toUpperCase().padStart(8, '0') + ' ' + d.text.padEnd(34) + (refS[i].length ? ' S<' + refS[i].map(x => x.toString(16)).join(',') : '') + (refD[i].length ? ' D<' + refD[i].map(x => x.toString(16)).join(',') : '') + (jt[i].length ? ' J<' + jt[i].length : '')); }
require('fs').writeFileSync('interp2.txt', lines.join('\n'));
const un = []; for (let i = 0; i < N; i++) if (!code[i]) un.push(i);
console.log('not reached by flow:', un.length); 
// runs of not-code
let runs = [], s = -1; for (let i = 0; i <= N; i++) { if (i < N && !code[i]) { if (s < 0) s = i; } else if (s >= 0) { runs.push([s, i - 1]); s = -1; } } console.log(runs.map(r => r[0].toString(16) + '-' + r[1].toString(16)).join(' '));
// unreferenced, unreached longs
const dead = un.filter(i => !refS[i].length && !refD[i].length && !jt[i].length); console.log('unreached and unreferenced:', dead.map(x => x.toString(16)).join(' '));
// duplicate data values among unreached longs referenced only as S
const vals = {}; for (const i of un) if (refS[i].length && !refD[i].length) (vals[W[i]] = vals[W[i]] || []).push(i); console.log('duplicate constants:', Object.entries(vals).filter(([, v]) => v.length > 1).map(([k, v]) => (+k).toString(16) + ':' + v.map(x => x.toString(16)).join('/')).join('  '));
console.log('jumps to 8:', jt[8].length, 'S-refs to 7:', refS[7].length, refD[7].length, jt[7].length);
