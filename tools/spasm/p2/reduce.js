// node tools/spasm/p2/reduce.js file.spin2  - the smallest program that still differs (lines and their deeper lines taken out)
const fs = require('fs'); const { both } = require('./diff.js');
(async () => { let L = fs.readFileSync(process.argv[2], 'latin1').split('\n'); const copts = {}; if (process.env.HUB) copts.hub = 'all';
  const bad = async l => { const r = await both(l.join('\n'), { max: 60e6, copts }); return !r.invalid && !r.error && !r.ok ? r : null; };
  if (!await bad(L)) { console.log('it does not differ'); return; }
  for (let i = L.length - 1; i >= 0; i--) { if (!/^  /.test(L[i]) || /\$40FF0|^  repeat$/.test(L[i])) continue; const ind = L[i].search(/\S/); let j = i + 1; while (j < L.length && L[j].trim() && L[j].search(/\S/) > ind) j++;
    const t = L.slice(0, i).concat(L.slice(j)); if (await bad(t)) L = t; }
  const r = await bad(L); console.log(L.join('\n')); console.log(r.diffs.join(' | ')); })();
