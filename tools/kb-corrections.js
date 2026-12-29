// CORRECTIONS TO THE P2 KNOWLEDGE BASE'S TEXT, made when it is packed (tools/gen-kb.js) - and, for the pack that is
// already in vendor/, by running this file:   node tools/kb-corrections.js
// The pack is another project's text (github.com/ironsheep/P2-Knowledge-Base). Where it is WRONG and the P2's designer
// has said so, the pack this app carries says the right thing from that day - and the correction goes to that project
// too (docs/p2kb-findings-*.yaml), so that one day the line here finds nothing to change (it says so: take it out then).
// Each: { why, from (the exact text, or a RegExp with the g flag), to ({1} in it: the RegExp's first group), least (how many places it must find) }.
const fs = require('fs'), path = require('path'), zlib = require('zlib');
// (no quote marks and no apostrophes in what is put in: the text sits inside YAML strings of either kind)
const NOTE5 = 'The figure of at least five clock cycles in the P2 Datasheet (2022/11/01, Execution, p.14) and the Hardware Manual (pp.16, 20) is an error: four is right (Chip Gracey, designer of the P2, 7 Dec 2026).';
const NOTE_RET = 'On a PUSH or a POP, which move the stack themselves, the stack moves once and not twice, and the return is to the top as it was before the instruction: _RET_ PUSH returns to the caller and leaves the pushed value as the next return address; _RET_ POP returns to the very value it puts in D, with one level gone. (From the P2 Verilog, and a PSRAM driver that ends its start-up with _RET_ PUSH and runs on a P2 Edge; noted 11 Dec 2026, not yet measured by a test of its own.)';
const NOTE_SYNC = 'The pad then passes its output through a clocked register as well as its input, and a smart pin output goes through that register too, so its edges leave later (measured on a P2, 11 Dec 2026, with a transition output watched by another pin: the edge was seen 20 clocks after the WYPIN at both 20 MHz and 200 MHz with P_SYNC_IO, against 18 and 19 without it). It matters where a P_SYNC_IO smart pin clock runs beside a P_SYNC_IO streamer bus';
const NOTE_DIR = 'One effect has been measured (on a P2, 11 Dec 2026): a transition output (mode %00101) whose mode is written while DIR is already high begins its base period one clock sooner than one started by DIRH, whether WXPIN comes before or after that WRPIN, with and without P_SYNC_IO, at 20 MHz and at 200 MHz. Other modes were not measured.';
const NOTE_TR = 'The base period itself begins when DIRH releases the pin from reset; if instead the mode is written by WRPIN with DIR already high, it begins one clock sooner (measured on a P2, 11 Dec 2026, at 20 MHz and 200 MHz, with and without P_SYNC_IO; WXPIN before or after the WRPIN makes no difference)';
const NOTE_LUTX = 'The streamer is not stalled and is not told: on a clock when an adjacent-cog write lands, its read address is replaced by the write address and it takes whatever the port gives, so that one LUT read comes out wrong (a wrong pixel or sample). The collision is for the port, not for an address: a write anywhere in the LUT takes that clock. A SETQ2 block RDLONG in the sending cog writes a long nearly every clock, so a streamer in a LUT mode is wrong for most of the burst - fill a partner LUT while its streamer is not in a LUT mode, for example during blanking. The receiving cog itself is not affected: RDLUT, execution from LUT and its own SETQ2 transfers use the first port, and a read there of the address being written gets the new data. The write lands on the same clock as in the sender own LUT, and on that clock the streamer gets the long it read last, again (a repeated pixel or sample: measured on a P2 Edge, 21 Dec 2026) (P2 Verilog, hub.sv and cog.sv, the selection of the LUT second port; written up with Chip Gracey, 21 Dec 2026).';
const SEE_LUTX = 'architecture/lookup_ram.yaml, LUT_sharing';
const CORRECTIONS = [
  { why: 'Kaio, Parallax forum, 7 Dec 2026: "at least four clock cycles ... also give at least five clock cycles". Chip Gracey: "The first part is right. The second part is wrong."',
    from: /Parallax's documents also give at least five clock cycles( for the first instruction following a branch)?\./g, to: NOTE5, least: 5 },
  { why: 'the same sentence, worded with a semicolon (architecture/cog.yaml)',
    from: /; Parallax's documents also give at least five(?! clock)/g, to: '. ' + NOTE5.slice(0, -1), least: 2 },
  { why: 'the same, where a source line quotes the datasheet / the hardware manual',
    from: /\(at least five( clock cycles)?\)/g, to: '(at least five clock cycles - AN ERROR IN THAT DOCUMENT: four is right, Chip Gracey, 7 Dec 2026)', least: 7 },
  // ── (11 Dec 2026) THREE FACTS THE PACK DID NOT HAVE, from a user's PSRAM report (docs/p2kb-findings-2026-12-11-psram.yaml).
  // These ADD a sentence after one the pack has; the (?! ...) keeps a second run from adding it again.
  { why: '_RET_ on a PUSH or a POP moves the stack once (cog.sv; a PSRAM driver that runs on a P2 Edge ends its start-up with _ret_ push)',
    from: /(#target' is a plain CALL\.)(?! On a PUSH)/g, to: "#target' is a plain CALL. " + NOTE_RET, least: 1 },
  { why: 'P_SYNC_IO: the pad registers a smart pin output too (PAD_IO.sv; measured on a P2, 11 Dec 2026)',
    from: /description: "Select synchronous I\/O"/g, to: 'description: "Select synchronous (clocked) I/O. ' + NOTE_SYNC + '"', least: 1 },
  { why: 'WRPIN with DIR already high: one effect is now measured (a transition output starts its base period a clock sooner)',
    from: /(gives unpredictable behavior\.)(?= To return a pin)(?! To return a pin to normal mode, do WRPIN #0, pin;\\\n  \\ on a running smart pin it resets the pin without a DIR cycle\. One effect)/g, to: 'gives unpredictable behavior. ' + NOTE_DIR, least: 1 },
  { why: 'the same, in architecture/smart_pins.yaml',
    from: /(and causes unpredictable behavior in the newly-selected mode\.)(?! One effect)/g, to: 'and causes unpredictable behavior in the newly-selected mode. ' + NOTE_DIR, least: 1 },
  { why: 'the transition mode page: when its base period begins',
    from: /(the time from the write to that first base period boundary is not documented)(?!\. The base period)/g, to: 'the time from the write to that first base period boundary is not documented. ' + NOTE_TR, least: 1 },
  // ── (21 Dec 2026) THE STREAMER AND A PAIRED COG'S LUT WRITES (docs/p2kb-findings-2026-12-21-lut-sharing.yaml): the pack says an
  // external write wins; it did not say the streamer is neither stalled nor told, nor what SETQ2 does to it.
  { why: 'LUT sharing against the streamer: what a lost clock does (cog.sv)',
    from: /(collision, and the two are not intended to be used together\.)(?! The streamer is not stalled)/g, to: '{1} ' + NOTE_LUTX, least: 1 },
  { why: 'the same, at the streamer mode of the lookup RAM',
    from: /(an external write on the same clock as a streamer read gets priority)(?=")/g, to: '{1}. The streamer is not stalled: its read on that clock comes out wrong (' + SEE_LUTX + ')', least: 1 },
  { why: 'the same, at SETLUTS',
    from: /(SETLUTS #1 allows them\.)(?=')/g, to: '{1} With sharing on, each write from the other cog takes this cog LUT second port for a clock - the port its streamer reads in the DDS and LUT modes: the streamer is not stalled, and its read on that clock comes out wrong (' + SEE_LUTX + ').', least: 1 },
  { why: 'the same, at the DDS / Goertzel mode',
    from: /(order: "Not documented: the order of the LUT read and the NCO advance within a clock)(?=")/g, to: '{1}. With SETLUTS #1 in this cog, each LUT write from its paired cog takes the port this mode reads for that clock, and that clock read comes out wrong (' + SEE_LUTX + ')', least: 1 },
  { why: 'the same, at the LUT modes of the mode reference',
    from: /(the RDFAST -> LUT modes take %bbbb from S\[3:0\]\)\.)(?=")/g, to: '{1} In every LUT mode, a write from the paired cog (SETLUTS #1) takes the streamer read port for that clock, and that read comes out wrong (' + SEE_LUTX + ').', least: 1 },
  { why: 'the same, at SETQ2 block loads',
    from: /(SETQ2 a block transfer between hub RAM and\s+cog lookup RAM\.)(?! With a paired cog)/g, to: '{1} With a paired cog receiving (SETLUTS #1), a SETQ2 block RDLONG writes the partner LUT too, nearly every clock, and each write takes the port the partner streamer reads in its LUT modes (' + SEE_LUTX + ').', least: 1 },
  // ── (27 Dec 2026; lane 11's XBYTE guide, Chip: "take both optional items") THE XBYTE PAGE: where PB points, and a pointer to the guide the app carries
  // (guides/xbyte-engine-design.md, src/kb-examples.js). PB is the address of the byte AFTER the bytecode - its first operand when it has one (Table 8,
  // clock 5; bench/xbyte-branch-loop.spin2 adds its offset to PB as it arrives and lands right). With no operand that byte is the next bytecode, which is
  // what the page said for every case. The whole addendum for the pack's keeper is docs/P2KB-addendum-xbyte-engine-design.md.
  { why: 'XBYTE: PB at a dispatch is the address of the byte after the bytecode - its first operand when it has one',
    from: /(Holds|PB) the hub address of the next bytecode(?! when it has no operand)/g, to: '{1} the hub address of the byte after the bytecode (its first operand when it has one, else the next bytecode)', least: 2 },
  { why: 'the XBYTE page points at the guide to building an engine on it (the instruction pages get theirs by bench-core\'s rule; this page is no instruction)',
    from: /(  - language\/pasm2\/rfvars\.yaml\n  - language\/pasm2\/rdfast\.yaml\n)(?!  - guides\/xbyte-engine-design\.md)(?=\nrelated:\n  - language\/pasm2\/setq\.yaml)/g, to: '{1}  - guides/xbyte-engine-design.md\n', least: 1 },
];
// docs: { path: text } -> the same object corrected; says what each correction found
function apply(docs, log = console.log) {
  for (const c of CORRECTIONS) {
    let n = 0; const files = [];
    for (const k of Object.keys(docs)) { const t = docs[k]; let m = 0; const u = typeof c.from === 'string' ? t.split(c.from).map((x, i, a) => (m = a.length - 1, x)).join(c.to) : t.replace(c.from, (...g) => { m++; return c.to.split('{1}').join(typeof g[1] === 'string' ? g[1] : ''); })      /* (21 Dec 2026: {1} in to is the first group found) */; if (m) { docs[k] = u; n += m; files.push(k); } }
    log(`  correction: ${n} place${n === 1 ? '' : 's'} in ${files.length} file${files.length === 1 ? '' : 's'}${n < c.least ? (n ? ' - FEWER THAN THE ' + c.least + ' IT HAD' : ' - NOTHING FOUND: the Knowledge Base has it right now, or its wording moved (look, then take this correction out)') : ''} (${c.why.slice(0, 70)}...)`);
  }
  return docs;
}
module.exports = { CORRECTIONS, apply };
if (require.main === module) {
  const f = path.join(__dirname, '../vendor/p2kb.b64'), docs = JSON.parse(zlib.gunzipSync(Buffer.from(fs.readFileSync(f, 'utf8').trim(), 'base64')).toString('utf8'));
  const before = JSON.stringify(docs); apply(docs); const json = JSON.stringify(docs);
  if (json === before) { console.log('vendor/p2kb.b64: nothing to change'); process.exit(0); }
  fs.writeFileSync(f, zlib.gzipSync(Buffer.from(json), { level: 9 }).toString('base64'));
  console.log('vendor/p2kb.b64 written: ' + Object.keys(docs).length + ' documents');
}
