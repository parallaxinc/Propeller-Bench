// Spin / PASM reserved words for the Propeller 1 (P8X32A), in the same groups as SPIN2_KEYWORDS so the one lexer
// and the one theme serve both chips (v218). From the Propeller Manual v1.2 and OpenSpin's symbol table; held to
// the P1 Knowledge Base's pages by tests/p1-editor-checks.js. The empty groups are the P2's alone.
const SPIN1_KEYWORDS = {
  block: "con dat obj pri pub var".split(' '),
  flow: "if ifnot elseif elseifnot else while repeat until from to step next quit case other abort return".split(' '),
  builtin: "bytefill bytemove chipver clkset cogid coginit cognew cogstop constant float lockclr locknew lockret lockset longfill longmove lookdown lookdownz lookup lookupz reboot round strcomp string strsize trunc waitcnt waitpeq waitpne waitvid wordfill wordmove".split(' '),
  opword: "and not or".split(' '),
  register: "cnt ctra ctrb dira dirb frqa frqb ina inb outa outb par phsa phsb spr vcfg vscl".split(' '),
  sysvar: "clkfreq clkmode result".split(' '),
  constant: "_clkfreq _clkmode _free _stack _xinfreq false negx pi pll16x pll1x pll2x pll4x pll8x posx rcfast rcslow true xinput xtal1 xtal2 xtal3".split(' '),
  hwconst: [],
  storage: "byte file long res word".split(' '),
  pasmDirective: "fit org".split(' '),
  pasmInstr: "abs absneg add addabs adds addsx addx and andn call clkset cmp cmps cmpsub cmpsx cmpx cogid coginit cogstop djnz enc hubop jmp jmpret lockclr locknew lockret lockset max maxs min mins mov movd movi movs mul muls muxc muxnc muxnz muxz neg negc negnc negnz negz nop ones or rcl rcr rdbyte rdlong rdword ret rev rol ror sar shl shr sub subabs subs subsx subx sumc sumnc sumnz sumz test testn tjnz tjz waitcnt waitpeq waitpne waitvid wrbyte wrlong wrword xor".split(' '),
  pasmCond: "if_always if_never if_e if_ne if_a if_b if_ae if_be if_c if_nc if_z if_nz if_c_eq_z if_c_ne_z if_c_and_z if_c_and_nz if_nc_and_z if_nc_and_nz if_c_or_z if_c_or_nz if_nc_or_z if_nc_or_nz if_z_eq_c if_z_ne_c if_z_and_c if_z_and_nc if_nz_and_c if_nz_and_nc if_z_or_c if_z_or_nc if_nz_or_c if_nz_or_nc".split(' '),
  pasmModcz: [],
  pasmEffect: "wc wz wr nr".split(' '),
  debug: [],
  debugMethod: [],
  debugDisplay: [],
  debugDirective: [],
  // OpenSpin's preprocessor
  preproc: "#define #undef #ifdef #ifndef #else #elseifdef #elseifndef #endif #error #warn #info #include".split(' '),
};
if (typeof module !== 'undefined') module.exports = SPIN1_KEYWORDS;
