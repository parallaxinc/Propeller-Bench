// The code generator of the Spin2-to-PASM compiler (the P2 lane). compile(files, top, opts) -> { pasm, report }
// The output is ONE PASM-only .spin2 file: the cog's registers hold the variables, the hottest methods lie in the LUT
// and the cog, the rest runs as hub-exec. docs/SPIN2-PASM-DESIGN.md says why.
'use strict';
const { parse, SpinError, SIZES } = require('./parse.js');
const REGS = new Set(['pr0', 'pr1', 'pr2', 'pr3', 'pr4', 'pr5', 'pr6', 'pr7', 'ijmp3', 'iret3', 'ijmp2', 'iret2', 'ijmp1', 'iret1', 'pa', 'pb', 'ptra', 'ptrb', 'dira', 'dirb', 'outa', 'outb', 'ina', 'inb']);
const i32 = v => v | 0, u32 = v => v >>> 0;
const FOLD = {
  '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => Math.imul(a, b), '&': (a, b) => a & b, '|': (a, b) => a | b, '^': (a, b) => a ^ b,
  '<<': (a, b) => a << (b & 31), '>>': (a, b) => a >>> (b & 31), 'sar': (a, b) => a >> (b & 31), 'ror': (a, b) => (a >>> (b & 31)) | (a << (32 - (b & 31) & 31)), 'rol': (a, b) => (a << (b & 31)) | (a >>> (32 - (b & 31) & 31)),
  '/': (a, b) => b ? (a / b) | 0 : null, '//': (a, b) => b ? a % b : null, '+/': (a, b) => b ? (u32(a) / u32(b)) | 0 : null, '+//': (a, b) => b ? u32(a) % u32(b) : null,
  '#>': (a, b) => Math.max(a, b), '<#': (a, b) => Math.min(a, b), 'addbits': (a, b) => (a & 31) | (b & 31) << 5, 'addpins': (a, b) => (a & 63) | (b & 31) << 6,
  '<': (a, b) => -(a < b), '>': (a, b) => -(a > b), '<=': (a, b) => -(a <= b), '>=': (a, b) => -(a >= b), '==': (a, b) => -(a === b), '<>': (a, b) => -(a !== b),
  '+<': (a, b) => -(u32(a) < u32(b)), '+>': (a, b) => -(u32(a) > u32(b)), '+<=': (a, b) => -(u32(a) <= u32(b)), '+>=': (a, b) => -(u32(a) >= u32(b)), '<=>': (a, b) => a < b ? -1 : a > b ? 1 : 0,
  'and': (a, b) => -(a !== 0 && b !== 0), 'or': (a, b) => -(a !== 0 || b !== 0), 'xor': (a, b) => -((a !== 0) !== (b !== 0)),
  'zerox': (a, b) => (b & 31) === 31 ? a : a & ((2 << (b & 31)) - 1), 'signx': (a, b) => a << (31 - (b & 31)) >> (31 - (b & 31)),
};
const FOLD1 = { neg: a => -a, not1: a => ~a, not: a => -(a === 0), abs: a => Math.abs(a), decod: a => 1 << (a & 31), encod: a => a ? 31 - Math.clz32(a) : 0, bmask: a => (a & 31) === 31 ? -1 : (2 << (a & 31)) - 1, ones: a => { let n = 0; a = u32(a); while (a) { n += a & 1; a >>>= 1; } return n; } };
const SIMPLE = { '+': 'add', '-': 'sub', '&': 'and', '|': 'or', '^': 'xor', '<<': 'shl', '>>': 'shr', 'sar': 'sar', 'ror': 'ror', 'rol': 'rol', 'zerox': 'zerox', 'signx': 'signx', '#>': 'fges', '<#': 'fles' };
// a comparison: [instruction, swap the operands, condition that is true]
const REL = { '<': ['cmps', 0, 'c'], '>': ['cmps', 1, 'c'], '<=': ['cmps', 1, 'nc'], '>=': ['cmps', 0, 'nc'], '==': ['cmp', 0, 'z'], '<>': ['cmp', 0, 'nz'], '+<': ['cmp', 0, 'c'], '+>': ['cmp', 1, 'c'], '+<=': ['cmp', 1, 'nc'], '+>=': ['cmp', 0, 'nc'] };
const NOTC = { c: 'nc', nc: 'c', z: 'nz', nz: 'z', a: 'be', be: 'a' };
const COMM = new Set(['+', '&', '|', '^', '*']);
// floating point: operator -> [the run-time routine, what pa holds for it]
const FBIN = { '+.': ['fadd'], '-.': ['fsub'], '*.': ['fmul'], '/.': ['fdiv'], 'pow': ['fpow', 0], '<.': ['frel', 2], '>.': ['frel', 4], '<>.': ['frel', 6], '==.': ['frel', 8], '<=.': ['frel', 10], '>=.': ['frel', 12] };
const FUN = { fsqrt: ['fsqrt'], log2: ['flog', 0], log10: ['flog', 1], log: ['flog', 2], exp2: ['fexp', 0], exp10: ['fexp', 1], exp: ['fexp', 2] };
const FCALL = { float: 'float', round: 'round', trunc: 'trunc', nan: 'nan' };
const FDEP = { qadd: [], qmul: [], fadd: ['fpk2'], fsub: ['fadd', 'fpk2'], fmul: ['fpk2'], fdiv: ['fpk2'], fpow: ['fpk2', 'fmul', 'flog', 'fexp'], fpk2: ['fpk'], flog: ['fpk'], fexp: ['fpk'], fsqrt: ['fpk'], float: ['fpk'], round: ['fpk'], trunc: ['round', 'fpk'], nan: ['fpk'], frel: [] };
const FREGS = ['rt_fn', 'rt_fs', 'rt_fx', 'rt_fm', 'rt_gn', 'rt_gs', 'rt_gx', 'rt_gm', 'rt_fl'];

