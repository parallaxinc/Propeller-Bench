// ─────────────────────────────────────────────────────────────────────────────
//  PASM2 disassembler for the debugger: turns a 32-bit long back into an
//  instruction, using the same opcode table as the simulator (src/p2ops.js,
//  from the P2 Knowledge Base). Operand shapes come from which bits each
//  opcode leaves free: D, S, the C/Z flags, the 20-bit address of JMP/CALL/LOC,
//  or the 23-bit value of AUGS/AUGD.
// ─────────────────────────────────────────────────────────────────────────────
const P2Disasm = (() => {
  let OPS = null;
  function ops() {
    if (OPS) return OPS;
    if (typeof P2_OPCODES !== 'undefined') return (OPS = P2_OPCODES);
    const el = typeof document !== 'undefined' && document.getElementById('p2ops-src');
    if (el && el.textContent.trim()) OPS = new Function(el.textContent + '\nreturn P2_OPCODES;')();
    return OPS || [];
  }
  const COND = ['_ret_', 'if_nc_and_nz', 'if_nc_and_z', 'if_nc', 'if_c_and_nz', 'if_nz', 'if_c_ne_z', 'if_nc_or_nz',
    'if_c_and_z', 'if_c_eq_z', 'if_z', 'if_nc_or_z', 'if_c', 'if_c_or_nz', 'if_c_or_z', ''];
  const REG = { 0x1D8: 'pr0', 0x1D9: 'pr1', 0x1DA: 'pr2', 0x1DB: 'pr3', 0x1DC: 'pr4', 0x1DD: 'pr5', 0x1DE: 'pr6', 0x1DF: 'pr7',
    0x1F0: 'ijmp3', 0x1F1: 'iret3', 0x1F2: 'ijmp2', 0x1F3: 'iret2', 0x1F4: 'ijmp1', 0x1F5: 'iret1', 0x1F6: 'pa', 0x1F7: 'pb',
    0x1F8: 'ptra', 0x1F9: 'ptrb', 0x1FA: 'dira', 0x1FB: 'dirb', 0x1FC: 'outa', 0x1FD: 'outb', 0x1FE: 'ina', 0x1FF: 'inb' };
  const HUB = new Set(['RDBYTE', 'RDWORD', 'RDLONG', 'WRBYTE', 'WRWORD', 'WRLONG', 'WMLONG', 'RDLUT', 'WRLUT']);
  const REL9 = /^(DJZ|DJNZ|DJF|DJNF|IJZ|IJNZ|TJZ|TJNZ|TJF|TJNF|TJS|TJNS|TJV|CALLPA|CALLPB|J[A-Z0-9]+|JN[A-Z0-9]+)$/;
  const BIG = new Set(['JMP', 'CALL', 'CALLA', 'CALLB', 'CALLD', 'LOC']);
  const sx = (v, b) => (v << (32 - b)) >> (32 - b);
  const h = (v, n) => '$' + (v >>> 0).toString(16).toUpperCase().padStart(n || 1, '0');

  // TESTB/TESTBN share opcodes with BITx, TESTP/TESTPN with DIRx: WC or WZ alone (not both) means the test
  const FLAGOP = ['', 'and', 'or', 'xor'];
  function testForm(w) {
    const cz = (w >>> 19) & 3;
    if (cz !== 1 && cz !== 2) return null;
    const cOrZ = cz === 2 ? 'c' : 'z';
    const op7 = (w >>> 21) & 0x7F;
    if ((op7 & 0x78) === 0x20) {                                   // %0100xxx: BITL…BITNOT / TESTB(N)
      const k = (op7 >> 1) & 3, n = op7 & 1;
      return { name: n ? 'TESTBN' : 'TESTB', flags: k ? FLAGOP[k] + cOrZ : 'w' + cOrZ, d: true };
    }
    if (op7 === 0x6B && ((w & 0x1F8) === 0x40)) {                  // DIRL…DIRNOT / TESTP(N)
      const k = (w >> 1) & 3, n = w & 1;
      return { name: n ? 'TESTPN' : 'TESTP', flags: k ? FLAGOP[k] + cOrZ : 'w' + cOrZ, d: false };
    }
    return null;
  }
  function lookup(w) {
    if ((w >>> 0) === 0) return { name: 'NOP', mask: 0xFFFFFFFF, lb: -1, ib: -1 };
    for (const [name, mask, val, lb, ib] of ops()) {
      if (name === 'NOP') continue;
      if (((w & mask) >>> 0) === (val >>> 0)) {
        return { name, mask, lb, ib };
      }
    }
    return null;
  }

  // w: the long; pc: its cog/LUT address (< $400) or hub address; prev: the long before it (for ##);
  // names: Map(register → label)
  // pnut: PNut's debugger style ($xxx registers and #$xxx immediates, no names, commas without spaces);
  // the result also carries its parts { cond, mn, ops, flags } for laying out in columns
  function disasm(w, { pc = -1, prev = null, names = null, pnut = false } = {}) {
    w >>>= 0;
    const op = lookup(w);
    if (!op) return { text: `long    ${h(w, 8)}`, known: false };
    const name = op.name, free = ~op.mask & 0x0FFFFFFF, cond = COND[w >>> 28];
    if (name === 'NOP') return { text: 'nop', known: true };
    const reg = r => pnut ? h(r, 3) : (names && names.get(r)) || REG[r] || h(r, 3);
    const hubx = pc >= 0x400, next = hubx ? pc + 4 : pc + 1;
    const aug = prev !== null ? (prev >>> 0) : null;
    const augS = aug !== null && ((aug >>> 23) & 0x1F) === 0x1E ? aug & 0x7FFFFF : null;   // AUGS
    const augD = aug !== null && ((aug >>> 23) & 0x1F) === 0x1F ? aug & 0x7FFFFF : null;   // AUGD
    const D = (w >>> 9) & 0x1FF, S = w & 0x1FF;
    const ops2 = [];
    let flags = '';
    const num = v => pnut ? h(v, v < 0x200 ? 3 : 1) : v < 0x10000 ? String(v) : h(v);   // 9-bit and small ## values in decimal
    const tf = testForm(w);
    if (tf) {
      const imm = (w >>> 18) & 1;
      const ops = tf.d ? [reg(D), imm ? '#' + num(S) : reg(S)] : [((w >>> 18) & 1) ? '#' + num(D) : reg(D)];
      return { text: [cond, tf.name.toLowerCase().padEnd(7), ops.join(', '), tf.flags].filter(Boolean).join(' '), known: true, name: tf.name,
        parts: { cond: cond || '', mn: tf.name.toLowerCase(), ops: ops.join(pnut ? ',' : ', '), flags: tf.flags } };
    }

    if (name === 'AUGS' || name === 'AUGD') {
      ops2.push('#' + h((w & 0x7FFFFF) << 9, 8));
    } else if (BIG.has(name) && (free & 0xFFFFF) === 0xFFFFF) {   // #A: absolute or relative 20-bit address
      const a = w & 0xFFFFF, rel = (w >>> 20) & 1;
      let t = a;
      if (rel) { const off = sx(a, 20); t = hubx ? (pc + 4 + off) & 0xFFFFF : (next + (name === 'LOC' ? off : off >> 2)) & 0xFFFFF; }   // (cog/LUT LOC counts longs - H.LOC)
      if (name === 'LOC' || name === 'CALLD') ops2.push(['pa', 'pb', 'ptra', 'ptrb'][(w >>> 21) & 3]);
      ops2.push('#' + (rel ? '' : '\\') + (names && names.get(t) ? names.get(t) : h(t, t < 0x400 ? 3 : t > 0xFFFF ? 5 : 4)));
    } else {
      const hasD = (free >>> 9) & 0x1FF, hasS = free & 0x1FF;
      if (hasD) {
        const imm = op.lb >= 0 && ((w >>> op.lb) & 1);
        const pinOp = /^(DRV|OUT|FLT|DIR|WRPIN|WXPIN|WYPIN|AKPIN|TESTP)/.test(name) && !hasS;
        ops2.push(imm ? (augD !== null ? '##' + num((augD << 9) | D) : '#' + (pinOp && D >= 64 ? `${num(D & 63)} addpins ${D >> 6}` : num(D))) : reg(D));
      }
      if (hasS) {
        const imm = op.ib >= 0 && ((w >>> op.ib) & 1);
        if (!imm) ops2.push(reg(S));
        else if (augS !== null) ops2.push('##' + num((augS << 9) | S));
        else if (HUB.has(name) && (S & 0x100)) {                   // PTRx expression: %1SUPNNNNN
          const p = (S & 0x80) ? 'ptrb' : 'ptra', upd = (S >>> 6) & 1, post = (S >>> 5) & 1;
          let n = upd ? sx(S & 0x1F, 5) : sx(S & 0x3F, 6);
          if (upd && n === 0) n = 16;
          if (!upd) ops2.push(n ? `${p}[${n}]` : p);
          else {
            const step = Math.abs(n) === 1 ? '' : `[${Math.abs(n)}]`, sgn = n > 0 ? '++' : '--';
            ops2.push(post ? `${p}${sgn}${step}` : `${sgn}${p}${step}`);
          }
        } else if (REL9.test(name) && pc >= 0) {                  // relative branch: show where it goes
          const t = hubx ? (pc + 4 + sx(S, 9) * 4) & 0xFFFFF : (next + sx(S, 9)) & 0x3FF;
          ops2.push('#' + (names && names.get(t) ? names.get(t) : h(t, t < 0x400 ? 3 : t > 0xFFFF ? 5 : 4)));
        } else ops2.push('#' + num(S));
      }
      const c = (free >>> 20) & 1 && op.lb !== 20 && op.ib !== 20 ? (w >>> 20) & 1 : 0;
      const z = (free >>> 19) & 1 && op.lb !== 19 && op.ib !== 19 ? (w >>> 19) & 1 : 0;
      flags = c && z ? 'wcz' : c ? 'wc' : z ? 'wz' : '';
    }
    const mn = name.toLowerCase().replace(/\*$/, '');
    const text = [cond, mn.padEnd(7), ops2.join(', '), flags].filter(Boolean).join(' ').replace(/\s+$/, '');
    return { text, known: true, name, parts: { cond: cond || '', mn, ops: ops2.join(pnut ? ',' : ', '), flags } };
  }
  // The columns of PNut's debugger window, tuned with Chip (Nov 2026): the mnemonic 12 into the text, the operands
  // one tab (8) after it, effects (WC/WZ/WCZ/ANDC/...) 21 after it - or one space past operands that run longer. The
  // serial debugger window and the Virtual P2's single-stepper both lay out with this (v143).
  function columns(r) {
    const p = r && r.parts;
    if (!p) return r ? r.text : '';                            // nop, or a long that isn't an instruction
    let t = p.cond.padEnd(12) + p.mn;
    if (p.ops) t = p.cond.padEnd(12) + p.mn.padEnd(8) + p.ops;
    if (p.flags) { const at = 12 + 21; t = (t.length < at ? t.padEnd(at) : t + ' ') + p.flags; }
    return t;
  }
  return { disasm, columns };
})();
if (typeof module !== 'undefined') module.exports = P2Disasm;
