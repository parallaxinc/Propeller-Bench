#!/usr/bin/env node
// Build vendor/openspin.browser.js from an OpenSpin source tree (github.com/parallaxinc/OpenSpin, MIT):
// the P1's Spin / PASM compiler, Chip Gracey's x86 compiler as Roy Eltham ported it to C++.
//
//   node tools/build-openspin.js <path to the OpenSpin source>  [--out file]
//
// What this does: compiles PropellerCompiler/*.cpp and SpinSource/*.cpp - the command-line compiler, unchanged -
// to one WebAssembly module (wasm32-wasi) and puts it, as base64, into tools/openspin-web/runtime.js, which
// gives the module the files it asks for from memory. One patch is applied to a copy of the sources first,
// tools/openspin-web/spinmap.patch (v165): the compiler also writes a source map, the file __spinmap__ - per source file
// its OBJ table (O index file), where each Spin statement starts in the object (S offset line) and each DAT line
// (D offset cog-address-in-bytes line label). The compiled program is byte for byte the unpatched compiler's.
// Needs Zig as the C++ cross-compiler: `pip install ziglang` (then python -m ziglang) or zig on the PATH.
// The build is repeatable: __DATE__ / __TIME__ in the banner are fixed text.
const fs = require('fs'), path = require('path'), os = require('os');
const { execFileSync, spawnSync } = require('child_process');
const args = process.argv.slice(2);
const opt = n => { const i = args.indexOf(n); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, 2); return v; };
const outFile = opt('--out') || path.join(__dirname, '..', 'vendor', 'openspin.browser.js');
if (args.length !== 1) { console.error('usage: node tools/build-openspin.js <OpenSpin source folder> [--out file]'); process.exit(2); }
const root = path.resolve(args[0]);
const lib = path.join(root, 'PropellerCompiler'), cli = path.join(root, 'SpinSource');
if (!fs.existsSync(path.join(cli, 'openspin.cpp'))) { console.error('no SpinSource/openspin.cpp under ' + root + ': not an OpenSpin source tree'); process.exit(2); }
const ver = (/Version (\d+\.\d+\.\d+)/.exec(fs.readFileSync(path.join(cli, 'openspin.cpp'), 'utf8')) || [])[1] || '?';

let zig = null;
for (const c of [['zig'], ['python3', '-m', 'ziglang'], ['py', '-m', 'ziglang'], ['python', '-m', 'ziglang']]) {
  const r = spawnSync(c[0], c.slice(1).concat('version'), { encoding: 'utf8' });
  if (r.status === 0 && /^\d+\.\d+/.test(r.stdout)) { zig = c; break; }
}
if (!zig) { console.error('Zig not found: pip install ziglang (or put zig on the PATH)'); process.exit(2); }
// a copy of the two folders with the patch applied (a strict unified-diff applier: every hunk must fit exactly)
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'openspin-src-'));
for (const d of [lib, cli]) { const to = path.join(work, path.basename(d)); fs.mkdirSync(to); for (const f of fs.readdirSync(d)) if (/\.(cpp|h)$/.test(f)) fs.copyFileSync(path.join(d, f), path.join(to, f)); }
// (v245) chipsym.patch too: the symbols a system of chips gives each chip - -D NAME=value gives the symbol that value
// (stock: always 1), and a name that begins _CHIP_ is replaced by its value as a name that begins with a letter is
// (stock: a name with a leading underscore is defined for #ifdef but never replaced). Nothing else changes.
// (v259-pre4) exprmap.patch: the source map says which bytes work out which piece of an expression's text (Solve)
for (const patchName of ['spinmap.patch', 'chipsym.patch', 'range.patch', 'exprmap.patch']) {
  const patch = fs.readFileSync(path.join(__dirname, 'openspin-web', patchName), 'utf8').split('\n');
  let file = null, lines = null, delta = 0, n = 0;
  const flush = () => { if (file) fs.writeFileSync(file, lines.join('\n')); };
  for (let i = 0; i < patch.length; i++) {
    const l = patch[i];
    if (l.startsWith('+++ ')) { flush(); file = path.join(work, l.slice(4).replace(/^b\//, '').trim()); lines = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').split('\n'); delta = 0; continue; }
    const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)/.exec(l);
    if (!m || !file) continue;
    let at = +m[1] - 1 + delta; const out = []; let took = 0;
    for (i++; i < patch.length && !/^(@@|diff |--- )/.test(patch[i]); i++) {
      const c = patch[i][0], t = patch[i].slice(1);
      if (c === '+') out.push(t);
      else if (c === ' ' || c === '-') { if (lines[at + took] !== t) { console.error(patchName + ' does not fit ' + file + ' at line ' + (at + took + 1) + ' (another OpenSpin version?)'); process.exit(2); } took++; if (c === ' ') out.push(t); }
    }
    i--; lines.splice(at, took, ...out); delta += out.length - took; n++;
  }
  flush(); console.log('applied ' + patchName + ': ' + n + ' hunks');
}
const srcs = [path.join(work, path.basename(lib)), path.join(work, path.basename(cli))].flatMap(d => fs.readdirSync(d).filter(f => f.endsWith('.cpp')).sort().map(f => path.join(d, f)));
const wasm = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'openspin-')), 'openspin.wasm');
execFileSync(zig[0], zig.slice(1).concat(['c++', '-target', 'wasm32-wasi', '-Os', '-s', '-fno-exceptions',
  '-D__linux__', '-DNDEBUG', '-Wno-everything', '-D__DATE__="for the web"', '-D__TIME__=""',
  '-I' + path.join(work, path.basename(lib)), '-I' + path.join(work, path.basename(cli))], srcs, ['-o', wasm]), { stdio: 'inherit' });
const bytes = fs.readFileSync(wasm);
const rt = fs.readFileSync(path.join(__dirname, 'openspin-web', 'runtime.js'), 'utf8')
  .replace('OPENSPIN_WASM_B64', () => JSON.stringify(bytes.toString('base64')))
  .replace('OPENSPIN_VERSION', () => JSON.stringify(ver));
fs.writeFileSync(outFile, `// OpenSpin ${ver} (github.com/parallaxinc/OpenSpin, MIT: vendor/OpenSpin-LICENSE.txt) as WebAssembly - built by tools/build-openspin.js\n` + rt);
console.log('wrote ' + path.relative(process.cwd(), outFile) + ' - OpenSpin ' + ver + ', ' + Math.round(bytes.length / 1024) + ' KB of WebAssembly, ' + Math.round(fs.statSync(outFile).size / 1024) + ' KB script');
