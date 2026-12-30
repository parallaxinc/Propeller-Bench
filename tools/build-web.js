// Builds dist/p2-bench.html: one self-contained file (scripts, CSS and the
// font inlined) that runs in any modern browser with no install.
// Scripts, styles and the simulator text blocks are minified with esbuild (top-level names are kept,
// so the separate scripts still see each other); `node tools/build-web.js --no-minify` skips that.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const MINIFY = !process.argv.includes('--no-minify');
let esbuild = null;
if (MINIFY) { try { esbuild = require('esbuild'); } catch { try { esbuild = require('/opt/npm-tools/node_modules/esbuild'); } catch { console.warn('esbuild not found: building without minifying'); } } }
const min = (code, loader) => esbuild && !/\.min\./.test(loader.file || '') ? esbuild.transformSync(code, { minify: true, loader: loader.type, legalComments: 'none', charset: 'utf8' }).code : code;
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
// (v227) the stylesheet's colours become variables, and each App theme's colours are worked out and listed (tools/app-themes.js)
const { themeCss } = require('./app-themes.js');
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, f) => {
  const t = themeCss(fs.readFileSync(path.join(root, f), 'utf8'));
  return '<style>\n' + min(t.css, { type: 'css' }) + '</style>'; });
// images named in the page (assets/...) are inlined; one that is not there is left out (the Parallax logo beside the title:
// put the file at assets/parallax-logo.png, .svg or .jpg under another name needs index.html changed)
html = html.replace(/<img([^>]*?) src="(assets\/[^"]+)"([^>]*)>/g, (m, a, f, b) => {
  const p = path.join(root, f); if (!fs.existsSync(p)) return '';
  const ext = path.extname(f).slice(1).toLowerCase(), mime = ext === 'svg' ? 'image/svg+xml' : ext === 'jpg' ? 'image/jpeg' : 'image/' + ext;
  return `<img${a} src="data:${mime};base64,${fs.readFileSync(p).toString('base64')}"${b}>`;
});
// the page's icon (v243: the Propeller hat, assets/propeller-hat.svg and a PNG for a browser that takes no SVG icon): inlined too
html = html.replace(/<link([^>]*?) href="(assets\/[^"]+)"([^>]*)>/g, (m, a, f, b) => {
  const p = path.join(root, f); if (!fs.existsSync(p)) return '';
  const ext = path.extname(f).slice(1).toLowerCase(), mime = ext === 'svg' ? 'image/svg+xml' : 'image/' + ext;
  return `<link${a} href="data:${mime};base64,${fs.readFileSync(p).toString('base64')}"${b}>`;
});
// the built page uses a subset of the font (Latin, Greek, Cyrillic, punctuation, arrows, math, box drawing,
// shapes; weights 100-800 kept; no ligature tables): see tools/subset-font.sh
const fontFile = fs.existsSync(path.join(root, 'fonts/JetBrainsMono-Variable-subset.woff2')) ? 'fonts/JetBrainsMono-Variable-subset.woff2' : 'fonts/JetBrainsMono-Variable.woff2';
const font = fs.readFileSync(path.join(root, fontFile)).toString('base64');
const uiFont = fs.readFileSync(path.join(root, 'fonts/Inter-Bench.woff2')).toString('base64');      // (v267-pre3: the interface font, Inter - src/style.css's "Bench UI")
{ let n = 0; html = html.replace(/url\((['"]?)\.\.\/fonts\/([A-Za-z0-9-]+\.woff2)\1\)/g, (_, q, f) => { n++; return 'url(data:font/woff2;base64,' + fs.readFileSync(path.join(root, 'fonts', f)).toString('base64') + ')'; }); if (n < 5) throw new Error('build-web: the interface font: ' + n + ' of its 5 files embedded in the stylesheet (src/style.css @font-face "Bench UI")'); }
html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, f) => {
  let js = fs.readFileSync(path.join(root, f), 'utf8');
  if (f.endsWith('app.js')) {
    const before = js;
    js = js.replace("'fonts/JetBrainsMono-Variable.woff2'", "'data:font/woff2;base64," + font + "'");
    if (js === before) throw new Error('build-web: could not embed the font (FONT_URL changed in src/app.js?)');
    const b2 = js; js = js.replace("'fonts/Inter-Bench.woff2'", "'data:font/woff2;base64," + uiFont + "'");
    if (js === b2) throw new Error('build-web: could not embed the interface font (UI_FONT_URL changed in src/app.js?)');
  }
  if (!f.startsWith('vendor/')) js = min(js, { type: 'js' });
  return '<script>\n' + js.replace(/<\/script/gi, '<\\/script') + '\n</script>';
});
html = html.replace(/<script type="text\/plain" id="([^"]+)" data-src="([^"]+)"><\/script>/g, (_, id, f) =>
  `<script type="text/plain" id="${id}">\n` + (f.startsWith('vendor/') ? fs.readFileSync(path.join(root, f), 'utf8') : min(fs.readFileSync(path.join(root, f), 'utf8'), { type: 'js' })).replace(/<\/script/gi, '<\\/script') + '\n</script>');
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/p2-bench.html'), html);
console.log('wrote dist/p2-bench.html', Math.round(html.length / 1024) + ' KB');
// the P2 Knowledge Base for the assistant, served next to the page on claude.ai (loaded on first use)
if (fs.existsSync(path.join(root, 'vendor/p2kb.b64'))) fs.copyFileSync(path.join(root, 'vendor/p2kb.b64'), path.join(root, 'dist/p2kb.txt'));

// Also a packed copy: the same page LZMA-compressed inside a small loader that unpacks it and replaces
// itself with it. The compressed bytes are stored almost raw: the loader page is windows-1252, so each byte
// is one character, and only the bytes HTML can't carry inside a <script> (NUL, CR, '<') and the escape byte
// itself are escaped as $7F + (byte ^ $40). LZMA comes from Python's lzma module; without Python the
// loader falls back to gzip + base64 (needs the browser's DecompressionStream).
const zlib = require('zlib'), { execFileSync } = require('child_process');
const pageBytes = Buffer.from(html, 'utf8');
const ICONS = (html.match(/<link[^>]*rel="icon"[^>]*>/g) || []).join('');   // (v243: in the loader's own head too, so the tab has the icon from the first moment)
let lzma = null;
// (Windows: python3 may be only the Store's placeholder; the py launcher or python is the real one)
for (const py of ['python3', 'py', 'python']) {
  try {
    lzma = execFileSync(py, ['-c', "import lzma,sys; sys.stdout.buffer.write(lzma.compress(sys.stdin.buffer.read(), format=lzma.FORMAT_ALONE, filters=[{'id': lzma.FILTER_LZMA1, 'preset': 9 | lzma.PRESET_EXTREME, 'pb': 0, 'lc': 3, 'lp': 0, 'dict_size': 1 << 24}]))"], { input: pageBytes, maxBuffer: 64 << 20, stdio: ['pipe', 'pipe', 'ignore'] });
    if (lzma && lzma.length) break;
    lzma = null;
  } catch { lzma = null; }
}
if (!lzma) console.warn('python lzma not available: packing with gzip instead');
let loader;
if (lzma) {
  const esc = new Set([0x00, 0x0D, 0x3C, 0x7F]);
  let data = '';
  for (const b of lzma) data += esc.has(b) ? '\x7F' + String.fromCharCode(b ^ 0x40) : String.fromCharCode(b);
  const decoder = min(fs.readFileSync(path.join(__dirname, 'lzma-decode.js'), 'utf8').replace(/^if \(typeof module.*$/m, ''), { type: 'js' });
  // (v267-pre3) A web server that sends this file as "charset=utf-8" (GitHub Pages does) overrides the page's own windows-1252: the bytes above 127
  // then reach the script as U+FFFD and are lost. The loader sees it (document.characterSet) and reads its own file again as BYTES instead.
  const unpack = min(`(function () {
  function show(bytes, n) { var page = new TextDecoder().decode(lzmaDecode(bytes.subarray(0, n), ${pageBytes.length})); document.open(); document.write(page); document.close(); }
  if (!/^windows-1252$/i.test(document.characterSet) && /^https?:/.test(location.protocol)) {
    fetch(location.href, { cache: 'force-cache' }).then(function (r) { return r.arrayBuffer(); }).then(function (ab) {
      var u = new Uint8Array(ab), m = 'id="packed">', s = -1;
      for (var i = 0; i < u.length && s < 0; i++) { for (var k = 0; k < m.length && u[i + k] === m.charCodeAt(k); k++); if (k === m.length) s = i + m.length; }
      var out = new Uint8Array(u.length), j = 0;
      for (var i = s; i < u.length && u[i] !== 60; i++) { var c = u[i]; if (c === 127) c = u[++i] ^ 64; out[j++] = c; }
      show(out, j); }).catch(function (e) { document.body.textContent = 'Propeller Bench could not unpack itself: this server sends the file as ' + document.characterSet + '. ' + e; });
    return; }
  var t = document.getElementById('packed').textContent, w = new TextDecoder('windows-1252'), hi = {};
  for (var b = 128; b < 160; b++) hi[w.decode(new Uint8Array([b])).charCodeAt(0)] = b;
  var bytes = new Uint8Array(t.length), j = 0;
  for (var i = 0; i < t.length; i++) { var c = t.charCodeAt(i); if (c === 127) c = t.charCodeAt(++i) ^ 64; else if (c > 255) c = hi[c]; bytes[j++] = c; }
  show(bytes, j);
})();`, { type: 'js' });
  loader = `<!DOCTYPE html><html lang="en"><head><meta charset="windows-1252"><title>Propeller Bench</title>${ICONS}
<meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="background:#121419;color:#c8cdd8;font:14px system-ui,sans-serif">
<!-- Packed Propeller Bench: the page is LZMA-compressed below; the script after it unpacks and shows it. -->
<script type="application/octet-stream" id="packed">${data}</script>
<script>${decoder}${unpack}</script>
</body></html>
`;
} else {
  const packed = zlib.gzipSync(pageBytes, { level: 9 }).toString('base64');
  loader = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Propeller Bench</title>${ICONS}
<meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="background:#121419;color:#c8cdd8;font:14px system-ui,sans-serif">
<script type="application/octet-stream" id="packed">${packed}</script>
<script>
(async () => {
  if (!('DecompressionStream' in window)) { document.body.textContent = 'This browser is too old to open the packed editor. Use p2-bench.html.'; return; }
  const bytes = Uint8Array.from(atob(document.getElementById('packed').textContent), c => c.charCodeAt(0));
  const page = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  document.open(); document.write(page); document.close();
})();
</script>
</body></html>
`;
}
const loaderBytes = Buffer.from(loader, lzma ? 'latin1' : 'utf8');
fs.writeFileSync(path.join(root, 'dist/p2-bench.min.html'), loaderBytes);
console.log('wrote dist/p2-bench.min.html', Math.round(loaderBytes.length / 1024) + ` KB (packed, ${lzma ? 'LZMA' : 'gzip'})`);
