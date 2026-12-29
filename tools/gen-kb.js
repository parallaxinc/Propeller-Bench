// Packs the P2 Knowledge Base's AI deliverables (github.com/ironsheep/P2-Knowledge-Base, deliverables/ai/P2:
// language, architecture, hardware, guides, application notes; MIT / CC BY-SA 4.0) into vendor/p2kb.b64:
// gzip of JSON { "path": "text", … }, base64. The assistant panel unpacks it on first use (kb_search / kb_read).
//   git clone --depth 1 https://github.com/ironsheep/P2-Knowledge-Base /tmp/p2kb
//   node tools/gen-kb.js /tmp/p2kb
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const kb = process.argv[2] || 'P2-Knowledge-Base', base = path.join(kb, 'deliverables/ai/P2');
const out = {};
const walk = d => { for (const n of fs.readdirSync(d)) { const f = path.join(d, n), st = fs.statSync(f);
  if (st.isDirectory()) walk(f);
  else if (/\.(ya?ml|md)$/i.test(n)) {
    // (v198) only a YAML comment at the START of a line is dropped. The rule was /^\s*#.*\n/: it took every indented
    // line beginning with # too - inside a block of code those are Spin2's enumerations ("#0, IDLE, RUNNING") and
    // the preprocessor's #DEFINE / #IFDEF lines, 701 lines of the knowledge base's examples and text.
    let t = fs.readFileSync(f, 'utf8').replace(/\r/g, '').replace(/^#.*\n/gm, '').replace(/\n{3,}/g, '\n\n');
    if (t.trim()) out[path.relative(base, f).replace(/\\/g, '/')] = t;
  } } };
for (const d of ['language', 'architecture', 'hardware', 'guides', 'application-notes', 'code-examples', 'community', 'tools'])   /* (v198: + community - the OBEX objects' index and the quick bytes - and tools) */ if (fs.existsSync(path.join(base, d))) walk(path.join(base, d));
require('./kb-corrections.js').apply(out);      // (v241) what the P2's designer has said is wrong in it: tools/kb-corrections.js
const json = JSON.stringify(out), gz = zlib.gzipSync(Buffer.from(json), { level: 9 });
fs.mkdirSync(path.join(__dirname, '../vendor'), { recursive: true });
fs.writeFileSync(path.join(__dirname, '../vendor/p2kb.b64'), gz.toString('base64'));
console.log(Object.keys(out).length, 'files,', Math.round(json.length / 1024), 'KB of text,', Math.round(gz.length / 1024), 'KB gzipped');
