// docs/ADDON-RECIPE.md with its worked example (tests/addons/74HC595.addon.txt, which the checks run) -> src/addon-guide.js
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
const md = fs.readFileSync(path.join(root, 'docs/ADDON-RECIPE.md'), 'utf8'), ex = fs.readFileSync(path.join(root, 'tests/addons/74HC595.addon.txt'), 'utf8').trim();
const text = md.replace('@@EXAMPLE@@', () => ex);
const out = '// MADE BY tools/gen-addon-guide.js FROM docs/ADDON-RECIPE.md AND tests/addons/74HC595.addon.txt - change those, not this.\n' +
  'const ADDON_GUIDE = ' + JSON.stringify(text).replace(/<\/script/gi, '<\\/script') + ';\nconst ADDON_EXAMPLE = ' + JSON.stringify(ex).replace(/<\/script/gi, '<\\/script') + ';\n'
  + "if (typeof window !== 'undefined' && window.P2KB_EXTRA) window.P2KB_EXTRA['guides/addons.md'] = ADDON_GUIDE;      // (kb_read guides/addons.md: the recipe)\n";
const f = path.join(root, 'src/addon-guide.js');
if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== out) fs.writeFileSync(f, out);