// When the registers do not fit the cog, the coldest methods keep their parameters, results and locals in the hub instead
// (their code is the same otherwise), then the VAR arrays, then the VARs: as many as it takes, and the report says which.
let ERRU = null;   // the unit whose code was being read or made when a message arose (its lines, for #INCLUDE)
function compile(files, topName, opts) {
  const o = Object.assign({}, opts), hub = new Set(o.hubLocals || []); let first = 0;
  for (let k = 0; ; k++) {
    try { const r = compile1(files, topName, Object.assign({}, o, { hubLocals: hub })); if (first) r.report.notes.push('the program needs ' + first + ' registers and the cog has fewer for it: ' + (hub.size ? hub.size + ' of its methods that run least keep their own variables in the hub' : '') + (o.noRegArrays ? (hub.size ? ', and ' : '') + 'the VAR arrays' + (o.noRegVars ? ' and the VARs' : '') + ' are in the hub' : '')); r.report.hubLocals = [...hub]; return r; }
    catch (e) { if (ERRU && e instanceof SpinError) require('./parse.js').fixLine(e, ERRU.P.lineMap, ERRU.file); if (e.over === undefined || k > 300) throw e; if (!first) first = e.need;
      const by = new Map(); for (const c of e.cands) { if (!by.has(c.depth)) by.set(c.depth, []); by.get(c.depth).push(c); }
      const picks = []; for (const list of by.values()) { list.sort((a, b) => b.n - a.n); const top = list[0], second = list[1] ? list[1].n : 0; if (top.ok && top.n > 0) picks.push(Object.assign({ save: Math.max(1, top.n - second) }, top)); }
      picks.sort((a, b) => a.heat - b.heat || b.save - a.save);
      if (!picks.length) { if (!o.noRegArrays) { o.noRegArrays = true; continue; } if (!o.noRegVars) { o.noRegVars = true; continue; } throw e; }
      let got = 0; for (const c of picks) { hub.add(c.key); got += c.save; if (got >= e.over) break; } } }
}
// every name the language itself has (PNut-TS's own table, 930 of them): a name that is none of these and that the
// program does not declare is refused here, with its line - not left for PNut to find in the compiled text
const AUTO = new Set('CLKMODE_ CLKFREQ_ ABORT ABS ADD ADDBITS ADDCT1 ADDCT2 ADDCT3 ADDPINS ADDPIX ADDS ADDSX ADDX AKPIN ALIGNL ALIGNW ALLOWI ALTB ALTD ALTGB ALTGN ALTGW ALTI ALTR ALTS ALTSB ALTSN ALTSW AND ANDC ANDN ANDZ ASMCLK AUGD AUGS BITC BITH BITL BITNC BITNOT BITNZ BITRND BITZ BLNPIX BMASK BRK BYTE BYTEFILL BYTEFIT BYTEMOVE CALL CALLA CALLB CALLD CALLPA CALLPB CASE CASE_FAST CLKFREQ CLKMODE CLKSET CMP CMPM CMPR CMPS CMPSUB CMPSX CMPX COGATN COGBRK COGCHK COGEXEC COGEXEC_NEW COGEXEC_NEW_PAIR COGID COGINIT COGSPIN COGSTOP CON CRCBIT CRCNIB DAT DEBUG DECMOD DECOD DIRA DIRB DIRC DIRH DIRL DIRNC DIRNOT DIRNZ DIRRND DIRZ DJF DJNF DJNZ DJZ DLY DRVC DRVH DRVL DRVNC DRVNOT DRVNZ DRVRND DRVZ ELSE ELSEIF ELSEIFNOT ENCOD END EVENT_ATN EVENT_CT1 EVENT_CT2 EVENT_CT3 EVENT_FBW EVENT_INT EVENT_PAT EVENT_QMT EVENT_SE1 EVENT_SE2 EVENT_SE3 EVENT_SE4 EVENT_XFI EVENT_XMT EVENT_XRL EVENT_XRO EXECF FABS FALSE FBLOCK FDEC FDEC_ FDEC_ARRAY FDEC_ARRAY_ FDEC_REG_ARRAY FDEC_REG_ARRAY_ FGE FGES FIELD FILE FIT FLE FLES FLOAT FLTC FLTH FLTL FLTNC FLTNOT FLTNZ FLTRND FLTZ FRAC FROM FSQRT FVAR FVARS GETBRK GETBYTE GETCRC GETCT GETMS GETNIB GETPTR GETQX GETQY GETREGS GETRND GETSCP GETSEC GETWORD GETXACC HUBEXEC HUBEXEC_NEW HUBEXEC_NEW_PAIR HUBSET IF IFNOT IF_00 IF_0000 IF_0001 IF_0010 IF_0011 IF_01 IF_0100 IF_0101 IF_0110 IF_0111 IF_0X IF_10 IF_1000 IF_1001 IF_1010 IF_1011 IF_11 IF_1100 IF_1101 IF_1110 IF_1111 IF_1X IF_A IF_AE IF_ALWAYS IF_B IF_BE IF_C IF_C_AND_NZ IF_C_AND_Z IF_C_EQ_Z IF_C_NE_Z IF_C_OR_NZ IF_C_OR_Z IF_DIFF IF_E IF_GE IF_GT IF_LE IF_LT IF_NC IF_NC_AND_NZ IF_NC_AND_Z IF_NC_OR_NZ IF_NC_OR_Z IF_NE IF_NOT_00 IF_NOT_01 IF_NOT_10 IF_NOT_11 IF_NZ IF_NZ_AND_C IF_NZ_AND_NC IF_NZ_OR_C IF_NZ_OR_NC IF_SAME IF_X0 IF_X1 IF_Z IF_Z_AND_C IF_Z_AND_NC IF_Z_EQ_C IF_Z_NE_C IF_Z_OR_C IF_Z_OR_NC IJMP1 IJMP2 IJMP3 IJNZ IJZ INA INB INCMOD INT_OFF IRET1 IRET2 IRET3 JATN JCT1 JCT2 JCT3 JFBW JINT JMP JMPREL JNATN JNCT1 JNCT2 JNCT3 JNFBW JNINT JNPAT JNQMT JNSE1 JNSE2 JNSE3 JNSE4 JNXFI JNXMT JNXRL JNXRO JPAT JQMT JSE1 JSE2 JSE3 JSE4 JXFI JXMT JXRL JXRO LOC LOCKCHK LOCKNEW LOCKREL LOCKRET LOCKTRY LONG LONGFILL LONGMOVE LOOKDOWN LOOKDOWNZ LOOKUP LOOKUPZ LSTR LSTR_ MERGEB MERGEW MIXPIX MODC MODCZ MODZ MOV MOVBYTS MUL MULDIV64 MULPIX MULS MUXC MUXNC MUXNIBS MUXNITS MUXNZ MUXQ MUXZ NAN NEG NEGC NEGNC NEGNZ NEGX NEGZ NEWCOG NEXT NIXINT1 NIXINT2 NIXINT3 NOP NOT OBJ ONES OR ORC ORG ORGF ORGH ORZ OTHER OUTA OUTB OUTC OUTH OUTL OUTNC OUTNOT OUTNZ OUTRND OUTZ PA PB PC_KEY PC_MOUSE PI PINCLEAR PINF PINFLOAT PINH PINHIGH PINL PINLOW PINR PINREAD PINSTART PINT PINTOGGLE PINW PINWRITE POLLATN POLLCT POLLCT1 POLLCT2 POLLCT3 POLLFBW POLLINT POLLPAT POLLQMT POLLSE1 POLLSE2 POLLSE3 POLLSE4 POLLXFI POLLXMT POLLXRL POLLXRO POLXY POP POPA POPB POSX PR0 PR1 PR2 PR3 PR4 PR5 PR6 PR7 PRI PTRA PTRB PUB PUSH PUSHA PUSHB P_ADC P_ADC_100X P_ADC_10X P_ADC_1X P_ADC_30X P_ADC_3X P_ADC_EXT P_ADC_FLOAT P_ADC_GIO P_ADC_SCOPE P_ADC_VIO P_AND_AB P_ASYNC_IO P_ASYNC_RX P_ASYNC_TX P_BITDAC P_CHANNEL P_COMPARE_AB P_COMPARE_AB_FB P_COUNTER_HIGHS P_COUNTER_PERIODS P_COUNTER_TICKS P_COUNT_HIGHS P_COUNT_RISES P_DAC_124R_3V P_DAC_600R_2V P_DAC_75R_2V P_DAC_990R_3V P_DAC_DITHER_PWM P_DAC_DITHER_RND P_DAC_NOISE P_EVENTS_TICKS P_FILT0_AB P_FILT1_AB P_FILT2_AB P_FILT3_AB P_HIGH_100UA P_HIGH_10UA P_HIGH_150K P_HIGH_15K P_HIGH_1K5 P_HIGH_1MA P_HIGH_FAST P_HIGH_FLOAT P_HIGH_TICKS P_INVERT_A P_INVERT_B P_INVERT_IN P_INVERT_OUT P_INVERT_OUTPUT P_LEVEL_A P_LEVEL_A_FBN P_LEVEL_B_FBN P_LEVEL_B_FBP P_LOCAL_A P_LOCAL_B P_LOGIC_A P_LOGIC_A_FB P_LOGIC_B_FB P_LOW_100UA P_LOW_10UA P_LOW_150K P_LOW_15K P_LOW_1K5 P_LOW_1MA P_LOW_FAST P_LOW_FLOAT P_MINUS1_A P_MINUS1_B P_MINUS2_A P_MINUS2_B P_MINUS3_A P_MINUS3_B P_NCO_DUTY P_NCO_FREQ P_NORMAL P_OE P_OR_AB P_OUTBIT_A P_OUTBIT_B P_PASS_AB P_PERIODS_HIGHS P_PERIODS_TICKS P_PLUS1_A P_PLUS1_B P_PLUS2_A P_PLUS2_B P_PLUS3_A P_PLUS3_B P_PULSE P_PWM_SAWTOOTH P_PWM_SMPS P_PWM_TRIANGLE P_QUADRATURE P_REG_UP P_REG_UP_DOWN P_REPOSITORY P_SCHMITT_A P_SCHMITT_A_FB P_SCHMITT_B_FB P_STATE_TICKS P_SYNC_IO P_SYNC_RX P_SYNC_TX P_TRANSITION P_TRUE_A P_TRUE_B P_TRUE_IN P_TRUE_OUT P_TRUE_OUTPUT P_TT_00 P_TT_01 P_TT_10 P_TT_11 P_USB_PAIR P_XOR_AB QCOS QDIV QEXP QFRAC QLOG QMUL QROTATE QSIN QSQRT QUIT QVECTOR RCL RCR RCZL RCZR RDBYTE RDFAST RDLONG RDLUT RDPIN RDWORD RECV REG REGEXEC REGLOAD REP REPEAT RES RESI0 RESI1 RESI2 RESI3 RET RETA RETB RETI0 RETI1 RETI2 RETI3 RETURN REV RFBYTE RFLONG RFVAR RFVARS RFWORD RGBEXP RGBSQZ ROL ROLBYTE ROLNIB ROLWORD ROR ROTXY ROUND RQPIN SAL SAR SBIN SBIN_ SBIN_BYTE SBIN_BYTE_ SBIN_BYTE_ARRAY SBIN_BYTE_ARRAY_ SBIN_LONG SBIN_LONG_ SBIN_LONG_ARRAY SBIN_LONG_ARRAY_ SBIN_REG_ARRAY SBIN_REG_ARRAY_ SBIN_WORD SBIN_WORD_ SBIN_WORD_ARRAY SBIN_WORD_ARRAY_ SCA SCAS SDEC SDEC_ SDEC_BYTE SDEC_BYTE_ SDEC_BYTE_ARRAY SDEC_BYTE_ARRAY_ SDEC_LONG SDEC_LONG_ SDEC_LONG_ARRAY SDEC_LONG_ARRAY_ SDEC_REG_ARRAY SDEC_REG_ARRAY_ SDEC_WORD SDEC_WORD_ SDEC_WORD_ARRAY SDEC_WORD_ARRAY_ SEND SETBYTE SETCFRQ SETCI SETCMOD SETCQ SETCY SETD SETDACS SETINT1 SETINT2 SETINT3 SETLUTS SETNIB SETPAT SETPIV SETPIX SETQ SETQ2 SETR SETREGS SETS SETSCP SETSE1 SETSE2 SETSE3 SETSE4 SETWORD SETXFRQ SEUSSF SEUSSR SHEX SHEX_ SHEX_BYTE SHEX_BYTE_ SHEX_BYTE_ARRAY SHEX_BYTE_ARRAY_ SHEX_LONG SHEX_LONG_ SHEX_LONG_ARRAY SHEX_LONG_ARRAY_ SHEX_REG_ARRAY SHEX_REG_ARRAY_ SHEX_WORD SHEX_WORD_ SHEX_WORD_ARRAY SHEX_WORD_ARRAY_ SHL SHR SIGNX SKIP SKIPF SPLITB SPLITW SQRT STALLI STEP STRCOMP STRCOPY STRING STRSIZE SUB SUBR SUBS SUBSX SUBX SUMC SUMNC SUMNZ SUMZ TEST TESTB TESTBN TESTN TESTP TESTPN TJF TJNF TJNS TJNZ TJS TJV TJZ TO TRGINT1 TRGINT2 TRGINT3 TRUE TRUNC UBIN UBIN_ UBIN_BYTE UBIN_BYTE_ UBIN_BYTE_ARRAY UBIN_BYTE_ARRAY_ UBIN_LONG UBIN_LONG_ UBIN_LONG_ARRAY UBIN_LONG_ARRAY_ UBIN_REG_ARRAY UBIN_REG_ARRAY_ UBIN_WORD UBIN_WORD_ UBIN_WORD_ARRAY UBIN_WORD_ARRAY_ UDEC UDEC_ UDEC_BYTE UDEC_BYTE_ UDEC_BYTE_ARRAY UDEC_BYTE_ARRAY_ UDEC_LONG UDEC_LONG_ UDEC_LONG_ARRAY UDEC_LONG_ARRAY_ UDEC_REG_ARRAY UDEC_REG_ARRAY_ UDEC_WORD UDEC_WORD_ UDEC_WORD_ARRAY UDEC_WORD_ARRAY_ UHEX UHEX_ UHEX_BYTE UHEX_BYTE_ UHEX_BYTE_ARRAY UHEX_BYTE_ARRAY_ UHEX_LONG UHEX_LONG_ UHEX_LONG_ARRAY UHEX_LONG_ARRAY_ UHEX_REG_ARRAY UHEX_REG_ARRAY_ UHEX_WORD UHEX_WORD_ UHEX_WORD_ARRAY UHEX_WORD_ARRAY_ UNTIL VAR VARBASE WAITATN WAITCT WAITCT1 WAITCT2 WAITCT3 WAITFBW WAITINT WAITMS WAITPAT WAITSE1 WAITSE2 WAITSE3 WAITSE4 WAITUS WAITX WAITXFI WAITXMT WAITXRL WAITXRO WC WCZ WFBYTE WFLONG WFWORD WHILE WITH WMLONG WORD WORDFILL WORDFIT WORDMOVE WRBYTE WRC WRFAST WRLONG WRLUT WRNC WRNZ WRPIN WRWORD WRZ WXPIN WYPIN WZ XCONT XINIT XOR XORC XORO32 XORZ XSTOP XYPOL XZERO X_16P_2DAC8_WFWORD X_16P_4DAC4_WFWORD X_1ADC8_0P_1DAC8_WFBYTE X_1ADC8_8P_2DAC8_WFWORD X_1P_1DAC1_WFBYTE X_2ADC8_0P_2DAC8_WFWORD X_2ADC8_16P_4DAC8_WFLONG X_2P_1DAC2_WFBYTE X_2P_2DAC1_WFBYTE X_32P_4DAC8_WFLONG X_4ADC8_0P_4DAC8_WFLONG X_4P_1DAC4_WFBYTE X_4P_2DAC2_WFBYTE X_4P_4DAC1_WFBYTE X_8P_1DAC8_WFBYTE X_8P_2DAC4_WFBYTE X_8P_4DAC2_WFBYTE X_ALT_OFF X_ALT_ON X_DACS_0N0_0N0 X_DACS_0N0_X_X X_DACS_0_0_0_0 X_DACS_0_0_X_X X_DACS_0_X_X_X X_DACS_1N1_0N0 X_DACS_1_0_1_0 X_DACS_1_0_X_X X_DACS_3_2_1_0 X_DACS_OFF X_DACS_X_0_X_X X_DACS_X_X_0N0 X_DACS_X_X_0_0 X_DACS_X_X_0_X X_DACS_X_X_1_0 X_DACS_X_X_X_0 X_DDS_GOERTZEL_SINC1 X_DDS_GOERTZEL_SINC2 X_IMM_16X2_1DAC2 X_IMM_16X2_2DAC1 X_IMM_16X2_LUT X_IMM_1X32_4DAC8 X_IMM_2X16_2DAC8 X_IMM_2X16_4DAC4 X_IMM_32X1_1DAC1 X_IMM_32X1_LUT X_IMM_4X8_1DAC8 X_IMM_4X8_2DAC4 X_IMM_4X8_4DAC2 X_IMM_4X8_LUT X_IMM_8X4_1DAC4 X_IMM_8X4_2DAC2 X_IMM_8X4_4DAC1 X_IMM_8X4_LUT X_PINS_OFF X_PINS_ON X_RFBYTE_1P_1DAC1 X_RFBYTE_2P_1DAC2 X_RFBYTE_2P_2DAC1 X_RFBYTE_4P_1DAC4 X_RFBYTE_4P_2DAC2 X_RFBYTE_4P_4DAC1 X_RFBYTE_8P_1DAC8 X_RFBYTE_8P_2DAC4 X_RFBYTE_8P_4DAC2 X_RFBYTE_LUMA8 X_RFBYTE_RGB8 X_RFBYTE_RGBI8 X_RFLONG_16X2_LUT X_RFLONG_32P_4DAC8 X_RFLONG_32X1_LUT X_RFLONG_4X8_LUT X_RFLONG_8X4_LUT X_RFLONG_RGB24 X_RFWORD_16P_2DAC8 X_RFWORD_16P_4DAC4 X_RFWORD_RGB16 X_WRITE_OFF X_WRITE_ON ZEROX ZSTR ZSTR_ _ _C _CLR _C_AND_NZ _C_AND_Z _C_EQ_Z _C_NE_Z _C_OR_NZ _C_OR_Z _E _GE _GT _LE _LT _NC _NC_AND_NZ _NC_AND_Z _NC_OR_NZ _NC_OR_Z _NE _NZ _NZ_AND_C _NZ_AND_NC _NZ_OR_C _NZ_OR_NC _RET_ _SET _Z _Z_AND_C _Z_AND_NC _Z_EQ_C _Z_NE_C _Z_OR_C _Z_OR_NC'.split(' '));
function compile1(files, topName, opts) {
  opts = opts || {};
  const parsed = new Map(), units = [], strings = [], report = { methods: [], notes: [] };
  const fileOf = n => { const want = n.toLowerCase().replace(/\.spin2$/, '') + '.spin2'; for (const k of Object.keys(files)) if (k.toLowerCase() === want) return k; throw new SpinError('the object file "' + n + '" is not here', 0); };
  const PP = { exported: new Map(), warns: [], inc: n => files[fileOf(n)] };   // the preprocessor's: what is exported so far, its warnings, the files
  const load = n => { const k = fileOf(n); if (!parsed.has(k)) { try { parsed.set(k, parse(files[k], k, opts.defines, Object.assign(PP, { file: k, depth: 0 }))); } catch (e) { e.message = k + ': ' + e.message; throw e; } } return parsed.get(k); };
  const G = { windows: [], single: true, calla: false, uid: 0, rt: new Set(), hubvars: [], regs: [], dbgRegs: 0, clkset: false, sites: [], inl: [], cogRoots: new Set() };
  const sym = s => { s = s.replace(/[^a-z0-9_]/gi, '_'); return s.length > 30 ? s.slice(0, 22) + '_' + (G.uid++).toString(36) : s; };
  const names = new Set(); const uniq = s => { s = sym(s); let n = s, k = 1; while (names.has(n.toLowerCase())) n = sym(s.slice(0, 26) + '_' + (k++)); names.add(n.toLowerCase()); return n; };

  // ── the units: an object file once for each place it is used ──
  function unit(P, prefix, over) {
    const U = { P, prefix, con: new Map(), vars: new Map(), methods: new Map(), objs: new Map(), dat: new Map(), addrTaken: new Set(), indexed: new Set(), file: P.name, varUse: new Map(), varNames: new Set(P.vars.filter(v => v.name).map(v => v.name)) };
    units.push(U);
    U.over = over || []; for (const [k, e] of U.over) U.con.set(k, e);
    for (const k of P.conOrder) if (!U.con.has(k)) U.con.set(k, P.con[k]);
    // AN OBJECT'S DAT IS ONE FOR ALL ITS INSTANCES (his word, 14 Dec: "It is like a VAR that all instances have in common").
    // The first unit of a file owns the DAT; the others name its labels. (An instance its parent gave other constants
    // is another object, as in Spin2: a DAT of its own.)
    // (he, 01:15: "DATs are only common if all the code and data in the object are identical" - so a constant given the value
    // it has anyway does not make another object; one given another value does - unless nothing in the object names that constant: then the code and the data are the same)
    { const val = e => { try { const c = e && cnum(U, e); return c && c.t === 'num' ? String(c.v) : e ? (e.text || JSON.stringify(e)) : ''; } catch (x) { return JSON.stringify(e); } };
      const used = k => { let n = 0; const re = new RegExp('(^|[^a-z0-9_])' + k + '(?![a-z0-9_])', 'gi'); for (const l of P.raw) n += (l.match(re) || []).length; return n > 1; };   // (named anywhere but where it is defined)
      const key = P.name.toLowerCase() + '|' + U.over.filter(([k, e]) => { if (P.con[k] === undefined) return true; if (!used(k)) return false; const sv = U.con.get(k); U.con.set(k, P.con[k]); const d = val(P.con[k]); U.con.set(k, sv); return d !== val(e); }).map(([k, e]) => k + '=' + val(e)).sort().join(','); G.datOwner = G.datOwner || new Map(); if (G.datOwner.has(key)) U.datOf = G.datOwner.get(key); else G.datOwner.set(key, U); }
    for (const b of P.dat) scanDat(U, b);
    U.objArr = new Map();
    for (const o of P.objs) { const C = load(o.file), over = o.params.map(([k, e]) => [k, cnum(U, e)]);
      if (o.count) { const n = cint(U, o.count, 'the number of ' + o.name + ' objects', o.ln), arr = []; for (let k = 0; k < n; k++) arr.push(unit(C, prefix + o.name + k + '_', over)); U.objArr.set(o.name, arr); U.objs.set(o.name, arr[0]); }
      else U.objs.set(o.name, unit(C, prefix + o.name + '_', over)); }
    U.structs = new Map();
    for (const S of P.structs) { if (S.alias) { U.structs.set(S.name, typeOf(U, S.alias).T); continue; }
      const T = { name: S.s, size: 0, members: new Map(), anon: null }; let off = 0;
      for (const m of S.members) { const ty = typeOf(U, m.type), n = m.count ? cint(U, m.count, 'the size of ' + m.s, 0) : 1, es = ty.T ? ty.T.size : ty.size, fields = new Map();
        for (const f of m.fields) { const a = cint(U, f.a, 'a bit field', 0), b = f.b ? cint(U, f.b, 'a bit field', 0) : a; fields.set(f.name, { lo: Math.min(a, b), n: Math.abs(a - b) + 1 }); }
        const mem = { off, esize: es, count: n, T: ty.T || null, fields: fields.size ? fields : null }; if (m.name) T.members.set(m.name, mem); else T.anon = mem; off += es * n; }
      T.size = off; T.nl = Math.ceil(off / 4); T.allLong = !T.anon && off > 0 && [...T.members.values()].every(m => m.T ? m.T.allLong : m.esize === 4); U.structs.set(S.name, T); }
    for (const M of P.methods) U.methods.set(M.name, { U, M, name: M.name, label: null, used: false, callees: new Map(), code: [], slots: new Map(), heat: 0, depth: 0 });
    return U;
  }
  // a declaration's type: { size } for BYTE / WORD / LONG, { T } for a structure (its own or an object's)
  function typeOf(U, type, ln) {
    if (typeof type === 'string') { if (SIZES[type]) return { size: SIZES[type] }; const T = U.structs.get(type); if (!T) throw new SpinError(U.file + ': "' + type + '" is not a structure', ln || 0); return { T }; }
    const C = U.objs.get(type.obj), T = C && C.structs.get(type.name); if (!T) throw new SpinError(U.file + ': "' + type.obj + '.' + type.name + '" is not a structure of an object', ln || 0); return { T };
  }
  // the labels of a DAT block and their sizes
  function scanDat(U, b) {
    let size = 1;
    for (const r of b.rows) { const m = /^\s*([a-z_]\w*)?\s*(?:(byte|word|long|res|file|org|orgh|orgf|fit|alignw|alignl)\b)?/i.exec(r.text.replace(/'.*/, '')); if (!m) continue;
      const lab = m[1] && !/^(byte|word|long|res|file|org|orgh|orgf|fit|alignw|alignl|if_\w+|_ret_)$/i.test(m[1]) ? m[1] : null; const kw = ((lab ? m[2] : (m[1] && /^(byte|word|long)$/i.test(m[1]) ? m[1] : m[2])) || '').toLowerCase();
      if (kw === 'byte') size = 1; else if (kw === 'word') size = 2; else if (kw === 'long' || kw === 'res') size = 4;
      if (lab && !isMnemonic(lab)) { const rest = r.text.replace(/'.*/, '').trim().slice(lab.length).trim(); U.dat.set(lab.toLowerCase(), { size: rest ? (SIZES[kw] || 4) : size, name: (U.datOf || U).prefix + lab, st: r.structT }); } }
  }
  // REGEXEC(@chunk) / REGLOAD(@chunk): the chunk's ORG says which registers it takes; the compiled program keeps out of them
  function chunkWindow(U, label, ln) {
    const P2 = require('./parse.js'), val = t => { let X; try { X = P2.Ex(P2.tokens(t, ln), ln, null); } catch (e) { return null; } const e = X.expr(); if (!X.done()) return null; let c; try { c = cnum(U, e); } catch (x) { return null; } return c && c.t === 'num' ? c.v : null; };
    const DIR = /^(byte|word|long|res|file|org|orgh|orgf|fit|alignw|alignl)$/i, COND = /^(if_\w+|_ret_)$/i;
    for (const b of U.P.dat) { let seen = false, lo = null, bytes = 0;
      for (const r of b.rows) { const t = r.text.replace(/"[^"]*"/g, m => '"' + 'x'.repeat(m.length - 2) + '"').replace(/'.*/, '').trim(); if (!t) continue;
        let w = t.split(/\s+/), k = 0; if (!DIR.test(w[0]) && !COND.test(w[0]) && !isMnemonic(w[0])) { if (w[0].toLowerCase() === label) seen = true; k = 1; } if (k >= w.length) continue;
        const d = w[k].toLowerCase(), rest = t.slice(t.indexOf(w[k], k ? w[0].length : 0) + w[k].length).trim();
        if (d === 'org' || d === 'orgh' || d === 'orgf') { if (lo !== null) return { lo, hi: lo + Math.ceil(bytes / 4) }; if (seen && d === 'org') { lo = rest ? val(rest.split(',')[0]) : 0; if (lo === null) throw new SpinError('the ORG of the REGEXEC chunk "' + label + '" must be a constant the compiler can work out', ln); bytes = 0; } continue; }
        if (lo === null) continue;
        if (d === 'byte' || d === 'word' || d === 'long') { const sz = SIZES[d]; let depth = 0, cur = '', items = []; for (const ch of rest) { if (ch === '(' || ch === '[') depth++; else if (ch === ')' || ch === ']') depth--; if (ch === ',' && !depth) { items.push(cur); cur = ''; } else cur += ch; } items.push(cur);
          for (let it of items) { it = it.trim(); if (!it) continue; let n = 1, isz = sz; const m = /^(byte|word|long)\s+/i.exec(it); if (m) { isz = SIZES[m[1].toLowerCase()]; it = it.slice(m[0].length); } const q = /^"(x*)"$/.exec(it); if (q) { bytes += q[1].length * isz; continue; }
            const br = /\[([^\]]*)\]\s*$/.exec(it); if (br) { n = val(br[1]); if (n === null) throw new SpinError('a count in the REGEXEC chunk "' + label + '" cannot be worked out', r.ln); } bytes += n * isz; } }
        else if (d === 'res') { const n = rest ? val(rest) : 1; if (n === null) throw new SpinError('a RES in the REGEXEC chunk "' + label + '" cannot be worked out', r.ln); bytes = Math.ceil(bytes / 4) * 4 + 4 * n; }
        else if (d === 'alignl') bytes = Math.ceil(bytes / 4) * 4; else if (d === 'alignw') bytes = Math.ceil(bytes / 2) * 2; else if (d === 'fit' || d === 'file') { if (d === 'file') throw new SpinError('FILE in a REGEXEC chunk is not compiled', r.ln); }
        else bytes += 4 * (1 + (rest.match(/##/g) || []).length); }
      if (lo !== null) return { lo, hi: lo + Math.ceil(bytes / 4) }; }
    throw new SpinError('REGEXEC / REGLOAD needs @ and the label of its chunk in DAT (word start, word count - 1, ORG ...)', ln);
  }
  const MN = new Set('nop ror rol shr shl rcr rcl sar sal add addx adds addsx sub subx subs subsx cmp cmpx cmps cmpsx cmpr cmpm subr cmpsub fge fle fges fles sumc sumnc sumz sumnz testb testbn bitl bith bitc bitnc bitz bitnz bitrnd bitnot and andn or xor muxc muxnc muxz muxnz mov not abs neg negc negnc negz negnz incmod decmod zerox signx encod ones test testn setnib getnib rolnib setbyte getbyte rolbyte setword getword rolword altsn altgn altsb altgb altsw altgw altr altd alts altb alti setr setd sets decod bmask crcbit crcnib muxnits muxnibs muxq movbyts mul muls sca scas addpix mulpix blnpix mixpix addct1 addct2 addct3 wmlong rqpin rdpin rdlut rdbyte rdword rdlong popa popb calld resi3 resi2 resi1 resi0 reti3 reti2 reti1 reti0 callpa callpb djz djnz djf djnf ijz ijnz tjz tjnz tjf tjnf tjs tjns tjv jint jct1 jct2 jct3 jse1 jse2 jse3 jse4 jpat jfbw jxmt jxfi jxro jxrl jatn jqmt jnint jnct1 jnct2 jnct3 jnse1 jnse2 jnse3 jnse4 jnpat jnfbw jnxmt jnxfi jnxro jnxrl jnatn jnqmt setpat akpin wrpin wxpin wypin wrlut wrbyte wrword wrlong pusha pushb rdfast wrfast fblock xinit xstop xzero xcont rep coginit qmul qdiv qfrac qsqrt qrotate qvector hubset cogid cogstop locknew lockret locktry lockrel qlog qexp rfbyte rfword rflong rfvar rfvars wfbyte wfword wflong getqx getqy getct getrnd setdacs setxfrq getxacc waitx setse1 setse2 setse3 setse4 pollint pollct1 pollct2 pollct3 pollse1 pollse2 pollse3 pollse4 pollpat pollfbw pollxmt pollxfi pollxro pollxrl pollatn pollqmt waitint waitct1 waitct2 waitct3 waitse1 waitse2 waitse3 waitse4 waitpat waitfbw waitxmt waitxfi waitxro waitxrl waitatn allowi stalli trgint1 trgint2 trgint3 nixint1 nixint2 nixint3 setint1 setint2 setint3 setq setq2 push pop jmp call ret calla reta callb retb jmprel skip skipf execf getptr getbrk cogbrk brk setluts setcy setci setcq setcfrq setcmod setpiv setpix cogatn testp testpn dirl dirh dirc dirnc dirz dirnz dirrnd dirnot outl outh outc outnc outz outnz outrnd outnot fltl flth fltc fltnc fltz fltnz fltrnd fltnot drvl drvh drvc drvnc drvz drvnz drvrnd drvnot splitb mergeb splitw mergew seussf seussr rgbsqz rgbexp xoro32 rev rczr rczl wrc wrnc wrz wrnz modcz modc modz setscp getscp loc augs augd asmclk debug ditto'.split(' '));
  const isMnemonic = s => MN.has(s.toLowerCase());

  // ── constants ──
  // cnum: a constant expression -> { t:'num', v } or { t:'sym', text } (left to PNut), or null when it is not constant
  function cnum(U, e, F, inner) {
    if (!e) return null;
    if (e.t === 'num' || e.t === 'sym') return e;
    if (e.t === 'var' && !e.index && !e.bits && !e.as) {
      if (F && F.slots.has(e.name)) return null; if (U.vars.has(e.name) || U.dat.has(e.name) || REGS.has(e.name) || U.methods.has(e.name)) return null;
      if (U.con.has(e.name)) { const ce = U.con.get(e.name), c = cnum(U, ce); if (c && c.t === 'num') return c; let f = !!(c && c.f); if (!c) walkE(ce, x => { if (x.f) f = true; if (x.t === 'var' && U.con.has(x.name) && x.name !== e.name) { const y = cnum(U, x); if (y && y.f) f = true; } }); U.symUsed = true; return { t: 'sym', text: U.prefix + e.name, f }; }
      if (e.name === 'true') return { t: 'num', v: -1 }; if (e.name === 'false') return { t: 'num', v: 0 }; if (e.name === 'negx') return { t: 'num', v: -0x80000000 }; if (e.name === 'posx') return { t: 'num', v: 0x7FFFFFFF };
      if (e.name === 'newcog') return { t: 'num', v: 16 }; if (e.name === 'cogexec') return { t: 'num', v: 0 }; if (e.name === 'hubexec') return { t: 'num', v: 32 }; if (e.name === 'cogexec_new') return { t: 'num', v: 16 }; if (e.name === 'hubexec_new') return { t: 'num', v: 48 };
      if (e.name === 'clkfreq' || e.name === 'clkmode' || e.name === 'varbase' || e.name === 'result' || e.name === 'taskhlt') return null;
      if (e.name === 'newtask' || e.name === 'thistask') return { t: 'num', v: -1 };
      if (F && G.genNow && !AUTO.has(e.name.toUpperCase()) && !U.structs.has(e.name) && !U.objs.has(e.name)) { const x = new SpinError('"' + e.s + '" is not a name the program has (a variable, a constant, a method or a DAT label), nor one of Spin2\'s own', G.curLn || 0); x.unknown = e.s; throw x; }
      return { t: 'sym', text: e.s };
    }
    if (e.t === 'objcon') { const C = U.objs.get(e.obj); if (!C) return null; return cnum(C, { t: 'var', name: e.name, s: e.name }); }
    if (e.t === 'offsetof') { let k = 0, T = U.structs.get(e.path[0]); if (!T && U.objs.has(e.path[0]) && e.path.length > 1) { T = U.objs.get(e.path[0]).structs.get(e.path[1]); k = 1; } if (!T) throw new SpinError(U.file + ': offsetof(' + e.s + '): not a structure', 0); let off = 0;
      for (k++; k < e.path.length; k++) { const m = T && T.members.get(e.path[k]); if (!m) throw new SpinError(U.file + ': offsetof(' + e.s + '): no such member', 0); off += m.off; T = m.T; } return { t: 'num', v: off }; }
    if (e.t === 'sizeof') { let T = null; if (e.sub) { const C = U.objs.get(e.name); T = C && C.structs.get(e.sub); } else { T = U.structs.get(e.name); if (!T) { const sl = (F && F.slots.get(e.name)) || U.vars.get(e.name) || (U.dat.get(e.name) && U.dat.get(e.name).st ? { T: typeOf(U, U.dat.get(e.name).st).T } : null); if (sl && sl.T) return { t: 'num', v: sl.T.size }; if (sl && sl.pt) return { t: 'num', v: sl.pt.T ? sl.pt.T.size : sl.pt.size }; } }
      if (!T) throw new SpinError(U.file + ': sizeof(' + e.s + '): not a structure', 0); return { t: 'num', v: T.size }; }
    // FLOATING POINT IN CONSTANTS. PNut works an expression out itself only when the WHOLE of it is constant (the right side
    // of :=, a parameter, an index ...: the reader marks those "root", gen marks what lies in a constant one "cr"); in any
    // other expression a constant part is worked out when the program runs, and the two can differ in the last bit. So a
    // float operator folds only inside a constant root, and then as text for PNut. An integer operator on a float is done
    // when the program runs (PNut's bits for 1.0e-3 are not the nearest float's, and its DAT takes the operator as float).
    const TX = x => x.t === 'num' ? '(' + x.v + ')' : '(' + x.text + ')';
    if (e.t === 'call' && !e.obj && (e.name === 'float' || e.name === 'round' || e.name === 'trunc') && e.args && e.args.length === 1 && !U.methods.has(e.name)) { const a = cnum(U, e.args[0], F); if (!a || a.x) return null;
      if (e.name === 'float') { if (a.f) return null; return { t: 'sym', text: 'float' + TX(a), f: true, fv: a.t === 'num' ? Math.fround(a.v) : undefined }; }
      if (!a.f || a.fv === undefined || !(Math.abs(a.fv) < 1e9)) return null;   // (a ROUND that overflows is PNut's error in DAT and 0 at run time)
      return { t: 'sym', text: e.name + TX(a) }; }
    if (e.t === 'bin') { const fl = !!FBIN[e.op]; if (fl && !inner && !e.cr) return null;
      let a = cnum(U, e.a, F, fl), b = cnum(U, e.b, F, fl); if (!a || !b || a.x || b.x) return null;
      if (fl && a.t === 'num' && b.t === 'num') return { t: 'sym', text: TX(a) + ' ' + e.op + ' ' + TX(b), x: true };   // (integers as float bits: PNut's own answer)
      if (fl) { if (!a.f || !b.f) return null; const op = e.op, both = a.fv !== undefined && b.fv !== undefined; let fv;
        if (both) fv = op === '+.' ? a.fv + b.fv : op === '-.' ? a.fv - b.fv : op === '*.' ? a.fv * b.fv : op === '/.' ? a.fv / b.fv : op === 'pow' ? Math.pow(a.fv, b.fv) : 0;
        if (op === '/.' && !(b.fv !== undefined && b.fv !== 0)) return null; if (op === 'pow' && !(both && a.fv > 0)) return null;
        if (fv !== undefined && !(Math.abs(fv) < 3e38)) return null;   // (an overflow is PNut's error: left to run time, as PNut does in a method)
        const text = TX(a) + ' ' + op + ' ' + TX(b); return FBIN[op][0] === 'frel' ? { t: 'sym', text, x: true } : { t: 'sym', text, f: true, fv: fv === undefined ? undefined : Math.fround(fv) }; }
      if (a.f || b.f) return null;
      if (a.t === 'num' && b.t === 'num') { if (!FOLD[e.op]) return null; const v = FOLD[e.op](a.v, b.v); if (v === null || (e.op === '/' && a.v === -0x80000000 && b.v === -1)) return null; return { t: 'num', v: i32(v) }; }
      const o = { and: '&&', or: '||', xor: '^^' }[e.op] || e.op; return { t: 'sym', text: TX(a) + ' ' + o + ' ' + TX(b) }; }
    if (e.t === 'un') { const op = e.op, fl = op === 'fneg' || op === 'fabs' || !!FUN[op], ok = inner || e.cr; if (FUN[op] && !ok) return null;
      let a = cnum(U, e.a, F, fl && ok); if (!a || a.x) return null;
      if (fl) { if (!a.f) return null; const v = a.fv;
        if (!FUN[op]) return { t: 'sym', text: (op === 'fneg' ? '-.' : 'fabs ') + TX(a), f: true, fv: v === undefined ? undefined : op === 'fneg' ? -v : Math.abs(v) };
        if (v === undefined) return null; const r = op === 'fsqrt' ? Math.sqrt(v) : op === 'log2' ? Math.log2(v) : op === 'log10' ? Math.log10(v) : op === 'log' ? Math.log(v) : op === 'exp2' ? Math.pow(2, v) : op === 'exp10' ? Math.pow(10, v) : Math.exp(v);
        if ((op === 'fsqrt' && !(v >= 0)) || (/^log/.test(op) && !(v > 0)) || !(Math.abs(r) < 3e38)) return null; return { t: 'sym', text: op + ' ' + TX(a), f: true, fv: Math.fround(r) }; }
      if (a.f) return null;
      if (a.t === 'num' && FOLD1[op]) return { t: 'num', v: i32(FOLD1[op](a.v)) }; const o = { neg: '-', not1: '!', not: '!!' }[op] || op + ' '; return { t: 'sym', text: o + '(' + (a.t === 'num' ? a.v : a.text) + ')' }; }
    if (e.t === 'tern') { const c = cnum(U, e.c, F), a = cnum(U, e.a, F), b = cnum(U, e.b, F); if (c && c.t === 'num' && a && b) return c.v ? a : b; return null; }
    return null;
  }
  const cint = (U, e, what, ln) => { const c = cnum(U, e); if (!c || c.t !== 'num') throw new SpinError((what || 'a value') + ' must be a constant the compiler can work out', ln || 0); return c.v; };

  // ── the walk before code: what is used, whose address is taken, who starts cogs ──
  const top = unit(load(topName), '', null);
  function walkE(e, f) { if (!e || typeof e !== 'object') return; f(e); for (const k of ['a', 'b', 'c', 'e', 'v', 'index', 'index2', 'addr', 'sel']) if (e[k] && typeof e[k] === 'object') walkE(e[k], f); if (e.bits) { walkE(e.bits.a, f); walkE(e.bits.b, f); } if (e.path) for (const m of e.path) walkE(m.index, f); if (e.args) for (const a of e.args) walkE(a, f); if (e.list) for (const it of e.list) { walkE(it.a, f); walkE(it.b, f); } if (e.t === 'str') for (const b of e.bytes) if (typeof b === 'object') walkE(b.e, f); }
  function walkS(body, f, depth) { for (const st of body) { f(st, depth || 0); if (st.s === 'if') { for (const a of st.arms) walkS(a.body, f, depth); if (st.other) walkS(st.other, f, depth); } else if (st.s === 'repeat') walkS(st.body, f, (depth || 0) + 1); else if (st.s === 'case') { for (const a of st.arms) walkS(a.body, f, depth); if (st.other) walkS(st.other, f, depth); } } }
  const exprsOf = st => st.s === 'if' ? st.arms.map(a => a.c) : st.s === 'repeat' ? [st.c, st.n, st.from, st.to, st.step, st.v] : st.s === 'case' ? [st.e, ...st.arms.flatMap(a => a.m.flatMap(m => [m.a, m.b]))] : st.s === 'return' ? st.e : st.s === 'abort' ? [st.e] : st.s === 'multi' ? [...st.lhs, ...st.rhs] : st.s === 'expr' ? [st.e] : [];
  // (an object of an array: e.objK says which, a constant index too; an index worked out when the program runs goes through objAll)
  function objK(U, e) { if (e.objK !== undefined) return e.objK; if (!e.objIndex) return 0; const c = cnum(U, e.objIndex); return c && c.t === 'num' ? c.v : null; }
  function findMethod(U, e) { if (e.obj) { const arr = U.objArr.get(e.obj); if (arr) { const k = objK(U, e); const C = arr[k === null ? 0 : k]; if (!C) throw new SpinError(U.file + ': ' + e.obj + '[' + k + '] is not there', 0); return C.methods.get(e.name) || null; } const C = U.objs.get(e.obj); return C ? C.methods.get(e.name) : null; } return U.methods.get(e.name) || null; }
  const objAll = (U, e) => e.obj && U.objArr.has(e.obj) && objK(U, e) === null ? U.objArr.get(e.obj).map(C => C.methods.get(e.name)) : null;
  function prescan(F) { const pu = ERRU; prescan0(F); ERRU = pu; }   // (a message keeps the unit it arose in)
  function prescan0(F) {
    if (F.used) return; F.used = true; const U = F.U, M = F.M; ERRU = U; F.forceHub = false; F.spill = !!(opts.hubLocals && opts.hubLocals.has((U.prefix || '') + M.name)); F.loopMax = 0; F.memStruct = new Set();
    const isStructVar = n => { const d = M.scope && M.scope.get(n); return !!(d && d.type && !d.ptr); };
    const local = new Set([...M.params, ...M.results, ...M.locals].map(v => v.name)); const slotOf0 = n => local.has(n) || U.P.vars.some(v => v.name === n);
    const uses = n => { if (!U.varNames.has(n) || local.has(n)) return; if (!U.varUse.has(n)) U.varUse.set(n, new Set()); U.varUse.get(n).add(F); };
    const taken = n => { if (local.has(n)) F.forceHub = true; else U.addrTaken.add(n); };
    walkS(M.body, (st, depth) => {
      F.loopMax = Math.max(F.loopMax, depth + (st.s === 'repeat' ? 1 : 0));
      if (st.s === 'debug') { for (const m of st.raw.matchAll(/@\s*([a-z_]\w*)/gi)) { if (isStructVar(m[1].toLowerCase())) F.memStruct.add(m[1].toLowerCase()); if (!(M.scope && M.scope.has(m[1].toLowerCase()))) taken(m[1].toLowerCase()); } for (const m of st.raw.matchAll(/@\s*\[\s*([a-z_]\w*)/gi)) taken(m[1].toLowerCase()); }
      if (st.s === 'inline') { F.hasInline = true; if (st.lines.some(l => /\btaskhlt\b/i.test(l.replace(/'.*/, '')))) G.tasks = true;   // (TASKHLT named only in a block: the tasks' registers must be there)
        for (const l of st.lines) for (const m of l.replace(/'.*/, '').matchAll(/[a-z_]\w*/gi)) uses(m[0].toLowerCase()); }
      if (st.s === 'debug') for (const m of st.raw.replace(/"[^"]*"/g, '').matchAll(/[a-z_]\w*/gi)) uses(m[0].toLowerCase());
      if (st.s === 'abort') G.aborts = true;
      for (const x of exprsOf(st)) walkE(x, e => {
        if (e.t === 'addr' && e.v.t === 'var' && !local.has(e.v.name) && !U.vars.has(e.v.name) && U.methods.has(e.v.name)) { const Cm = U.methods.get(e.v.name); Cm.ptr = true; G.ptrs = true; Cm.heat = Math.max(Cm.heat, 10); prescan(Cm); return; }
        if (e.t === 'addr' && e.v.t === 'objcon') { const Cm = findMethod(U, { obj: e.v.obj, name: e.v.name }); if (Cm) { Cm.ptr = true; G.ptrs = true; Cm.heat = Math.max(Cm.heat, 10); prescan(Cm); } return; }
        if (e.t === 'addr' && e.v.t === 'var' && (!e.v.typed || e.v.rawptr)) taken(e.v.name);
        if (e.t === 'addr' && e.v.t === 'var' && e.v.typed && !e.v.rawptr && isStructVar(e.v.name)) F.memStruct.add(e.v.name);
        if (e.t === 'var' && e.name === 'taskhlt' && !local.has(e.name)) G.tasks = true;
        if (e.t === 'var' && e.typed) { if (e.as && isStructVar(e.name)) F.memStruct.add(e.name); return; }
        if (e.t === 'var' && e.index && local.has(e.name)) { const d = [...M.params, ...M.results, ...M.locals].find(v => v.name === e.name); if (!d.count) F.forceHub = true; }
        if (e.t === 'var' && e.index && U.vars.has(e.name) === false) { /* a DAT label or a register */ }
        if (e.t === 'var' && e.as) { if (local.has(e.name)) F.forceHub = true; else U.addrTaken.add(e.name); }
        if (e.t === 'var' && e.index && !local.has(e.name)) U.indexed.add(e.name);
        if (e.t === 'trap') G.aborts = true;
        if (e.t === 'reg' || (e.t === 'call' && !e.obj && (e.name === 'getregs' || e.name === 'setregs') && !U.methods.has(e.name))) G.regUse = true;
        if ((e.t === 'bin' && FBIN[e.op]) || (e.t === 'un' && FUN[e.op]) || (e.t === 'call' && !e.obj && FCALL[e.name] && !U.methods.has(e.name))) G.floats = true;
        if (e.t === 'var') uses(e.name);
        if (e.t === 'call' && !e.obj && (e.name === 'cogspin' || e.name === 'taskspin') && !U.methods.has(e.name) && e.args && e.args[1]) { e.args[1].spawned = e.name; if (e.args[1].t === 'var' && U.methods.has(e.args[1].name)) { const Cm = U.methods.get(e.args[1].name); if (e.name === 'cogspin') G.cogRoots.add(Cm); else (F.tcalls = F.tcalls || new Set()).add(Cm); } }
        if (e.t === 'call') { const C = findMethod(U, e);
          if (C && !e.spawned) { F.calls = F.calls || new Set(); for (const Cx of objAll(U, e) || [C]) if (Cx) F.calls.add(Cx); }
          if (C && e.spawned === 'cogspin') G.cogRoots.add(C); if (C && e.spawned === 'taskspin') (F.tcalls = F.tcalls || new Set()).add(C);
          if (!C && !e.obj && (slotOf0(e.name) || e.name === 'send' || e.name === 'recv')) F.ptrCalls = true;
          if (!C && !e.obj && /^task(spin|next|stop|halt|cont)$/.test(e.name)) { F.yields = true; G.tasks = true; }
          if (!C && !e.obj && /^task(chk|id)$/.test(e.name)) G.tasks = true;
          if (C) { const w = Math.pow(10, depth + (st.s === 'repeat' ? 1 : 0)); for (const Cx of objAll(U, e) || [C]) { if (!Cx) continue; F.callees.set(Cx, Math.max(F.callees.get(Cx) || 0, w)); prescan(Cx); } }
          else if (e.name === 'cogspin' || e.name === 'coginit') { if (e.name === 'cogspin') G.single = false; }
          else if (e.name === 'clkset' || e.name === 'hubset') G.clkset = true;
          else if ((e.name === 'regexec' || e.name === 'regload') && !U.methods.has(e.name)) { const a = e.args && e.args[0]; if (!a || a.t !== 'addr' || a.v.t !== 'var' || a.v.index || !U.dat.has(a.v.name)) throw new SpinError('REGEXEC / REGLOAD needs @ and the label of its chunk in DAT', st.ln); const w = chunkWindow(U, a.v.name, st.ln); if (w.hi > 0x1F0 || w.lo < 0) throw new SpinError('the REGEXEC chunk "' + a.v.s + '" does not fit the registers', st.ln); if (!G.windows.some(x => x.lo === w.lo && x.hi === w.hi)) G.windows.push(w); } }
      });
    });
  }
  const allText = [...parsed.values()].map(P => P.raw.join('\n')).join('\n');
  G.irq = /\b(setint[123]|ijmp[123])\b/i.test(allText); G.protect = opts.protect === undefined ? G.irq : !!opts.protect;
  const main = top.P.methods.find(m => m.pub) ? top.methods.get(top.P.methods.find(m => m.pub).name) : null;
  if (!main) throw new SpinError('there is no PUB method', 0);
  prescan(main);
  const used = []; for (const U of units) for (const F of U.methods.values()) if (F.used) used.push(F);
  // recursion (a method that can reach itself) and the depth of calls
  const reach = new Map(); const reachOf = F => { if (reach.has(F)) return reach.get(F); const s = new Set(); reach.set(F, s); for (const C of F.callees.keys()) { s.add(C); for (const x of reachOf(C)) s.add(x); } return s; };
  for (let k = 0; k < 3; k++) for (const F of used) { reach.delete(F); } for (const F of used) reachOf(F); for (const F of used) { const s = new Set(); const go = X => { for (const C of X.callees.keys()) if (!s.has(C)) { s.add(C); go(C); } }; go(F); reach.set(F, s); F.recursive = s.has(F); }
  const depthOf = (F, seen) => { if (F.recursive) return 99; let d = 0; for (const C of F.callees.keys()) d = Math.max(d, 1 + depthOf(C)); return d; };
  const maxDepth = depthOf(main);
  G.calla = maxDepth > (G.floats ? 4 : 6) || used.some(F => F.recursive) || !!opts.calla || !!G.ptrs || !!G.aborts || !!G.tasks;
  // TASKS: the methods that can be in the middle of their work when the cog goes to another task (they reach a TASKNEXT ...)
  if (G.tasks) { for (let ch = true; ch;) { ch = false; const ptrY = used.some(F => F.ptr && F.yields); for (const F of used) if (!F.yields && ([...F.callees.keys()].some(C => C.yields) || (ptrY && F.ptrCalls))) { F.yields = true; ch = true; } } }
  // REGISTERS $000..$11F ARE THE PROGRAM'S OWN under Spin2: inline ORG code is loaded there at each call, a REGLOAD chunk
  // lies there, REG[ ] and the inline code itself may use any of them as a buffer, by number, with nothing declared. So a
  // EVERY program keeps the whole range, and LUT $000..$00F, whatever it shows - unless the switch says to pack it.
  G.needLow = used.some(F => F.hasInline) || G.windows.length > 0 || !!G.regUse;
  G.safe = !opts.pack && !G.windows.some(w => w.hi > 0x120);   // (always, whatever the program shows: a CALL may reach code that loads them too)
  if (G.safe) G.windows.length = 0;
  G.prUsed = /\bpr[0-7]\b/i.test(allText) || !!G.regUse;   // (REG[ ], GETREGS and SETREGS may reach PR0..PR7 by number)
  // the weight of each method: how often it runs (main = 1; a call inside a loop x10 per level)
  main.heat = 1; for (let k = 0; k < 8; k++) for (const F of used) for (const [C, w] of F.callees) C.heat = Math.min(1e9, Math.max(C.heat, F.heat * w));

  // WHOSE VARIABLE IT IS: the cogs a method can run in (the first cog, and one for each method COGSPIN starts). A VAR that
  // only the first cog's code names is a register of that cog, also in a program of several cogs. With the switch
  // "contracts", so is a VAR that only ONE started cog's code names (each cog started on that method then has its own).
  const rootsOf = new Map(); { const ptrT = used.filter(F => F.ptr); for (const R of [main, ...G.cogRoots]) { const seen = new Set(), go = F => { if (seen.has(F)) return; seen.add(F); if (!rootsOf.has(F)) rootsOf.set(F, new Set()); rootsOf.get(F).add(R); for (const C of [...(F.calls || []), ...(F.tcalls || []), ...(F.ptrCalls ? ptrT : [])]) go(C); }; go(R); } }
  const ownCog = (U, n) => { if (G.single) return true; const rs = new Set(); for (const F of U.varUse.get(n) || []) for (const R of rootsOf.get(F) || [main]) rs.add(R); if (rs.size > 1) return false; const R = [...rs][0] || main; return R === main ? !G.cogRoots.has(main) : !!opts.contracts; };
  // ── storage ──
  const newReg = (name, init, count) => { const r = uniq(name); G.regs.push({ r, init: init || 0, count: count || 1, F: G.curF || null }); return r; };
  let arrBudget = opts.noRegArrays ? 0 : 200; const ARRMAX = 64;
  for (const U of units) {
    let off = 0; U.varLabel = uniq('v_' + (U.prefix || 'top_') + 'vars'); U.varList = [];
    for (const v of U.P.vars) { if (v.align) { U.varList.push({ align: v.align }); continue; }
      const count = v.count ? cint(U, v.count, 'the size of ' + v.s, 0) : 1, ty = v.type ? typeOf(U, v.type) : null;
      if (ty && !v.ptr) { const label = uniq('v_' + U.prefix + v.name), bytes = ty.T.size * count; U.vars.set(v.name, { k: 'hub', label, size: 1, count: bytes, T: ty.T, n: count }); U.varList.push({ label, size: 1, count: bytes }); continue; }
      if (ty && v.count) throw new SpinError(U.file + ': pointers cannot be arrays (' + v.s + ')', 0);
      if (ownCog(U, v.name) && !opts.noRegVars && v.size === 4 && !v.count && !U.addrTaken.has(v.name) && !U.indexed.has(v.name)) U.vars.set(v.name, { k: 'reg', r: newReg(U.prefix + v.name) });
      else if (ownCog(U, v.name) && !opts.noRegVars && v.count && count <= ARRMAX && count <= arrBudget && !U.addrTaken.has(v.name)) { arrBudget -= count; U.vars.set(v.name, { k: 'rarr', r: newReg(U.prefix + v.name, 0, count), size: v.size, count }); }
      else { const label = uniq('v_' + U.prefix + v.name); U.vars.set(v.name, { k: 'hub', label, size: v.size, count }); U.varList.push({ label, size: v.size, count }); }
      if (ty) U.vars.get(v.name).pt = ty; }
  }
  let blkBudget = opts.structRegs === undefined ? 240 : opts.structRegs;
  for (const F of used) { G.curF = F;
    const M = F.M, U = F.U; F.label = uniq((U.prefix ? U.prefix : '') + M.name + '_'); F.mem = [];
    // a structure by value lives in registers when all of it is longs and nothing needs its address; with inline PASM the others make the method keep its variables in memory, side by side
    const blkOk = v => { if (!v.type || v.ptr) return false; const T = typeOf(U, v.type, M.ln).T; return T.allLong && !v.count && T.nl <= 16 && !F.recursive && !F.memStruct.has(v.name) && !opts.noRegVars; };
    const inBlk = new Set(); { let left = opts.structRegs === undefined ? 96 : opts.structRegs; for (const v of [...M.params, ...M.results, ...M.locals]) if (blkOk(v)) { const n = typeOf(U, v.type, M.ln).T.nl; if (n <= left) { left -= n; inBlk.add(v); } } }
    if (F.hasInline && [...M.params, ...M.results, ...M.locals].some(v => v.type && !v.ptr && !inBlk.has(v))) F.forceHub = true;
    if (F.spill && !F.recursive && !F.yields) F.forceHub = true;   // (the registers did not fit: this method's own variables are in the hub)
    const all = [...M.params.map(v => [v, 'p']), ...M.results.map(v => [v, 'r']), ...M.locals.map(v => [v, 'l'])];
    F.pslots = []; F.rslots = [];
    for (const [v, kind] of all) { const count = v.count ? cint(U, v.count, 'the size of ' + v.s, M.ln) : 1, ty = v.type ? typeOf(U, v.type, M.ln) : null; let slot;
      if (ty && !v.ptr) { if (kind !== 'l' && v.count) throw new SpinError(U.file + ': ' + M.s + ': "' + v.s + '" cannot be an array here', M.ln);
        if (!F.forceHub && inBlk.has(v)) { slot = { k: 'rblk', r: newReg((U.prefix || '') + M.name + '_' + v.name, 0, ty.T.nl), T: ty.T, nl: ty.T.nl }; }
        else { const label = uniq('l_' + U.prefix + M.name + '_' + v.name), bytes = kind === 'l' ? ty.T.size * count : ty.T.nl * 4; slot = { k: 'hub', label, size: 1, count: bytes, T: ty.T, n: count }; F.mem.push({ label, size: 1, count: bytes }); } }
      else if (!F.forceHub && !F.recursive && v.count && count <= ARRMAX && count <= arrBudget) { arrBudget -= count; slot = { k: 'rarr', r: newReg((U.prefix || '') + M.name + '_' + v.name, 0, count), size: v.size, count }; }
      else if (F.forceHub || v.count || v.size !== 4) { const label = uniq('l_' + U.prefix + M.name + '_' + v.name); slot = { k: 'hub', label, size: v.size, count }; F.mem.push({ label, size: F.forceHub && v.size === 4 ? 4 : v.size, count }); }
      else slot = { k: 'reg', r: newReg((U.prefix || '') + M.name + '_' + v.name) };
      if (ty && v.ptr) slot.pt = ty;
      F.slots.set(v.name, slot); if (kind === 'p') F.pslots.push(slot); if (kind === 'r') F.rslots.push(slot); }
    // the long values that go in and come out: a structure by value is its longs
    const cellsOfSlot = sl => sl.k === 'reg' ? [{ k: 'reg', r: sl.r }] : sl.k === 'rblk' ? Array.from({ length: sl.nl }, (_, i) => ({ k: 'reg', r: i ? sl.r + ' + ' + i : sl.r })) : sl.T ? Array.from({ length: sl.T.nl }, (_, i) => ({ k: 'hub', size: 4, addr: { sym: '@' + sl.label + (i ? ' + ' + 4 * i : '') } })) : sl.k === 'hub' ? [{ k: 'hub', size: sl.size, addr: { sym: '@' + sl.label } }] : [{ k: 'reg', r: sl.r }];
    F.pcells = F.pslots.flatMap(cellsOfSlot); F.rcells = F.rslots.flatMap(cellsOfSlot); for (const c of [...F.pcells, ...F.rcells]) if (c.k === 'hub') c.stage = true;
    // A FRAME ON THE STACK, AS SPIN2 HAS IT, FOR THE METHODS THAT NEED ONE: a method that calls itself, or that a task can
    // wait inside, keeps what it has in memory (arrays, structures, variables whose address is taken) on the stack - each
    // call and each task its own. Its parameters and results in memory are still handed over in their fixed places (the
    // stage), copied into the frame at the start and out at the end; its locals have no fixed place at all.
    if ((F.recursive || F.yields) && [...F.slots.values()].some(sl => sl.k === 'hub')) { let off = 0, pb = 0, rb = 0; F.frame = new Map();
      for (const [v, kind] of all) { const sl = F.slots.get(v.name); if (sl.k !== 'hub') continue; F.frame.set(sl.label, off); const n = sl.size * sl.count; if (kind === 'p') pb += n; else if (kind === 'r') rb += n; else F.mem = F.mem.filter(m => m.label !== sl.label); off += n; }
      F.frameSize = (off + 3) & ~3; F.framePB = pb; F.frameRB = rb; F.stageP = pb ? F.pslots.find(sl => sl.k === 'hub').label : null; F.stageR = rb ? F.rslots.find(sl => sl.k === 'hub').label : null;
      G.frames = true; F.fp = newReg((U.prefix || '') + M.name + '_fp'); F.fq = [newReg((U.prefix || '') + M.name + '_fq')]; }
    if (!M.results.length) { /* 'result' is not a name in Spin2 */ }
    F.temps = []; F.own = [...F.slots.values()].filter(s => s.k === 'reg').map(s => s.r); if (F.frame) F.own.push(F.fp, ...F.fq); F.ownSet = new Set(F.own);
  }
  G.curF = null; const scratch = ['pa', 'pb'];
  const rtReg = (n, init) => { if (!names.has(n)) { names.add(n); G.regs.push({ r: n, init: init || 0 }); } return n; };
  if (G.tasks) { rtReg('rt_tw'); rtReg('rt_tsp'); rtReg('rt_send'); rtReg('rt_recv'); rtReg('rt_trap'); rtReg('rt_tnum', '$1F'); rtReg('rt_tena', '$8000_0000'); rtReg('rt_thlt'); rtReg('rt_tbase'); G.rt.add('task'); }
  const RTREGS = { getms: ['rt_w', 'rt_y', 'rt_z'], move: ['rt_m'], strcomp: ['rt_c'], strcopy: ['rt_d'], swap: ['rt_s1', 'rt_s2'], field: ['rt_f1', 'rt_f2', 'rt_f3'] };
  const fuse = n => { G.curF.fl = true; if (G.rt.has(n)) return; for (const r of FREGS) rtReg(r); G.rt.add(n); for (const d of FDEP[n] || []) fuse(d); };
  const rtAdd = G.rt.add.bind(G.rt); G.rt.add = n => { if (!G.rt.has(n)) for (const r of RTREGS[n] || []) { names.add(r); G.regs.push({ r, init: 0 }); } return rtAdd(n); };

  // ── code for one method ──
  function gen(F) {
    const U = F.U, M = F.M; let tn = 0, tmax = 0; const loops = [], walks = []; let lab = 0; let curLn = 0;
    // an array in memory indexed by the variable of the loop around it: a pointer walks beside the variable
    const walkFor = v => { const ix = v.index; if (!walks.length || !ix || ix.t !== 'var' || ix.index || ix.bits || ix.as || ix.typed || v.pstep || v.tmem) return null; const sl = slotOf(v.name); return walks.find(w => w.name === v.name && w.iv === ix.name && w.slot === sl) || null; };
    function findWalks(st) { if (opts.noWalk || !st.v || st.v.t !== 'var' || st.v.index || st.v.bits || st.v.as || st.v.typed) return []; const iv = st.v.name, isl = F.slots.get(iv); if (!isl || isl.k !== 'reg' || isl.pt) return [];
      let bad = false; const found = new Map();
      walkS(st.body, s2 => { if (s2.s === 'inline') bad = true; if (s2.s === 'repeat' && s2.v && s2.v.name === iv) bad = true; if (s2.s === 'multi') for (const l of s2.lhs) if (l.name === iv) bad = true;
        for (const x of exprsOf(s2)) walkE(x, e => { if ((e.t === 'asg' || e.t === 'pre' || e.t === 'post' || e.t === 'swap' || e.t === 'xchg') && ((e.v && e.v.name === iv) || (e.t === 'xchg' && e.e && e.e.name === iv))) bad = true; if (e.t === 'addr' && e.v && e.v.name === iv) bad = true;
          if (e.t === 'var' && e.index && e.index.t === 'var' && e.index.name === iv && !e.index.index && !e.index.bits && !e.index.as && !e.index.typed && !e.as && !e.pstep && !e.tmem) { const sl = slotOf(e.name); if (sl && sl.k === 'hub' && !sl.pt) found.set(e.name, sl); } }); });
      return bad ? [] : [...found].map(([name, slot]) => ({ name, slot, iv, size: slot.T ? slot.T.size : slot.size })); }
    const code = F.code;
    const L = s => '.' + (s || 'l') + (lab++);
    let NF = 0; const out = (mn, ops, cond, fx, cm) => { const c = { mn, ops: ops || [], cond: cond || '', fx: fx || '', cm }; if (NF) c.nf = true; code.push(c); };   // (nf: its addresses are the stage's, not the frame's)
    const label = l => code.push({ l });
    const tmp = () => { if (tn >= F.temps.length) { F.temps.push(newReg((U.prefix || '') + M.name + '_t' + F.temps.length)); F.ownSet.add(F.temps[F.temps.length - 1]); } const r = F.temps[tn++]; tmax = Math.max(tmax, tn); return r; };
    const hold = () => { const r = newReg((U.prefix || '') + M.name + '_h'); F.own.push(r); F.ownSet.add(r); return r; };
    const err = (m, ln) => { throw new SpinError(m, ln || curLn); }; G.genNow = true;
    const S = o => o.r !== undefined ? o.r : o.sym !== undefined ? '##' + o.sym : (o.imm >= 0 && o.imm <= 511 ? '#' + o.imm : '##' + fmt(o.imm));
    const fmt = v => v < 0 && v > -65536 ? String(v) : (v >= 0 && v < 512 ? String(v) : v > 0 && v < 65536 ? '$' + v.toString(16).toUpperCase() : '$' + u32(v).toString(16).toUpperCase().padStart(8, '0').replace(/(....)(....)/, '$1_$2'));
    const isImm = o => o.imm !== undefined, isC = o => o.r === undefined;
    const reg = (o, d) => { if (o.r !== undefined) return o.r; const t = d || tmp(); mov(t, o); return t; };
    const mov = (d, o) => { if (o.r === d) return; if (o.imm !== undefined && o.imm < 0 && o.imm >= -511) out('neg', [d, '#' + (-o.imm)]); else out('mov', [d, S(o)]); };
    const C = e => { let c; try { c = cnum(U, e, F); } catch (x) { if (x && x.unknown) err('"' + x.unknown + '" is not a name the program has (a variable, a constant, a method or a DAT label), nor one of Spin2\'s own'); throw x; } return c ? (c.t === 'num' ? { imm: c.v } : { sym: c.text }) : null; };
    const hasFx = e => { let f = false; walkE(e, x => { if (x.t === 'asg' || x.t === 'pre' || x.t === 'post' || x.t === 'swap' || x.t === 'xchg' || x.t === 'call' || x.t === 'trap' || (x.t === 'var' && x.pstep)) f = true; }); return f; };
    const globalReg = r => REGS.has(r) || !F.ownSet.has(r);
    const mentions = (e, r) => { let f = false; walkE(e, x => { if ((x.t === 'call' && findMethod(U, x) && globalReg(r)) || x.t === 'trap') f = true; else if (x.t === 'var') { const s = slotOf(x.name); if (s && s.k === 'reg' && s.r === r) f = true; if (REGS.has(x.name) && x.name === r) f = true; } }); return f; };
    // (a DAT label that is a structure is a structure in memory at that label)
    const datSlot = n => { const d = U.dat.get(n); if (!d || !d.st) return null; if (!d.slot) { const T = typeOf(U, d.st, curLn).T; d.slot = { k: 'hub', label: d.name, size: 1, count: T.size, T, n: 1 }; } return d.slot; };
    const slotOf = n => F.slots.get(n) || U.vars.get(n) || datSlot(n) || null;
    const log2 = n => n === 1 ? 0 : n === 2 ? 1 : 2;
    const RD = { 1: 'rdbyte', 2: 'rdword', 4: 'rdlong' }, WR = { 1: 'wrbyte', 2: 'wrword', 4: 'wrlong' };

    // ── places a value can be read from and written to ──
    function lval(v) {
      let lv;
      if (v.t === 'field') { const t = tmp(); ev(v.addr, t); G.rt.add('field'); if (v.index) { const ix = ev(v.index); out('mov', ['pa', t]); mov('pb', ix); out('call', ['#\\rt_fidx']); out('mov', [t, 'pa']); } lv = { k: 'field', r: t }; }
      else if (v.t === 'mem') { lv = hubAt(v.size, ev(v.addr), v.index); }
      else if (v.t === 'reg' && v.addr.t === 'var' && !v.addr.index && !v.addr.as && !slotOf(v.addr.name) && U.dat.has(v.addr.name)) { const dl = U.dat.get(v.addr.name).name, c = v.index ? C(v.index) : { imm: 0 };   // a DAT register by its name
        if (c && isImm(c)) lv = { k: 'reg', r: c.imm ? dl + ' + ' + c.imm : dl }; else { const t = tmp(); ev(v.index, t); lv = { k: 'rarr', rb: dl, idx: t, size: 4 }; } }
      else if (v.t === 'reg') { const a = C(v.addr); if (a && isImm(a) && !v.index) { const n = a.imm & 0x1FF; if (n >= 0x120 && n < 0x1D8) err('REG[$' + n.toString(16).toUpperCase() + ']: $120..$1D7 are the Spin2 interpreter\'s own, and here the compiler\'s' + (n === 0x1CC ? ' (TASKHLT, $1CC under the interpreter, is reached by its name only)' : '')); lv = { k: 'reg', r: '$' + n.toString(16) }; } else if (a && a.sym && !v.index) lv = { k: 'reg', r: a.sym }; else { const t = tmp(); ev(v.addr, t); if (v.index) binop('+', t, ev(v.index)); lv = { k: 'regx', r: t }; } }
      else if (v.t === 'var') {
        const s = v.tmem ? { tm: typeOf(U, M.scope.get(v.name).tname, curLn).T } : slotOf(v.name), d = !s && U.dat.get(v.name);
        if (s && (s.pt || s.T || s.tm)) lv = typedLv(v, s);
        else if (s && s.k === 'reg') { if (v.index || v.as) err('"' + v.s + '" is kept in a register here and cannot be indexed'); lv = { k: 'reg', r: s.r }; }
        else if (s && s.k === 'rarr') { const c = v.index ? C(v.index) : { imm: 0 }; if (c && isImm(c)) lv = { k: 'reg', r: c.imm ? s.r + ' + ' + c.imm : s.r, msz: s.size < 4 ? s.size : 0 }; else { const t = tmp(); ev(v.index, t); lv = { k: 'rarr', rb: s.r, idx: t, size: s.size }; } }
        else if (s && !v.as && walkFor(v)) lv = { k: 'hub', size: s.size, addr: { r: walkFor(v).reg } };
        else if (s || d) { const label = s ? s.label : d.name, size = v.as || (s ? s.size : d.size); let o = { sym: '@' + label };
          if (v.as && v.index) { o = addIndex(o, s ? s.size : d.size, v.index); lv = hubAt(size, o, v.index2); } else lv = hubAt(size, o, v.as ? v.index2 : v.index); }
        else if (REGS.has(v.name)) { if (v.index) err('an index on ' + v.s); lv = { k: 'reg', r: v.name }; }
        else if (v.name === 'send' || v.name === 'recv') lv = { k: 'reg', r: rtReg('rt_' + v.name) };
        else if (v.name === 'taskhlt' && G.tasks) lv = { k: 'reg', r: 'rt_thlt' };
        else if (v.name === 'clkfreq') lv = { k: 'hub', size: 4, addr: { imm: 0x44 } }; else if (v.name === 'clkmode') lv = { k: 'hub', size: 4, addr: { imm: 0x40 } };
        else err('"' + v.s + '" is not a variable');
      } else err('this cannot be assigned to');
      if (v.bits) { const a = C(v.bits.a), b = v.bits.b ? C(v.bits.b) : null;
        // a field that is not constant: its low 5 bits are the first bit, the next 5 the bits more (the interpreter rotates: a field can wrap)
        const small = e => e.t === 'bin' && e.op === '&' && [C(e.a), C(e.b)].some(c => c && isImm(c) && c.imm >= 0 && c.imm <= 31);
        if (v.bits.b) { if (a && b && isImm(a) && isImm(b)) { const hi = a.imm & 31, lo = b.imm & 31; lv = { base: lv, lo, n: ((hi - lo) & 31) + 1 }; }
          else { const f = tmp(), w = tmp(); ev(v.bits.a, f); mov(w, ev(v.bits.b)); out('sub', [f, w]); out('and', [f, '#31']); out('shl', [f, '#5']); out('and', [w, '#31']); out('or', [f, w]); lv = { base: lv, dyn: f, wide: true }; } }
        else if (a && isImm(a)) lv = { base: lv, lo: a.imm & 31, n: ((a.imm >> 5) & 31) + 1 };
        else lv = { base: lv, dyn: reg(ev(v.bits.a)), wide: !small(v.bits.a) }; }
      return lv;
    }
    // a structure's member or what a pointer points to: the address is worked out (constants folded), then it is plain memory.
    // A structure kept in registers (all longs) is indexed in longs: a member is one of its registers.
    function typedLv(v, s) {
      const plv = s.k === 'reg' ? { k: 'reg', r: s.r } : s.tm ? null : { k: 'hub', size: 4, addr: { sym: '@' + s.label } };
      if (v.rawptr) { if (!s.pt) err('[' + v.s + ']: "' + v.s + '" is not a pointer'); return plv; }
      const unit = s.k === 'rblk' ? 4 : 1;
      let T = s.tm || (s.pt ? s.pt.T || null : s.T), esz = s.pt ? s.pt.size || 0 : 0, base, flds = null, bit = null;
      if (s.tm) { const t = tmp(); ev(v.tmem, t); base = { r: t }; const c = C(v.tmem); if (c) base = c; }
      else if (s.pt) { const step = v.as && !v.path ? v.as : T ? T.size : esz;
        const bump = up => { if (plv.k === 'reg') binop(up ? '+' : '-', plv.r, { imm: step }); else { const t = tmp(); mov(t, rd(plv)); binop(up ? '+' : '-', t, { imm: step }); wr(plv, { r: t }); } };
        if (v.pstep === 'pre+' || v.pstep === 'pre-') bump(v.pstep === 'pre+');
        if (v.pstep === 'post+' || v.pstep === 'post-') { const t = tmp(); mov(t, rd(plv)); base = { r: t }; bump(v.pstep === 'post+'); } else base = rd(plv); }
      else { if (v.pstep) err('"' + v.s + '" is not a pointer'); base = s.k === 'rblk' ? { imm: 0 } : { sym: '@' + s.label }; }
      if (v.index) { const wk = s.k === 'hub' && !s.pt && walkFor(v); base = wk ? { r: wk.reg } : addIndex(base, (T ? T.size : esz) / unit, v.index); }
      for (const m of v.path || []) {
        if (!T && flds && flds.has(m.name)) { bit = flds.get(m.name); flds = null; continue; }
        if (!T || bit) err('"' + m.s + '": what stands before it is not a structure');
        let mem = T.members.get(m.name); if (!mem && T.anon && T.anon.fields && T.anon.fields.has(m.name)) { bit = T.anon.fields.get(m.name); esz = T.anon.esize; T = null; continue; }
        if (!mem) err('the structure ' + T.name + ' has no member "' + m.s + '"');
        if (mem.off) base = addIndex(base, mem.off / unit, { t: 'num', v: 1 });
        T = mem.T; esz = mem.esize; flds = mem.fields; if (m.index) base = addIndex(base, (T ? T.size : esz) / unit, m.index); }
      if (T && T.anon && T.members.size === 0) { esz = T.anon.esize; T = null; }
      if (v.as) { T = null; esz = v.as; }
      if (v.index2) { if (T) err('an index here needs a size before it'); base = addIndex(base, esz / unit, v.index2); }
      if (s.k === 'rblk') { const R = k => k ? s.r + ' + ' + k : s.r;
        if (T) { if (!isImm(base)) err('"' + v.s + '": an index that is not constant into structures kept in registers'); return { k: 'rstruct', base0: s.r, off: base.imm, nl: T.nl, size: T.size, T }; }
        const lv = isImm(base) ? { k: 'reg', r: R(base.imm) } : { k: 'rarr', rb: s.r, idx: reg(base), size: 4 }; return bit ? { base: lv, lo: bit.lo, n: bit.n } : lv; }
      if (T) return { k: 'struct', size: T.size, addr: base, T };
      const lv = hubAt(esz, base); return bit ? { base: lv, lo: bit.lo, n: bit.n } : lv;
    }
    const structOf = v => { if (!v || v.t !== 'var' || !v.typed || v.rawptr || v.as || v.bits) return null; const s = v.tmem ? { T: typeOf(U, M.scope.get(v.name).tname, curLn).T } : slotOf(v.name); if (!s) return null; let T = s.pt ? s.pt.T || null : s.T; for (const m of v.path || []) { if (!T) return null; const mem = T.members.get(m.name); if (!mem) return null; T = mem.T; } return T && !(T.anon && T.members.size === 0) ? T : null; };
    // the longs of a whole structure, each a place: registers, memory at a known address, or memory read / written in turn through ptrb
    function cellsOf(lv) {
      if (lv.k === 'rstruct') return Array.from({ length: lv.nl }, (_, i) => ({ k: 'reg', r: lv.off + i ? lv.base0 + ' + ' + (lv.off + i) : lv.base0 }));
      const n = Math.ceil(lv.size / 4), dyn = lv.addr.r !== undefined; if (dyn) out('mov', ['ptrb', lv.addr.r]);
      return Array.from({ length: n }, (_, i) => { const size = Math.min(4, lv.size - 4 * i); return dyn ? { k: 'seq', size } : { k: 'hub', size, addr: addIndex(lv.addr, 4, { t: 'num', v: i }) }; });
    }
    // how many long values an expression gives, and those values
    const TofSkip = t => typeOf(U, t, curLn).T;
    const nvals = e => e.t === 'call' ? nresOf(e) : structOf(e) ? structOf(e).nl : 1;
    function values(list, safe) { const out_ = [];
      for (const e of list) { if (e.t === 'call' && nresOf(e) !== 1) { const n = nresOf(e); if (!n) err(e.s + '( ) gives no value'); for (const r of call(e, null, n, safe && e === list[list.length - 1])) out_.push(r); continue; }
        if (structOf(e)) { for (const c of cellsOf(lval(e))) { if (c.k === 'reg' && safe) out_.push({ r: c.r }); else { const t = tmp(), o = rd(c, t); if (o.r !== t) mov(t, o); out_.push({ r: t }); } } continue; }
        const c = C(e); if (c) { out_.push(c); continue; } const t = tmp(); ev(e, t); out_.push({ r: t }); }
      return out_; }
    function writeCells(lv, ops) { const cells = cellsOf(lv); if (cells.length !== ops.length) err('the structure ' + lv.T.name + ' takes ' + cells.length + ' long' + (cells.length === 1 ? '' : 's') + ', not ' + ops.length); cells.forEach((c, k) => wr(c, ops[k])); }
    function addIndex(o, size, index) { const c = C(index); if (c && isImm(c)) { if (!c.imm) return o; if (o.sym) return { sym: o.sym + ' + ' + c.imm * size }; if (isImm(o)) return { imm: o.imm + c.imm * size }; const t = tmp(); mov(t, o); binop('+', t, { imm: c.imm * size }); return { r: t }; }
      const t = tmp(); ev(index, t); if (size === 2 || size === 4) out('shl', [t, '#' + log2(size)]); else if (size !== 1) binop('*', t, { imm: size }); if (!(isImm(o) && o.imm === 0)) out('add', [t, S(o)]); return { r: t }; }
    function hubAt(size, o, index) { if (index) o = addIndex(o, size, index); return { k: 'hub', size, addr: o }; }
    const adr = o => o.r !== undefined ? o.r : (isImm(o) && o.imm >= 0 && o.imm <= 511 ? '#' + o.imm : '##' + (o.sym !== undefined ? o.sym : fmt(o.imm)));
    function rd(lv, d) { if (lv && lv.stage) { NF++; try { return rd(Object.assign({}, lv, { stage: false }), d); } finally { NF--; } }
      if (lv.base) { const b = rd(lv.base), t = d || tmp();
        if (lv.dyn && lv.wide) { const w = tmp(); mov(t, b); out('ror', [t, lv.dyn]); out('mov', [w, lv.dyn]); out('shr', [w, '#5']); out('zerox', [t, w]); return { r: t }; }
        if (lv.dyn) { mov(t, b); out('shr', [t, lv.dyn]); out('and', [t, '#1']); return { r: t }; }
        if (lv.lo + lv.n > 32) { mov(t, b); out('ror', [t, '#' + lv.lo]); out('zerox', [t, '#' + (lv.n - 1)]); return { r: t }; }
        if (lv.n === 1 && b.r !== undefined) { out('testb', [b.r, '#' + lv.lo], '', 'wc'); out('wrc', [t]); return { r: t }; }
        mov(t, b); if (lv.lo) out('shr', [t, '#' + lv.lo]); if (lv.n < 32) out('zerox', [t, '#' + (lv.n - 1)]); return { r: t }; }
      if (lv.k === 'reg') return { r: lv.r };
      // (14 Dec 2026) a whole structure of 1 to 4 bytes is a value, as the interpreter reads it (PNut-TS compileTerm: structSize <= 4)
      if ((lv.k === 'struct' || lv.k === 'rstruct') && lv.size <= 4) { if (lv.k === 'struct') return rd({ k: 'hub', size: lv.size, addr: lv.addr }, d);
        const t = d || tmp(); mov(t, { r: lv.off ? lv.base0 + ' + ' + lv.off : lv.base0 }); if (lv.size < 4) out('zerox', [t, '#' + (lv.size * 8 - 1)]); return { r: t }; }
      if (lv.k === 'struct' || lv.k === 'rstruct') err('a whole structure (' + lv.T.name + ') cannot be used as a value here: name a member, or use @ for its address');
      const t = d || tmp();
      if (lv.k === 'field') { out('mov', ['pa', lv.r]); out('call', ['#\\rt_frd']); out('mov', [t, 'pa']); return { r: t }; }
      if (lv.k === 'seq') { if (lv.size === 3) { out('rdlong', [t, 'ptrb']); out('add', ['ptrb', '#3']); out('zerox', [t, '#23']); } else out(RD[lv.size], [t, 'ptrb++']); return { r: t }; }
      if (lv.k === 'hub' && lv.size === 3) { out('rdlong', [t, adr(lv.addr)]); out('zerox', [t, '#23']); return { r: t }; }
      if (lv.k === 'rarr') { out('alts', [lv.idx, '#' + lv.rb]); out('mov', [t, '0-0']); return { r: t }; }
      if (lv.k === 'regx') { out('alts', [lv.r, '#0']); out('mov', [t, '0-0']); return { r: t }; }
      out(RD[lv.size], [t, adr(lv.addr)]); return { r: t };
    }
    function wr(lv, o) { if (lv && lv.stage) { NF++; try { return wr(Object.assign({}, lv, { stage: false }), o); } finally { NF--; } }
      if (lv.base) { const bl = lv.base, direct = bl.k === 'reg', b = direct ? bl.r : tmp(); if (!direct) rd(bl, b);
        if (lv.dyn && lv.wide) { const m = tmp(), t = tmp(); out('mov', [m, lv.dyn]); out('shr', [m, '#5']); out('bmask', [m, m]); out('rol', [m, lv.dyn]); mov(t, o); out('rol', [t, lv.dyn]); out('setq', [m]); out('muxq', [b, t]); }
        else if (lv.lo + lv.n > 32) { const t = tmp(); mov(t, o); out('rol', [t, '#' + lv.lo]); out('setq', [S({ imm: i32(FOLD.rol(FOLD1.bmask(lv.n - 1), lv.lo)) })]); out('muxq', [b, t]); }
        else if (lv.dyn) { if (isImm(o)) out(o.imm & 1 ? 'bith' : 'bitl', [b, lv.dyn]); else { out('testb', [reg(o), '#0'], '', 'wc'); out('bitc', [b, lv.dyn]); } }
        else if (isImm(o) && (lv.n === 1 || (o.imm & FOLD1.bmask(lv.n - 1)) === 0 || ((o.imm & FOLD1.bmask(lv.n - 1)) | 0) === (FOLD1.bmask(lv.n - 1) | 0))) { const bit = lv.lo | (lv.n - 1) << 5; out(o.imm & 1 ? 'bith' : 'bitl', [b, bit <= 511 ? '#' + bit : '##' + bit]); }
        else if (lv.n === 1) { out('testb', [reg(o), '#0'], '', 'wc'); out('bitc', [b, '#' + lv.lo]); }
        else { const t = tmp(); mov(t, o); if (lv.lo) out('shl', [t, '#' + lv.lo]); out('setq', [S({ imm: i32(FOLD1.bmask(lv.n - 1) << lv.lo) })]); out('muxq', [b, t]); }
        if (!direct) wr(bl, { r: b }); return; }
      const GET = { 1: 'getbyte', 2: 'getword' };
      if (lv.k === 'struct' || lv.k === 'rstruct') err('a value cannot be assigned to a whole structure (' + lv.T.name + ')');
      if (lv.k === 'field') { mov('pb', o); out('mov', ['pa', lv.r]); return out('call', ['#\\rt_fwr']); }
      if (lv.k === 'seq' || (lv.k === 'hub' && lv.size === 3)) { const a = lv.k === 'seq' ? 'ptrb++' : null; if (isC(o) && !(isImm(o) && o.imm >= 0 && o.imm <= 511)) { const t = tmp(); mov(t, o); o = { r: t }; }
        if (lv.size !== 3) return out(WR[lv.size], [S(o), a]); const hi = isImm(o) ? '#' + ((o.imm >> 16) & 255) : (() => { const t = tmp(); out('getbyte', [t, o.r, '#2']); return t; })();
        out('wrword', [S(o), a || adr(lv.addr)]); return out('wrbyte', [hi, a || adr(addIndex(lv.addr, 1, { t: 'num', v: 2 }))]); }
      if (lv.k === 'reg' && lv.msz) { if (isImm(o)) return mov(lv.r, { imm: o.imm & (lv.msz === 1 ? 0xFF : 0xFFFF) }); return out(GET[lv.msz], [lv.r, reg(o), '#0']); }
      if (lv.k === 'rarr') { if (isC(o)) { if (isImm(o) && lv.size < 4) o = { imm: o.imm & (lv.size === 1 ? 0xFF : 0xFFFF) }; if (!(isImm(o) && o.imm >= 0 && o.imm <= 511)) { const t = tmp(); mov(t, o); o = { r: t }; } } out('altd', [lv.idx, '#' + lv.rb]); if (lv.size < 4 && !isImm(o)) return out(GET[lv.size], ['0-0', o.r, '#0']); return out('mov', ['0-0', S(lv.size < 4 ? { imm: o.imm & (lv.size === 1 ? 0xFF : 0xFFFF) } : o)]); }
      if (lv.k === 'reg') return mov(lv.r, o);
      if (lv.k === 'regx') { if (isC(o) && !(isImm(o) && o.imm >= 0 && o.imm <= 511)) { const t = tmp(); mov(t, o); o = { r: t }; } out('altd', [lv.r, '#0']); out('mov', ['0-0', S(o)]); return; }
      out(WR[lv.size], [S(o), adr(lv.addr)]);
    }
    // the value an assignment gives when it is used: trimmed to the variable's size (the interpreter's zerox x,sz)
    const sized = (lv, o) => { if ((lv.k === 'rarr' && lv.size < 4) || (lv.k === 'reg' && lv.msz)) lv = { k: 'hub', size: lv.msz || lv.size }; if (lv.k === 'hub' && lv.size < 4 && !lv.base) { if (isImm(o)) return { imm: o.imm & (lv.size === 1 ? 0xFF : 0xFFFF) }; const t = tmp(); mov(t, o); out('zerox', [t, '#' + (lv.size * 8 - 1)]); return { r: t }; } if (lv.base && lv.dyn && lv.wide) { const t = tmp(), w = tmp(); mov(t, o); out('mov', [w, lv.dyn]); out('shr', [w, '#5']); out('zerox', [t, w]); return { r: t }; } if (lv.base && lv.dyn) { if (isImm(o)) return { imm: o.imm & 1 }; const t = tmp(); mov(t, o); out('and', [t, '#1']); return { r: t }; } if (lv.base && lv.n < 32) { if (isImm(o)) return { imm: o.imm & FOLD1.bmask(lv.n - 1) }; const t = tmp(); mov(t, o); out('zerox', [t, '#' + (lv.n - 1)]); return { r: t }; } return o; };

    // ── d := d op s ──
    function binop(op, d, s) {
      if (FBIN[op] && opts.fastFloat && (op === '+.' || op === '-.' || op === '*.')) { fuse(op === '*.' ? 'qmul' : 'qadd'); out('mov', ['rt_fl', d]); mov('rt_fm', s); out('call', ['#\\rt_' + (op === '*.' ? 'qmul' : op === '+.' ? 'qadd' : 'qsub')]); return out('mov', [d, 'rt_fm']); }
      if (FBIN[op]) { const [rt, pa] = FBIN[op]; fuse(rt); out('mov', ['rt_fl', d]); mov('rt_fm', s); if (pa !== undefined) out('mov', ['pa', '#' + pa]); out('call', ['#\\rt_' + rt]); return out('mov', [d, 'rt_fm']); }
      if (SIMPLE[op]) { if ((op === '+' || op === '-' || op === '|' || op === '^' || op === '<<' || op === '>>' || op === 'sar' || op === 'ror' || op === 'rol') && isImm(s) && s.imm === 0) return;
        if ((op === '+' || op === '-') && isImm(s) && s.imm < 0 && s.imm >= -511) return out(op === '+' ? 'sub' : 'add', [d, '#' + (-s.imm)]);
        if (op === '&' && isImm(s) && s.imm < 0 && ~s.imm <= 511) return out('andn', [d, '#' + (~s.imm)]);
        return out(SIMPLE[op], [d, S(s)]); }
      switch (op) {
        case '*': { if (isImm(s)) { const v = s.imm; if (v === 0) return out('mov', [d, '#0']); if (v === 1) return; if (v === -1) return out('neg', [d]); const a = Math.abs(v);
            if ((a & (a - 1)) === 0) { out('shl', [d, '#' + (31 - Math.clz32(a))]); if (v < 0) out('neg', [d]); return; }
            const ones = FOLD1.ones(a); if (ones === 2 && v > 0) { const hi = 31 - Math.clz32(a), lo = 31 - Math.clz32(a & -a), t = tmp(); out('mov', [t, d]); out('shl', [t, '#' + (hi - lo)]); out('add', [d, t]); if (lo) out('shl', [d, '#' + lo]); return; }
            if (v > 0 && ((a + (a & -a)) & (a + (a & -a) - 1)) === 0 && ones > 2) { const lo = 31 - Math.clz32(a & -a), hi = 31 - Math.clz32(a + (a & -a)), t = tmp(); out('mov', [t, d]); out('shl', [d, '#' + (hi - lo)]); out('sub', [d, t]); if (lo) out('shl', [d, '#' + lo]); return; } }
          if (opts.plainMul || opts.size) { out('qmul', [d, S(s)]); return out('getqx', [d]); }
          if (isImm(s) && u32(s.imm) < 65536) { out('cmp', [d, '##$1_0000'], '', 'wc'); out('mul', [d, S(s)], 'if_c'); out('qmul', [d, S(s)], 'if_nc'); return out('getqx', [d], 'if_nc'); }
          if (isC(s)) { out('qmul', [d, S(s)]); return out('getqx', [d]); }
          { const w = tmp(); out('mov', [w, d]); out('or', [w, s.r]); out('shr', [w, '#16'], '', 'wz'); out('mul', [d, s.r], 'if_z'); out('qmul', [d, s.r], 'if_nz'); return out('getqx', [d], 'if_nz'); } }
        case '+/': out('qdiv', [d, S(s)]); return out('getqx', [d]);
        case '+//': out('qdiv', [d, S(s)]); return out('getqy', [d]);
        case '/': case '//': {
          if (isImm(s) && s.imm > 0) { if (op === '/' && (s.imm & (s.imm - 1)) === 0) { const k = 31 - Math.clz32(s.imm); if (!k) return; const t = tmp(); out('mov', [t, d]); out('sar', [t, '#31']); out('shr', [t, '#' + (32 - k)]); out('add', [d, t]); return out('sar', [d, '#' + k]); }
            out('abs', [d], '', 'wc'); out('qdiv', [d, S(s)]); out(op === '/' ? 'getqx' : 'getqy', [d]); return out('neg', [d], 'if_c'); }
          const w = tmp(); out('abs', [w, S(s)], '', 'wc'); out('testb', [d, '#31'], '', 'wz'); out('abs', [d]); out('qdiv', [d, w]);
          if (op === '/') { out('getqx', [d]); return out('neg', [d], 'if_c_ne_z'); } out('getqy', [d]); return out('neg', [d], 'if_z'); }
        case 'sca': out('qmul', [d, S(s)]); return out('getqy', [d]);
        case 'scas': { const w = tmp(); out('abs', [w, S(s)], '', 'wc'); out('testb', [d, '#31'], '', 'wz'); out('abs', [d]); out('qmul', [d, w]); out('getqy', [d]); out('getqx', [w]); G.rt.add('scas'); out('mov', ['pa', d]); out('mov', ['pb', w]); out('call', ['#\\rt_scas']); return out('mov', [d, 'pa']); }
        case 'frac': out('qfrac', [d, S(s)]); return out('getqx', [d]);
        case 'rev': { if (isImm(s)) { out('rev', [d]); if ((31 - s.imm) & 31) out('shr', [d, '#' + ((31 - s.imm) & 31)]); return; } const w = tmp(); out('not', [w, S(s)]); out('rev', [d]); return out('shr', [d, w]); }
        case 'addbits': case 'addpins': { const w = tmp(); mov(w, s); out('and', [w, '#$1F']); out('shl', [w, op === 'addbits' ? '#5' : '#6']); out('and', [d, op === 'addbits' ? '#$1F' : '#$3F']); return out('or', [d, w]); }
        case '<=>': { const w = tmp(); out('cmps', [d, S(s)], '', 'wcz'); out('mov', [w, '#0']); out('mov', [w, '#1'], 'if_a'); out('neg', [w, '#1'], 'if_b'); return out('mov', [d, w]); }
        case 'and': { out('cmp', [d, '#0'], '', 'wz'); out('cmp', [reg(s), '#0'], 'if_nz', 'wz'); out('wrnz', [d]); return out('neg', [d]); }
        case 'or': { out('or', [d, S(s)], '', 'wz'); out('wrnz', [d]); return out('neg', [d]); }
        case 'xor': { const w = tmp(); out('cmp', [d, '#1'], '', 'wc'); out('wrnc', [d]); out('cmp', [reg(s), '#1'], '', 'wc'); out('wrnc', [w]); out('xor', [d, w]); return out('neg', [d]); }
      }
      if (REL[op]) { const [ins, swap, cc] = REL[op]; if (swap) { const r = reg(s); out(ins, [r, d], '', cc.endsWith('z') ? 'wz' : 'wc'); } else out(ins, [d, S(s)], '', cc.endsWith('z') ? 'wz' : 'wc'); out('wr' + cc, [d]); return out('neg', [d]); }
      err('the operator ' + op + ' is not compiled yet');
    }
    function unop(op, d, s) {
      if (op === 'fneg' || op === 'fabs') { mov(d, s); return out(op === 'fneg' ? 'bitnot' : 'bitl', [d, '#31']); }
      if (FUN[op]) { const [rt, pa] = FUN[op]; fuse(rt); mov('rt_fm', s); if (pa !== undefined) out('mov', ['pa', '#' + pa]); out('call', ['#\\rt_' + rt]); return out('mov', [d, 'rt_fm']); }
      switch (op) {
        case 'neg': return out('neg', [d, S(s)]); case 'not1': return out('not', [d, S(s)]); case 'abs': return out('abs', [d, S(s)]); case 'encod': return out('encod', [d, S(s)]); case 'decod': return out('decod', [d, S(s)]);
        case 'bmask': return out('bmask', [d, S(s)]); case 'ones': return out('ones', [d, S(s)]);
        case 'not': out('cmp', [reg(s), '#1'], '', 'wc'); out('wrc', [d]); return out('neg', [d]);
        case 'sqrt': out('qsqrt', [S(s), '#0']); return out('getqx', [d]);
        case 'qlog': out('qlog', [S(s)]); return out('getqx', [d]); case 'qexp': out('qexp', [S(s)]); return out('getqx', [d]);
      }
      err('the operator ' + op + ' is not compiled yet');
    }

    // ── an expression's value: a register or a constant. With d, the value is in d. ──
    let now = false; const evNow = e => { now = true; const o = ev(e); now = false; return o; };
    function ev(e, d) { const wasNow = now; if (e.t !== 'call') now = false; const o = ev0(e, d); now = false; if (d && o.r !== d) { mov(d, o); return { r: d }; } return o; }
    function ev0(e, d) {
      const c = C(e); if (c) return c;
      switch (e.t) {
        case 'tmpv': return { r: e.r };
        case 'field': return rd(lval(e), d);
        case 'var': case 'mem': case 'reg': {
          if (e.t === 'var' && !e.tmem && !slotOf(e.name) && !U.dat.has(e.name) && !REGS.has(e.name) && e.name !== 'send' && e.name !== 'recv' && !(e.name === 'taskhlt' && G.tasks)) {
            if (e.name === 'clkfreq' && !G.clkset) return { sym: 'clkfreq_' }; if (e.name === 'clkmode' && !G.clkset) return { sym: 'clkmode_' };
            if (e.name !== 'clkfreq' && e.name !== 'clkmode') { if (U.methods.has(e.name)) return call({ t: 'call', name: e.name, args: [], s: e.s }, d, 1)[0]; err('"' + e.s + '" is not known'); } }
          return rd(lval(e), d); }
        case 'bin': {
          if ((e.op === '==' || e.op === '<>') && structOf(e.a) && structOf(e.b)) { if (structOf(e.a).size !== structOf(e.b).size) err('the two structures differ in size'); const x = values([e.a]), y = values([e.b]), t = d || tmp();
            x.forEach((o, k) => out('cmp', [reg(o), S(y[k])], k ? 'if_z' : '', 'wz')); out(e.op === '==' ? 'wrz' : 'wrnz', [t]); out('neg', [t]); return { r: t }; }
          const cb = C(e.b), ca = C(e.a);
          if (ca && !cb && COMM.has(e.op)) return ev0({ t: 'bin', op: e.op, a: e.b, b: e.a }, d);
          if ((e.op === 'and' || e.op === 'or') && !hasFx(e.b) && !hasFx(e.a) && !ca && !cb) { /* both are read anyway */ }
          const t = d && !mentions(e.b, d) ? d : tmp(); ev(e.a, t); const m = tn; binop(e.op, t, evNow(e.b)); tn = m; return { r: t }; }
        case 'un': { const m = tn, s = ev(e.a); tn = m; const t = d || tmp(); unop(e.op, t, s); return { r: t }; }
        case 'tern': { const cv = tmp(); ev(e.c, cv); const av = hasFx(e.b) ? (() => { const t = tmp(); ev(e.a, t); return { r: t }; })() : ev(e.a); const t = d && av.r !== d && cv !== d ? d : tmp(); ev(e.b, t); out('cmp', [cv, '#0'], '', 'wz'); out('mov', [t, S(av)], 'if_nz'); return { r: t }; }
        case 'asg': return assign(e, true);
        case 'pre': case 'post': return incdec(e, true);
        case 'swap': { const o = before(e.v, e.e), nv = o.r !== undefined && !F.temps.includes(o.r) ? (() => { const t = tmp(); mov(t, o); return { r: t }; })() : o, lv = lval(e.v), old = tmp(); mov(old, rd(lv)); wr(lv, nv); return { r: old }; }
        case 'xchg': { const Ta = structOf(e.v), Tb = structOf(e.e);
          if (Ta || Tb) { if (!Ta || !Tb || Ta.size !== Tb.size) err(':=: needs two structures of one size'); const l1 = lval(e.v), l2 = lval(e.e);
            if (l1.k !== 'struct' || l2.k !== 'struct') { const x = values([e.v]), y = values([e.e]); writeCells(lval(e.v), y); writeCells(lval(e.e), x); return { imm: 0 }; }
            const a = tmp(); mov(a, l1.addr); const b = l2.addr; G.rt.add('swap'); out('mov', ['ptrb', S(b)]); out('mov', ['pa', a]); out('mov', ['pb', S({ imm: Ta.size })]); out('call', ['#\\rt_swap']); return { imm: 0 }; }
          const la = lval(e.v), x = tmp(); mov(x, rd(la)); const lb = lval(e.e), y = tmp(); mov(y, rd(lb)); wr(la, { r: y }); wr(lb, { r: x }); return { r: y }; }
        case 'addr': { const v = e.v;
          if (e.field) { // ^@variable.[bits]: type (register / byte / word / long), bits more, first bit, address - as the interpreter packs it
            const lv = lval(Object.assign({}, v, { bits: null })), t = d || tmp(); let tt, top;
            if (lv.k === 'reg') { tt = 0; top = 31; out('mov', [t, '##' + lv.r]); out('and', [t, '#$1FF']); } else if (lv.k === 'hub') { tt = lv.size === 1 ? 1 : lv.size === 2 ? 2 : 3; top = lv.size * 8 - 1; mov(t, lv.addr); out('zerox', [t, '#19']); } else err('^@ of this is not compiled yet');
            if (!v.bits) { out('or', [t, '##' + fmt(i32((tt << 30 | top << 25) >>> 0))]); return { r: t }; }
            const a = C(v.bits.a), b = v.bits.b ? C(v.bits.b) : null;
            if (a && isImm(a) && (!v.bits.b || (b && isImm(b)))) { const f = v.bits.b ? (((a.imm - b.imm) & 31) << 5 | (b.imm & 31)) : (a.imm & 0x3FF); out('or', [t, '##' + fmt(i32((tt << 30 | f << 20) >>> 0))]); return { r: t }; }
            const f = tmp(); if (v.bits.b) { const w = tmp(); ev(v.bits.a, f); mov(w, ev(v.bits.b)); out('sub', [f, w]); out('and', [f, '#31']); out('shl', [f, '#5']); out('and', [w, '#31']); out('or', [f, w]); } else { ev(v.bits.a, f); out('zerox', [f, '#9']); }
            out('shl', [f, '#20']); out('or', [t, f]); if (tt) out('or', [t, '##' + fmt(i32((tt << 30) >>> 0))]); return { r: t }; } if (v.t === 'objcon') { const Fm = findMethod(U, { obj: v.obj, name: v.name }); if (!Fm) err('@' + v.obj + '.' + v.name + ' is not a method'); if (!Fm.stub) Fm.stub = uniq('mp_' + Fm.M.name); return { sym: Fm.stub }; } if (v.t === 'mem') { const lv = lval(v); return lv.addr; } if (v.t === 'var') { const Fm = U.methods.get(v.name); if (Fm && !slotOf(v.name)) { if (!Fm.stub) Fm.stub = uniq('mp_' + Fm.M.name); return { sym: Fm.stub }; } const lv = lval(Object.assign({}, v, { bits: null })); if (lv.k !== 'hub' && lv.k !== 'struct') err('@' + v.s + ': it is kept in a register'); return lv.addr; } err('@ of this is not compiled yet'); }
        case 'ataddr': err('@@ is not needed in Spin2 and is not compiled');
        case 'str': return { sym: '@' + strLabel(e) };
        case 'look': return look(e, d);
        case 'call': { const r = call(e, d, 1); now = false; return r[0]; }
        case 'objcon': err('"' + e.obj + '.' + e.name + '" is not a constant');
        case 'trap': { const av = rtReg('rt_abort'), tr = rtReg('rt_trap'), res = L('tr'), t = d || tmp(); if (e.a.t !== 'call') err('\\ needs a method call');
          out('wrlong', [tr, 'ptra++']); out('mov', ['pa', '##' + res]); out('wrlong', ['pa', 'ptra++']); out('mov', [tr, 'ptra']);
          call(e.a, null, 0); out('mov', [av, '#0']);   // (a trapped call that returns gives 0: the interpreter's way)
          label(res); out('sub', ['ptra', '#8']); out('rdlong', [tr, 'ptra']); out('mov', [t, av]); return { r: t }; }
      }
      err('this expression is not compiled yet (' + e.t + ')');
    }
    function strLabel(e) { const bytes = []; for (const b of e.bytes) { if (typeof b === 'number') bytes.push(b); else { const v = cint(U, b.e, 'a value in a string or data list', curLn); for (let k = 0; k < b.sz; k++) bytes.push((v >>> (8 * k)) & 255); } }
      if (e.lstring) bytes.unshift(bytes.length); const key = bytes.join(','); let s = strings.find(x => x.key === key); if (!s) { s = { key, bytes, label: uniq('str_' + strings.length) }; strings.push(s); } return s.label; }
    // the value is worked out first, then the place it goes to (the interpreter's order: a[i++] := i stores the old i)
    const lvFx = v => (v.index && hasFx(v.index)) || (v.index2 && hasFx(v.index2)) || (v.addr && hasFx(v.addr)) || (v.bits && (hasFx(v.bits.a) || (v.bits.b && hasFx(v.bits.b))));
    const plainReg = v => v.t === 'var' && !v.index && !v.as && !v.bits && !v.path && !v.tmem && ((slotOf(v.name) && slotOf(v.name).k === 'reg' && (!slotOf(v.name).pt || v.rawptr)) || (!slotOf(v.name) && !U.dat.has(v.name) && (REGS.has(v.name) || v.name === 'send' || v.name === 'recv' || (v.name === 'taskhlt' && G.tasks))));
    const before = (v, e) => { let o = ev(e); if (o.r !== undefined && lvFx(v) && !F.temps.includes(o.r)) { const t = tmp(); mov(t, o); o = { r: t }; } return o; };
    function structMove(dst, src, size) { const a = tmp(); mov(a, dst); G.rt.add('move'); out('mov', ['ptrb', S(src)]); out('mov', ['pa', a]); out('mov', ['pb', S({ imm: size })]); out('call', ['#\\rt_move']); }
    function assign(e, want) {
      const Td = structOf(e.v);
      if (Td) { if (e.op) err('an operator on a whole structure'); const Ts = structOf(e.e);
        if (Ts && Ts.size !== Td.size) err('the two structures differ in size (' + Td.name + ', ' + Ts.size + ' / ' + Td.size + ' bytes)');
        if (Ts) { const ls = lval(e.e); if (ls.k === 'struct' && Td.size > 8) { const st = tmp(); mov(st, ls.addr); const ld = lval(e.v); if (ld.k === 'struct') { structMove(ld.addr, { r: st }, Td.size); return { imm: 0 }; } out('mov', ['ptrb', st]); cellsOf(ld).forEach(c => out('rdlong', [c.r, 'ptrb++'])); return { imm: 0 }; }
          const ops = cellsOf(ls).map(c => { if (c.k === 'reg') return { r: c.r }; const t = tmp(), o = rd(c, t); if (o.r !== t) mov(t, o); return { r: t }; }); writeCells(lval(e.v), ops); return { imm: 0 }; }
        writeCells(lval(e.v), values([e.e], !lvFx(e.v) && !(e.v.path || []).some(m => m.index && hasFx(m.index)) && !e.v.pstep)); return { imm: 0 }; }
      if (plainReg(e.v)) { const lv = lval(e.v); if (!e.op) { ev(e.e, lv.r); return { r: lv.r }; } const s = evNow(e.e); binop(e.op, lv.r, s); return { r: lv.r }; }
      const o = before(e.v, e.e), lv = lval(e.v);
      if (!e.op) { wr(lv, o); return want ? sized(lv, o) : o; }
      const t = tmp(); mov(t, rd(lv)); binop(e.op, t, o); wr(lv, { r: t }); return want ? sized(lv, { r: t }) : { r: t };
    }
    function incdec(e, want) {
      const lv = lval(e.v), op = e.op;
      if (op === '??') { const x = lv.k === 'reg' && !lv.base && !lv.msz ? lv.r : tmp(); if (x !== lv.r) mov(x, rd(lv)); const t = tmp(); out('xoro32', [x]); out('mov', [t, x]); if (x !== lv.r) wr(lv, { r: x }); return { r: t }; }
      if (lv.k === 'rstruct') { if (op !== '~' && op !== '~~') err('an operator on a whole structure'); for (const c of cellsOf(lv)) mov(c.r, { imm: op === '~' ? 0 : -1 }); return { imm: 0 }; }
      if (lv.k === 'struct') { if (op !== '~' && op !== '~~') err('an operator on a whole structure'); const c = tmp(), l = L('f'); out('mov', ['ptrb', S(lv.addr)]); out('rep', ['#1', S({ imm: lv.size })]); out('wrbyte', [op === '~' ? '#0' : '#$FF', 'ptrb++']); return { imm: 0 }; }
      if (op === '~' || op === '~~') { const old = want ? tmp() : null; if (old) mov(old, rd(lv)); wr(lv, { imm: op === '~' ? 0 : -1 }); return old ? { r: old } : { imm: 0 }; }
      const ins = op === '++' ? 'add' : 'sub', by = e.v.rawptr ? (() => { const pt = slotOf(e.v.name).pt; return S({ imm: pt.T ? pt.T.size : pt.size }); })() : '#1';   // [p]++ steps the pointer by what it points to
      if (lv.k === 'reg' && !lv.base && !lv.msz) { if (e.t === 'post' && want) { const t = tmp(); out('mov', [t, lv.r]); out(ins, [lv.r, by]); return { r: t }; } out(ins, [lv.r, by]); return { r: lv.r }; }
      const t = tmp(); mov(t, rd(lv)); let old = null; if (e.t === 'post' && want) { old = tmp(); out('mov', [old, t]); } out(ins, [t, by]); wr(lv, { r: t }); if (old) return { r: old }; return want ? sized(lv, { r: t }) : { r: t };
    }
    function look(e, d) {
      const t = d && !e.list.some(it => mentions(it.a, d) || (it.b && mentions(it.b, d))) && !mentions(e.sel, d) ? d : tmp(), sel = tmp(), end = L('k'); ev(e.sel, sel); const base = e.z ? 0 : 1;
      if (!e.down) { let k = base; out('mov', [t, '#0']);
        for (const it of e.list) { if (it.b) { const a = cint(U, it.a, 'a range in lookup', curLn), b = cint(U, it.b, 'a range in lookup', curLn), n = Math.abs(b - a) + 1, w = tmp(); out('mov', [w, sel]); binop('-', w, { imm: k }); out('cmp', [w, S({ imm: n })], '', 'wc'); if (b >= a) binop('+', w, { imm: a }); else { out('subr', [w, S({ imm: a })]); } out('mov', [t, w], 'if_c'); out('jmp', ['#' + end], 'if_c'); k += n; continue; }
          const c = C(it.a); if (c) { out('cmp', [sel, S({ imm: k })], '', 'wz'); if (isImm(c) && c.imm >= 0 && c.imm <= 511) out('mov', [t, S(c)], 'if_z'); else { const nx = L('k'); out('jmp', ['#' + nx], 'if_nz'); mov(t, c); out('jmp', ['#' + end]); label(nx); k++; continue; } out('jmp', ['#' + end], 'if_z'); }
          else { const nx = L('k'); out('cmp', [sel, S({ imm: k })], '', 'wz'); out('jmp', ['#' + nx], 'if_nz'); const m = tn; ev(it.a, t); tn = m; out('jmp', ['#' + end]); label(nx); } k++; }
      } else { let k = base; out('mov', [t, '#0']); const v = sel;
        for (const it of e.list) { if (it.b) { const a = cint(U, it.a, 'a range in lookdown', curLn), b = cint(U, it.b, 'a range in lookdown', curLn), n = Math.abs(b - a) + 1, w = tmp(); out('mov', [w, v]); if (b >= a) binop('-', w, { imm: a }); else out('subr', [w, S({ imm: a })]); out('cmp', [w, S({ imm: n })], '', 'wc'); out('add', [w, S({ imm: k })], 'if_c'); out('mov', [t, w], 'if_c'); out('jmp', ['#' + end], 'if_c'); k += n; continue; }
          const m = tn; const s = ev(it.a); out('cmp', [v, S(s)], '', 'wz'); tn = m; out('mov', [t, S({ imm: k })], 'if_z'); out('jmp', ['#' + end], 'if_z'); k++; } }
      label(end); return { r: t };
    }

    // ── jumps on a condition ──
    function jf(e, l) { jc(e, l, false); } function jt(e, l) { jc(e, l, true); }
    function jc(e, l, when) {
      const c = C(e); if (c && isImm(c)) { if ((c.imm !== 0) === when) out('jmp', ['#' + l]); return; }
      if (e.t === 'un' && e.op === 'not') return jc(e.a, l, !when);
      if (e.t === 'bin' && REL[e.op] && !structOf(e.a)) { let [ins, swap, cc] = REL[e.op]; const m = tn; let a, b;
        const cb = C(e.b);
        if ((e.op === '==' || e.op === '<>') && cb && isImm(cb) && cb.imm === 0) { const r = reg(ev(e.a)); out((e.op === '==') === when ? 'tjz' : 'tjnz', [r, '#' + l]); tn = m; return; }
        if (hasFx(e.b)) { const t = tmp(); ev(e.a, t); a = { r: t }; } else a = ev(e.a); b = ev(e.b);
        if (swap && isC(b)) { swap = 0; cc = cc === 'c' ? 'a' : 'be'; }
        if (swap) { const x = a; a = b; b = x; } out(ins, [reg(a), S(b)], '', cc === 'a' || cc === 'be' ? 'wcz' : cc.endsWith('z') ? 'wz' : 'wc'); out('jmp', ['#' + l], 'if_' + (when ? cc : NOTC[cc])); tn = m; return; }
      if (e.t === 'bin' && (e.op === 'and' || e.op === 'or') && (!hasFx(e.b) || opts.shortCircuit)) { const isAnd = e.op === 'and';
        if (isAnd !== when) { jc(e.a, l, when); jc(e.b, l, when); } else { const sk = L('c'); jc(e.a, sk, !when); jc(e.b, l, when); label(sk); } return; }
      if (e.t === 'bin' && e.op === '&' && !hasFx(e.b)) { const m = tn; const a = ev(e.a), b = ev(e.b); if (a.r !== undefined || b.r !== undefined) { const x = a.r !== undefined ? a : b, y = a.r !== undefined ? b : a; out('test', [x.r, S(y)], '', 'wz'); out('jmp', ['#' + l], when ? 'if_nz' : 'if_z'); tn = m; return; } tn = m; }
      const m = tn; const r = reg(ev(e)); out(when ? 'tjnz' : 'tjz', [r, '#' + l]); tn = m;
    }

    const nresOf = r => { if (r.t !== 'call') return 1; const Fc = findMethod(U, r); if (Fc) return Fc.rcells.length; if (r.nres) return r.nres; return /^(rotxy|polxy|xypol)$/.test(r.name) ? 2 : 1; };
    // ── calls ──
    const Dop = o => o.r !== undefined ? o.r : S(o);
    function call(e, d, want, raw) {
      const all = objAll(U, e), tn0 = tn;
      if (all) { if (all.some(x => !x)) err('"' + e.s + '" is not a method'); const ix = tmp(); ev(e.objIndex, ix); const vals = values(e.args), end = L('o'), rs = Array.from({ length: want }, (_, k) => k === 0 && d ? d : tmp()), keep = tn;
        all.forEach((Fx, k) => { const nx = L('o'); out('cmp', [ix, S({ imm: k })], '', 'wz'); out('jmp', ['#' + nx], 'if_nz'); tn = keep; const r = call({ t: 'call', obj: e.obj, objK: k, name: e.name, s: e.s, args: vals.map(o => o.r !== undefined ? { t: 'tmpv', r: o.r } : o.imm !== undefined ? { t: 'num', v: o.imm } : { t: 'sym', text: o.sym }) }, null, want); r.forEach((o, j) => mov(rs[j], o)); out('jmp', ['#' + end]); label(nx); });
        tn = keep; label(end); return rs.map(r => ({ r })); }
      const Fc = findMethod(U, e);
      if (!Fc) { if (e.obj) err('"' + e.s + '" is not a method');
        if (e.name === 'send') { const sr = rtReg('rt_send'), a0 = rtReg('rt_a0');
          for (const a of e.args) { tn = 0; if (a.t === 'str') { const p = rtReg('rt_sp'), l = L('s'), q = L('s'); out('mov', [p, '##@' + strLabel({ bytes: a.bytes.concat(a.bare ? [] : []) })]); label(l); out('rdbyte', [a0, p], '', 'wz'); out('jmp', ['#' + q], 'if_z'); out('add', [p, '#1']); out('call', [sr]); out('jmp', ['#' + l]); label(q); } else if (a.t === 'call' && findMethod(U, a) && !findMethod(U, a).rslots.length) call(a, null, 0); else { ev(a, a0); out('call', [sr]); } }
          return [{ imm: 0 }]; }
        if (e.name === 'recv') { out('call', [rtReg('rt_recv')]); const t = d || tmp(); out('mov', [t, rtReg('rt_a0')]); return [{ r: t }]; }
        const ps = slotOf(e.name);
        if (ps) { const ts = e.args.map(a => { const t = tmp(); ev(a, t); return t; }); const pr = reg(rd(lval({ t: 'var', name: e.name, s: e.s, index: e.index }))); ts.forEach((t, k) => out('mov', [rtReg('rt_a' + k), t])); out('call', [pr]); const nr = Math.max(want, e.nres || 0);
          return Array.from({ length: want }, (_, k) => { const t = k === 0 && d ? d : tmp(); out('mov', [t, rtReg('rt_a' + k)]); return { r: t }; }); }
        return builtin(e, d, want); }
      const np = Fc.pcells.length;
      const simple = a => { const c = C(a); if (c) return true; return a.t === 'var' && !a.index && !a.bits && !a.as && !a.typed && !!slotOf(a.name) && slotOf(a.name).k === 'reg'; };
      const anyCall = e.args.some(a => hasFx(a)); const rec = Fc === F || (reach.get(Fc) && reach.get(Fc).has(F));
      // one source for each long that goes in: a value worked out, a place to read (a structure's long), or an expression
      const srcs = [];
      for (const a of e.args) { if (a.t === 'call' && nresOf(a) > 1) { for (const r of call(a, null, nresOf(a))) srcs.push({ val: r }); continue; }
        if (structOf(a)) { const ls = lval(a), dyn = ls.k === 'struct' && ls.addr.r !== undefined; for (const c of cellsOf(ls)) { if (dyn || (anyCall && c.k !== 'reg')) { const t = tmp(), o = rd(c, t); if (o.r !== t) mov(t, o); srcs.push({ val: { r: t } }); } else srcs.push({ cell: c }); } continue; }
        srcs.push({ e: a }); }
      if (srcs.length !== np) err(Fc.M.s + ' takes ' + np + ' value' + (np === 1 ? '' : 's') + ', not ' + srcs.length);
      const ops = srcs.map((sc, k) => { const pc = Fc.pcells[k], direct = !anyCall && !rec && pc.k === 'reg';
        if (sc.val) return sc.val;
        if (sc.cell) { if (direct) { const o = rd(sc.cell, pc.r); if (o.r !== pc.r) mov(pc.r, o); return null; } if (sc.cell.k === 'reg' && !anyCall && !rec) return { r: sc.cell.r }; const t = tmp(), o = rd(sc.cell, t); if (o.r !== t) mov(t, o); return { r: t }; }
        const a = sc.e;
        if (direct && !e.args.some(x => mentions(x, pc.r))) { ev(a, pc.r); return null; }
        if (simple(a) && !anyCall) return ev(a); const t = tmp(); ev(a, t); return { r: t }; });
      const frame = rec ? F.own.concat(F.temps) : null;
      if (rec) saveFrame();
      ops.forEach((o, k) => { if (o) wr(Fc.pcells[k], o); });
      out(G.calla ? 'calla' : 'call', ['#\\' + Fc.label]);
      if (want > Fc.rcells.length) err(Fc.M.s + ' gives ' + Fc.rcells.length + ' value' + (Fc.rcells.length === 1 ? '' : 's') + ', ' + want + ' wanted');
      const res = Fc.rcells.slice(0, want).map(c => c.k === 'reg' ? { r: c.r } : rd(c));
      tn = tn0;   // (the temporaries that held the parameters are free again)
      if (rec) { // the results leave through pa/pb or temps outside the frame, then the frame comes back
        const keep = res.map((r, k) => { const x = k < 2 ? scratch[k] : (G.rx = G.rx || [], G.rx[k] = G.rx[k] || (() => { const f = G.curF; G.curF = null; const r = newReg('rt_x' + k); G.curF = f; return r; })()); out('mov', [x, r.r]); return x; });
        restoreFrame(); return keep.map((x, k) => { const t = k === 0 && d ? d : tmp(); out('mov', [t, x]); return { r: t }; }); }
      if (want && !d && !raw && !(now && want === 1)) return res.map(r => { const t = tmp(); mov(t, r); return { r: t }; });
      return res;
      function saveFrame() { F.frameSites = (F.frameSites || 0) + 1; code.push({ frame: 'save' }); }
      function restoreFrame() { code.push({ frame: 'load' }); }
    }
    // the methods of the language itself
    function builtin(e, d, want) {
      const n = e.name, a = e.args, A = k => ev(a[k]), need = c => { if (a.length !== c) err(n + '( ) takes ' + c + ' parameter' + (c === 1 ? '' : 's')); };
      const R = () => d || tmp(); const one = r => [r]; const none = () => [{ imm: 0 }];
      const pinD = k => { const o = A(k); return Dop(o); };
      switch (n) {
        case 'pinl': case 'pinlow': need(1); out('drvl', [pinD(0)]); return none();
        case 'pinh': case 'pinhigh': need(1); out('drvh', [pinD(0)]); return none();
        case 'pint': case 'pintoggle': need(1); out('drvnot', [pinD(0)]); return none();
        case 'pinf': case 'pinfloat': need(1); out('fltl', [pinD(0)]); return none();
        case 'pinw': case 'pinwrite': { need(2); const p = A(0), v = hasFx(a[1]) && p.r ? (() => { const t = tmp(); mov(t, p); return ev(a[1]); })() : A(1);
          if (isImm(p) && (p.imm >>> 6) === 0) { if (isImm(v)) out(v.imm & 1 ? 'drvh' : 'drvl', ['#' + p.imm]); else { out('testb', [v.r, '#0'], '', 'wc'); out('drvc', ['#' + p.imm]); } return none(); }
          const y = tmp(), w = tmp(), m = tmp(); mov(y, p); mov(w, v); out('ror', [y, '#6'], '', 'wc'); out('bmask', [m, y]); out('rol', [y, '#6']); out('rol', [m, y]); out('rol', [w, y]); out('setq', [m]); out('muxq', ['outa', w], 'if_nc'); out('setq', [m], 'if_c'); out('muxq', ['outb', w], 'if_c'); out('dirh', [y]); return none(); }
        case 'pinr': case 'pinread': { need(1); const p = A(0), t = R(); if (isImm(p) && (p.imm >>> 6) === 0) { out('testp', ['#' + p.imm], '', 'wc'); out('wrc', [t]); return one({ r: t }); }
          const x = tmp(); mov(x, p); out('testb', [x, '#5'], '', 'wc'); out('mov', [t, 'ina'], 'if_nc'); out('mov', [t, 'inb'], 'if_c'); out('ror', [t, x]); out('shr', [x, '#6']); out('zerox', [t, x]); return one({ r: t }); }
        case 'pinstart': { need(4); const p = reg(A(0)), m = A(1), x = A(2), y = A(3); out('fltl', [p]); out('wrpin', [S(m), p]); out('wxpin', [S(x), p]); out('wypin', [S(y), p]); out('drvl', [p]); return none(); }
        case 'pinclear': { need(1); const p = reg(A(0)); out('fltl', [p]); out('wrpin', ['#0', p]); return none(); }
        case 'wrpin': case 'wxpin': case 'wypin': { need(2); const p = A(0), v = A(1); out(n, [S(v), Dop(p)]); return none(); }
        case 'akpin': need(1); out('akpin', [pinD(0)]); return none();
        case 'rdpin': case 'rqpin': { need(1); const p = A(0), t = R(); out(n, [t, S(p)]); return one({ r: t }); }
        case 'getct': { need(0); const t = R(); out('getct', [t]); return one({ r: t }); }
        case 'getrnd': { need(0); const t = R(); out('getrnd', [t]); return one({ r: t }); }
        case 'cogid': { need(0); const t = R(); out('cogid', [t]); return one({ r: t }); }
        case 'cogstop': need(1); out('cogstop', [Dop(A(0))]); return none();
        case 'cogchk': { need(1); const t = R(); ev(a[0], t); out('cogid', [t], '', 'wc'); out('wrc', [t]); out('neg', [t]); return one({ r: t }); }
        case 'pollct': { need(1); const x = A(0), t = R(), w = tmp(); out('getct', [w]); out('cmpm', [w, S(x)], '', 'wc'); out('wrnc', [t]); out('neg', [t]); return one({ r: t }); }
        case 'waitct': { need(1); const x = A(0), w = tmp(), l = L('w'); label(l); out('getct', [w]); out('cmpm', [w, S(x)], '', 'wc'); out('jmp', ['#' + l], 'if_c'); return none(); }
        case 'waitms': case 'waitus': { need(1); const x = A(0), div = n === 'waitms' ? 1000 : 1000000;
          if (!G.clkset && isC(x)) { out('waitx', ['##(' + (x.sym !== undefined ? '(' + x.sym + ')' : x.imm) + ' * (clkfreq_ / ' + div + ')) - 6']); return none(); }
          const t = tmp(), y = tmp(); if (G.clkset) out('rdlong', [y, '#$44']); else out('mov', [y, '##clkfreq_']); out('qmul', [y, S(x)]); out('getqx', [t]); out('getqy', [y]); out('setq', [y]); out('qdiv', [t, '##' + div]); out('getqx', [t]); out('waitx', [t]); return none(); }
        case 'getms': case 'getsec': { need(0); G.rt.add('getms'); out('call', ['#\\rt_' + n]); const t = R(); out('mov', [t, 'pa']); return one({ r: t }); }
        case 'hubset': need(1); out('hubset', [Dop(A(0))]); return none();
        case 'locknew': { need(0); const t = R(); out('locknew', [t], '', 'wc'); out('bitc', [t, '#31']); return one({ r: t }); }
        case 'lockret': need(1); out('lockret', [Dop(A(0))]); return none();
        case 'lockrel': need(1); out('lockrel', [Dop(A(0))]); return none();
        case 'locktry': { need(1); const t = R(); ev(a[0], t); out('locktry', [t], '', 'wc'); out('wrc', [t]); out('neg', [t]); return one({ r: t }); }
        case 'muldiv64': { need(3); const x = A(0), y = A(1), z = A(2), t = R(), h = tmp(); out('qmul', [S(x), S(y)]); out('getqx', [t]); out('getqy', [h]); out('setq', [h]); out('qdiv', [t, S(z)]); out('getqx', [t]); return one({ r: t }); }
        case 'qsin': case 'qcos': { need(3); const rho = A(0), th = A(1), tp = A(2), t = R(), z = tmp(); mov(z, th);
          if (!(isImm(tp) && tp.imm === 0)) { const x = tmp(), l = L('q'); mov(x, tp); out('tjz', [x, '#' + l]); out('qfrac', ['#1', x]); out('getqx', [x]); out('qmul', [z, x]); out('getqx', [z]); label(l); }
          out('qrotate', [S(rho), z]); out(n === 'qsin' ? 'getqy' : 'getqx', [t]); return one({ r: t }); }
        case 'rotxy': case 'polxy': case 'xypol': { need(n === 'rotxy' ? 3 : 2); const x = A(0), y = A(1), t1 = tmp(), t2 = tmp();
          if (n === 'rotxy') { const z = A(2); out('setq', [S(y)]); out('qrotate', [S(x), S(z)]); } else out(n === 'polxy' ? 'qrotate' : 'qvector', [S(x), S(y)]); out('getqx', [t1]); out('getqy', [t2]); return [{ r: t1 }, { r: t2 }]; }
        case 'movbyts': { need(2); const t = R(); ev(a[0], t); out('movbyts', [t, S(A(1))]); return one({ r: t }); }
        case 'endianl': { need(1); const t = R(); ev(a[0], t); out('movbyts', [t, '#%%0123']); return one({ r: t }); }
        case 'endianw': { need(1); const t = R(); ev(a[0], t); out('shl', [t, '#16']); out('movbyts', [t, '#%%0123']); return one({ r: t }); }
        case 'bytefill': case 'wordfill': case 'longfill': { need(3); const sz = n === 'bytefill' ? 1 : n === 'wordfill' ? 2 : 4; const pt = tmp(); mov(pt, A(0)); const v0 = A(1), v = isImm(v0) && v0.imm >= 0 && v0.imm <= 511 ? S(v0) : (() => { const t = tmp(); mov(t, v0); return t; })(), c = tmp(), l = L('f'); mov(c, A(2)); out('mov', ['ptrb', pt]); out('tjz', [c, '#' + l]); out('rep', ['#1', c]); out(WR[sz], [v, 'ptrb++']); label(l); return none(); }
        case 'bytemove': case 'wordmove': case 'longmove': { need(3); const sz = n === 'bytemove' ? 1 : n === 'wordmove' ? 2 : 4; const dst = tmp(), c = tmp(); mov(dst, A(0)); const src = A(1); mov(c, A(2)); if (sz > 1) out('shl', [c, '#' + log2(sz)]); G.rt.add('move'); out('mov', ['pa', dst]); out('mov', ['ptrb', S(src)]); out('mov', ['pb', c]); out('call', ['#\\rt_move']); return none(); }
        case 'getregs': case 'setregs': { need(3);   // GETREGS / SETREGS(hub, register, count): a block of registers out to the hub, or in from it
          const ca = C(e.args[1]), cn = C(e.args[2]); if (n === 'setregs' && ca && isImm(ca)) { const lo = ca.imm, hi = cn && isImm(cn) ? lo + cn.imm : lo + 1; if (lo < 0x1F0 && hi > 0x120 && !(lo >= 0x1D8 && hi <= 0x1E0)) err('SETREGS into $' + lo.toString(16).toUpperCase() + '..$' + (hi - 1).toString(16).toUpperCase() + ': $120..$1D7 are the Spin2 interpreter\'s own, and here the compiler\'s; a local is reached by its name, not as $1E0..$1EF'); }
          const h = tmp(), a = tmp(), c = tmp(), l = L('g'); mov(h, A(0)); mov(a, A(1)); mov(c, A(2)); out('mov', ['ptrb', h]); out('mov', ['pa', a]); out('mov', ['pb', c]); out('tjz', ['pb', '#' + l]); out('sub', ['pb', '#1']); out('setq', ['pb']); out('altd', ['pa']); out(n === 'getregs' ? 'wrlong' : 'rdlong', ['0-0', 'ptrb']); label(l); return none(); }
        case 'getcrc': { need(3);   // GETCRC(address, polynomial, count): all ones over the polynomial's width, then each byte's bits from the top by two CRCNIBs
          const p = tmp(), c = tmp(), y = tmp(), crc = R(), l = L('c'), x = L('c'); mov(p, A(0)); mov(y, A(1)); mov(c, A(2)); out('mov', ['ptrb', p]); out('encod', [crc, y]); out('bmask', [crc, crc]); out('tjz', [c, '#' + x]); label(l); out('rdbyte', ['pa', 'ptrb++']); out('shl', ['pa', '#24']); out('setq', ['pa']); out('crcnib', [crc, y]); out('crcnib', [crc, y]); out('djnz', [c, '#' + l]); label(x); return one({ r: crc }); }
        case 'strsize': { need(1); G.rt.add('strsize'); out('mov', ['ptrb', S(A(0))]); out('call', ['#\\rt_strsize']); const t = R(); out('mov', [t, 'pa']); return one({ r: t }); }
        case 'strcomp': { need(2); G.rt.add('strcomp'); const x = A(0), y = A(1); out('mov', ['pa', S(x)]); out('mov', ['ptrb', S(y)]); out('call', ['#\\rt_strcomp']); const t = R(); out('mov', [t, 'pa']); return one({ r: t }); }
        case 'strcopy': { need(3); G.rt.add('strcopy'); const x = A(0), y = A(1), z = A(2); out('mov', ['pa', S(x)]); out('mov', ['ptrb', S(y)]); out('mov', ['pb', S(z)]); out('call', ['#\\rt_strcopy']); return none(); }
        case 'coginit': { need(3); const cg = tmp(); mov(cg, A(0)); const ad = A(1), pt = A(2); out('setq', [S(pt)]); out('coginit', [cg, S(ad)], '', 'wc'); out('neg', [cg, '#1'], 'if_c'); return one({ r: cg }); }
        case 'cogspin': { need(3); const m = a[1]; if (m.t !== 'call' && !(m.t === 'var' && U.methods.has(m.name))) err('cogspin( ) needs a method'); const mc = m.t === 'call' ? m : { t: 'call', name: m.name, args: [], s: m.s }; const Fc = findMethod(U, mc); if (!Fc) err('cogspin( ) needs a method of this program');

          const vals = values(mc.args).map(o => reg(o)); if (vals.length !== Fc.pcells.length) err(Fc.M.s + ' takes ' + Fc.pcells.length + ' value' + (Fc.pcells.length === 1 ? '' : 's') + ', not ' + vals.length);
          const site = { label: uniq('spin_' + Fc.M.name), Fc, n: vals.length }; G.sites.push(site); const cg = tmp(), w = L('s'), pt = tmp(); const st = A(2); mov(cg, A(0)); out('mov', [pt, '##@' + site.label]);
          label(w); out('rdlong', ['pa', pt], '', 'wz'); out('jmp', ['#' + w], 'if_nz'); out('wrlong', [S(st), '##@' + site.label + ' + 4']); vals.forEach((t, k) => out('wrlong', [t, '##@' + site.label + ' + ' + (8 + 4 * k)])); out('wrlong', ['##@' + site.label + '_go', pt]);
          out('setq', [pt]); out('coginit', [cg, '#0'], '', 'wc'); out('neg', [cg, '#1'], 'if_c'); out('wrlong', ['#0', pt], 'if_c'); return one({ r: cg }); }
        case 'tasknext': need(0); out('call', ['#\\rt_tasknext']); return none();
        case 'taskid': { need(0); const t = R(); out('not', [t, 'rt_tnum']); out('and', [t, '#$1F']); return one({ r: t }); }
        case 'taskchk': { need(1); mov('pa', A(0)); out('call', ['#\\rt_taskchk']); const t = R(); out('mov', [t, 'pa']); return one({ r: t }); }
        case 'taskstop': case 'taskhalt': case 'taskcont': { need(1); mov('pa', A(0)); out('mov', ['pb', '#' + (n === 'taskstop' ? 0 : n === 'taskhalt' ? 1 : 2)]); out('call', ['#\\rt_taskctl']); return none(); }
        case 'taskspin': { need(3); const m = a[1]; if (m.t !== 'call' && !(m.t === 'var' && U.methods.has(m.name))) err('taskspin( ) needs a method'); const mc = m.t === 'call' ? m : { t: 'call', name: m.name, args: [], s: m.s }; const Fc = findMethod(U, mc); if (!Fc || objAll(U, mc)) err('taskspin( ) needs a method of this program');
          // the parameters and the stack are worked out, the task this cog was running is put away, and the new task starts at once (as the interpreter does it)
          const vals = values(mc.args); if (vals.length !== Fc.pcells.length) err(Fc.M.s + ' takes ' + Fc.pcells.length + ' value' + (Fc.pcells.length === 1 ? '' : 's'));
          const sp = hold(), res = hold(), none_ = L('tn'), back = L('tb'); ev(a[2], sp); mov('pa', A(0)); out('call', ['#\\rt_tnew']); out('jmp', ['#' + none_], 'if_c');
          out('not', [res, 'pa']); out('and', [res, '#$1F']); out('mov', ['rt_tw', '##' + back]); out('call', ['#\\rt_tsave']);
          out('mov', ['rt_tnum', 'pa']); out('bith', ['rt_tena', 'pa']); out('bitl', ['rt_thlt', 'pa']); out('mov', ['ptra', sp]); out('mov', ['rt_trap', '#0']);
          vals.forEach((o, k) => wr(Fc.pcells[k], o)); out('calla', ['#\\' + Fc.label]); code[code.length - 1].keep = true; out('jmp', ['#\\rt_taskret']);
          label(none_); out('neg', [res, '#1']); label(back); return one({ r: res }); }
        case 'call': { need(1); const w = reg(A(0)); if (G.calla) { const sv = hold(); out('mov', [sv, 'ptra']); out('call', [w]); out('mov', ['ptra', sv]); } else out('call', [w]); return none(); }   // (the code called may use ptra, as under the interpreter)
        case 'regload': case 'regexec': { need(1); out('mov', ['ptrb', S(A(0))]); out('rdword', ['pa', 'ptrb++']); out('rdword', ['pb', 'ptrb++']); out('setq', ['pb']); out('altd', ['pa']); out('rdlong', ['0-0', 'ptrb++']);
          if (n === 'regexec') { if (G.calla) { const sv = hold(); out('mov', [sv, 'ptra']); out('call', ['pa']); out('mov', ['ptra', sv]); } else out('call', ['pa']); } return none(); }
        case 'float': case 'round': case 'trunc': case 'nan': { need(1); fuse(n); mov('rt_fm', A(0)); out('call', ['#\\rt_' + n]); const t = R(); out('mov', [t, 'rt_fm']); return one({ r: t }); }
        case 'clkset': { need(2); const m = reg(A(0)), f = A(1), t = tmp(); out('mov', [t, m]); out('andn', [t, '#3']); out('hubset', [t]); out('waitx', ['##20_000_000 / 100']); out('hubset', [m]); out('wrlong', [m, '#$40']); out('wrlong', [S(f), '#$44']); return none(); }
      }
      err(e.s + '( ) is not compiled yet');
    }

    // ── statements ──
    function stmts(body) { for (const st of body) stmt(st); }
    function note(st, text) { curLn = G.curLn = st.ln; code.push({ src: text || st.text, ln: st.ln }); }
    function stmt(st) {
      tn = 0; curLn = G.curLn = st.ln;
      switch (st.s) {
        case 'expr': { note(st); const e = st.e;
          if (e.t === 'asg') assign(e, false); else if (e.t === 'pre' || e.t === 'post') incdec(e, false); else if (e.t === 'call') call(e, null, 0);
          else if (e.t === 'var' && U.methods.has(e.name) && !slotOf(e.name)) call({ t: 'call', name: e.name, args: [], s: e.s }, null, 0); else if (e.t === 'swap') ev(e); else ev(e); return; }
        case 'multi': { note(st);
          const vals = values(st.rhs), take = st.lhs.map(l => l.t === 'skip' ? (l.type ? TofSkip(l.type).nl : 1) : structOf(l) ? structOf(l).nl : 1), total = take.reduce((a, b) => a + b, 0);
          if (vals.length !== total) err('there ' + (total === 1 ? 'is 1 place' : 'are ' + total + ' places') + ' for ' + vals.length + ' value' + (vals.length === 1 ? '' : 's'));
          let at = total; for (let k = st.lhs.length - 1; k >= 0; k--) { at -= take[k]; const l = st.lhs[k]; if (l.t === 'skip') continue; if (structOf(l)) writeCells(lval(l), vals.slice(at, at + take[k])); else wr(lval(l), vals[at]); } return; }
        case 'if': { // an arm whose condition is a constant is taken out: never true - gone; always true - it is the ELSE, what follows is gone
          { const arms = []; let other = st.other, otherLn = st.otherLn, cut = false; for (const arm of st.arms) { const c = C(arm.c); if (c && isImm(c)) { if ((c.imm !== 0) === !arm.not) { other = arm.body; otherLn = arm.ln; cut = true; break; } cut = true; continue; } arms.push(arm); }
            if (cut) { if (!arms.length) { if (other) { code.push({ src: st.text + "   (always so)", ln: st.ln }); stmts(other); } return; } st = Object.assign({}, st, { arms, other, otherLn }); } }
          const end = L('e'); st.arms.forEach((arm, k) => { tn = 0; note(arm, arm.text); const nx = L('i'); jc(arm.c, nx, !!arm.not); stmts(arm.body); const last = k === st.arms.length - 1 && !st.other; if (!last) out('jmp', ['#' + end]); label(nx); });
          if (st.other) { code.push({ src: 'else', ln: st.otherLn }); stmts(st.other); } label(end); return; }
        case 'repeat': return repeat(st);
        case 'case': { note(st); const v = hold(); ev(st.e, v); const end = L('e'), labs = st.arms.map(() => L('a')), oth = L('o');
          st.arms.forEach((arm, k) => { for (const m of arm.m) { tn = 0; if (m.b) { const a = C(m.a), b = C(m.b); if (a && b && isImm(a) && isImm(b)) { const lo = Math.min(a.imm, b.imm), hi = Math.max(a.imm, b.imm), t = tmp(); out('mov', [t, v]); binop('-', t, { imm: lo }); out('cmp', [t, S({ imm: hi - lo + 1 })], '', 'wc'); out('jmp', ['#' + labs[k]], 'if_c'); }
                else { const t1 = reg(ev(m.a)), nx = L('n'); out('cmps', [v, t1], '', 'wc'); out('jmp', ['#' + nx], 'if_c'); out('cmps', [reg(ev(m.b)), v], '', 'wc'); out('jmp', ['#' + labs[k]], 'if_nc'); label(nx); } }
              else { const s = ev(m.a); out('cmp', [v, S(s)], '', 'wz'); out('jmp', ['#' + labs[k]], 'if_z'); } } });
          out('jmp', ['#' + (st.other ? oth : end)]);
          st.arms.forEach((arm, k) => { label(labs[k]); code.push({ src: arm.text, ln: arm.ln }); stmts(arm.body); out('jmp', ['#' + end]); });
          if (st.other) { label(oth); code.push({ src: 'other:', ln: st.ln }); stmts(st.other); } label(end); return; }
        case 'next': case 'quit': { note(st); if (!loops.length) err(st.s + ' outside a loop'); const lp = loops[loops.length - 1]; out('jmp', ['#' + (st.s === 'next' ? lp.next : lp.quit)]); if (st.s === 'next') lp.usedNext = true; return; }
        case 'return': { note(st);
          if (st.e.length && (F.rslots.some(s => s.T) || st.e.some(x => structOf(x)))) { const vals = values(st.e); if (vals.length !== F.rcells.length) err('return gives ' + vals.length + ' values; ' + M.s + ' has ' + F.rcells.length); vals.forEach((o, k) => wr(Object.assign({}, F.rcells[k], { stage: false }), o)); out('jmp', ['#.ret']); F.usesRet = true; return; }
          if (st.e.length > F.rslots.length && !(st.e.length === 1 && !F.rslots.length)) err('return gives ' + st.e.length + ' values; ' + M.s + ' has ' + F.rslots.length);
          if (st.e.length === 1 && st.e[0].t === 'call' && F.rslots.length > 1 && nresOf(st.e[0]) > 1) { const rs = call(st.e[0], null, F.rslots.length); const ts = rs.map(r => { const t = tmp(); mov(t, r); return t; }); ts.forEach((t, k) => wr(slotLv(F.rslots[k]), { r: t })); }
          else if (st.e.length === 1 && F.rslots.length) { const s = F.rslots[0]; if (s.k === 'reg') ev(st.e[0], s.r); else wr(slotLv(s), ev(st.e[0])); }
          else if (F.rslots.length) { const ts = st.e.map(x => { const t = tmp(); ev(x, t); return t; }); ts.forEach((t, k) => wr(slotLv(F.rslots[k]), { r: t })); }
          else if (st.e.length) ev(st.e[0]);
          out('jmp', ['#.ret']); F.usesRet = true; return; }
        case 'abort': { note(st); const av = rtReg('rt_abort'), tr = rtReg('rt_trap'), l = L('ab'); if (st.e) ev(st.e, av); else out('mov', [av, '#0']);
          out('tjnz', [tr, '#' + l]); out('cogid', ['pa']); out('cogstop', ['pa']); label(l); out('mov', ['ptra', tr]); out('rdlong', ['pa', 'ptra[-1]']); out('jmp', ['pa']); return; }
        case 'debug': return debug(st);
        case 'inline': return inline(st);
      }
      err('this statement is not compiled yet');
    }
    const slotLv = s => s.k === 'reg' ? { k: 'reg', r: s.r } : { k: 'hub', size: s.size, addr: { sym: '@' + s.label } };
    function repeat(st) {
      if (!st.again) note(st); const top_ = L('r'), next = L('n'), quit = L('q'), lp = { next, quit }; loops.push(lp);
      if (st.kind === 'forever') { label(top_); stmts(st.body); label(next); out('jmp', ['#' + top_]); }
      else if (st.kind === 'pre') { label(next); tn = 0; jc(st.c, quit, !!st.until); stmts(st.body); out('jmp', ['#' + next]); }
      else if (st.kind === 'post') { label(top_); stmts(st.body); label(next); tn = 0; curLn = G.curLn = st.postLn; code.push({ src: st.postText, ln: st.postLn }); jc(st.c, top_, !st.until); }
      else if (st.kind === 'count' && st.v) { loops.pop(); const n = C(st.n); return repeat({ s: 'repeat', kind: 'from', v: st.v, from: { t: 'num', v: 0 }, to: n && isImm(n) ? { t: 'num', v: n.imm - 1 } : { t: 'bin', op: '-', a: st.n, b: { t: 'num', v: 1 } }, body: st.body, ln: st.ln, text: st.text, again: true }); }
      else if (st.kind === 'count') { const n = C(st.n); const c = hold(); let iv = null;
        if (n && isImm(n) && n.imm === 0) { loops.pop(); return; }
        ev(st.n, c); if (st.v) { iv = lval(st.v); if (iv.k !== 'reg' || iv.base) err('repeat ... with needs a plain variable'); out('mov', [iv.r, '#0']); }
        if (!(n && isImm(n))) out('tjz', [c, '#' + quit]);
        label(top_); stmts(st.body); label(next); if (iv) out('add', [iv.r, '#1']); out('djnz', [c, '#' + top_]); }
      else { // repeat v from a to b step s: evaluated once; the direction is from a and b; the body runs at least once
        const cf = C(st.from), ct = C(st.to), cs = st.step ? C(st.step) : { imm: 1 };
        const lv = lval(st.v); const direct = lv.k === 'reg' && !lv.base; const x = direct ? lv.r : hold();
        const W = direct ? findWalks(st) : []; for (const w of W) w.reg = hold();
        const scaled = (r, n) => { if (n === 2 || n === 4 || n === 8 || n === 16) out('shl', [r, '#' + (31 - Math.clz32(n))]); else if (n !== 1) binop('*', r, { imm: n }); };
        const wStart = () => { for (const w of W) { out('mov', [w.reg, x]); scaled(w.reg, w.size); out('add', [w.reg, '##@' + w.slot.label]); walks.push(w); } };
        if (cf && ct && cs && isImm(cf) && isImm(ct) && isImm(cs)) { const up = ct.imm >= cf.imm, step = Math.abs(cs.imm);
          mov(x, cf); if (!direct) wr(lv, { r: x }); wStart(); label(top_); stmts(st.body); label(next); tn = 0; if (!direct) mov(x, rd(lv)); for (const w of W) binop(up ? '+' : '-', w.reg, { imm: step * w.size });
          // a count that ends exactly on zero steps: djnz would do, but the variable must hold its values
          binop(up ? '+' : '-', x, { imm: step }); if (!direct) wr(lv, { r: x });
          const lim = ct.imm; out('cmps', up ? [x, S({ imm: lim })] : [x, S({ imm: lim })], '', 'wcz'); out('jmp', ['#' + top_], up ? 'if_be' : 'if_ae'); }
        else { const to = hold(), dl = hold(); ev(st.to, to); if (st.step) { ev(st.step, dl); out('abs', [dl]); } else out('mov', [dl, '#1']);
          ev(st.from, x); out('cmps', [to, x], '', 'wc'); out('neg', [dl], 'if_c'); if (!direct) wr(lv, { r: x });
          for (const w of W) { if (w.size === 1) w.step = dl; else { w.step = hold(); out('mov', [w.step, dl]); scaled(w.step, w.size); } } wStart();
          label(top_); stmts(st.body); label(next); tn = 0; if (!direct) mov(x, rd(lv)); out('add', [x, dl]); for (const w of W) out('add', [w.reg, w.step]); if (!direct) wr(lv, { r: x });
          out('testb', [dl, '#31'], '', 'wz'); out('cmps', [to, x], 'if_nz', 'wc'); out('cmps', [x, to], 'if_z', 'wc'); out('jmp', ['#' + top_], 'if_nc'); }
        for (const w of W) walks.splice(walks.indexOf(w), 1); }
      label(quit); loops.pop();
    }
    // DEBUG( ): every value is worked out into a register and the statement goes into the PASM as it is
    function debug(st) {
      note(st); const raw = st.raw; const m = /^debug\s*(\[[^\]]*\])?\s*\(/i.exec(raw); if (!m) { if (/^debug\s*$/i.test(raw)) { code.push({ raw: 'debug' }); return; } err('this debug statement cannot be read'); }
      const body = raw.slice(m[0].length, raw.lastIndexOf(')')); let i = 0, n = 0; const items = []; let prevVal = false;
      const P2 = require('./parse.js');
      const value = t => { t = t.trim(); const rg = /^#\s*([a-z_]\w*)$/i.exec(t); if (rg) return '#' + (U.dat.has(rg[1].toLowerCase()) ? U.dat.get(rg[1].toLowerCase()).name : rg[1]);   // #name: a DAT register's address
        const X = P2.Ex(P2.tokens(t, st.ln), st.ln, M.scope || null); const e = X.expr(); if (!X.done()) err('debug: cannot read "' + t + '"'); roots(e); const c = C(e); if (c) return '#' + (c.sym !== undefined ? c.sym : c.imm);
        tn = 0; while (G.dbg.length <= n) { const f = G.curF; G.curF = null; G.dbg.push(newReg('dbg_' + G.dbg.length)); G.curF = f; } const r = G.dbg[n++]; ev(e, r); return r; };
      const group = () => { // at '(' : the arguments' texts; i is left after the ')'
        let depth = 0, start = i + 1, parts = [], j = i + 1, q = false;
        for (; j < body.length; j++) { const ch = body[j]; if (q) { if (ch === '"') q = false; continue; } if (ch === '"') q = true; else if (ch === '(' || ch === '[') depth++; else if (ch === ')' || ch === ']') { if (!depth) break; depth--; } else if (ch === ',' && !depth) { parts.push(body.slice(start, j)); start = j + 1; } }
        parts.push(body.slice(start, j)); i = j + 1; return parts.map(p => p.trim()).filter(p => p); };
      while (i < body.length) { const ch = body[i];
        if (ch === ' ' || ch === ',') { i++; continue; }
        if (ch === '"') { const j = body.indexOf('"', i + 1); items.push(body.slice(i, j + 1)); i = j + 1; prevVal = false; continue; }
        if (ch === '`') { // a display's text: it runs to the end; the values in `(..) and `cmd(..) come from registers
          let s = ''; for (; i < body.length;) { const c2 = body[i]; if (c2 === '`') { s += c2; i++; const mm = /^[a-z_0-9$%.#?]*\(/i.exec(body.slice(i)); if (mm) { s += mm[0].slice(0, -1); i += mm[0].length - 1; s += '(' + group().map(value).join(', ') + ')'; } continue; } s += c2; i++; }
          items.push(s); break; }
        const mm = /^([a-z_][a-z_0-9]*)\s*\(/i.exec(body.slice(i));
        if (mm) { const cmd = mm[1].toLowerCase(); i += mm[0].length - 1; const args = group();
          if (/^(zstr|lstr|fdec|udec|sdec|uhex|shex|ubin|sbin|bool)/.test(cmd)) { const named = !cmd.endsWith('_'), base = named ? cmd + '_' : cmd, per = /^(lstr)|_array_?$/.test(cmd) ? 2 : 1;
            for (let k = 0; k < args.length; k += per) { const ops = args.slice(k, k + per).map(value); if (named && !args[k].includes('"')) items.push('"' + (prevVal ? ', ' : '') + args[k] + ' = "'); items.push(base + '(' + ops.join(', ') + ')'); prevVal = true; } }
          else { items.push(cmd + '(' + args.map(value).join(', ') + ')'); }
          continue; }
        const j = (() => { let k = i; while (k < body.length && body[k] !== ',') k++; return k; })(); const t = body.slice(i, j).trim(); i = j;
        if (t) { const X = P2.Ex(P2.tokens(t, st.ln), st.ln, M.scope || null); const e = X.expr(), c = C(e); if (!c) err('debug: "' + t + '" is not a constant'); items.push(c.sym !== undefined ? c.sym : String(c.imm)); prevVal = false; } }
      code.push({ raw: raw.slice(0, m[0].length) + items.join(', ') + ')' });
    }
    function inline(st) {
      code.push({ src: '(inline PASM)', ln: st.ln });
      const map = new Map(); let blk = null, nl = 0, first = null;
      if (F.forceHub) { let off = 0; for (const [k, s] of F.slots) { if (first === null) first = s.label; if (off % 4 === 0 && off / 4 < 16) map.set(k, off / 4); off += s.size * s.count; } nl = Math.min(16, Math.ceil(off / 4)); if (nl) { if (!F.inlBlk) { F.inlBlk = newReg((U.prefix || '') + M.name + '_inl', 0, nl); F.own.push(F.inlBlk); } blk = F.inlBlk; for (const [k, v] of map) map.set(k, v ? blk + ' + ' + v : blk); out('setq', ['#' + (nl - 1)]); out('rdlong', [blk, '##@' + first]); } }
      else for (const [k, s] of F.slots) if (s.k === 'reg' || s.k === 'rarr' || s.k === 'rblk') map.set(k, s.r);
      for (const [k, s] of U.vars) if (!map.has(k) && s.k === 'reg') map.set(k, s.r);
      const body = st.lines.slice(1, /^\s*end\b/i.test(st.lines[st.lines.length - 1]) ? -1 : undefined);
      const cons = w => { const lw = w.toLowerCase(); if (map.has(lw)) return map.get(lw); if (lw === 'taskhlt' && G.tasks) return 'rt_thlt';  if (U.prefix && U.con.has(lw)) { const c = cnum(U, { t: 'var', name: lw, s: w }); if (c) return c.t === 'num' ? '(' + c.v + ')' : '(' + c.text + ')'; } if (U.prefix && U.dat.has(lw)) return U.dat.get(lw).name; return w; };
      // THE BLOCK IS A ROUTINE OF ITS OWN: an ORG block lies in the cog (its author counts on that: two clocks an instruction,
      // data and code that registers can reach), an ORGH block in the hub; the method calls it from wherever it lies itself.
      const orgh = /^\s*orgh\b/i.test(st.lines[0]), name = uniq((U.prefix || '') + M.name + '_asm'), DIRW = /^(byte|word|long|res|file|org|orgh|orgf|fit|alignw|alignl|if_\w+|_ret_|debug|ditto)$/i, own = new Map();
      for (const ln of body) { const w = (/^\s*([a-z_]\w*)/i.exec(ln.replace(/'.*/, '')) || [])[1]; if (w && !DIRW.test(w) && !isMnemonic(w) && !map.has(w.toLowerCase())) own.set(w.toLowerCase(), uniq(name + '_' + w)); }   // its own labels are its own
      const sizes = t => structNums(U, t.replace(/sizeof\s*\(\s*([a-z_]\w*)\s*\)/gi, (m, a) => { const sl = F.slots.get(a.toLowerCase()); return sl && (sl.T || sl.pt) ? String(cnum(U, { t: 'sizeof', name: a.toLowerCase(), s: a }, F).v) : m; }));
      // the address on the ORG line (and a limit after it), and what the block names by plain number or beyond its own end
      const P2 = require('./parse.js');
      const head = st.lines[0].replace(/'.*/, '').replace(/^\s*orgh?\b/i, '').trim(); let addr = 0, limit = 0x120;
      if (head && !orgh) { const num = t => { const X = P2.Ex(P2.tokens(t, st.ln), st.ln, M.scope || null); const c = C(X.expr()); if (!c || !isImm(c)) err('ORG: "' + t.trim() + '" is not a constant'); return c.imm; }; const parts = head.split(','); addr = num(parts[0]); if (parts[1]) limit = num(parts[1]); }
      const pre = body.map(ln => { const cm = ln.replace(/"[^"]*"/g, m => ' '.repeat(m.length)).indexOf("'"); return [sizes(cm >= 0 ? ln.slice(0, cm) : ln), cm >= 0 ? ln.slice(cm) : '']; });
      const longsOf = codePart => { const mres = /^\s*(?:\.?\w+\s+)?(long|res|byte|word)\b(.*)$/i.exec(codePart); if (mres && /^res$/i.test(mres[1])) { if (!mres[2].trim()) return 1; try { const X = P2.Ex(P2.tokens(mres[2], st.ln), st.ln, M.scope || null); const c = C(X.expr()); return c && isImm(c) ? c.imm : 1; } catch (e) { return 1; } }
        return mres ? 1 + (mres[2].match(/,/g) || []).length + [...mres[2].matchAll(/\[\s*(\d+)\s*\]/g)].reduce((n, m) => n + +m[1], 0) : codePart.trim() ? 1 + (codePart.match(/##/g) || []).length : 0; };
      let size = 1, maxAbs = 0, ext = 0; const offs = new Map(), numv = t => { t = t.replace(/_/g, ''); return t[0] === '$' ? parseInt(t.slice(1), 16) : t[0] === '%' ? parseInt(t.slice(1), 2) : parseInt(t, 10); };
      for (const [codePart] of pre) { const w = (/^\s*([a-z_]\w*)/i.exec(codePart) || [])[1]; if (w && own.has(w.toLowerCase())) offs.set(w.toLowerCase(), size - 1); size += longsOf(codePart); }
      for (const [codePart] of pre) { const t = codePart.replace(/"[^"]*"/g, '""'); let w = t.trim().split(/\s+/), k = 0; if (w[k] && own.has(w[k].toLowerCase())) k++; if (w[k] && /^(if_\w+|_ret_)$/i.test(w[k])) k++; if (!w[k] || !isMnemonic(w[k]) || DIRW.test(w[k])) continue;
        for (const op of w.slice(k + 1).join(' ').split(',')) { const m = /^\s*(\$[0-9a-f_]+|%[01_]+|\d[\d_]*)\s*(?:$|w[cz]|wcz|and[cz]|or[cz]|xor[cz])/i.exec(op); if (m) { const v = numv(m[1]); if (v >= 0x1E0 && v < 0x1F0) err('the inline code names a local by its register number ($' + v.toString(16).toUpperCase() + '): here a local is reached by its name'); if (v >= 0x120 && v < 0x1D8) err('the inline code names register $' + v.toString(16).toUpperCase() + ' by number: $120..$1D7 are the Spin2 interpreter\'s own, and here the compiler\'s' + (v === 0x1CC ? ' (TASKHLT, $1CC under the interpreter, is reached by its name only)' : '')); if (v < 0x120) maxAbs = Math.max(maxAbs, v + 1); } }
        for (const m of t.matchAll(/\b([a-z_]\w*)\s*\+\s*(\$[0-9a-f_]+|\d[\d_]*)/gi)) if (offs.has(m[1].toLowerCase())) ext = Math.max(ext, offs.get(m[1].toLowerCase()) + numv(m[2]) + 1); }
      const fixed = !orgh && (head !== '' || maxAbs > 0), loaded = !orgh && (G.safe || fixed);
      const lines = []; let resAt = -1;
      for (let [codePart, rest] of pre) {
        // (RES takes registers without filling them. In a block that stays in the cog's image it is zeros that are loaded)
        if (/^\s*(?:[a-z_.]\w*\s+)?res\b/i.test(codePart)) { if (loaded) { if (resAt < 0) resAt = lines.length; } else codePart = codePart.replace(/^(\s*(?:[a-z_.]\w*\s+)?)res\b[ \t]*(.*?)\s*$/i, (m, a, n) => a + 'long    0[' + (n.trim() || '1') + ']'); } else if (codePart.trim()) resAt = -1;
        lines.push(codePart.replace(/"[^"]*"|[a-z_][a-z_0-9]*/gi, w => w[0] === '"' ? w : own.has(w.toLowerCase()) ? own.get(w.toLowerCase()) : cons(w)) + rest); }
      const what = M.s + (U.prefix ? ' (' + U.prefix.slice(0, -1) + ')' : '');
      if (loaded) { const top = Math.max(addr + size, addr + ext, maxAbs); if (addr + size > limit) err('the inline ORG code is ' + size + ' longs from $' + addr.toString(16).toUpperCase() + ': it does not fit below $' + limit.toString(16).toUpperCase());
        if (resAt >= 0) lines.splice(resAt, 0, name + '_r');   // (the RET that ends the block is loaded where its last RES run begins, as PNut lays it)
        G.inl.push({ name, lines, size, orgh, F, pure: false, what, loaded: true, addr, top, resLabel: resAt >= 0 ? name + '_r' : null });
        out('setq', ['#(@' + name + '_e - @' + name + ') / 4 - 1']); out('rdlong', [name, '##@' + name]); out('call', ['#\\' + name]); }
      else { if (ext > size) { lines.push('                long    0[' + (ext - size) + "]                         ' (the block reaches this far beyond its end)"); size = ext; }
        G.inl.push({ name, lines, size, orgh, F, pure: !lines.some(l => /^\s*(?:[a-z_.]\w*\s+)?(long|word|byte|res|file)\b/i.test(l.replace(/'.*/, ''))), what }); out('call', ['#\\' + name]); }
      if (blk) { out('setq', ['#' + (nl - 1)]); out('wrlong', [blk, '##@' + first]); }
    }

    // the locals that may be read before the method assigns them (a careful walk: what is not surely assigned counts as read)
    function readFirst() {
      const loc = new Map(M.locals.map(v => [v.name, v])), need = new Set();
      const plain = v => v && v.t === 'var' && loc.has(v.name) && !v.index && !v.bits && !v.as && !v.path && !v.pstep && (!v.typed || v.rawptr) && !loc.get(v.name).count;
      const use = (e, A) => { if (!e || typeof e !== 'object') return; if (e.t === 'asg' && !e.op && plain(e.v)) { use(e.e, A); A.add(e.v.name); return; } walkE(e, x => { if (x.t === 'var' && loc.has(x.name) && !A.has(x.name)) need.add(x.name); }); };
      const run = (body, A) => { for (const st of body) {
        if (st.s === 'expr') use(st.e, A);
        else if (st.s === 'multi') { for (const x of st.rhs) use(x, A); for (const l of st.lhs) { if (l.t === 'skip') continue; if (plain(l)) A.add(l.name); else use(l, A); } }
        else if (st.s === 'if') { let inter = null, cA = A; for (const arm of st.arms) { use(arm.c, cA); cA = new Set(cA); const B = new Set(cA); run(arm.body, B); inter = inter ? new Set([...inter].filter(x => B.has(x))) : B; }
          if (st.other) { const B = new Set(cA); run(st.other, B); for (const x of inter) if (B.has(x)) A.add(x); } }
        else if (st.s === 'repeat') { if (st.kind === 'count') { use(st.n, A); if (st.v) { if (plain(st.v)) A.add(st.v.name); else use(st.v, A); } }
          else if (st.kind === 'from') { use(st.from, A); use(st.to, A); use(st.step, A); if (plain(st.v)) A.add(st.v.name); else use(st.v, A); }
          else if (st.kind === 'pre') use(st.c, A);
          const B = new Set(A); run(st.body, B); if (st.kind === 'post') use(st.c, B); }
        else if (st.s === 'case') { use(st.e, A); for (const arm of st.arms) { const B = new Set(A); for (const m of arm.m) { use(m.a, B); use(m.b, B); } run(arm.body, B); } if (st.other) run(st.other, new Set(A)); }
        else if (st.s === 'return') { for (const x of st.e) use(x, A); } else if (st.s === 'abort') use(st.e, A);
        else if (st.s === 'debug') { for (const m of st.raw.replace(/"[^"]*"/g, '').matchAll(/[a-z_]\w*/gi)) { const n = m[0].toLowerCase(); if (loc.has(n) && !A.has(n)) need.add(n); } }
        else if (st.s === 'inline') { for (const n of loc.keys()) if (!A.has(n)) need.add(n); } } };
      run(M.body, new Set()); return need;
    }
    // the expressions that are constant as a whole (see cnum): their float operators may be left to PNut
    const constTree = x => !x ? false : x.t === 'num' || x.t === 'sym' ? true : x.t === 'var' || x.t === 'objcon' ? (() => { try { return !!cnum(U, x, F); } catch (z) { return false; } })() : x.t === 'bin' ? constTree(x.a) && constTree(x.b) : x.t === 'un' ? constTree(x.a) : x.t === 'call' && !x.obj && /^(float|round|trunc)$/.test(x.name) && x.args && x.args.length === 1 && !U.methods.has(x.name) ? constTree(x.args[0]) : false;
    const markCr = x => { if (!x || typeof x !== 'object') return; x.cr = true; if (x.t === 'bin') { markCr(x.a); markCr(x.b); } else if (x.t === 'un') markCr(x.a); };
    const roots = x => walkE(x, n => { if (n.root && constTree(n)) markCr(n); });
    walkS(M.body, st => { for (const x of exprsOf(st)) roots(x); });
    // the method: results cleared, the body, the way out
    label(F.label);
    if (F.frame) { G.rt.add('move'); NF++; out('mov', [F.fp, 'ptra']); out('add', ['ptra', S({ imm: F.frameSize })]); if (F.framePB) { out('mov', ['pa', F.fp]); out('mov', ['ptrb', '##@' + F.stageP]); out('mov', ['pb', S({ imm: F.framePB })]); out('call', ['#\\rt_move']); } NF--; }
    for (const c of F.rcells) if (c.k === 'reg') out('mov', [c.r, '#0']); else wr(Object.assign({}, c, { stage: false }), { imm: 0 });
    // Spin2 clears a method's locals when it is called. A register local is cleared only where it could be read before
    // the method has given it a value; arrays, structures and locals kept in memory are cleared as one block.
    if (M.locals.length && !opts.dirtyLocals) { const need = readFirst(); let first = null, bytes = 0;
      for (const v of M.locals) { const sl = F.slots.get(v.name);
        if (sl.k === 'reg') { if (need.has(v.name)) out('mov', [sl.r, '#0']); }
        else if (sl.k === 'rblk') { for (let k = 0; k < sl.nl; k++) out('mov', [k ? sl.r + ' + ' + k : sl.r, '#0']); }
        else if (sl.k === 'rarr') { if (sl.count <= 3) for (let k = 0; k < sl.count; k++) out('mov', [k ? sl.r + ' + ' + k : sl.r, '#0']); else { const l = L('z'); out('mov', ['pa', '#' + (sl.count - 1)]); label(l); out('altd', ['pa', '#' + sl.r]); out('mov', ['0-0', '#0']); out('djnf', ['pa', '#' + l]); } }
        else { if (first === null) first = sl.label; bytes += sl.size * sl.count; } }
      if (first !== null) { const longs = bytes >> 2; if (longs > 1) out('setq', [S({ imm: longs - 1 })]); if (longs) out('wrlong', ['#0', '##@' + first]); for (let k = longs * 4; k < bytes; k++) out('wrbyte', ['#0', '##@' + first + ' + ' + k]); } }
    stmts(M.body); tn = 0;
    if (F.usesRet) label('.ret');
    if (F.frame) { NF++; if (F.frameRB) { out('mov', ['ptrb', F.fp]); if (F.framePB) out('add', ['ptrb', S({ imm: F.framePB })]); out('mov', ['pa', '##@' + F.stageR]); out('mov', ['pb', S({ imm: F.frameRB })]); out('call', ['#\\rt_move']); } out('sub', ['ptra', S({ imm: F.frameSize })]); NF--; }
    out(G.calla ? 'reta' : 'ret', []);
    // the frame's addresses: wherever the code names a place of the frame (##@label + n), the place is worked out from the
    // frame's start into a register of the method first - before a SETQ or ALTx that belongs to the instruction
    if (F.frame) { const PRE = /^(setq2?|alt[a-z]+)$/i, res = [], holds = new Map();   // holds: the place each address register has now (lost at a label: code comes there from elsewhere)
      for (const c of code) { if (c.raw !== undefined && /@l_/.test(c.raw)) for (const m of c.raw.matchAll(/@([a-z_]\w*)/gi)) if (F.frame.has(m[1])) throw new SpinError('(the compiler) a frame place in a raw line: ' + c.raw, M.ln);
        if (c.l) holds.clear(); if (c.mn && c.nf && F.fq.includes(c.ops[0])) holds.delete(c.ops[0]);
        if (!c.mn || c.nf) { res.push(c); continue; } let k = 0; const ins = [];
        c.ops = c.ops.map(op => { if (typeof op !== 'string' || op.indexOf('@') < 0) return op; const m = /^##@([a-z_]\w*)(.*)$/i.exec(op); if (!m || !F.frame.has(m[1])) { for (const x of op.matchAll(/@([a-z_]\w*)/gi)) if (F.frame.has(x[1])) throw new SpinError('(the compiler) a frame place it cannot reach: ' + c.mn + ' ' + c.ops.join(', '), M.ln); return op; }
          if (k >= F.fq.length) { const sv = G.curF; G.curF = F; const r = newReg((U.prefix || '') + M.name + '_fq'); G.curF = sv; F.fq.push(r); F.own.push(r); F.ownSet.add(r); } const q = F.fq[k++], off = F.frame.get(m[1]), tail = m[2].trim();
          let num = null; if (/^(\+\s*-?\d+\s*)*$/.test(tail)) num = off + [...tail.matchAll(/\+\s*(-?\d+)/g)].reduce((n, x) => n + +x[1], 0);
          if (num !== null && holds.has(q)) { const dlt = num - holds.get(q); holds.set(q, num); if (dlt) ins.push({ mn: dlt > 0 ? 'add' : 'sub', ops: [q, Math.abs(dlt) <= 511 ? '#' + Math.abs(dlt) : '##' + Math.abs(dlt)], cond: '', fx: '', nf: true }); return q; }
          if (num === null) holds.delete(q); else holds.set(q, num);
          ins.push({ mn: 'mov', ops: [q, F.fp], cond: '', fx: '', nf: true }); if (num === null) ins.push({ mn: 'add', ops: [q, '##' + off + ' ' + tail], cond: '', fx: '', nf: true }); else if (num > 0) ins.push({ mn: 'add', ops: [q, num <= 511 ? '#' + num : '##' + num], cond: '', fx: '', nf: true }); else if (num < 0) ins.push({ mn: 'sub', ops: [q, -num <= 511 ? '#' + -num : '##' + -num], cond: '', fx: '', nf: true });
          return q; });
        if (ins.length) { let at = res.length; while (at > 0 && res[at - 1].mn && PRE.test(res[at - 1].mn)) at--; res.splice(at, 0, ...ins); } res.push(c); }
      code.length = 0; code.push(...res); }
  }
  const exprReader = (toks, ln) => { const { Ex } = require('./parse.js'); return Ex(toks, ln); };
  G.dbg = [];
  for (const F of used) { G.curF = F; ERRU = F.U; try { gen(F); } catch (e) { if (e instanceof SpinError && !/^\S+\.spin2: /.test(e.message)) e.message = F.U.file + ': ' + e.message; throw e; } }
  G.genNow = false; ERRU = null;

  G.curF = null;
  for (const F of used) if (F.stub) for (let k = 0; k < Math.max(F.pcells.length, F.rcells.length); k++) rtReg('rt_a' + k);
  // where each register lies when a REGEXEC chunk has its window: no method in the cog then, the registers go round the windows
  // BASE: where the compiler's own part of the cog begins (0 = at the start). Below it the registers are the program's:
  // all of $000..$11F by default, or - with the switch - as far as the blocks that must lie at their own addresses reach.
  const lowTop = G.inl.reduce((m, b) => b.loaded ? Math.max(m, b.top) : m, 0), BASE = G.safe ? 0x120 : lowTop ? Math.max(lowTop, 0x40) : 0, TOP = G.prUsed ? 0x1D8 : 0x1F0;   // (PR0..PR7 are $1D8..$1DF: a program that names them keeps them)
  if (BASE) G.windows = G.windows.filter(w => w.hi > BASE);
  const START0 = BASE || 24 + (G.sites.length ? 6 : 0) + 1; G.windows.sort((a, b) => a.lo - b.lo);
  if (G.windows.length) { let pos = START0; for (const r of G.regs) { const n = r.count || 1; for (const w of G.windows) if (pos < w.hi && pos + n > w.lo) { r.skipTo = w.hi; pos = w.hi; } r.at = pos; pos += n; }
    if (pos > TOP) throw new SpinError('the registers of the program and its REGEXEC chunk do not fit a cog (' + (pos - TOP) + ' too many)', 0); }
  // ── after the code: frames of the recursive methods, short jumps that reach, sizes, where each method lies ──
  for (const F of used) { F.depth = 0; F.poolRegs = []; }
  { const ptrT = used.filter(F => F.ptr), edges = F => [...(F.calls || []), ...(F.ptrCalls ? ptrT : [])].filter(C => C.used && !(reach.get(C) && reach.get(C).has(F)) && C !== F);
    for (let k = 0, ch = true; ch && k < 200; k++) { ch = false; for (const F of used) for (const C of edges(F)) if (C.depth < F.depth + 1) { C.depth = F.depth + 1; ch = true; } } }
  // SMALL METHODS GO IN LINE: a call of a method of a few instructions, or of one that is called from one place only, is
  // its code itself (its registers stay its own). The deepest methods are done first, so what is copied is finished code.
  const byLabel = new Map(used.map(F => [F.label, F])); for (const F of used) { F.nsites = 0; F.inlined = 0; }
  const callOf = c => (c.mn === 'call' || c.mn === 'calla') && !c.cond && typeof c.ops[0] === 'string' && c.ops[0].startsWith('#\\') ? byLabel.get(c.ops[0].slice(2)) : null;
  for (const F of used) for (const c of F.code) { const C = callOf(c); if (C) { C.nsites++; if (c.keep) C.pinned = true; } }
  for (const s of G.sites) s.Fc.pinned = true; for (const F of used) if (F.ptr || F.stub || F === main) F.pinned = true;
  function inlineCalls(F) { if (opts.noInline) return;
    F.code = F.code.flatMap(c => { const C = callOf(c); if (!C || c.keep || C === F || C.recursive || C.size === undefined) return [c];
      if (!(C.size <= (opts.size ? 2 : 6) || (C.nsites === 1 && !C.pinned && C.size <= 120))) return [c];
      const pre = '.q' + (G.uid++).toString(36) + '_', end = pre + 'end'; let endUsed = false; const fix = o => typeof o === 'string' ? o.replace(/^(##?\\?)?\.(?=[a-z])/i, (m, a) => (a || '') + pre) : o;
      const body = C.code.filter(x => !(x.l && x.l[0] !== '.')).map(x => x.l ? { l: pre + x.l.slice(1) } : x.mn ? Object.assign({}, x, { ops: x.ops.map(fix) }) : x);
      let last = body.length - 1; while (last >= 0 && !body[last].mn) last--; if (last < 0 || !/^reta?$/.test(body[last].mn) || body[last].cond) return [c]; body.splice(last, 1);
      for (const x of body) if (x.mn && /^reta?$/.test(x.mn)) { x.mn = 'jmp'; x.ops = ['#' + end]; endUsed = true; }
      C.inlined++; return [{ src: '(' + C.M.s + ' in line)', ln: 0 }, ...body, ...(endUsed ? [{ l: end }] : [])]; }); }
  for (const F of used.slice().sort((a, b) => b.depth - a.depth)) {
    const fr = F.own.concat(F.temps);
    F.code = F.code.flatMap(c => { if (!c.frame) return [c]; if (!fr.length) return [];
      // the frame's registers are one run (they were made one after another for this method, the holds and temps later): saved one by one when they are not
      const idx = fr.map(r => G.regs.findIndex(x => x.r === r)); const run = idx.every((v, k) => !k || v === idx[k - 1] + 1) && !fr.some((r, k) => k && G.regs[idx[k]].skipTo);
      if (run) return c.frame === 'save' ? [{ mn: 'setq', ops: ['#' + (fr.length - 1)], cond: '', fx: '' }, { mn: 'wrlong', ops: [fr[0], 'ptra++'], cond: '', fx: '' }] : [{ mn: 'sub', ops: ['ptra', '#' + fr.length * 4], cond: '', fx: '' }, { mn: 'setq', ops: ['#' + (fr.length - 1)], cond: '', fx: '' }, { mn: 'rdlong', ops: [fr[0], 'ptra'], cond: '', fx: '' }];
      return c.frame === 'save' ? fr.map(r => ({ mn: 'wrlong', ops: [r, 'ptra++'], cond: '', fx: '' })) : fr.slice().reverse().map(r => ({ mn: 'rdlong', ops: [r, '--ptra'], cond: '', fx: '' })); });
    inlineCalls(F); peephole(F); if (G.protect) F.code = guardCordic(F.code, c => c.mn, c => c.cond, mn => ({ mn, ops: [], cond: '', fx: '' })); if (!opts.noRep && !G.irq) repLoops(F); shortJumps(F);
    F.size = F.code.reduce((n, c) => n + sizeOf(c), 0);
  }
  // a counted loop whose body is straight code runs under REP: no jump at all (not when the program uses interrupts: REP holds them off)
  function repLoops(F) { const c = F.code, NOREP = /^(jmp|call|calla|callb|callpa|callpb|calld|ret|reta|retb|tjz|tjnz|tjf|tjnf|tjs|tjns|tjv|djz|djnz|djf|djnf|ijz|ijnz|rep|jmprel|skip|skipf|execf|coginit|cogstop|waitint|brk|j\w+)$/;
    for (let i = 0; i < c.length; i++) { const x = c[i]; if (x.mn !== 'djnz' || x.cond) continue; const lab = x.ops[1].slice(1), cnt = x.ops[0]; let j = i - 1, n = 0, ok = true;
      for (; j >= 0 && c[j].l !== lab; j--) { const y = c[j]; if (y.src !== undefined) continue; if (!y.mn || y.l || NOREP.test(y.mn) || y.cond === '_ret_' || y.ops.some(o => typeof o === 'string' && (o === cnt || /ptra|rt_tw/.test(o) && y.mn === 'pop'))) { ok = false; break; } n += sizeOf(y); }
      if (!ok || j < 0 || n < 1 || n > 500) continue; if (c.some((y, k) => k !== i && y.mn && y.ops.some(o => typeof o === 'string' && o.replace(/^##?\\?/, '') === lab))) continue;
      c.splice(i, 1); c.splice(j, 1, { mn: 'rep', ops: ['#' + n, cnt], cond: '', fx: '' }); } }
  // SETQ / Qxxx ... GETQX / GETQY as one run between STALLI and ALLOWI (a program with interrupts: an interrupt's own CORDIC work would take the result)
  function guardCordic(list, mnOf, condOf, make) { const Q = /^(qmul|qdiv|qfrac|qsqrt|qrotate|qvector|qlog|qexp)$/, GQ = /^(getqx|getqy)$/, out = [];
    for (let i = 0; i < list.length; i++) { const m = mnOf(list[i]); if (!m || !(Q.test(m) || (m === 'setq' && (() => { let k = i + 1; while (k < list.length && !mnOf(list[k])) k++; return k < list.length && Q.test(mnOf(list[k])); })()))) { out.push(list[i]); continue; }
      let j = i, last = i; for (; j < list.length; j++) { const mj = mnOf(list[j]); if (!mj) continue; if (Q.test(mj) || GQ.test(mj) || (mj === 'setq' && j === i)) { last = j; continue; } break; }
      out.push(make('stalli')); for (let k = i; k <= last; k++) out.push(list[k]); out.push(make('allowi')); i = last; }
    return out; }
  function sizeOf(c) { if (c.l || c.src !== undefined) return 0; if (c.raw !== undefined) return c.asis ? c.size : 1; return 1 + c.ops.filter(o => typeof o === 'string' && o.startsWith('##')).length; }
  function peephole(F) { const c = F.code;
    for (let i = 0; i < c.length; i++) { const x = c[i]; if (!x.mn) continue;
      // a jump to the label that follows
      if (x.mn === 'jmp' && !x.cond) { let j = i + 1; while (j < c.length && (c[j].l || c[j].src !== undefined)) { if (c[j].l && x.ops[0] === '#' + c[j].l) { c.splice(i, 1); i--; break; } j++; } } }
    const usedL0 = new Set(); for (const x of c) if (x.mn) for (const o of x.ops) if (typeof o === 'string') { const m = /^##?\\?(\.\w+)$/.exec(o); if (m) usedL0.add(m[1]); }
    for (let i = c.length - 1; i >= 0; i--) if (c[i].l && c[i].l[0] === '.' && !usedL0.has(c[i].l)) c.splice(i, 1);
    // a jump or the method's ret after an unconditional jump is never reached (until a label)
    for (let i = 0; i < c.length - 1; i++) if (c[i].mn === 'jmp' && !c[i].cond && c[i].ops[0][0] === '#') { let j = i + 1; while (j < c.length && c[j].src !== undefined) j++; while (j < c.length && c[j].mn && !c[j].l) c.splice(j, 1); }
    // "jmp #.ret" where .ret is the plain ret: the ret itself
    const ri = c.findIndex(x => x.l === '.ret'); if (ri >= 0 && /^reta?$/.test(c[ri + 1].mn || '')) { const retMn = c[ri + 1].mn; for (let i = 0; i < ri; i++) if (c[i].mn === 'jmp' && c[i].ops[0] === '#.ret') { c[i].mn = retMn; c[i].ops = []; } if (!c.some(x => x.mn === 'jmp' && x.ops[0] === '#.ret')) { c.splice(ri, 1); } }
  }
  function shortJumps(F) { const SHORT = new Set(['tjz', 'tjnz', 'djnz']);
    for (let pass = 0; pass < 4; pass++) { const pos = new Map(); let p = 0; for (const c of F.code) { if (c.l) pos.set(c.l, p); p += sizeOf(c); } let changed = false; p = 0;
      F.code = F.code.flatMap(c => { const at = p; p += sizeOf(c); if (c.mn && SHORT.has(c.mn)) { const t = pos.get(c.ops[1].slice(1)); if (t === undefined || Math.abs(t - at) > 200) { changed = true;
            if (c.mn === 'djnz') return [{ mn: 'sub', ops: [c.ops[0], '#1'], cond: '', fx: 'wz' }, { mn: 'jmp', ops: [c.ops[1]], cond: 'if_nz', fx: '' }];
            return [{ mn: 'cmp', ops: [c.ops[0], '#0'], cond: '', fx: 'wz' }, { mn: 'jmp', ops: [c.ops[1]], cond: c.mn === 'tjz' ? 'if_z' : 'if_nz', fx: '' }]; } } return [c]; });
      if (!changed) break; }
  }

  // THE REGISTERS. Methods that are never in the middle of their work together share registers: a method's parameters,
  // results, locals and temporaries lie at its depth of calls (the longest way down to it), and all methods of one depth
  // lie over one another. A method that calls itself keeps its own. With tasks, what a waiting task must keep is one run.
  const shareOn = !opts.noShare && !G.windows.length, pooled = r => shareOn && !!r.F && !r.F.recursive;
  for (const r of G.regs) if (pooled(r)) r.F.poolRegs.push(r);
  const pools = []; for (const F of used) { let off = 0; for (const r of F.poolRegs) { r.poolOff = off; off += r.count || 1; } F.poolSize = off; if (off) pools[F.depth] = Math.max(pools[F.depth] || 0, off); }
  const poolY = new Set(used.filter(F => F.yields && F.poolSize).map(F => F.depth));
  const real = G.regs.filter(r => !pooled(r)), first5 = ['rt_tw', 'rt_tsp', 'rt_send', 'rt_recv', 'rt_trap'], inBlk = r => G.tasks && (first5.includes(r.r) || (r.F && r.F.yields));
  const poolItems = pools.map((n, d) => n ? { pool: d, r: 'rt_d' + d, count: n } : null).filter(Boolean);
  const layout = [...(G.tasks ? first5.map(n => real.find(r => r.r === n)) : []), ...real.filter(r => inBlk(r) && !first5.includes(r.r)), ...poolItems.filter(p => G.tasks && poolY.has(p.pool)), ...real.filter(r => !inBlk(r)), ...poolItems.filter(p => !(G.tasks && poolY.has(p.pool)))];
  if (G.tasks) G.taskN = 5 + real.filter(r => inBlk(r) && !first5.includes(r.r)).reduce((n, r) => n + (r.count || 1), 0) + poolItems.filter(p => poolY.has(p.pool)).reduce((n, p) => n + p.count, 0);
  if (G.windows.length) { let pos = START0; for (const r of layout) { delete r.skipTo; const n = r.count || 1; for (const w of G.windows) if (pos < w.hi && pos + n > w.lo) { r.skipTo = w.hi; pos = w.hi; } r.at = pos; pos += n; }
    if (pos > TOP) throw new SpinError('the registers of the program and its REGEXEC chunk do not fit a cog (' + (pos - TOP) + ' too many)', 0); }
  // where each method lies: the hottest in the LUT, then the cog, the rest in the hub
  const START = 24 + (G.sites.length ? 11 : 0) + (G.tasks ? 6 : 0), nregsAll = layout.reduce((n, r) => n + (r.count || 1), 0);
  // (with PR0..PR7 kept, single VAR registers go above them, at $1E0..$1EF)
  const above = []; if (G.prUsed && !G.windows.length) { let room = 16; for (const r of layout.filter(r => r.pool !== undefined ? !(G.tasks && poolY.has(r.pool)) : !r.F && !(r.count > 1) && !/^(rt_|dbg_)/.test(r.r)).sort((a, b) => (b.count || 1) - (a.count || 1))) if ((r.count || 1) <= room) { above.push(r); room -= r.count || 1; } }
  if (above.length) for (const r of above) layout.splice(layout.indexOf(r), 1);
  const aboveN = above.reduce((n, r) => n + (r.count || 1), 0), nregs = nregsAll - aboveN, CAP = BASE ? TOP - BASE : TOP - START - 2;
  let lutFree = opts.hub === 'all' ? 0 : G.safe ? 496 : 512, cogFree = opts.hub === 'all' || G.windows.length ? 0 : CAP - nregs;
  if (typeof process !== 'undefined' && process.env && process.env.REGDUMP) { console.error('real ' + real.reduce((n, r) => n + (r.count || 1), 0) + ' pools ' + pools.map((n, d) => d + ':' + n).join(' ')); for (const F of used.slice().sort((a, b) => b.poolSize - a.poolSize).slice(0, 14)) console.error('  d' + F.depth + ' ' + F.poolSize + ' ' + (F.U.prefix || '') + F.M.s + ' temps ' + F.temps.length + (F.yields ? ' Y' : '') + ' :: ' + F.poolRegs.filter(r => (r.count || 1) > 2).map(r => r.r + '[' + r.count + ']').join(' ')); }
  if (CAP - nregs < 0 && !G.windows.length) { const e = new SpinError('the program needs ' + nregs + ' registers: more than ' + (BASE ? 'the ' + CAP + ' a cog has beside $000..$' + (BASE - 1).toString(16).toUpperCase() + ', which the inline PASM keeps' : 'a cog has'), 0); e.over = nregs - CAP; e.need = nregs; e.cands = used.filter(F => F.poolSize && !F.recursive).map(F => ({ key: (F.U.prefix || '') + F.M.name, depth: F.depth, n: F.poolSize, heat: F.heat * Math.pow(10, F.loopMax), ok: !F.forceHub && !F.yields && F.own.length > 0 })); throw e; }
  const score = F => F.heat * Math.pow(10, F.loopMax);
  for (const F of used) F.dropped = F.nsites > 0 && F.inlined === F.nsites && !F.pinned;   // (all of its calls are its code in line now)
  const order = used.filter(F => !F.dropped).sort((a, b) => score(b) - score(a));
  // the float routines go where the hottest method that uses them goes, just before it: in the hub every jump of theirs costs
  // (the run-time routines are text: the same guard, a label kept in front of it)
  const tmn = l => { const t = l.replace(/'.*/, '').trim(); if (!t) return null; const w = t.split(/\s+/); let k = /^\S/.test(l) ? 1 : 0; if (w[k] && /^(if_\w+|_ret_)$/i.test(w[k])) k++; return w[k] ? w[k].toLowerCase() : null; };
  const gt = lines => !G.protect ? lines : guardCordic(lines.flatMap(l => /^\S/.test(l) && !/^'/.test(l) && tmn(l) ? [l.split(/\s+/)[0], ' '.repeat(l.split(/\s+/)[0].length) + l.slice(l.split(/\s+/)[0].length)] : [l]), tmn, () => '', mn => '                ' + mn);
  const FT = gt(runtime(G, 'float')), fsize = FT.reduce((n, l) => n + (!l.trim() || /^\s*'/.test(l) ? 0 : 1 + (l.replace(/'.*/, '').match(/##/g) || []).length), 0); let fwhere = FT.length ? 'hub' : '';
  const placeF = () => { if (fwhere !== 'hub' || opts.cog === 'none') return; if (fsize <= lutFree) { fwhere = 'lut'; lutFree -= fsize; } else if (fsize <= cogFree) { fwhere = 'cog'; cogFree -= fsize; } else fwhere = 'hub '; };
  for (const b of G.inl) b.heat = score(b.F);
  // an ORG block that keeps data in itself must lie in the cog (its labels are registers): those first, whatever else is asked
  let cogReal = G.windows.length ? 0 : CAP - nregs;
  for (const b of G.inl.slice().sort((x, y) => (x.pure - y.pure) || (y.heat - x.heat))) { if (b.loaded) { b.where = 'load'; continue; } if (b.orgh) { b.where = 'hub'; continue; }
    if (!b.pure) { if (b.size > cogReal) throw new SpinError('the inline ORG code of ' + b.what + ' keeps data in itself, so it must lie in the cog: ' + b.size + ' longs, and the cog has ' + Math.max(0, cogReal) + ' left beside the registers', b.F.M.ln); b.where = 'cog'; cogReal -= b.size; cogFree = Math.max(0, cogFree - b.size); continue; }
    if (opts.cog !== 'none' && opts.hub !== 'all' && b.size <= cogFree) { b.where = 'cog'; cogFree -= b.size; cogReal -= b.size; } else if (opts.cog !== 'none' && opts.hub !== 'all' && b.size <= lutFree) { b.where = 'lut'; lutFree -= b.size; } else { b.where = 'hub'; if (opts.hub !== 'all') report.notes.push('the inline ORG code of ' + b.what + ' (' + b.size + ' longs) did not fit the cog or the LUT: it runs as hub-exec'); } }
  const hx = v => '$' + v.toString(16).toUpperCase().padStart(3, '0');
  const emitLoaded = b => { T.push('', "' the inline PASM of " + b.what + ' (ORG: loaded to ' + hx(b.addr) + ' at each call, as the interpreter loads it)', '                org     ' + hx(b.addr), b.name, ...b.lines, ...(b.resLabel ? ['                org     ' + b.resLabel] : ['                alignl']), '                ret', '                orgh', b.name + '_e'); };
  const emitInl = b => { T.push('', "' the inline PASM of " + b.what + (b.orgh ? ' (ORGH: hub-exec)' : b.where === 'cog' ? ' (ORG: in the cog)' : b.where === 'lut' ? ' (ORG: in the LUT - the cog is full and the block is code only, so it runs as fast there)' : ' (ORG, but the cog is full: hub-exec)'), b.name, ...b.lines, '                ret'); };
  const TT = G.tasks ? runtime(G, 'task') : [], tsize = TT.reduce((n, l) => n + (!l.trim() || /^\s*'/.test(l) ? 0 : 1 + (l.replace(/'.*/, '').match(/##/g) || []).length), 0); let twhere = '';
  if (G.tasks) { if (opts.cog !== 'none' && tsize <= lutFree) { twhere = 'lut'; lutFree -= tsize; } else if (opts.cog !== 'none' && tsize <= cogFree) { twhere = 'cog'; cogFree -= tsize; } else twhere = 'hub'; }
  for (const F of order) { if (F.fl) placeF(); if (opts.cog === 'none') { F.where = 'hub'; continue; } if (F.size <= lutFree) { F.where = 'lut'; lutFree -= F.size; } else if (F.size <= cogFree) { F.where = 'cog'; cogFree -= F.size; } else F.where = 'hub'; }
  if (opts.hub && opts.hub !== 'all') for (const F of used) if (opts.hub.includes(F.M.name)) F.where = 'hub';

  // ── the text ──
  const T = []; const pad = (s, n) => s.length >= n ? s + ' ' : s + ' '.repeat(n - s.length);
  const line = c => { if (c.l) return c.l; if (c.src !== undefined) return "                                        ' " + c.src; if (c.raw !== undefined) return c.asis ? c.raw : '                ' + c.raw;
    return (pad(pad('', 8) + pad(c.cond, 7), 16) + pad(c.mn, 8) + c.ops.join(', ') + (c.fx ? (c.ops.length ? ' ' : '') + c.fx : '')).replace(/\s+$/, ''); };
  // local labels: unique per method by a prefix, since a DEBUG or an inline block may define a global label in between
  const emitMethod = F => { const pre = '.' + F.label.replace(/_+$/, '').slice(-12).replace(/^(?=[0-9])/, 'm') + '_'; const fix = s => typeof s === 'string' ? s.replace(/^(##?\\?)?\.(?=[a-z])/i, (m, a) => (a || '') + pre) : s;
    T.push('', "' " + (F.M.pub ? 'PUB ' : 'PRI ') + F.M.s + (F.U.prefix ? '   (' + F.U.file + ' as ' + F.U.prefix.slice(0, -1) + ')' : '') + '   - ' + F.size + ' longs, ' + (F.where === 'lut' ? 'in the LUT' : F.where === 'cog' ? 'in the cog' : 'hub-exec'));
    for (const c of F.code) { if (c.l) T.push(c.l[0] === '.' ? pre + c.l.slice(1) : c.l); else if (c.mn) T.push(line(Object.assign({}, c, { ops: c.ops.map(fix) }))); else T.push(line(c)); } };
  const srcName = fileOf(topName);
  const ver = Math.max(0, ...[...parsed.values()].map(P => P.version || 0)); if (ver) T.push('{Spin2_v' + ver + '}');
  T.push("' " + srcName + ' compiled from Spin2 to PASM by Compile_Spin2_to_PASM (Propeller Bench, tools/spasm/p2). Compile and run it like any P2 program.');
  T.push("' The variables live in the cog's registers; the methods that run most lie in the LUT and the cog, the rest is hub-exec.");
  { const sw = [G.protect ? 'the CORDIC kept from interrupts' : '', opts.shortCircuit ? 'AND / OR stop at the first side that decides' : '', opts.dirtyLocals ? 'locals not cleared on a call' : '', opts.fastFloat ? 'fast float' : '', opts.contracts ? "a cog's own VARs in its registers" : '', opts.size ? 'smaller code first' : ''].filter(Boolean); if (sw.length) T.push("' Switches: " + sw.join('; ') + '.'); } T.push('');
  T.push('CON'); const overIn = (U, t) => { for (const [k, e] of U.over) if (e) { const q = t.replace(/"[^"]*"/g, m => ' '.repeat(m.length)), cm = q.indexOf("'"), a = cm >= 0 ? t.slice(0, cm) : t; t = a.replace(new RegExp('\\b(' + k + ')(\\s*=\\s*)[^,]+', 'i'), (m, n, eq) => n + eq + '(' + (e.t === 'num' ? e.v : e.text) + ') ') + (cm >= 0 ? t.slice(cm) : ''); } return t; };   // (a constant its parent gave: OBJ x : "f" | N = 4)
  const conLines = (U) => U.P.conText.map(t => '  ' + (U.prefix ? renameIn(U, overIn(U, t)) : objCons(U, t)));
  for (const U of units) if (!U.prefix || U.P.dat.length || U.symUsed) T.push(...conLines(U));
  function structNums(U, t) { if (!/sizeof|offsetof/i.test(t)) return t; return t.replace(/\b(sizeof|offsetof)\s*\(\s*([a-z_][\w.\s]*?)\s*\)/gi, (m, f, a) => { const path = a.toLowerCase().split('.').map(x => x.trim()); try { const c = f.toLowerCase() === 'sizeof' ? cnum(U, { t: 'sizeof', name: path[0], sub: path[1], s: a }) : cnum(U, { t: 'offsetof', path, s: a }); return String(c.v); } catch (e) { return m; } }); }
  function objCons(U, t) { t = structNums(U, t); if (!U.objs.size) return t; const q = t.replace(/"[^"]*"/g, m => ' '.repeat(m.length)), cm = q.indexOf("'"), a = cm >= 0 ? t.slice(0, cm) : t; return a.replace(/\b([a-z_]\w*)\s*\.\s*([a-z_]\w*)/gi, (w, o, n) => { const Cu = U.objs.get(o.toLowerCase()); if (!Cu) return w; const c = cnum(Cu, { t: 'var', name: n.toLowerCase(), s: n }); return c ? (c.t === 'num' ? '(' + c.v + ')' : '(' + c.text + ')') : w; }) + (cm >= 0 ? t.slice(cm) : ''); }
  function renameIn(U, t) { t = objCons(U, t); const set = new Set([...U.P.conOrder, ...U.dat.keys()]); let cm = t.indexOf("'"); const a = cm >= 0 ? t.slice(0, cm) : t; return a.replace(/"[^"]*"|[a-z_][a-z_0-9]*/gi, w => w[0] !== '"' && set.has(w.toLowerCase()) ? U.prefix + w : w) + (cm >= 0 ? t.slice(cm) : ''); }
  const hubStart = 'rt_hub_';
  T.push('', 'DAT             org', '', "' the start of every cog: the first one sets the clock and runs " + main.M.s + '; a cog started by COGSPIN goes to its method');
  T.push('                jmp     #rt_start');
  // THE FIRST COG'S OWN START. It writes the clock's mode and frequency to hub $40 and $44, as every Spin2 program has
  // them - and those two longs are registers $10 and $11 of the image a cog started by COGSPIN loads. So with COGSPIN
  // the code that only the first cog runs lies over them: nothing a started cog uses is there.
  const runLines = ['                ' + (G.calla ? 'calla   ' : 'call    ') + '#\\' + main.label, ...(G.tasks ? ["                jmp     #\\rt_taskret                   ' " + main.M.s + ' has returned: its task ends, the cog stops with its last task'] : ['                cogid   pa                              \' ' + main.M.s + ' has returned: the cog stops', '                cogstop pa'])];
  // (THE CLOCK IS SET BEFORE THIS CODE RUNS: PNut puts its 16-long clock setter ahead of a PASM-only program that names a
  // clock. Setting it here again cost 10 ms and put GETMS / GETSEC 10 ms ahead of the interpreter's. Only a program that
  // says _AUTOCLK = 0 has no setter: there it is done here. Hub $40 / $44 the setter does not fill: that is ours.)
  const autoclk0 = /^\s*_autoclk\s*=\s*0\b/im.test(top.P.conText.join('\n'));
  const firstLines = [...(autoclk0 ? ['                hubset  ##clkmode_ & !3                 \' the clock, as the Spin2 start-up sets it (_AUTOCLK = 0: no setter of PNut\'s)', '                waitx   ##20_000_000 / 100', '                hubset  ##clkmode_'] : []), "                wrlong  ##clkmode_, #$40                ' the clock's mode and frequency where every Spin2 program has them (PNut's clock setter has set the clock)", '                wrlong  ##clkfreq_, #$44',
    ...(G.calla ? [G.frames ? "                mov     ptra, ##@rt_free" + (G.tasks ? ' + ' + 8 * 32 * 4 * G.taskN : '') + "       ' the stack: the memory after the program (methods keep frames on it)" : '                mov     ptra, ##@rt_stack'] : []), ...(BASE ? ["                jmp     #\\rt_main                      ' (the rest is in the hub: these registers are the inline code's once the program runs)"] : runLines)];
  if (G.sites.length) { const n = firstLines.reduce((a, l) => a + 1 + (l.replace(/'.*/, '').match(/##/g) || []).length, 0); T.push('rt_first', ...firstLines); if (1 + n < 0x12) T.push("                orgf    $12                             ' (registers $10 and $11 are hub $40 and $44 in the image: kept clear of what a started cog uses)"); }
  const startLines = ['', 'rt_start'];
  if (fwhere === 'lut' || twhere === 'lut' || G.inl.some(b => b.where === 'lut') || used.some(F => F.where === 'lut')) startLines.push('                setq2   #rt_lut_end - $200 - 1          \' the LUT gets its code', '                rdlong  0, ##@rt_lut');
  if (G.tasks) { const per = 32 * 4 * G.taskN; startLines.push("                cogid   pa                              ' where this cog's tasks keep their registers", ...(per < 65536 ? ['                mul     pa, ##' + per] : ['                mul     pa, ##' + 4 * G.taskN, '                shl     pa, #5']), '                add     pa, ##@rt_tarea', '                mov     rt_tbase, pa'); }
  if (G.sites.length) { startLines.push('                rdlong  pa, ##@rt_booted wz', '                wrlong  #1, ##@rt_booted', '        if_z    jmp     #rt_first', '                rdlong  pa, ptra                        \' a cog started by COGSPIN: its start code is in the hub', '                jmp     pa'); }
  else startLines.push(...firstLines);
  // (with a BASE the start code lies below it: it has run before any inline code is loaded over it)
  if (BASE) T.push(...startLines, '', '                orgf    ' + hx(BASE) + "                            ' $000.." + hx(BASE - 1) + (G.safe ? ' are left to the program, as under the Spin2 interpreter' : ' are where the inline PASM lies that must be at its own address'));
  for (const F of used) if (F.where === 'cog') emitMethod(F);
  for (const b of G.inl) if (b.where === 'cog') emitInl(b);
  if (fwhere === 'cog') T.push(...FT);
  if (twhere === 'cog') T.push(...TT);
  if (!BASE) T.push(...startLines);
  T.push('', "' the registers: the variables, then each method's parameters, results, locals and temporaries");
  if (G.windows.length) T.push('                orgf    ' + START0 + "                              ' (the registers keep out of $" + G.windows.map(w => w.lo.toString(16).toUpperCase() + '..$' + (w.hi - 1).toString(16).toUpperCase()).join(', $') + ': a REGEXEC chunk loads there)');
  for (const r of layout) { if (r.skipTo) T.push('                orgf    $' + r.skipTo.toString(16).toUpperCase()); T.push(pad(r.r, 16) + 'long    ' + (r.init || 0) + (r.count > 1 ? '[' + r.count + ']' : '') + (r.pool !== undefined ? "                    ' the methods " + r.pool + ' call' + (r.pool === 1 ? '' : 's') + ' down' : r.r === 'rt_thlt' ? "                       ' TASKHLT, the tasks' halt bits (bit 0 is task 31). The interpreter has it at $1CC; here it lies where it falls and is reached BY NAME ONLY" : '')); }
  if (G.prUsed) { T.push('                fit     $1D8', "                orgf    $1E0                            ' PR0..PR7: zero when the cog starts, as under the interpreter"); for (const r of above) T.push(pad(r.r, 16) + 'long    ' + (r.init || 0) + (r.count > 1 ? '[' + r.count + ']' : '')); T.push('                fit     $1F0'); } else T.push('                fit     ' + hx(TOP));
  for (const F of used) if (F.poolRegs.length) { T.push('', "' " + F.M.s + (F.U.prefix ? ' (' + F.U.prefix.slice(0, -1) + ')' : '') + ': its registers', '                org     rt_d' + F.depth); for (const r of F.poolRegs) T.push(pad(r.r, 16) + 'res     ' + (r.count || 1)); }
  T.push('', '                org     $200', 'rt_lut' + (G.safe ? "          long    0[16]                         ' (LUT $000..$00F are the program's too)" : ''));
  for (const F of used) if (F.where === 'lut') emitMethod(F);
  for (const b of G.inl) if (b.where === 'lut') emitInl(b);
  if (fwhere === 'lut') T.push(...FT);
  if (twhere === 'lut') T.push(...TT);
  T.push('rt_lut_end', '                fit     $400', '');
  const cogLongs = (BASE ? 0 : 1 + START) + used.filter(F => F.where === 'cog').reduce((n, F) => n + F.size, 0) + nregs + (fwhere === 'cog' ? fsize : 0), lutLongs = used.filter(F => F.where === 'lut').reduce((n, F) => n + F.size, 0) + (fwhere === 'lut' ? fsize : 0);
  T.push('                orgh', "rt_pad          byte    0[($400 - @rt_pad) #> 0]              ' hub-exec code starts at $400 or above");
  for (const F of used) if (F.where === 'hub') emitMethod(F);
  for (const b of G.inl) if (b.where === 'hub') emitInl(b); else if (b.where === 'load') emitLoaded(b);
  if (BASE) T.push('', "' the first cog runs " + main.M.s, 'rt_main', ...runLines);
  for (const s of G.sites) { T.push('', "' the start of a cog that runs " + s.Fc.M.s, s.label + '_go');
    if (G.calla) T.push('                rdlong  pa, ptra[1]');
    s.Fc.pcells.forEach((p, k) => { if (p.k === 'reg') T.push('                rdlong  ' + p.r + ', ptra[' + (2 + k) + ']'); else T.push('                rdlong  pb, ptra[' + (2 + k) + ']', '                ' + (p.size === 1 ? 'wrbyte' : p.size === 2 ? 'wrword' : 'wrlong') + '  pb, ##' + p.addr.sym); });
    T.push('                wrlong  #0, ptra'); if (G.calla) T.push('                mov     ptra, pa');
    T.push('                ' + (G.calla ? 'calla   ' : 'call    ') + '#\\' + s.Fc.label, ...(G.tasks ? ['                jmp     #\\rt_taskret'] : ['                cogid   pa', '                cogstop pa'])); }
  for (const F of used) if (F.stub) { T.push('', "' " + F.M.s + ' called through a pointer: the values come and go in rt_a0..', F.stub);
    F.pcells.forEach((p, k) => { if (p.k === 'reg') T.push('                mov     ' + p.r + ', ' + rtReg('rt_a' + k)); else T.push('                wrlong  ' + rtReg('rt_a' + k) + ', ##' + p.addr.sym); });
    T.push('                ' + (G.calla ? 'calla   ' : 'call    ') + '#\\' + F.label);
    F.rcells.forEach((p, k) => { if (p.k === 'reg') T.push('                mov     ' + rtReg('rt_a' + k) + ', ' + p.r); else T.push('                rdlong  ' + rtReg('rt_a' + k) + ', ##' + p.addr.sym); });
    T.push('                ret'); }
  T.push(...gt(runtime(G, 'rest'))); if (fwhere.trim() === 'hub') T.push(...FT); if (twhere === 'hub') T.push(...TT);
  T.push('', "' memory");
  if (G.sites.length) T.push('rt_booted       long    0');
  for (const s of G.sites) T.push(pad(s.label, 16) + 'long    0[' + (2 + s.n) + ']');
  const D = { 1: 'byte', 2: 'word', 4: 'long' };
  for (const U of units) for (const v of U.varList) { if (v.align) T.push('                ' + (v.align === 2 ? 'alignw' : 'alignl')); else T.push(pad(v.label, 16) + pad(D[v.size], 8) + '0[' + v.count + ']'); }
  for (const F of used) for (const v of F.mem) T.push(pad(v.label, 16) + pad(D[v.size], 8) + '0[' + v.count + ']');
  for (const s of strings) { for (let k = 0; k < s.bytes.length || k === 0; k += 24) T.push(pad(k ? '' : s.label, 16) + 'byte    ' + (s.bytes.slice(k, k + 24).join(', ') || '0')); }
  if (G.calla && !G.frames) T.push('                alignl', 'rt_stack        long    0[' + (opts.stack || 256) + ']');
  for (const U of units) if (!U.datOf) U.P.dat.forEach((b, bi) => { T.push('', "' DAT of " + U.file + (U.prefix ? ' as ' + U.prefix.slice(0, -1) : ''), ...(bi ? [] : ["                orgh                                    ' (each file's DAT starts as hub data)"]), '                alignl'); for (const r of b.rows) T.push(U.prefix ? renameIn(U, r.text) : objCons(U, r.text)); });
  if (G.tasks) T.push('', "' the registers of the tasks that wait (32 tasks for each cog, " + G.taskN + ' longs a task): memory after the program, not part of the file', '                alignl', 'rt_tarea');
  if (G.frames) { T.push('', "' the first cog's stack begins here" + (G.tasks ? ', after the tasks\' registers' : '') + ': the free memory', '                alignl', 'rt_free'); const fm = used.filter(F => F.frame); report.notes.push(fm.map(F => F.M.s).join(', ') + (fm.length === 1 ? ' keeps' : ' keep') + ' arrays, structures or variables whose address is taken, and ' + (fm.length === 1 ? 'calls itself or can have a task waiting in it' : 'call themselves or can have a task waiting in them') + ': those lie on the stack, each call and each task its own, as in Spin2. The first cog\'s stack is the free memory after the program; a stack given to TASKSPIN or COGSPIN must have room for them'); }
  if (G.protect) report.notes.push(opts.protect ? 'the CORDIC is kept from interrupts (STALLI / ALLOWI): the switch' : 'the program sets an interrupt: the CORDIC is kept from interrupts (STALLI / ALLOWI) and no loop runs under REP');
  if (opts.shortCircuit) report.notes.push('AND / OR stop at the first side that decides (the switch): not what Spin2 does when the other side calls or assigns');
  if (opts.fastFloat) report.notes.push('fast float (the switch): +. -. *. cut the last bit where Spin2 rounds, know no NaN, and take a number below the smallest normal one as 0');
  if (opts.contracts) report.notes.push('a VAR that one started cog alone names is that cog\'s own register (the switch): two cogs started on the same method do not share it');
  if (opts.size) report.notes.push('smaller code before speed (the switch)');
  { const n = used.filter(F => F.dropped).length, m = used.reduce((a, F) => a + F.inlined, 0); if (m) report.notes.push(m + ' call' + (m === 1 ? '' : 's') + ' in line' + (n ? '; ' + n + ' method' + (n === 1 ? ' is' : 's are') + ' only in line now' : '')); }
  if (G.safe) report.notes.push('registers $000..$11F and LUT $000..$00F are left to the program, as under the Spin2 interpreter' + (G.inl.some(b => b.loaded) ? ': inline ORG code is loaded at its address at each call' : '') + '. The compiler has ' + (CAP + aboveN) + ' registers of the cog for itself (the switch packs that area)');
  else report.notes.push('registers $000..$11F and LUT $000..$00F are the compiler\'s to use (the switch)' + (G.inl.length ? ': an inline block lies where the compiler puts it and stays there' : '') + (BASE ? '; $000..' + hx(BASE - 1) + ' are kept for the blocks that name an address or a register by number' : '') + (G.regUse ? '; what REG[ ] reaches at an address worked out as the program runs cannot be seen' : ''));
  if (G.tasks) report.notes.push('TASKHLT (the tasks\' halt bits) is reached by its name only, from Spin2 and from inline PASM: it is not at $1CC, where the interpreter has it, and no task pointers lie at $100..$11F');
  for (const w of PP.warns) report.notes.push(w);
  if (opts.dirtyLocals) report.notes.push('locals are not cleared on a call (the switch): Spin2 clears them');
  report.methods = used.filter(F => !F.dropped).map(F => ({ name: (F.U.prefix || '') + F.M.s, where: F.where, longs: F.size, heat: score(F) }));
  if (fwhere) report.float = { where: fwhere.trim(), longs: fsize }; report.registers = nregsAll; report.calla = G.calla; report.single = G.single; report.lutLongs = lutLongs; report.cogLongs = cogLongs;
  return { pasm: T.join('\n') + '\n', report };
}

function runtime(G, part) {
  let T = [];
  if (G.rt.has('scas')) T.push('', "' SCAS: the 64-bit product {pa, pb} with the signs in C and Z -> pa", 'rt_scas if_c_eq_z jmp   #.s2', '                neg     pb wz', '        if_nz   not     pa', '        if_z    neg     pa', '.s2             shl     pa, #2', '                shr     pb, #32 - 2', '        _ret_   or      pa, pb');
  if (G.rt.has('getms')) T.push('', "' GETMS( ) and GETSEC( ) -> pa, as the Spin2 interpreter works them out from the 64-bit counter", 'rt_getsec       modz    _clr wz', '                jmp     #rt_getms_', 'rt_getms        modz    _set wz', 'rt_getms_       rdlong  rt_w, #$44', '                getct   rt_z wc', '                getct   rt_y', '                setq    rt_z', '                qdiv    rt_y, rt_w', '                getqy   rt_y', '                getqx   pa', '        if_nz   ret', '                qmul    pa, ##1000', '                getqx   pa', '                qfrac   rt_y, rt_w', '                getqx   rt_y', '                qmul    rt_y, ##1000', '                getqy   rt_y', '        _ret_   add     pa, rt_y');
  if (G.rt.has('move')) T.push('', "' the moves: pb bytes from ptrb to pa, backwards when the target lies inside the source's bytes above it", 'rt_move         tjz     pb, #.done', '                mov     rt_m, pa', '                sub     rt_m, ptrb', '                cmp     rt_m, pb wc', '        if_c    jmp     #.rev', '                rep     @.f, pb', '                rdbyte  rt_m, ptrb++', '                wrbyte  rt_m, pa', '                add     pa, #1', '.f', '.done           ret', '.rev            add     ptrb, pb', '                add     pa, pb', '                rep     @.r, pb', '                sub     pa, #1', '                rdbyte  rt_m, --ptrb', '                wrbyte  rt_m, pa', '.r              ret');
  if (G.rt.has('swap')) T.push('', "' :=: of two structures: pb bytes at pa and ptrb change places", 'rt_swap         tjz     pb, #.d', '.l              rdbyte  rt_s1, pa', '                rdbyte  rt_s2, ptrb', '                wrbyte  rt_s2, pa', '                add     pa, #1', '                wrbyte  rt_s1, ptrb++', '                djnz    pb, #.l', '.d              ret');
  if (G.rt.has('field')) T.push('', "' FIELD[pointer][index]: the pointer is type, bits more, first bit, address (the interpreter's own form and its sums)",
    "rt_fidx         rol     pa, #2+5                        ' the index (pb) moves the address and the first bit", '                test    pa, #%11_00000 wz', '                mov     rt_f1, pa', '                and     rt_f1, #%11111', '                add     rt_f1, #1', '                getword rt_f2, pb, #1', '                mul     rt_f2, rt_f1', '                shl     rt_f2, #16', '                mul     pb, rt_f1', '                add     pb, rt_f2',
    '                mov     rt_f1, pa', '                shr     rt_f1, #2+5', '        if_z    shl     rt_f1, #5', '        if_nz   shl     rt_f1, #3', '                mov     rt_f2, pa', '                shr     rt_f2, #32-5', '                add     rt_f1, rt_f2', '                add     rt_f1, pb', '                shl     pa, #32-2-5',
    '                mov     rt_f2, rt_f1', '        if_z    and     rt_f2, #%11111', '        if_nz   and     rt_f2, #%00111', '                shl     rt_f2, #20', '                or      pa, rt_f2', '        if_z    shr     rt_f1, #5', '        if_z    zerox   rt_f1, #8', '        if_nz   shr     rt_f1, #3', '        if_nz   zerox   rt_f1, #19', '        _ret_   or      pa, rt_f1',
    "rt_frd          testb   pa, #31 wc                      ' read the field pa names -> pa", '                testb   pa, #30 wz', '        if_00   alts    pa, #0', '        if_00   mov     pb, 0-0', '        if_01   rdbyte  pb, pa', '        if_10   rdword  pb, pa', '        if_11   rdlong  pb, pa',
    '                shr     pa, #20', '                ror     pb, pa', '                shr     pa, #5', '                and     pa, #31', '                zerox   pb, pa', '        _ret_   mov     pa, pb',
    "rt_fwr          mov     rt_f1, pa                       ' write pb into the field pa names", '                shr     rt_f1, #20', '                mov     rt_f2, rt_f1', '                and     rt_f2, #31', '                shr     rt_f1, #5', '                and     rt_f1, #31', '                bmask   rt_f1, rt_f1', '                rol     rt_f1, rt_f2', '                rol     pb, rt_f2',
    '                testb   pa, #31 wc', '                testb   pa, #30 wz', '        if_00   alts    pa, #0', '        if_00   mov     rt_f3, 0-0', '        if_01   rdbyte  rt_f3, pa', '        if_10   rdword  rt_f3, pa', '        if_11   rdlong  rt_f3, pa', '                setq    rt_f1', '                muxq    rt_f3, pb',
    '        if_00   altd    pa, #0', '        if_00   mov     0-0, rt_f3', '        if_01   wrbyte  rt_f3, pa', '        if_10   wrword  rt_f3, pa', '        if_11   wrlong  rt_f3, pa', '                ret');
  if (G.rt.has('strsize')) T.push('', "' STRSIZE: the string at ptrb -> pa", 'rt_strsize      mov     pa, ptrb', '.l              rdbyte  pb, ptrb++ wz', '        if_nz   jmp     #.l', '                sub     ptrb, #1', '                subr    pa, ptrb', '                ret');
  if (G.rt.has('strcomp')) T.push('', "' STRCOMP: the strings at pa and ptrb -> pa (-1 the same, 0 not)", 'rt_strcomp      rdbyte  pb, pa', '                add     pa, #1', '                rdbyte  rt_c, ptrb++', '                cmp     pb, rt_c wz', '        if_nz   jmp     #.no', '                tjnz    pb, #rt_strcomp', '        _ret_   neg     pa, #1', '.no     _ret_   mov     pa, #0');
  if (G.rt.has('strcopy')) T.push('', "' STRCOPY: to pa from ptrb, at most pb characters, a zero after them", 'rt_strcopy      tjz     pb, #.z', '.l              rdbyte  rt_d, ptrb++ wz', '        if_z    jmp     #.z', '                wrbyte  rt_d, pa', '                add     pa, #1', '                djnz    pb, #.l', '.z              wrbyte  #0, pa', '                ret');
  if (part === 'task') { const n = G.taskN, sq = n - 1 <= 511 ? '#' + (n - 1) : '##' + (n - 1); return ['', "' THE TASKS of a cog, as the Spin2 interpreter runs them: TASKNEXT goes to the next higher task that is not halted.",
    "' A task that waits has its registers (those of the methods that can wait, " + n + " longs) in memory; its stack holds its calls.",
    "rt_tasknext     pop     rt_tw                           ' where this task goes on", '                call    #rt_tsave',
    'rt_tnextw       mov     pa, rt_tena', '                andn    pa, rt_thlt', "                tjz     pa, #rt_tnextw                  ' no task can run: wait (an interrupt may let one go on)", '                ror     pa, rt_tnum', '                encod   pa', '                add     rt_tnum, pa', '                and     rt_tnum, #$1F',
    '                mov     ptrb, rt_tnum', '                mul     ptrb, ##' + 4 * n, '                add     ptrb, rt_tbase', '                setq    ' + sq, '                rdlong  rt_tw, ptrb', '                mov     ptra, rt_tsp', '                jmp     rt_tw',
    'rt_tsave        mov     rt_tsp, ptra', '                mov     ptrb, rt_tnum', '                mul     ptrb, ##' + 4 * n, '                add     ptrb, rt_tbase', '                setq    ' + sq, '        _ret_   wrlong  rt_tw, ptrb',
    "rt_taskret      bitl    rt_tena, rt_tnum                ' a task's method has returned, or TASKSTOP of itself", '                tjnz    rt_tena, #rt_tnextw', '                cogid   pa', '                cogstop pa',
    "rt_taskctl      not     pa wz                           ' TASKSTOP / TASKHALT / TASKCONT (pb = 0 / 1 / 2) of task pa (-1: this one)", '                and     pa, #$1F', '        if_z    mov     pa, rt_tnum', '                tjz     pb, #.stop', '                cmp     pb, #2 wc', '                bitc    rt_thlt, pa', '                cmp     pa, rt_tnum wz', '        if_z    jmp     #rt_tasknext', '                ret',
    '.stop           bitl    rt_tena, pa', '                cmp     pa, rt_tnum wz', '        if_nz   ret', '                pop     pb', '                jmp     #rt_taskret',
    "rt_taskchk      not     pa wz                           ' TASKCHK(pa) -> pa: 0 free, 1 running, 2 halted", '                and     pa, #$1F', '        if_z    mov     pa, rt_tnum', '                modc    _clr wc', '                testb   rt_tena, pa wz', '        if_z    testb   rt_thlt, pa wc', '                wrz     pa', '        _ret_   addx    pa, #0',
    "rt_tnew         not     pa wz                           ' TASKSPIN: the task wanted (-1: a free one) -> its place in pa, C when all 32 are taken", '                and     pa, #$1F', '                modc    _clr wc', '        if_nz   ret', '                not     pb, rt_tena wz', '        if_z    modc    _set wc', '        _ret_   encod   pa, pb']; }
  if (part === 'float') T = []; else if (part === 'rest') return T;
  const has = n => G.rt.has(n), I = (...l) => T.push(...l.map(x => !x || /^(rt_|\.|'|\s)/.test(x) ? x : '                ' + x.replace(/^(\S+)\s+/, (m, a) => a.padEnd(8))));
  const X = (c, x) => '        ' + c.padEnd(8) + x.trim().replace(/^(\S+)\s+/, (m, a) => a.padEnd(8));
  if ([...G.rt].some(n => FDEP[n])) T.push('', "' FLOATING POINT, as the Spin2 interpreter works it out (its own routines; rt_fm is the value, rt_fl the left one)");
  else return T;
  if (has('qmul')) I('', "' FAST float *. float (the switch): three 16-bit multiplies in place of the CORDIC; the last bit is cut, not rounded;", "' no NaN, and a number below the smallest normal one counts as 0",
    'rt_qmul         mov     rt_fs, rt_fl', 'xor rt_fs, rt_fm', 'mov rt_fx, rt_fl', 'shl rt_fx, #1', 'shr rt_fx, #24 wz', X('if_nz', 'mov rt_gx, rt_fm'), X('if_nz', 'shl rt_gx, #1'), X('if_nz', 'shr rt_gx, #24 wz'), X('if_z', 'jmp #rt_qzero'),
    'add rt_fx, rt_gx', 'sub rt_fx, #127', 'zerox rt_fl, #22', 'bith rt_fl, #23', 'zerox rt_fm, #22', 'bith rt_fm, #23', 'mov pa, rt_fl', 'shr pa, #12', 'mov pb, rt_fm', 'shr pb, #12', 'mov rt_gm, pa', 'mul rt_gm, pb',
    'zerox rt_fl, #11', 'zerox rt_fm, #11', 'mul rt_fl, pb', 'mul rt_fm, pa', 'add rt_fl, rt_fm', 'shr rt_fl, #12', 'add rt_gm, rt_fl', 'testb rt_gm, #23 wc', X('if_nc', 'shl rt_gm, #1'), X('if_c', 'add rt_fx, #1'), 'mov rt_fl, rt_gm', 'jmp #rt_qpack');
  if (has('qadd')) I('', "' FAST float -. float and float +. float (the switch): the larger one first, the other shifted to it, 7 bits to spare, cut not rounded",
    'rt_qsub         bitnot  rt_fm, #31', 'rt_qadd         mov     pa, rt_fl', 'bitl pa, #31', 'mov pb, rt_fm', 'bitl pb, #31', 'cmp pa, pb wc', X('if_c', 'xor rt_fl, rt_fm'), X('if_c', 'xor rt_fm, rt_fl'), X('if_c', 'xor rt_fl, rt_fm'),
    'mov rt_gx, rt_fm', 'shl rt_gx, #1', 'shr rt_gx, #24 wz', X('if_z', 'mov rt_fm, rt_fl'), X('if_z', 'ret'), 'mov rt_fx, rt_fl', 'shl rt_fx, #1', 'shr rt_fx, #24', 'mov pa, rt_fx', 'sub pa, rt_gx', 'cmp pa, #25 wc', X('if_nc', 'mov rt_fm, rt_fl'), X('if_nc', 'ret'),
    'mov rt_fs, rt_fl', 'mov pb, rt_fl', 'xor pb, rt_fm', 'zerox rt_fl, #22', 'bith rt_fl, #23', 'shl rt_fl, #7', 'zerox rt_fm, #22', 'bith rt_fm, #23', 'shl rt_fm, #7', 'shr rt_fm, pa', 'testb pb, #31 wc', X('if_nc', 'add rt_fl, rt_fm'), X('if_c', 'sub rt_fl, rt_fm wz'), X('if_11', 'jmp #rt_qzero'),
    'encod pb, rt_fl', 'subr pb, #30', 'sub rt_fx, pb', 'cmps pb, #0 wc', X('if_c', 'shr rt_fl, #1'), X('if_nc', 'shl rt_fl, pb'), 'shr rt_fl, #7');
  if (has('qadd') || has('qmul')) I("' the parts of a fast result into a float: rt_fl the 24 bits, rt_fx the exponent, rt_fs bit 31 the sign", 'rt_qpack        cmps    rt_fx, #1 wc', X('if_c', 'jmp #rt_qzero'), 'cmps rt_fx, #255 wc', X('if_nc', 'mov rt_fl, #0'), X('if_nc', 'mov rt_fx, #255'),
    'zerox rt_fl, #22', 'shl rt_fx, #23', 'or rt_fl, rt_fx', 'testb rt_fs, #31 wc', 'mov rt_fm, rt_fl', X('_ret_', 'bitc rt_fm, #31'), 'rt_qzero        mov     rt_fm, #0', 'ret');
  if (has('frel')) I('', "' the comparisons: pa says which", 'rt_frel         bitl    rt_fl, #31 wcz', 'cmp rt_fl, ##$7F800001 wc', X('if_nc', 'jmp #.no'), X('if_z', 'neg rt_fl'), 'bitl rt_fm, #31 wcz', 'cmp rt_fm, ##$7F800001 wc', X('if_nc', 'jmp #.no'), X('if_z', 'neg rt_fm'),
    'cmps rt_fl, rt_fm wcz', X('if_z', 'mov pb, #%1000'), X('if_nz', 'mov pb, #%0100'), X('if_c', 'mov pb, #%0010'), 'test pb, pa wc', 'wrc rt_fm', X('_ret_', 'neg rt_fm'), '.no     _ret_   mov     rt_fm, #0');
  if (has('float')) I('', "' FLOAT(integer)", 'rt_float        mov     rt_fn, #0', 'abs rt_fm wc', 'wrc rt_fs', 'encod rt_fx, rt_fm', 'ror rt_fm, rt_fx', 'ror rt_fm, #1', 'shr rt_fm, #2', 'jmp #rt_packf');
  if (has('round')) I('', "' ROUND(float) and TRUNC(float)", 'rt_trunc        mov     pa, #2', 'jmp #rt_round_', 'rt_round        mov     pa, #0', 'rt_round_       call    #rt_unpackf', 'add rt_fx, #1', 'cmp rt_fx, #32 wc', X('if_nc', 'mov rt_fm, #0'), 'shl rt_fm, #31-29', 'subr rt_fx, #31', 'shr rt_fm, rt_fx', 'testbn pa, #1 wc', X('if_c', 'add rt_fm, #1'), 'shr rt_fm, #1', 'testb rt_fs, #0 wc', X('_ret_', 'negc rt_fm'));
  if (has('nan')) I('', "' NAN(float)", 'rt_nan          call    #rt_unpackf', X('_ret_', 'neg rt_fm, rt_fn'));
  if (has('fadd')) I('', "' float -. float and float +. float", 'rt_fsub         bitnot  rt_fm, #31', 'rt_fadd         call    #rt_unpackf2', 'or rt_fn, rt_gn', 'test rt_fs wz', 'negnz rt_fm', 'test rt_gs wz', 'negnz rt_gm', 'mov pb, rt_fx', 'subs pb, rt_gx wcz', 'abs pb', 'fle pb, #31',
    X('if_a', 'sar rt_gm, pb'), X('if_be', 'sar rt_fm, pb'), X('if_be', 'mov rt_fx, rt_gx'), 'add rt_fm, rt_gm', 'abs rt_fm wc', 'wrc rt_fs', 'jmp #rt_packf');
  if (has('fmul')) I('', "' float *. float", 'rt_fmul         call    #rt_unpackf2', 'rt_fmul_u       or      rt_fn, rt_gn', 'xor rt_fs, rt_gs', 'add rt_fx, rt_gx', 'qmul rt_fm, rt_gm', 'getqy rt_fm', 'shl rt_fm, #3', 'jmp #rt_packf');
  if (has('fdiv')) I('', "' float /. float", 'rt_fdiv         call    #rt_unpackf2', 'or rt_fn, rt_gn', 'test rt_gm wz', X('if_z', 'mov rt_fn, #1'), 'xor rt_fs, rt_gs', 'sub rt_fx, rt_gx', 'shr rt_fm, #1', 'qfrac rt_fm, rt_gm', 'getqx rt_fm', 'shr rt_fm, #2', 'jmp #rt_packf');
  if (has('flog')) I('', "' LOG2, LOG10 and LOG (pa = 0, 1, 2)", 'rt_flog         call    #rt_unpackf', 'rt_flog_u       or      rt_fn, rt_fs', 'test rt_fm wz', X('if_z', 'mov rt_fn, #1'), 'qlog rt_fm', 'getqx rt_fm', 'shl rt_fm, #5', 'cmps rt_fx, #0 wc', X('if_c', 'mov rt_fs, #1'), X('if_c', 'not rt_fx'), X('if_c', 'not rt_fm'),
    'encod rt_fl, rt_fx', 'add rt_fl, #1', 'shr rt_fm, rt_fl', 'ror rt_fx, rt_fl', 'or rt_fm, rt_fx', 'mov rt_fx, rt_fl', 'shr rt_fm, #3', 'cmp pa, #1 wcz', X('if_01', 'qmul rt_fm, ##$4D104D42'), X('if_00', 'qmul rt_fm, ##$B17217F8'), X('if_0x', 'getqy rt_fm'), 'jmp #rt_packf');
  if (has('fpow')) I('', "' float POW float, into EXP2", 'rt_fpow         call    #rt_unpackf2', 'call #rt_flog_u', 'call #rt_unpackf', 'call #rt_fmul_u');
  if (has('fexp')) I(has('fpow') ? "' EXP2, EXP10 and EXP (pa = 0, 1, 2)" : '', ...(has('fpow') ? [] : ["' EXP2, EXP10 and EXP (pa = 0, 1, 2)"]), 'rt_fexp         call    #rt_unpackf', 'cmp pa, #1 wcz', X('if_0x', 'shl rt_fm, #2'), X('if_01', 'qmul rt_fm, ##$D49A784C'), X('if_00', 'qmul rt_fm, ##$5C551D95'), X('if_0x', 'getqy rt_fm'),
    'encod rt_fl, rt_fm', 'subr rt_fl, #31', 'shl rt_fm, rt_fl', 'sub rt_fx, rt_fl', 'add rt_fx, #1+2', 'cmps rt_fx, #8 wcz', X('if_a', 'mov rt_fn, #1'), 'cmps rt_fx, #1 wc', 'neg rt_fl, rt_fx', X('if_nc', 'mov pb, rt_fm'), X('if_nc', 'shr pb, rt_fl'), X('if_nc', 'shl rt_fm, rt_fx'), X('if_nc', 'mov rt_fx, pb'),
    X('if_c', 'shr rt_fm, rt_fl'), X('if_c', 'mov rt_fx, #0'), 'bitl rt_fs, #0 wcz', X('if_c', 'not rt_fx'), X('if_c', 'not rt_fm'), 'shr rt_fm, #5', 'or rt_fm, ##29<<27', 'qexp rt_fm', 'getqx rt_fm', 'jmp #rt_packf');
  if (has('fsqrt')) I('', "' FSQRT float", 'rt_fsqrt        call    #rt_unpackf', 'tjz rt_fm, #.z', 'or rt_fn, rt_fs', 'sar rt_fx, #1 wc', X('if_nc', 'shr rt_fm, #1'), 'sub rt_fx, #1', 'qsqrt #0, rt_fm', 'getqx rt_fm', 'jmp #rt_packf', '.z              ret');
  if (has('fpk2')) I('', "' two floats (rt_fl, rt_fm) into their parts", 'rt_unpackf2     call    #rt_unpackf', 'mov rt_gn, rt_fn', 'mov rt_gs, rt_fs', 'mov rt_gx, rt_fx', 'mov rt_gm, rt_fm', 'mov rt_fm, rt_fl');
  if (has('fpk')) I(has('fpk2') ? "' a float into its parts: NaN, sign, exponent, mantissa" : '', ...(has('fpk2') ? [] : ["' a float into its parts: NaN, sign, exponent, mantissa"]), 'rt_unpackf      bitl    rt_fm, #31 wcz', 'wrc rt_fs', 'cmpr rt_fm, ##$7F800000 wc', 'wrc rt_fn', 'mov rt_fx, rt_fm', 'shr rt_fx, #32-1-8 wz', 'zerox rt_fm, #22', X('if_nz', 'bith rt_fm, #23'), X('if_nz', 'shl rt_fm, #29-23'),
    X('if_z', 'encod rt_fx, rt_fm'), X('if_z', 'ror rt_fm, rt_fx'), X('if_z', 'ror rt_fm, #32-29'), X('if_z', 'sub rt_fx, #22'), X('_ret_', 'sub rt_fx, #127'),
    '', "' the parts into a float", 'rt_packf        testbn  rt_fn, #0 wc', X('if_nc', 'not rt_fm, #0'), X('if_c', 'encod pb, rt_fm wc'), X('if_nc', 'ret'), 'ror rt_fm, pb', 'bitl rt_fm, #0', 'add rt_fm, #$100 wc', 'addx rt_fx, pb', 'add rt_fx, #127-29', 'fges rt_fx, ##-23', 'fles rt_fx, #255 wc', X('if_c', 'not rt_fm, #0'),
    'cmps rt_fx, #1 wc', X('if_c', 'rcr rt_fm, #1'), X('if_c', 'neg rt_fx'), X('if_c', 'shr rt_fm, rt_fx'), 'shr rt_fm, #8', X('if_nc', 'setbyte rt_fm, rt_fx, #3'), 'testb rt_fs, #0 wc', X('_ret_', 'rcr rt_fm, #1'));
  return T;
}
module.exports = { compile };
