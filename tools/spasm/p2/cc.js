// node tools/spasm/p2/cc.js file.spin2 [out.spin2]  - compile a Spin2 program to PASM (the other .spin2 files beside it are its objects)
const fs = require('fs'), path = require('path'); const { compile } = require('./gen.js');
function filesOf(f) { const dir = path.dirname(f), files = {}; for (const n of fs.readdirSync(dir)) if (/\.spin2$/i.test(n)) files[n] = readText(path.join(dir, n)); return files; }
// a Spin2 file's text (UTF-16 with a byte order mark, or one byte a character)
function readText(f) { const b = fs.readFileSync(f); if (b[0] === 0xFF && b[1] === 0xFE) return b.slice(2).toString('utf16le').replace(/[^\x00-\xFF]/g, '?'); return b.toString('latin1'); }
module.exports = { filesOf, readText };
if (require.main === module) { const f = process.argv[2]; try { const r = compile(filesOf(f), path.basename(f), {}); if (process.argv[3]) fs.writeFileSync(process.argv[3], r.pasm); else process.stdout.write(r.pasm); console.error(JSON.stringify(r.report)); } catch (e) { console.error(String(e.message)); process.exit(1); } }
