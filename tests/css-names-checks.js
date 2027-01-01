// (v269-pre4; the interface audit's 42: "Name about a dozen colours, five text sizes and three corner sizes as variables. New work uses only those; old
// rules move over one window at a time.") THE APP'S NAMES (src/style.css, the :root block at its head) and the theme maker's reading of them
// (tools/app-themes.js: --fg-* words, --bd-* an edge, --bg-* a surface). No browser. Called from run.js; also alone.
module.exports = async function cssNamesChecks(ctx, DIST, check) {
  const fs = require('fs'), path = require('path'), { themeCss, ROLE } = require('../tools/app-themes.js');
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'style.css'), 'utf8');
  // 1. the theme maker: a named colour is the SAME variable a literal of its role and colour gets - so a rule moved over is the same in every theme
  { const t = themeCss(':root { --fg-t: #d6dbe5; --bg-w: #101318; --bd-e: #2f3746; --other: #123456; --fs-m: 12px; }\na { color: var(--fg-t); background: var(--bg-w); border: 1px solid var(--bd-e); }\nb { color: #d6dbe5; background: #101318; border: 1px solid #2f3746; outline-color: #d6dbe5; }').css;
    const v = re => (re.exec(t) || [])[1], fg = v(/--fg-t:\s*var\((--a\w+)\)/), bg = v(/--bg-w:\s*var\((--a\w+)\)/), bd = v(/--bd-e:\s*var\((--a\w+)\)/), b = /b \{ color: var\((--a\w+)\); background: var\((--a\w+)\); border: 1px solid var\((--a\w+)\); outline-color: var\((--a\w+)\); \}/.exec(t) || [];
    check('the app\'s names (audit 42), the theme maker: --fg-*, --bd-* and --bg-* are themed by the role in their name - each is the very variable a literal of that role and colour gets, the same colour as an edge is another one, and any other custom property is left as written',
      !!fg && !!bg && !!bd && fg === b[1] && bg === b[2] && bd === b[3] && b[4] !== fg && /--other: #123456/.test(t) && /--fs-m: 12px/.test(t) && /html\.app-light\{/.test(t), { fg, bg, bd, b: b.slice(1) }); }
  // 2. the names are there
  const root = (/\n:root \{\n([\s\S]*?)\n\}/.exec(css) || [])[1] || '', names = {}; for (const m of root.matchAll(/(--[\w-]+):\s*([^;]+);/g)) names[m[1]] = m[2].trim();
  const WANT = ['--bg-win', '--bg-pop', '--bg-panel', '--bg-field', '--bg-btn', '--bd-edge', '--bd-field', '--bd-strong', '--bd-hot', '--bd-focus', '--fg-text', '--fg-bright', '--fg-btn', '--fg-dim', '--fg-dimmer', '--fg-white', '--fs-xs', '--fs-s', '--fs-m', '--fs-l', '--fs-xl', '--r-ctl', '--r-win', '--r-pill', '--ui', '--mono'];
  check('the app\'s names: the block at the head of style.css has them all - sixteen colours by role, the five text sizes (10, 11, 12, 13, 15 px), the three corners (4, 8, 9 px) and the two font lists - and no two colour names of one role hold the same colour',
    WANT.every(n => names[n]) && ['--fs-xs', '--fs-s', '--fs-m', '--fs-l', '--fs-xl'].map(n => names[n]).join() === '10px,11px,12px,13px,15px' && ['--r-ctl', '--r-win', '--r-pill'].map(n => names[n]).join() === '4px,8px,9px' &&
    ['fg', 'bd', 'bg'].every(r => { const c = Object.keys(names).filter(n => n.startsWith('--' + r + '-')).map(n => names[n].toLowerCase()); return new Set(c).size === c.length; }), { missing: WANT.filter(n => !names[n]), names });
  // 3. a name is used only in properties of its role (a border takes a --bd-*, never a --bg-*): else the light themes would give it the wrong colour
  { const bad = [], used = new Set(); const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of body.matchAll(/([-\w]+)\s*:\s*([^;{}]*var\(--(?:fg|bd|bg)-[^;{}]*)/g)) { const prop = m[1].toLowerCase(); if (/^--/.test(prop)) continue; const role = ROLE(prop);
      for (const u of m[2].matchAll(/var\((--(fg|bd|bg)-[\w-]+)\)/g)) { used.add(u[1]); if (u[2] !== role) bad.push(prop + ': ' + u[1]); if (!names[u[1]]) bad.push('no such name: ' + u[1]); } }
    for (const m of body.matchAll(/var\((--(?:fs|r)-[\w-]+|--ui|--mono)\)/g)) if (!names[m[1]]) bad.push('no such name: ' + m[1]);
    check('the app\'s names: every use of a colour name is in a property of its role - words and line art take --fg-*, a border or an outline --bd-*, a ground --bg-* - and every name used is one of the block\'s', bad.length === 0 && used.size >= 8, { bad: bad.slice(0, 12), used: [...used] }); }
  // 4. what was moved over holds no colour, text size or corner as a number: the window frame and the one set of controls
  { const rules = [...css.matchAll(/\n((?:\.sc-win|:where\(\.sc-win, \.vp2-analog, \.vp2-pop\) :where\((?:button|select|input[^{]*|select, input)\)(?::[\w-]+)?|#vp2-clock-n) \{[^}]*\})/g)].map(m => m[1]).filter(r => !/^\.sc-win \{[^}]*\}$/.test(r) || /position: fixed/.test(r));
    const lit = rules.map(r => r.replace(/box-shadow:[^;]*;/g, '')).filter(r => /#[0-9a-fA-F]{3,8}\b|rgba?\(|font:\s*\d|border-radius:\s*\d/.test(r));
    check('the app\'s names: the rules moved over so far - the window frame (.sc-win) and the one set of controls - write their colours, text sizes and corners by name only', rules.length >= 7 && lit.length === 0, { n: rules.length, lit: lit.map(r => r.slice(0, 160)) }); }
  // 5. (v269-pre6, the chip windows' family; v269-pre7, THE WHOLE SHEET) nothing slips back and nothing new comes in as a number: in every rule - but a
  // theme's own (html.app-light ...), a picture's (the brain) and the steps of @keyframes, whose colours the theme maker keeps as written - a colour
  // that has a name in its property's role, a named text size, a named corner and the two font lists are written by name: the mover (tools/to-names.js)
  // finds nothing left to do. A FAILURE HERE AFTER NEW WORK: run `node tools/to-names.js` - it writes the names in.
  { const { convert, MOVED, SKIP } = require('../tools/to-names.js'), r = convert(css, MOVED), uses = (css.match(/var\(--(?:fg|bd|bg|fs|r)-[\w-]+\)|var\(--(?:ui|mono)\)/g) || []).length;
    const probe = convert(css + '\n.zz-new { color: #d6dbe5; border-radius: 4px; }\nhtml.app-light .zz-new { color: #d6dbe5; }\n@keyframes zz { from { color: #d6dbe5; } }\n', MOVED);
    check('the app\'s names: in the whole sheet nothing that has a name is written as a number - the mover finds nothing left to move, over eight hundred uses of the names stand, and it would move a new rule\'s two numbers but not a theme\'s own rule nor a step of @keyframes',
      r.n === 0 && uses > 800 && probe.n === 2 && /\.zz-new \{ color: var\(--fg-text\); border-radius: var\(--r-ctl\); \}/.test(probe.css) && /html\.app-light \.zz-new \{ color: #d6dbe5; \}/.test(probe.css) && SKIP.test('html.app-contrast .x'), { left: r.n, uses, probe: probe.n }); }
  // 6. (v269-pre7) a comment between two rules is not part of the next rule's selector: one that named `html.app-light` stood before the names'
  // block, the theme maker took the block for a theme's own rule and kept it as written - every name was its dark colour in all four themes
  { const t = themeCss('/* a theme\'s own rule (html.app-light ...) and the brain\'s (.tb-brain) keep their colours */\n:root {\n  --fg-t: #d6dbe5;\n}\n/* html.app-contrast */ a { color: #d6dbe5; }\nhtml.app-light b { color: #d6dbe5; }').css;
    check('the app\'s names, the theme maker: a comment that names a theme or the brain, standing before a rule, does not make that rule a theme\'s own - the names\' block and the rule after such a comment are themed, and a rule whose selector names the theme is still kept as written',
      /--fg-t:\s*var\(--a\w+\)/.test(t) && /a \{ color: var\(--a\w+\); \}/.test(t) && /html\.app-light b \{ color: #d6dbe5; \}/.test(t), { t: t.slice(-400) }); }
};
if (require.main === module) (async () => { let bad = 0, n = 0;
  await module.exports(null, '', (name, ok, d) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     ' + JSON.stringify(d).slice(0, 1200))); });
  console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0); })();
