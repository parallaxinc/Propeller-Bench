// ─────────────────────────────────────────────────────────────────────────────
//  P1 (P8X32A) PASM disassembler: one long -> { text, op, cond, d, s, imm, wz, wc, wr }, as the Propeller Tool
//  writes it: IF_xx, the mnemonic (the R bit picks RDxxxx / WRxxxx, JMPRET / JMP, AND / TEST, SUB / CMP, ...), D,
//  S (#imm or a register), and WZ / WC, with WR / NR where the mnemonic's own default is not what the R bit says.
//  Registers $1F0..$1FF by name; names: { address: label } for the program's own.
// ─────────────────────────────────────────────────────────────────────────────
const P1Disasm = (() => {
  // (v242-pre21: lower case, as the P2's disassembly is - Chip: "make the disassembly look like the P2's with proper
  // columns and not all uppercase")
  const SPR = ['par', 'cnt', 'ina', 'inb', 'outa', 'outb', 'dira', 'dirb', 'ctra', 'ctrb', 'frqa', 'frqb', 'phsa', 'phsb', 'vcfg', 'vscl'];
  const COND = ['if_never', 'if_nc_and_nz', 'if_nc_and_z', 'if_nc', 'if_c_and_nz', 'if_nz', 'if_c_ne_z', 'if_nc_or_nz',
    'if_c_and_z', 'if_c_eq_z', 'if_z', 'if_nc_or_z', 'if_c', 'if_c_or_nz', 'if_c_or_z', ''];
  // [mnemonic with R = 1, mnemonic with R = 0, the mnemonic's own R]; 1 / 0: the R bit's default when only one name
  const OPS = [
    ['rdbyte', 'wrbyte'], ['rdword', 'wrword'], ['rdlong', 'wrlong'], ['hubop', 'hubop'],
    ['mul', 'mul'], ['muls', 'muls'], ['enc', 'enc'], ['ones', 'ones'],
    ['ror'], ['rol'], ['shr'], ['shl'], ['rcr'], ['rcl'], ['sar'], ['rev'],
    ['mins'], ['maxs'], ['min'], ['max'], ['movs'], ['movd'], ['movi'], ['jmpret', 'jmp'],
    ['and', 'test'], ['andn', 'testn'], ['or'], ['xor'], ['muxc'], ['muxnc'], ['muxz'], ['muxnz'],
    ['add'], ['sub', 'cmp'], ['addabs'], ['subabs'], ['sumc'], ['sumnc'], ['sumz'], ['sumnz'],
    ['mov'], ['neg'], ['abs'], ['absneg'], ['negc'], ['negnc'], ['negz'], ['negnz'],
    ['cmps', 'cmps', 0], ['cmpsx', 'cmpsx', 0], ['addx'], ['subx', 'cmpx'], ['adds'], ['subs'], ['addsx'], ['subsx'],
    ['cmpsub'], ['djnz'], ['tjnz', 'tjnz', 0], ['tjz', 'tjz', 0], ['waitpeq', 'waitpeq', 0], ['waitpne', 'waitpne', 0], ['waitcnt'], ['waitvid', 'waitvid', 0],
  ];
  const HUBOPS = ['clkset', 'cogid', 'coginit', 'cogstop', 'locknew', 'lockret', 'lockset', 'lockclr'];
  const hex = (v, n) => '$' + (v >>> 0).toString(16).toUpperCase().padStart(n, '0');
  function reg(a, names) { return names && names[a] !== undefined ? names[a] : a >= 0x1F0 ? SPR[a - 0x1F0] : hex(a, 3); }
  function disasm(w, { names = null } = {}) {
    w >>>= 0;
    const op = w >>> 26, wz = w >>> 25 & 1, wc = w >>> 24 & 1, wr = w >>> 23 & 1, imm = w >>> 22 & 1, cond = w >>> 18 & 15, d = w >>> 9 & 0x1FF, s = w & 0x1FF;
    const o = { op, cond, d, s, imm, wz, wc, wr, text: '' };
    if (w === 0) { o.text = 'nop'; return o; }                       // (IF_NEVER with all zeros: the assembler's NOP)
    const e = OPS[op];
    let name = e.length === 1 ? e[0] : wr ? e[0] : e[1], dflt = e.length === 3 ? e[2] : e.length === 1 || e[0] === e[1] ? 1 : wr;
    if (op <= 2) dflt = wr;                                          // (RDxxxx / WRxxxx: the name says it)
    let ops;
    const src = imm ? '#' + (names && names[s] !== undefined && (op === 0x17 || op >= 0x39 && op <= 0x3B) ? names[s] : s < 10 ? String(s) : hex(s, s > 0xFF ? 3 : 2)) : reg(s, names);
    if (op === 3 && imm && s < 8) { name = HUBOPS[s]; ops = reg(d, names); dflt = s === 1 || s === 4 ? 1 : 0; }   // (COGID and LOCKNEW write their D; the others don't)
    else if (op === 0x17 && !wr) ops = src;                          // JMP #x / JMP x (a RET: JMP #0-0, patched)
    else ops = reg(d, names) + ', ' + src;
    if (op === 0x17 && wr && imm && names && names[d] !== undefined && /_ret$/i.test(names[d])) { name = 'call'; ops = src; dflt = 1; }
    const fx = [];
    if (wz) fx.push('wz'); if (wc) fx.push('wc');
    if (wr !== dflt) fx.push(wr ? 'wr' : 'nr');
    o.text = (COND[cond] ? COND[cond] + ' ' : '') + name + ' ' + ops + (fx.length ? '  ' + fx.join(', ') : '');
    o.parts = { cond: COND[cond], mn: name, ops, flags: fx.join(', ') };      // (for laying out in columns)
    return o;
  }
  // The P2 view's columns (P2Disasm.columns): the condition, the mnemonic 13 into the text (the P1's longest
  // condition, IF_NC_AND_NZ, and a space), the operands 8 further on, the effects 21 after the mnemonic's column.
  function columns(r) {
    const p = r && r.parts;
    if (!p) return r && r.text ? ' '.repeat(13) + r.text : '';       // nop: in the mnemonic's column too (Chip, 8 Dec 2026: "That NOP needs to be in the mnemonic column.")
    let t = p.cond.padEnd(13) + p.mn;
    if (p.ops) t = p.cond.padEnd(13) + p.mn.padEnd(8) + p.ops;
    if (p.flags) { const at = 13 + 21; t = (t.length < at ? t.padEnd(at) : t + ' ') + p.flags; }
    return t;
  }
  return { disasm, columns, SPR, COND, hex };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = P1Disasm;
