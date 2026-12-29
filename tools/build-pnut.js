#!/usr/bin/env node
// Build vendor/pnut-ts.browser.js from a PNut-TS source tree (github.com/ironsheep/PNut-TS, MIT).
//
//   node tools/build-pnut.js <path to the unpacked PNut-TS source>  [--out file] [--no-minify] [--no-patches]
//
// Get the source as the release's "Source code (zip)" from github.com/ironsheep/PNut-TS/releases and unpack it
// anywhere; the tree is only read. What this does:
//   - bundles src/classes + src/utils behind tools/pnut-web/entry.ts (PNutTS.compile / PNutTS.extFile) as one
//     browser script, with tools/pnut-web/{process,buffer,path,fs,crypto}.js standing in for Node;
//   - applies tools/pnut-web/patches.js to the sources in memory (the source-line map and the DAT / CON symbol
//     tables P2 Bench needs). Every patch must find its place exactly once, or the build stops and says which:
//     that is the signal that upstream changed there and the patch needs a look;
//   - packs src/ext/*.obj (interpreter, debugger, flash loader, clock setter) into the script as base64.
// The first line of the result names the PNut-TS version it was built from.
// Needs esbuild (npm install --no-save esbuild). After a rebuild: node tools/build-web.js, then the tests.
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const args = process.argv.slice(2);
const flag = n => { const i = args.indexOf(n); if (i < 0) return false; args.splice(i, 1); return true; };
const opt = n => { const i = args.indexOf(n); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, 2); return v; };
const outFile = opt('--out') || path.join(__dirname, '..', 'vendor', 'pnut-ts.browser.js');
const minify = !flag('--no-minify');
const usePatches = !flag('--no-patches');
const extra = opt('--extra-patches'); // a test's own patches on top, e.g. to switch something off for a comparison
if (args.length !== 1) { console.error('usage: node tools/build-pnut.js <PNut-TS source folder> [--out file] [--no-minify] [--no-patches]'); process.exit(2); }

let root = path.resolve(args[0]);
// a release zip unpacks to one folder inside the one you named
if (!fs.existsSync(path.join(root, 'src', 'classes'))) {
  const inner = fs.readdirSync(root).map(d => path.join(root, d)).find(d => fs.existsSync(path.join(d, 'src', 'classes')));
  if (!inner) { console.error('no src/classes under ' + root + ': not a PNut-TS source tree'); process.exit(2); }
  root = inner;
}
const src = path.join(root, 'src');
const web = path.join(__dirname, 'pnut-web');
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;

// a patch with `since` is only for PNut-TS versions from that one on (older trees: to rebuild an old bundle)
const older = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i]; return false; };
const patches =(usePatches ? require('./pnut-web/patches.js') : []).concat(extra ? require(path.resolve(extra)) : []).filter(p => !p.since || !older(version, p.since));
const used = new Map(patches.map(p => [p, 0]));
const count = (text, s) => { let n = 0, i = -1; while ((i = text.indexOf(s, i + 1)) >= 0) n++; return n; };
const shims = { fs: 'fs.js', path: 'path.js', crypto: 'crypto.js', child_process: 'none.js' };

const plugin = {
  name: 'pnut-web',
  setup(build) {
    build.onResolve({ filter: /^(fs|path|crypto|child_process)$/ }, a => ({ path: path.join(web, shims[a.path]) }));
    build.onLoad({ filter: /\.ts$/ }, a => {
      let text = fs.readFileSync(a.path, 'utf8').replace(/\r\n/g, '\n');
      const file = path.relative(src, a.path).replace(/\\/g, '/');
      for (const p of patches) {
        if (p.file !== file) continue;
        const n = count(text, p.find);
        if (n !== 1) throw new Error(`patch "${p.name}": its place in ${file} was found ${n} times, not once:\n${p.find}`);
        text = text.replace(p.find, () => p.replace);
        used.set(p, 1);
      }
      return { contents: text, loader: 'ts', resolveDir: path.dirname(a.path) };
    });
  }
};

esbuild.build({
  stdin: { contents: fs.readFileSync(path.join(web, 'entry.ts'), 'utf8'), resolveDir: src, sourcefile: 'web-entry.ts', loader: 'ts' },
  bundle: true,
  format: 'iife',
  globalName: 'PNutTS',
  platform: 'browser',
  target: 'es2022',
  minify,
  charset: 'utf8',
  legalComments: 'none',
  inject: [path.join(web, 'inject.js')],
  plugins: [plugin],
  write: false,
  logLevel: 'warning'
}).then(r => {
  for (const [p, n] of used) if (!n) throw new Error(`patch "${p.name}": ${p.file} was not part of the build`);
  const ext = {};
  for (const f of fs.readdirSync(path.join(src, 'ext')).sort()) if (f.endsWith('.obj')) { let b = fs.readFileSync(path.join(src, 'ext', f)); if (f === 'Spin2_debugger.obj') { const r = require('./debugger-pckey.js').patch(b); b = r.buf; console.log('  Spin2_debugger.obj: whole longs through PC_KEY - ' + r.state); } ext[f] = b.toString('base64'); }      // (10 Dec 2026: Chip's PC_KEY change, tools/debugger-pckey.js)
  const code = r.outputFiles[0].text;
  const text = `/* PNut-TS v${version} (c) Iron Sheep Productions, LLC., Parallax Inc. - MIT license. Browser bundle, built by tools/build-pnut.js. */\n` +
    `var __EXT_FILES__ = ${JSON.stringify(ext)};\n` + code;
  fs.writeFileSync(outFile, text);
  console.log(`PNut-TS v${version}: ${patches.length} patches, ${Object.keys(ext).length} ext files -> ${outFile} (${text.length} bytes)`);
}).catch(e => { console.error(String(e && e.message || e)); process.exit(1); });
