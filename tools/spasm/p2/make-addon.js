// makes Compile_Spin2_to_PASM.addon.txt: the P2 compiler (parse.js, gen.js) as an add-on that works with the editor
// node tools/spasm/p2/make-addon.js [out]
const fs = require('fs'), path = require('path');
const rd = f => fs.readFileSync(path.join(__dirname, f), 'utf8').replace(/[^\x00-\x7F]/g, '-');
const out = process.argv[2] || path.join(__dirname, 'Compile_Spin2_to_PASM.addon.txt');
const text = rd('addon-template.txt').replace('/*PARSE*/', () => rd('parse.js')).replace('/*GEN*/', () => rd('gen.js'));
fs.writeFileSync(out, text); console.log(out, text.length, 'characters');
