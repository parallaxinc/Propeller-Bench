// Spin (P1) -> PASM: the code generator (docs/SPIN-PASM-DESIGN.md). One image per cog: every method a cog can
// reach is compiled into that cog's own program; parameters, locals and temporaries are fixed cog registers laid
// out by call depth (no stack: recursion is refused for now). The output is one .spin file: the user's CON and DAT
// as they were, the VARs as DAT, a one-line Spin boot, and an "org 0" image for every cog that is started.
'use strict';
const { parse, constValue, binop, unop, SpinError, REGS, preprocess, objFiles } = require('./parse.js');
const RESERVED = new Set(('abs absneg add addabs adds addsx addx and andn call clkset cmp cmps cmpsub cmpsx cmpx cogid coginit cogstop djnz hubop jmp jmpret lockclr locknew lockret lockset max maxs min mins mov movd movi movs muxc muxnc muxnz muxz neg negc negnc negnz negz nop or rcl rcr rdbyte rdlong rdword ret rev rol ror sar shl shr sub subabs subs subsx subx sumc sumnc sumnz sumz test testn tjnz tjz waitcnt waitpeq waitpne waitvid wrbyte wrlong wrword xor org fit res file byte word long ' +
  'con var obj pub pri dat if ifnot elseif elseifnot else case other repeat from to step while until next quit return abort not result true false posx negx pi string constant float round trunc ' +
  'par cnt ina inb outa outb dira dirb ctra ctrb frqa frqb phsa phsb vcfg vscl spr clkfreq clkmode chipver cogid cognew reboot lookup lookupz lookdown lookdownz strsize strcomp ' +
  'bytefill wordfill longfill bytemove wordmove longmove waitcnt wc wz wr nr').split(' '));
const SIMPLE = { '+': 'add', '-': 'sub', '&': 'and', '|': 'or', '^': 'xor', '<<': 'shl', '>>': 'shr', '~>': 'sar', '<-': 'rol', '->': 'ror', '#>': 'mins', '<#': 'maxs' };
const CMP = { '<': 'b', '>': 'a', '=<': 'be', '=>': 'ae', '==': 'e', '<>': 'ne' }, CMPNOT = { b: 'ae', a: 'be', be: 'a', ae: 'b', e: 'ne', ne: 'e' }, CMPSWAP = { '<': '>', '>': '<', '=<': '=>', '=>': '=<', '==': '==', '<>': '<>' };
const SHADOW_OK = new Set(['outa', 'dira', 'ctra', 'ctrb', 'frqa', 'frqb', 'vcfg', 'vscl', 'outb', 'dirb']);     // (registers that read back what was written, as a destination)
const isImm = o => typeof o === 'string' && o[0] === '#';
const hex = v => (v >>> 0).toString(16).toUpperCase();

function fold(e, P) {
  if (!e || typeof e !== 'object') return e;
  if (Array.isArray(e)) { for (let k = 0; k < e.length; k++) e[k] = fold(e[k], P); return e; }
  for (const k in e) if (k !== 'loc' && k !== 'sec' && e[k] && typeof e[k] === 'object') e[k] = fold(e[k], P);
  if (e.t === 'spr' && e.idx.t === 'num') return { t: 'reg', name: Object.keys(REGS).find(k => REGS[k] === 0x1F0 + (e.idx.v & 15)), line: e.line };      // SPR[constant] is the register by its name
  if (e.t === 'objcon') return { t: 'num', v: P.objcon(e.obj, e.name), line: e.line };
  if (e.t === 'bin' || e.t === 'un') { if (e.t === 'un' && e.op === '@@') return e; const v = constValue(e, P || {}); if (v !== null && v !== undefined) return { t: 'num', v, line: e.line }; }
  return e;
}
function walk(e, f) {
  if (!e || typeof e !== 'object') return;
  if (Array.isArray(e)) { e.forEach(x => walk(x, f)); return; }
  if (e.t) f(e);
  for (const k in e) if (k !== 'loc' && k !== 'sec' && e[k] && typeof e[k] === 'object') walk(e[k], f);
}
const hasSE = e => { let r = false; walk(e, x => { if (x.t === 'asg' || x.t === 'pre' || x.t === 'post' || x.t === 'call' || (x.t === 'intr' && !/^(clkfreq|clkmode|chipver|cogid|string|constant)$/.test(x.n))) r = true; }); return r; };
const hasCall = e => { let r = false; walk(e, x => { if (x.t === 'call' || (x.t === 'bin' && /^(\*|\*\*|\/|\/\/)$/.test(x.op)) || x.t === 'intr' || x.t === 'lookup' || (x.t === 'un' && /^(\^\^|>\|)$/.test(x.op)) || (x.t === 'asg' && /^(\*|\*\*|\/|\/\/)$/.test(x.op))) r = true; }); return r; };

class Compiler {
  // opts.files: { "name.spin": text } - the objects the program names (any letter case, with or without .spin)
  //   and, for the size sum, the files a DAT's FILE names: { "name.ext": a string of its bytes } (or opts.fileSizes: { "name.ext": bytes })
  constructor(text, name, opts) {
    this.opts = opts || {}; this.name = name; this.srcText = text; this.files = {};
    // (opts.dense: how hard the program is squeezed - 0 the standard form; set by compile() when the program does not fit)
    this.dense = this.opts.dense | 0; this.overlay = this.dense >= 1 && !this.opts.noOverlay; for (const k in (this.opts.files || {})) this.files[k.toLowerCase().replace(/\.spin$/, '')] = this.opts.files[k]; this.rawFiles = {}; for (const k in (this.opts.files || {})) this.rawFiles[k.toLowerCase()] = this.opts.files[k];          // (a FILE's bytes are counted from here: a string of its bytes, or opts.fileSizes: { name: bytes })
    this.used = new Set(RESERVED); this.progs = new Map(); this.insts = [];
    this.hub = []; this.hubSize = [];              // lines of hub data we add (strings, tables, frames), and each one's [alignment, bytes]
    this.images = []; this.imageOf = new Map(); this.strN = 0;
    // THE PREPROCESSOR FIRST (parse.js: preprocess), every file: the top file, then each object where it is first named,
    // an object's own objects before the next one (what a file exports with #PRAGMA EXPORTDEF reaches the files read after
    // it). opts.defines: { NAME: 'value' } - or a list of names - are every file's from the start.
    { const dd = this.opts.defines || {}, defs = {}; if (Array.isArray(dd)) for (const k of dd) defs[k] = ''; else for (const k in dd) defs[k] = dd[k];
      this.pp = { defines: defs, exported: new Map(), msgs: [], file: n => { const k = String(n).toLowerCase(); return this.rawFiles[k] !== undefined ? this.rawFiles[k] : this.rawFiles[k + '.spin']; } }; }
    this.ppText = new Map();
    { const keyOf = n => n.toLowerCase().replace(/\.spin$/, ''), top = keyOf(name); this.ppText.set(top, preprocess(text, name, this.pp));
      const visit = key => { for (const f of objFiles(this.ppText.get(key))) { const k = keyOf(f); if (!this.ppText.has(k) && this.files[k] !== undefined) { try { this.ppText.set(k, preprocess(this.files[k], f, this.pp)); } catch (e) { if (e instanceof SpinError && !e.file) { e.file = f; e.message = f + ', ' + e.message; } throw e; } visit(k); } } };
      visit(top); }
    this.top = this.instance(this.load(name, text, true), null, '');
    this.prog = this.top.prog; this.vsym = this.top.vsym;
    // where every VAR is: they start at $0018 in every compiled program (each object's longs, words, bytes, as Spin lays them out)
    // (opts.varBase, for the tests: the VARs begin there instead, after longs of nothing - where the bytecode has them,
    //  so that an address worked out from a VAR's address, like a bitmap's 64-byte boundary, is the same in both)
    { let at = this.opts.varBase || 0x18; for (const I of this.insts) for (const size of [4, 2, 1]) for (const v of I.prog.vars) if (v.size === size) { at = (at + size - 1) & -size; if (I.varAt === undefined) I.varAt = at; (I.varMap = I.varMap || {})[v.name] = [at, size * v.count]; at += size * v.count; I.varSize = at - I.varAt; } this.varEnd = at; }
    // (opts.share: the files whose methods are compiled ONCE for all their objects - see Fn.vb)
    this.share = new Set(this.dense >= 2 || this.opts.shareStd ? this.opts.share || [] : []);
    // (the densest form: no loaded loops - the cog's buffer for them holds methods instead, and a loop in the hub is run from there)
    this.noLoad = !!this.opts.noLoad || this.dense >= 3;
    // (where no loop can be loaded - the smallest form, a big program - a fill, a move, STRSIZE and STRCOMP are routines in the
    //  cog: their loops run from the hub would be slower than the interpreter's own. 14 Dec 2026.)
    this.helpers = !!this.opts.helpers || this.noLoad || !!this.opts.big;
  }
  // an object file, parsed once
  load(name, text, top) {
    const key = name.toLowerCase().replace(/\.spin$/, ''); let P = this.progs.get(key); if (P) return P;
    if (text === undefined) { text = this.files[key]; if (text === undefined) throw new SpinError(`the object "${name}" is not among the files given`); }
    text = this.ppText.has(key) ? this.ppText.get(key) : preprocess(text, name, this.pp);
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    try { P = parse(text, name, (file, cn) => this.load(file).con[cn], fn => { const k = String(fn).toLowerCase(), v = this.rawFiles[k] !== undefined ? this.rawFiles[k] : this.rawFiles[k + '.spin']; return v !== undefined ? v.length : (this.opts.fileSizes || {})[k]; }); } catch (e) { if (e instanceof SpinError && !top && !e.file) { e.file = name; e.message = name + ', ' + e.message; } throw e; } P.key = key; P.srcLines = text.replace(/\r\n?/g, '\n').split('\n'); this.progs.set(key, P);
    for (const k in P.con) this.used.add(k); for (const k in P.dat || {}) this.used.add(k);
    P.dprefix = top ? '' : this.uniq(key.replace(/[^a-z0-9_]/g, '_').slice(0, 12)).replace(/_+$/, '') + '_';
    P.kids = {}; for (const o of P.objs) P.kids[o.name] = this.load(o.file);
    P.objcon = (obj, cn) => { const k = P.kids[obj]; if (!k || k.con[cn] === undefined) throw new SpinError(`${obj}#${cn} is not a constant`); return k.con[cn]; };
    for (const m of P.methods) m.body = fold(m.body, P);
    return P;
  }
  // an object as it is used: its own VARs (the DAT is the file's, shared)
  instance(P, parent, path) {
    const I = { id: this.insts.length, prog: P, path, vsym: {}, kids: {} }; this.insts.push(I);
    for (const v of P.vars) I.vsym[v.name] = this.uniq('v_' + (path ? path + '_' : '') + v.name);
    for (const o of P.objs) { I.kids[o.name] = []; for (let k = 0; k < o.count; k++) I.kids[o.name].push(this.instance(P.kids[o.name], I, (path ? path + '_' : '') + o.name + (o.count > 1 ? k : ''))); }
    return I;
  }
  // CON / DAT lines as they go into the output: an object's names get its prefix (names), obj#CONSTANT becomes its value;
  // comments and strings are left alone ({ } nests, {{ }} ends at the first }})
  relabel(Q, lines, names) {
    let depth = 0; const out = [];
    for (const l of lines) {
      let t = l.text, r = '', q = false, k = 0;
      while (k < t.length) {
        const ch = t[k];
        if (depth < 0) { if (ch === '}' && t[k + 1] === '}') { depth = 0; r += '}}'; k += 2; } else { r += ch; k++; } continue; }
        if (depth) { if (ch === '{') depth++; else if (ch === '}') depth--; r += ch; k++; continue; }
        if (q) { if (ch === '"') q = false; r += ch; k++; continue; }
        if (ch === '"') { q = true; r += ch; k++; continue; }
        if (ch === "'") { r += t.slice(k); break; }
        if (ch === '{') { if (t[k + 1] === '{') { depth = -1; r += '{{'; k += 2; } else { depth++; r += ch; k++; } continue; }
        if (/[A-Za-z_]/.test(ch)) {
          const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(t.slice(k)); const w = m[0], local = k > 0 && t[k - 1] === ':';
          const oc = !local && Q.kids[w.toLowerCase()] ? /^\s*#\s*([A-Za-z_][A-Za-z0-9_]*)/.exec(t.slice(k + w.length)) : null;
          if (oc) { const v = Q.objcon(w.toLowerCase(), oc[1].toLowerCase()); r += v < 0 || v > 65535 ? '$' + hex(v) : v; k += w.length + oc[0].length; continue; }
          r += !local && names && names.has(w.toLowerCase()) ? Q.dprefix + w : w; k += w.length; continue;
        }
        if (/[0-9$%]/.test(ch)) { const m = /^[$%]*[0-9A-Fa-f_]*/.exec(t.slice(k)); r += m[0] || ch; k += (m[0] || ch).length; continue; }
        r += ch; k++;
      }
      out.push(r);
    }
    return out;
  }
  hubAdd(text, align, bytes) { this.hub.push(text); this.hubSize.push([align, bytes]); }
  uniq(n) { n = n.toLowerCase().replace(/[^a-z0-9_]/g, '_'); let k = n, i = 2; while (this.used.has(k)) k = n + '_' + i++; this.used.add(k); return k; }
  compile() {
    const main = this.prog.methods.find(m => m.pub); if (!main) throw new SpinError('no PUB method');
    this.image(main, this.top);
    for (let k = 0; k < this.images.length; k++) this.images[k].build();
    const again = o => new Compiler(this.srcText, this.name, Object.assign({}, this.opts, o)).compile();
    // (a cog with methods in the hub: its fills, moves, STRSIZE and STRCOMP are routines in the cog - a few longs each, there
    //  for good, and a loop around them can still be loaded; their loops loaded one at a time would push each other out)
    if (!this.helpers && !this.opts.noHelpers && this.images.some(im => im.kernel && im.usedInner)) return again({ helpers: true });
    if (this.overlay && this.images[0].started) return again({ noOverlay: true });
    if (this.dense >= 2 && this.opts.share === undefined) return again({ share: this.sharePlan() });          // (asked for outright, in a test: the plan from this build)          // (the first cog's program is started again later: it must stay)
    const out = this.output();
    // DOES IT FIT? The P1 compiler's own sum: the program, its _STACK and _FREE longs, in 32 KB. If not, the next denser form.
    if ((this.opts.dense === undefined || this.opts.denseAuto) && out.fit.over > 0 && this.dense < DENSEST) return again({ dense: this.dense + 1, denseAuto: true, first: this.opts.first || out.fit, share: this.sharePlan() });
    // SHARING FOR SPEED (14 Dec 2026): a program that fits but has methods in the hub, and files used for several
    // objects - with those files' methods there once, more of it may run in the cog. Both are built; the shared one is
    // taken when the heat left in the hub falls by a good part.
    if (!this.dense && this.opts.dense === undefined && !this.opts.shareStd && !this.opts.noShareStd && out.fit.over <= 0 && out.hubHeat > 0) {
      const plan = [...this.sharePlan()];
      if (plan.length) { let alt = null; try { alt = again({ shareStd: true, share: plan }); } catch (e) { alt = null; } if (alt && alt.fit.over <= 0 && alt.fit.dense === 0 && alt.hubHeat < out.hubHeat * 0.6) return alt; }
    }
    return out;
  }
  // THE FILES WHOSE METHODS CAN BE COMPILED ONCE FOR ALL THEIR OBJECTS (the standard form gives every object its own
  // copy of its file's methods, with its VARs' addresses as constants: the fastest, and twice the code for two objects).
  // A file is shared when one cog reaches two or more of its objects. Not when it starts one of its own methods in a
  // cog (that cog's program is made for one object), nor when its objects are not laid out alike.
  sharePlan() {
    const share = new Set(), progs = [...this.progs.values()];
    for (const im of this.images) { const by = new Map(); for (const f of im.fns) { const k = f.inst.prog.key; if (!by.has(k)) by.set(k, new Set()); by.get(k).add(f.inst.id); } for (const [k, set] of by) if (set.size > 1) share.add(k); }
    const starts = Q => { let r = false; for (const m of Q.methods) walk(m.body, x => { if (x.t === 'intr' && /^cog(new|init)$/.test(x.n) && (x.args || []).some(a => a && a.t === 'call')) r = true; }); return r; };
    const plain = Q => !Q.vars.length && !starts(Q) && Object.values(Q.kids).every(plain);          // (nothing in it depends on which object it is)
    const kidsOf = I => [].concat(...Object.values(I.kids));
    // (a shared file's sub-objects are reached from its one copy: their files are shared too)
    for (let grew = true; grew;) { grew = false; for (const Q of progs) if (share.has(Q.key)) for (const K of Object.values(Q.kids)) if (!plain(K) && !share.has(K.key)) { share.add(K.key); grew = true; } }
    const bad = Q => {
      if (starts(Q)) return true; const mine = this.insts.filter(I => I.prog === Q);
      if (!Q.vars.length) return !plain(Q);
      const sig = I => kidsOf(I).map(K => K.varAt === undefined ? 'x' : K.varAt - I.varAt).join(',');
      return mine.some(I => sig(I) !== sig(mine[0])) || Object.values(Q.kids).some(K => !plain(K) && !share.has(K.key));
    };
    for (let again = true; again;) { again = false; for (const Q of progs) if (share.has(Q.key) && bad(Q)) { share.delete(Q.key); again = true; } }
    return [...share];
  }
  // WHAT CAN HOLD A MEASURED TIME (for the tests, opts.map): the compiled program is faster, so a value that comes from
  // CNT, from a counter's PHS or from the pins (INA: video and counters are on them, and other cogs) is not the same in
  // both - nor is what is worked out from it. Found from the source,
  // without regard to order: a variable is 'timed' if anything timed is ever put into it; a method if it returns one.
  // flow: a condition or a loop's count is timed (so the two programs may go different ways); wild: a timed value is
  // written through a pointer; reg: into a counter or pin register.
  timed() {
    const T = new Set(), R = { flow: false, wild: false, reg: false }; let grew = true;
    const add = k => { if (!T.has(k)) { T.add(k); grew = true; } };
    for (const Q of this.progs.values()) for (const m of Q.methods) {
      const L = x => 'l:' + Q.key + ':' + m.name + ':' + (x.loc.kind === 'result' ? '=' : x.loc.kind + x.loc.i);
      const callee = x => { const F = x.obj ? Q.kids[x.obj] : Q; const g = F && F.methods.find(y => y.name === x.name); return g ? [F, g] : null; };
      const tv = e => { let r = false; walk(e, x => { if (x.t === 'reg' && /^(cnt|phsa|phsb|ina|inb)$/.test(x.name)) r = true; else if (x.t === 'spr') r = true; else if (R.wild && (x.t === 'mem' || (x.t === 'var' && x.scope !== 'local'))) r = true; else if (x.t === 'var') { if (T.has(x.scope === 'local' ? L(x) : (x.scope === 'var' ? 'v:' : 'd:') + Q.key + ':' + x.name)) r = true; } else if (x.t === 'call') { const c = callee(x); if (c && T.has('r:' + c[0].key + ':' + c[1].name)) r = true; } }); return r; };
      const into = a => { if (!a) return; if (a.t === 'var') add(a.scope === 'local' ? L(a) : (a.scope === 'var' ? 'v:' : 'd:') + Q.key + ':' + a.name); else if (a.t === 'mem') { if (!R.wild) { R.wild = true; grew = true; } } else if (a.t === 'reg' || a.t === 'spr') { if (!R.reg) { R.reg = true; grew = true; } } };
      m.timedScan = () => {
        walk(m.body, x => {
          if (x.t === 'asg') { if (tv(x.v) || (x.op !== ':=' && tv(x.a))) into(x.a); }
          else if (x.t === 'call') { const c = callee(x); if (c) (x.args || []).forEach((a, i) => { if (tv(a)) add('l:' + c[0].key + ':' + c[1].name + ':param' + i); }); }
          else if (x.t === 'return' || x.t === 'abort') { if (x.e && tv(x.e)) add('r:' + Q.key + ':' + m.name); }
          else if (x.t === 'intr' && /^(byte|word|long)(fill|move)$/.test(x.n)) { if ((x.args || []).some(tv) && !R.wild) { R.wild = true; grew = true; } }
          else if (x.t === 'if') { if (x.arms.some(a => tv(a.cond)) && !R.flow) { R.flow = true; grew = true; } }
          else if (x.t === 'case') { if (tv(x.sel) && !R.flow) { R.flow = true; grew = true; } }
          else if (x.t === 'repeat') { if ([x.cond, x.count, x.from, x.to, x.step].some(e => e && tv(e)) && !R.flow) { R.flow = true; grew = true; } if (x.kind === 'from' && (tv(x.from) || tv(x.to))) into(x.v); }
          else if (x.t === 'lookup') { if (tv(x.sel) && !R.flow) { /* (a value picked by a timed index: timed, by tv's walk of the list - nothing more) */ } }
        });
        if (T.has('l:' + Q.key + ':' + m.name + ':=')) add('r:' + Q.key + ':' + m.name);
      };
    }
    while (grew) { grew = false; for (const Q of this.progs.values()) for (const m of Q.methods) m.timedScan(); }
    R.vars = [...T].filter(k => k[0] === 'v').map(k => k.slice(2).split(':')); R.dat = [...new Set([...T].filter(k => k[0] === 'd').map(k => k.slice(2).split(':')[0]))];
    return R;
  }
  image(m, inst) { const key = inst.id + ':' + m.name; let im = this.imageOf.get(key); if (!im) { im = new Image(this, m, this.images.length, inst); this.imageOf.set(key, im); this.images.push(im); } return im; }
  output() {
    const P = this.prog, o = [];
    o.push(`' ${this.name} compiled to PASM by the Propeller Bench Spin compiler (a first version, 13 Dec 2026).`, "' No Spin interpreter runs: every cog that is started has its own PASM program, made from the methods it can reach.", "' Parameters, locals and temporaries are cog registers. A method that does not fit in the cog lives in the hub and is", "' run from there by a small kernel (z_lmm). Each Spin line is the comment above the instructions it became.", "'");
    for (const im of this.images) { o.push(`' cog ${im.root.name}: ${im.longs} of 496 longs in the cog${im.kernel ? ', ' + im.hubLongs + ' longs of code in the hub' : ''}`); for (const m of im.placed) o.push(`'   ${m.name.padEnd(16)} ${m.where === 'inlined' ? 'inside its only caller' : 'in the ' + m.where + ', ' + m.longs + ' longs'}`); }
    const conAt = o.length;
    for (const r of this.relabel(P, P.conLines, null)) o.push(r);
    const conEnd = o.length;
    o.push('PUB z_boot', `  coginit(0, @${this.images[0].label}, 0)`);
    // the VARs first: they start at $0018 in every compiled program (longs, words, bytes, as Spin lays them out)
    // (opts.varBase, for the tests: the DAT first, then longs of nothing up to that address, then the VARs - see the constructor)
    const VB = this.opts.varBase | 0, vars = {}, varLines = ["' the VAR variables"];
    for (const I of this.insts) for (const size of [4, 2, 1]) for (const v of I.prog.vars) if (v.size === size) { varLines.push(`${(I.vsym[v.name] + ' ').padEnd(14)}${{ 4: 'long', 2: 'word', 1: 'byte' }[size]}    0[${v.count}]`); if (I === this.top) vars[v.name] = I.varMap[v.name][0]; }
    // (opts.map, for the tests that compare a compiled program's memory with the bytecode's: where each file's DAT
    //  begins, where the last one ends, and where each cog's program is - a table found by its first long)
    const MAP = this.opts.map, mapD = []; const mark = () => { if (MAP) { const n = this.uniq('z_map_d' + mapD.length); mapD.push(n); o.push('DAT', n); } };
    let size = 0x18, unsure = false;
    if (!VB) { o.push('DAT'); for (const l of varLines) o.push(l); size = this.varEnd; }
    // (each file's DAT begins on a long, and at cog address 0, as it does in a Spin object: PASM that has no ORG of its own
    //  is assembled from 0 there - here the VARs and the other files' DAT come before it)
    const HEAD = ['DAT', '              long', '              org     0'];
    const parts = [];          // (where each part of the file ends, by this sum: for the tests)
    mark(); o.push(...HEAD);
    size = ((size + 3) & ~3) + P.datBytes; unsure = P.datUnsure; parts.push([P.key, size]);
    for (const r of this.relabel(P, P.datLines, null)) o.push(r);
    // the objects: their constants and their DAT, with every name of theirs given the object's prefix
    for (const Q of this.progs.values()) {
      if (Q === P) continue; const names = new Set(Object.keys(Q.con).concat(Object.keys(Q.dat || {})));
      mark(); o.push(...HEAD); size = ((size + 3) & ~3) + Q.datBytes; unsure = unsure || Q.datUnsure; parts.push([Q.key, size]);
      o.push(`' ---- the object ${Q.name}: its constants and its DAT (its names begin ${Q.dprefix}) ----`, 'CON');
      for (const k of Q.conOrder) if (!/^_(clkmode|xinfreq|clkfreq|stack|free)$/.test(k)) o.push(`  ${Q.dprefix}${k} = ${Q.con[k] < 0 || Q.con[k] > 65535 ? '$' + hex(Q.con[k]) : Q.con[k]}`);
      for (const r of this.relabel(Q, Q.datLines, names)) o.push(r);
    }
    if (VB) { const pad = VB - ((size + 3) & ~3); if (pad < 0 || unsure) throw new SpinError(`the VARs cannot be put at $${hex(VB)}: the DAT ends at $${hex(size)}` + (unsure ? ' or after (a FILE is in it)' : '')); o.push('DAT', '              long', `              long    0[${pad >> 2}]`); for (const l of varLines) o.push(l); size = this.varEnd; }
    mark();
    if (MAP) { o.push('DAT', 'z_map        long    $5A4D4150, ' + mapD.length + ', ' + mapD.map(n => '@' + n + ' + 16').join(', '), '             long    ' + this.images.length + ', ' + this.images.map(im => '@' + im.label + ' + 16, ' + (im.rec ? (im.n ? 'z' + (im.n + 1) : 'z') + '_sp' : '$FFFF')).join(', '), '             long    ' + (this.images[0].ovEnd ? `((@${this.images[0].ovEnd} - @${this.images[0].label}) >> 2) + 8` : '0')); size = ((size + 3) & ~3) + 4 * (4 + mapD.length + 2 * this.images.length); }
    if (this.hub.length) o.push('DAT');
    if (this.hub.length) { o.push("' strings and tables"); for (const l of this.hub) o.push(l); }
    this.hubSize.forEach(([al, n]) => { size = ((size + al - 1) & -al) + n; }); parts.push(['hub', size]);
    for (const im of this.images) size = ((size + 3) & ~3) + 4 * (im.codeLongs + im.dataLongs + im.hubLongs);
    size = (size + 7 + 3) & ~3;          // (the one Spin statement that starts cog 0)
    // THE FIRST COG'S PROGRAM LAST (when the program did not fit): it is needed once, to load cog 0, before any of the
    // program runs. After that its longs are free memory, so the program's _STACK / _FREE may lie over them.
    const boot = this.images[0], relief = this.overlay ? boot.codeLongs + boot.dataLongs : 0;
    for (const im of this.images) { if (im === boot && this.overlay) continue; o.push(''); for (const l of im.text) o.push(l); }
    if (this.overlay) { if (boot.text.length > boot.hubAt) { o.push('', 'DAT'); for (const l of boot.text.slice(boot.hubAt)) o.push(l); } o.push('', "' (the last thing in the program: cog 0 is loaded from here once, then the program's free memory may lie over it)"); for (const l of boot.text.slice(0, boot.hubAt)) o.push(l); }
    const stack = P.con._stack !== undefined ? P.con._stack : 16, free = P.con._free || 0;
    const fit = { size, parts, stack, free, dense: this.dense, relief, over: Math.max(0, Math.ceil((size + 4 * Math.max(0, stack + free - relief) - 32768) / 4)), first: this.opts.first };
    if (relief) {
      const s2 = Math.max(0, stack - relief), f2 = Math.max(0, free - (relief - (stack - s2)));
      for (let k = conAt; k < conEnd; k++) { const q = o[k].indexOf("'"), code = q < 0 ? o[k] : o[k].slice(0, q); o[k] = code.replace(/\b_stack\b/gi, 'z_stack_asked').replace(/\b_free\b/gi, 'z_free_asked') + (q < 0 ? '' : o[k].slice(q)); }
      o.splice(conEnd, 0, 'CON', `  _stack = ${s2}          ' (the program asks for ${stack} longs of stack and ${free} free: ${relief} of them lie over cog 0's program, at the end)`, `  _free = ${f2}`);
    }
    // (what was done to make it fit, in plain words: for the file's first lines and for the add-on's report)
    fit.made = [];
    if (relief) fit.made.push(`cog 0's own program (${relief} longs) is the last thing in the file: once cog 0 is loaded, the program's stack and free memory may lie over it`);
    if (this.share.size && !this.dense) o.splice(5, 0, `' The methods of ${[...this.share].join(', ')} are here once for all the objects of that file: more of the program then runs in the`, "' cog. They reach an object's VARs through a register (vb_...) that holds its VAR address.", "'");
    if (this.share.size && this.dense) fit.made.push(`the methods of ${[...this.share].join(', ')} are there once for all the objects of that file (the standard form gives each object its own copy): they reach an object's VARs through a register (vb_...) that holds its VAR address`);
    if (this.dense >= 3) fit.made.push('no loop is loaded into the cog to run there: the room for that holds methods instead (a loop in the hub is slower)');
    if (this.dense) { const wrap = t => { const out = []; let l = "'   - "; for (const w of t.split(' ')) { if (l.length + w.length > 118) { out.push(l.trimEnd()); l = "'     "; } l += w + ' '; } out.push(l.trimEnd()); return out; };
      o.splice(5, 0, "' THIS PROGRAM DID NOT FIT IN THE 32 KB IN THE STANDARD FORM" + (fit.first ? ` (it was ${fit.first.over} longs over)` : '') + ', so it was made smaller:', ...[].concat(...fit.made.map(wrap)), fit.over ? `'   IT IS STILL ${fit.over} LONGS TOO BIG.` : "'   Now it fits.", "'"); }
    const map = MAP ? { overlay: !!relief, varsAfterDat: !!VB, timed: this.timed(), files: [P.key].concat([...this.progs.values()].filter(Q => Q !== P).map(Q => Q.key)), insts: this.insts.map(I => ({ path: I.path, file: I.prog.key, at: I.varAt, size: I.varSize, vars: I.varMap || {}, kids: Object.keys(I.kids).map(n => I.kids[n].map(K => K.id)) })) } : undefined;
    const hubHeat = this.images.reduce((n, im) => n + im.placed.reduce((q, m) => q + (m.where === 'hub' ? m.heat : 0), 0), 0);
    return { text: o.join('\n') + '\n', vars, map, size, sizeUnsure: unsure, fit, hubHeat, messages: this.pp.msgs, shared: this.share.size && !this.dense ? [...this.share] : undefined, report: this.images.map(im => ({ root: im.root.name, longs: im.longs, code: im.codeLongs, regs: im.regLongs, hub: im.hubLongs, kernel: im.kernel, loaded: im.fcN || 0, methods: im.placed })) };
  }
}

// ── one cog's program ──
class Image {
  constructor(C, root, n, inst) { this.C = C; this.root = root; this.n = n; this.inst = inst; this.label = C.uniq((n ? 'cog_' : 'cog_') + root.name); this.fns = []; this.fnOf = new Map(); this.loopN = 0; this.kpool = new Map(); this.apool = new Map(); this.rt = new Set(); this.text = []; this.labN = 0; this.vbs = new Map(); this.temps = new Set(); this.relFr = new Map(); this.frOf = new Map(); }
  vbReg(P) { let n = this.vbs.get(P.key); if (!n) { n = this.C.uniq('vb_' + P.key.replace(/[^a-z0-9_]/g, '_').slice(0, 14)); this.vbs.set(P.key, n); } return n; }
  fn(m, inst) { const key = (this.C.share.has(inst.prog.key) ? 'S' + inst.prog.key : inst.id) + ':' + m.name; let f = this.fnOf.get(key); if (!f) { f = new Fn(this, m, inst); this.fnOf.set(key, f); this.fns.push(f); } return f; }
  newLabel(h) { return this.C.uniq((h || 'l') + '_' + (++this.labN)); }
  // a constant as a source operand: #n for 0..511, else a pooled register
  k(v) { v |= 0; if (v >= 0 && v <= 511) return '#' + v; return this.kreg(v); }
  kreg(v) { v |= 0; let n = this.kpool.get(v); if (!n) { n = this.C.uniq(v >= 0 && v < 100000 ? 'k_' + v : v < 0 && v > -100000 ? 'k_m' + -v : 'k_h' + hex(v)); this.kpool.set(v, n); } return n; }
  // the address of a hub symbol (+ bytes) as a register
  areg(sym, off) { const key = sym + '+' + (off | 0); let n = this.apool.get(key);
    if (!n && this.frOf.has(sym) && this.frOf.get(sym).frLocked) throw new SpinError('internal: an address in a frame made after its method was settled (' + sym + ')');
    if (!n && this.relFr.has(sym)) { const fn = this.relFr.get(sym), o = off | 0; n = { name: this.C.uniq('a_' + sym + (o ? '_' + (o < 0 ? 'm' + -o : o) : '')), rel: true, get text() { if (fn.frOff === undefined) throw new SpinError('internal: a frame in the stack with no place (' + sym + ')'); return 'long    ' + (fn.frOff + o) + "          ' (+ where this cog's stack is: added when the cog starts)"; } }; n.fr = fn; this.apool.set(key, n); if (this.relDone) throw new SpinError('internal: an address in the stack made after the cog\'s start was written (' + sym + ')'); }
    if (!n) { n = { name: this.C.uniq('a_' + sym.replace(/^v_/, '') + (off ? '_' + (off < 0 ? 'm' + -off : off) : '')), text: `long    @${sym} + 16${off ? (off < 0 ? ' - ' + -off : ' + ' + off) : ''}` }; if (this.frOf.has(sym)) n.fr = this.frOf.get(sym); this.apool.set(key, n); } return n.name; }
  // how many longs of the hub the first cog's own program takes, and eight more: the Spin statement that started it (2),
  // the booter's two longs after that, and the four that statement left on its stack - one of them this program's
  // address (see Fn.compile: it clears them all)
  ovreg() { const key = 'ov<<'; let n = this.apool.get(key); if (!n) { n = { name: this.C.uniq('z_ovn'), text: `long    ((@${this.ovEnd} - @${this.label}) >> 2) + 8` }; this.apool.set(key, n); } return n.name; }
  // a program's address as COGINIT wants it (bits 17..4)
  creg(sym) { const key = sym + '<<2'; let n = this.apool.get(key); if (!n) { n = { name: this.C.uniq('i_' + sym), text: `long    (@${sym} + 16) << 2` }; this.apool.set(key, n); } return n.name; }
  build() {
    const C = this.C, root = this.fn(this.root, this.inst); root.isRoot = true; this.rootFn = root;
    // compile every method reached (the list grows as calls are met)
    for (let k = 0; k < this.fns.length; k++) this.fns[k].compile();
    // RECURSION: the methods that can come back into themselves (the call graph's cycles). A call inside a cycle saves the
    // caller's registers, its hub frame and its return address on a stack in the hub (z_sp) and takes them back after.
    { const idx = new Map(), low = new Map(), st = [], on = new Set(); let n = 0;
      const sc = f => { idx.set(f, n); low.set(f, n); n++; st.push(f); on.add(f); for (const g of f.calls) { if (!idx.has(g)) { sc(g); low.set(f, Math.min(low.get(f), low.get(g))); } else if (on.has(g)) low.set(f, Math.min(low.get(f), idx.get(g))); } if (low.get(f) === idx.get(f)) { const S = []; let g; do { g = st.pop(); on.delete(g); S.push(g); } while (g !== f); const rec = S.length > 1 || f.calls.has(f); for (const h of S) { h.scc = S; h.rec = rec; } } };
      for (const f of this.fns) if (!idx.has(f)) sc(f); }
    this.rec = this.fns.some(f => f.rec);
    if (root.rec) throw new SpinError(`${root.m.name} starts a cog and is also called from inside itself: not compiled yet`, root.m.line);
    if (this.rec) this.rt.add('rec');
    // the frames in the stack, by call depth (a started cog's: see Fn)
    { const fb = new Map(), sfb = new Map(), sz = g => g.frRel ? 4 * g.frn : 0;
      const fdepth = f => { if (fb.has(f)) return fb.get(f); const S = f.scc; if (!sfb.has(S)) { sfb.set(S, 0); let b = 0; for (const g of this.fns) if (g.scc !== S && S.some(h => g.calls.has(h))) b = Math.max(b, fdepth(g) + sz(g)); sfb.set(S, b); for (const h of S) { fb.set(h, b); b += sz(h); } } return fb.get(f); };
      this.frTotal = 0; for (const f of this.fns) if (f.frRel) { f.frOff = fdepth(f); this.frTotal = Math.max(this.frTotal, f.frOff + 4 * f.frn); this.areg(f.fr, 0); }
      for (const f of this.fns) if (f.hubFrame) this.areg(f.fr, 0);          // (every frame's first address is there before any method is settled)
      if (this.relFr.size) this.rt.add('fb'); }
    for (const f of this.fns) f.code = this.settle(f);
    // frames by call depth: a method's registers start after the deepest caller's (the methods of a cycle one after another)
    const base = new Map(), sbase = new Map();
    const depth = f => { if (base.has(f)) return base.get(f); const S = f.scc; if (!sbase.has(S)) { sbase.set(S, 0); let b = 0; for (const g of this.fns) if (g.scc !== S && S.some(h => g.calls.has(h))) b = Math.max(b, depth(g) + g.frame.length); sbase.set(S, b); for (const h of S) { base.set(h, b); b += h.frame.length; } } return base.get(f); };
    const slots = []; for (const f of this.fns) { const b = depth(f); f.frame.forEach((r, i) => { (slots[b + i] = slots[b + i] || []).push(r); }); }
    // how often each instruction runs (an estimate from the source: loops x10, arms x0.5; a method by its call sites)
    const cw = new Map(); const cwOf = f => { if (cw.has(f)) return cw.get(f); let w = f === root ? 1 : 0; cw.set(f, f.rec ? 4 : w); for (const g of this.fns) if (g.calls.has(f)) for (const x of g.code) if (x.callee === f) w += (x.w || 1) * cwOf(g); cw.set(f, w); return w; };
    for (const f of this.fns) { const k = cwOf(f); for (const x of f.code) if (x.op) x.w = (x.w || 1) * k; f.peep(); }
    const size = f => f.code.reduce((n, x) => n + (x.op ? 1 : 0), 0), heat = f => f.code.reduce((n, x) => n + (x.op ? x.w : 0), 0);
    // ── where each method lives: in the cog, or in the hub (run by the kernel) ──
    const rts = () => [...this.rt], rtCode = () => rts().reduce((n, r) => n + RUNTIME[r].code(this).filter(x => x.op).length, 0), rtRegs = () => [...new Set([].concat(...rts().map(r => RUNTIME[r].regs || [])))], rtData = () => rts().reduce((n, r) => n + (RUNTIME[r].data || []).length, 0) + rtRegs().length;          // (two routines may share registers: z_div and z_dv10)
    const nslots = slots.filter(Boolean).length, fixed = () => this.kpool.size + this.apool.size + rtData() + rtCode() + nslots + this.vbs.size;
    const all = this.fns.reduce((n, f) => n + size(f), 0);
    for (const f of this.fns) f.inCog = true;
    this.kernel = false;
    const forceHub = C.opts.hub;                       // (tests: 'all' puts every method in the hub, a name list those)
    if (fixed() + all > 496 || forceHub) {
      this.kernel = true; const K = 23;
      for (const f of this.fns) f.inCog = false;
      const stubsOf = () => this.fns.filter(h => !h.inCog && this.fns.some(g => g.inCog && g.calls.has(h)));
      // (room is kept for the loaded-loop buffer and its routine: a hot loop there is worth more than a lukewarm method in the cog)
      let keep = C.noLoad ? 0 : 20 + 48;
      const used = () => fixed() + K + keep + (root.inCog ? 0 : 3) + this.fns.reduce((n, f) => n + (f.inCog ? size(f) : 1), 0) + stubsOf().length * 9;
      if (used() > 496) keep = 0;
      if (forceHub !== 'all') {
        const order = this.fns.slice().sort((a, b) => heat(b) / Math.max(1, size(b)) - heat(a) / Math.max(1, size(a)));
        for (const f of order) { if (Array.isArray(forceHub) && forceHub.includes(f.m.name)) continue; f.inCog = true; if (used() > 496) f.inCog = false; }
      }
      for (const f of this.fns) if (f.rec && f.scc.some(g => !g.inCog)) for (const g of f.scc) g.inCog = false;          // (a cycle's methods live in one place)
      if (used() > 496) { keep = 0; for (const f of this.fns) f.inCog = false; }
      // still too much: the constants and addresses the hub code uses leave the cog too (BIG: each use fetches its value from the hub, z_lit1 / z_lit2)
      if (used() > 496 || C.opts.big) {          // (opts.big: a test - every method in the hub, at most that many constants kept)
        if (C.opts.big) { keep = 0; for (const f of this.fns) f.inCog = false; }
        this.big = true; this.poolKeep = new Set();         // (what room is left keeps the most used of them in the cog)
        const names = new Set([...this.kpool.values()].concat([...this.apool.values()].map(a => a.name))), cnt = new Map();
        for (const f of this.fns) for (const x of f.code) if (x.op) for (const o of [x.d, x.s]) if (typeof o === 'string' && names.has(o)) cnt.set(o, (cnt.get(o) || 0) + 1);
        const room = C.opts.big ? C.opts.big - 1 : 496 - (rtData() + rtCode() + nslots + 23 + 6 + 5 + 5 + this.fns.length + 6);
        [...cnt].sort((a, b) => b[1] - a[1]).slice(0, Math.max(0, room)).forEach(([n, c]) => { if (c > 1) this.poolKeep.add(n); });
        for (const [, a] of this.apool) if (a.rel || (a.fr && a.fr.rec)) this.poolKeep.add(a.name);          // (an address in the cog's stack is made at the start: it must be a register)
      }
    }
    // a method called from one place only goes into its caller when both live in the same place
    for (let again = true; again;) {
      again = false;
      for (const f of this.fns) {
        if (f === root || f.gone || f.rec) continue; const sites = []; for (const g of this.fns) if (!g.gone) g.code.forEach((x, k) => { if (x.callee === f) sites.push([g, k]); });
        if (sites.length !== 1 || sites[0][0].inCog !== f.inCog || sites[0][0] === f) continue;
        const [g, k] = sites[0], x = g.code[k], body = f.code.map(y => y.op === 'ret' && y.label === f.ret ? { label: f.ret } : y); if (x.label !== undefined) body.unshift({ label: x.label });
        g.code.splice(k, 1, ...body); f.gone = true; for (const c of f.calls) g.calls.add(c); again = true; g.peep();
      }
    }
    const live = this.fns.filter(f => !f.gone), cogF = live.filter(f => f.inCog), hubF = live.filter(f => !f.inCog);
    // LOADED LOOPS: what is left of the cog is a buffer; a small hot loop in hub code is copied there and runs at full speed
    this.fcap = 0; this.fcN = 0;
    if (this.kernel && !C.noLoad && !this.big) { const est = fixed() + 23 + (root.inCog ? 0 : 3) + cogF.reduce((n, f) => n + size(f), 0) + hubF.filter(h => cogF.some(g => g.calls.has(h))).length * 9 + hubF.length; const free = 496 - est - 20 - 8; if (free >= 8) { this.fcap = free; this.rt.add('fc'); } }
    const T = this.text, pad = l => (l + ' ').padEnd(14), blank = ' '.repeat(14);
    const put = x => { if (x.dir) { this.text.push(blank + x.dir); return; } if (x.ls !== undefined || x.le !== undefined) return; if (x.cmt !== undefined && !x.op && x.label === undefined && x.long === undefined) { this.text.push(x.cmt); return; } if (x.long !== undefined) { this.text.push((x.label !== undefined ? pad(x.label) : blank) + 'long    ' + x.long); return; } if (!x.op) { this.text.push(x.label); return; } this.text.push((x.label !== undefined ? pad(x.label) : blank) + fmt(x) + (x.note ? '   ' + x.note : '')); };
    T.push('DAT', `' ---- cog program: ${this.root.name} ----`, blank + 'org     0');
    // the cog's code: the root first (or the jump into the hub), the other methods, the ways into hub methods, the kernel, the routines
    const cog = [];
    if (!root.inCog) cog.push({ op: 'mov', d: 'z_pc', s: this.areg(root.label, 0) }, { op: 'jmp', s: '#z_lmm' });
    for (const f of cogF.filter(f => f === root).concat(cogF.filter(f => f !== root))) for (const x0 of f.code) for (const x of this.expand(x0, false)) cog.push(x.callee && !x.callee.inCog ? Object.assign({}, x, { s: '#' + x.callee.stub(), note: "' (in the hub)" }) : x);
    const stubs = hubF.filter(h => h.stubLabel);
    for (const h of stubs) { const sp = C.uniq(h.label + '_spc'); h.spc = sp; cog.push({ cmt: `' the way from cog code into ${h.m.name} (in the hub) and back` }, { label: h.stubLabel, op: 'mov', d: sp, s: 'z_pc' }, { op: 'mov', d: 'z_pc', s: this.areg(h.label, 0) }, { op: 'mov', d: 'z_lr', s: this.areg(h.stubLabel + '_th', 0) }, { op: 'jmp', s: '#z_lmm' }, { label: h.stubLabel + '_bk', op: 'mov', d: 'z_pc', s: sp }, { label: h.stubLabel + '_ret', op: 'ret' }); }
    if (this.kernel) for (const x of KERNEL) cog.push(x);
    if (this.big) for (const x of KLIT) cog.push(x);
    for (const r of rts()) for (const x of RUNTIME[r].code(this)) cog.push(x);
    // the first instruction carries the program's own label
    { const k = cog.findIndex(x => x.op); const x = cog[k]; if (x.label !== undefined) cog.splice(k, 0, { label: x.label }); cog[k + (x.label !== undefined ? 1 : 0)] = Object.assign({}, x, { label: this.label }); }
    this.codeLongs = 0; for (const x of cog) { if (x.op) this.codeLongs++; put(x); }
    const cogUse = new Set(); for (const x of cog) { if (x.d) cogUse.add(x.d); if (x.s) cogUse.add(x.s); }
    let data = 0;
    // (the hub code is made before the constants are listed: it may add some)
    const hubText = []; const T2 = this.text; this.text = hubText; let hubLongs = 0;
    for (const h of hubF) hubLongs += this.hubify(h, put, pad, blank);
    for (const h of stubs) { hubText.push(pad(h.stubLabel + '_th') + 'jmp     #' + h.stubLabel + '_bk'); hubLongs++; }
    this.text = T2;
    for (const [v, n] of this.kpool) { if (this.big && !cogUse.has(n) && !this.poolKeep.has(n)) continue; T.push(pad(n) + 'long    ' + (v < 0 || v > 65535 ? '$' + hex(v) : v)); data++; }
    for (const [, a] of this.apool) { if (this.big && !cogUse.has(a.name) && !this.poolKeep.has(a.name)) continue; T.push(pad(a.name) + a.text); data++; }
    for (const r of rts()) for (const d of (RUNTIME[r].data || [])) { T.push(pad(d[0]) + 'long    ' + d[1]); data++; }
    if (this.ovEnd) T.push(this.ovEnd);
    let regs = 0;
    for (const d of rtRegs()) { T.push(pad(d) + 'res     1'); regs++; }
    if (this.kernel) for (const d of ['z_pc', 'z_lr', 'z_t'].concat(this.big ? ['z_k1', 'z_k2'] : [])) { T.push(pad(d) + 'res     1'); regs++; }
    for (const h of live) if (h.rpc) { T.push(pad(h.rpc) + 'res     1'); regs++; }
    for (const h of stubs) { T.push(pad(h.spc) + 'res     1'); regs++; }
    for (const n of this.vbs.values()) { T.push(pad(n) + 'res     1'); regs++; }
    for (const sl of slots) { if (!sl) continue; for (let i = 0; i < sl.length - 1; i++) T.push(sl[i]); T.push(pad(sl[sl.length - 1]) + 'res     1'); regs++; }
    { const at = this.codeLongs + data + regs; if (this.fcap) { if (at + this.fcMax > 496) throw new SpinError(`internal: a loaded loop of ${this.fcMax} longs does not fit after ${at}`, this.root.line); T.push(pad('z_fcb') + 'res     ' + Math.max(1, 496 - at)); for (let k = 0; k < hubText.length; k++) hubText[k] = hubText[k].replace('@@FCB@@', String(at)); } }
    T.push(blank + 'fit     496');
    this.hubAt = T.length;
    if (hubText.length) { T.push(`' ---- ${this.root.name}: the methods run from the hub by the kernel (z_lmm) ----`); for (const l of hubText) T.push(l); }
    // (the kernel's and the routines' names are z_...: a second cog's program has its own, z2_... and so on)
    if (this.n) for (let k = 0; k < T.length; k++) if (T[k][0] !== "'") T[k] = T[k].replace(/\bz_/g, 'z' + (this.n + 1) + '_');
    this.regLongs = regs; this.dataLongs = data; this.longs = this.codeLongs + data + regs; this.hubLongs = hubLongs;
    this.placed = live.map(f => ({ name: f.m.name, where: f.inCog ? 'cog' : 'hub', longs: size(f), heat: Math.round(heat(f)) })).concat(this.fns.filter(f => f.gone).map(f => ({ name: f.m.name, where: 'inlined' })));
    if (this.longs > 496) throw new SpinError(`the cog that runs ${this.root.name} needs ${this.longs} longs (code ${this.codeLongs}, constants ${data}, registers ${regs}); a cog has 496`, this.root.line);
  }
  // a method in the cog all of whose calls stay in the cog (so a loaded loop may call it: the buffer is not loaded anew under it)
  closed(f, seen = new Set()) { if (!f.inCog) return false; if (seen.has(f)) return true; seen.add(f); for (const x of f.code) if (x.callee && !this.closed(x.callee, seen)) return false; return true; }
  // the pseudo-instructions of a call (rsave / rrest) and of a root (spinit), now that the cycles are known
  settle(f) {
    const out = [];
    for (const x of f.code) {
      if (!/^(spinit|rsave|rrest|spmark|spunw|spend)$/.test(x.op)) { out.push(x); continue; }
      const E = (op, d, s) => ({ op, d, s, w: x.w }); if (x.label !== undefined) out.push({ label: x.label });
      // A RECURSIVE METHOD'S FRAME IN THE HUB (14 Dec 2026): EVERY CALL HAS ITS OWN. Before a call that can come back into
      // this method, a new frame is taken on the recursion stack and every register that holds an address in the frame is
      // moved on by the distance (rebase); after it they are moved back (unbase: z_sp stands at the long that kept where the
      // frame was). The frame that was stays where it is, with its values - so the address of a local, handed down into
      // the recursion, still reads that call's local, as in bytecode. (Before, the one frame was copied to the stack
      // and back, and such an address read the deeper call's values.)
      const frRegs = () => { f.frLocked = true; return [...this.apool.values()].filter(a => a.fr === f).map(a => a.name); };
      const rebase = () => [E('wrlong', this.areg(f.fr, 0), 'z_sp'), E('add', 'z_sp', '#4'), E('mov', 'z_pa', 'z_sp'), E('sub', 'z_pa', this.areg(f.fr, 0)), ...frRegs().map(r => E('add', r, 'z_pa')), E('add', 'z_sp', this.k(4 * f.frn))];
      const unbase = () => [E('rdlong', 'z_pa', 'z_sp'), E('mov', 'z_pn', this.areg(f.fr, 0)), E('sub', 'z_pn', 'z_pa'), ...frRegs().map(r => E('sub', r, 'z_pn'))];
      if (x.op === 'spmark') { if (this.rec) out.push(E('mov', x.d, 'z_trsp'), E('mov', 'z_trsp', 'z_sp')); continue; }
      if (x.op === 'spend') { if (this.rec) out.push(E('mov', 'z_trsp', x.d)); continue; }
      if (x.op === 'spunw') {
        if (!this.rec) continue; const rs = x.rcs.map(g => !!(f.rec && g.scc === f.scc)); if (rs.some(r => r !== rs[0])) throw new SpinError('an ABORT trapped around obj[i].method where only some of the objects come back into this method is not compiled yet', f.m.line);
        out.push(E('mov', 'z_sp', 'z_trsp'));
        if (rs[0]) { out.push(E('add', 'z_sp', this.k(4 * (f.frame.length + 1 + (f.hubFrame ? 1 : 0)))));          // (past the registers, the return address and - a frame in the hub - where the frame was)
          if (f.hubFrame) out.push(E('sub', 'z_sp', '#4'), ...unbase());
          out.push(E('sub', 'z_sp', '#4'), { op: 'retw', push: false, fn: f, w: x.w }); if (f.frame.length) out.push(E('mov', 'z_pa', '#' + f.frame[0]), E('mov', 'z_pn', '#' + f.frame.length), E('call', undefined, '#z_pop')); }
        continue;
      }
      if (x.op === 'spinit') { if (this.rec) { if (this.n === 0) out.push(this.C.overlay ? E('mov', 'z_sp', this.areg(this.label, 0)) : E('rdword', 'z_sp', '#10')); else { out.push(E('mov', 'z_sp', 'par')); if (f.m.params.length) out.push(E('add', 'z_sp', '#' + 4 * f.m.params.length)); if (this.frTotal) out.push(E('add', 'z_sp', this.k(this.frTotal))); } }
        // (the frames in this cog's stack: every address of one is its place there until PAR - past the parameters - is added, once)
        if (this.n > 0 && this.relFr.size) { out.push(E('mov', 'z_fb', 'par')); if (f.m.params.length) out.push(E('add', 'z_fb', '#' + 4 * f.m.params.length)); for (const [, a] of this.apool) if (a.rel) out.push(E('add', a.name, 'z_fb')); this.relDone = true; }
        continue; }
      const g = x.rc, rec = f.rec && g.scc === f.scc, regs = () => [E('mov', 'z_pa', '#' + f.frame[0]), E('mov', 'z_pn', '#' + f.frame.length)];
      if (x.op === 'rsave') { if (rec) { if (f.frame.length) out.push(...regs(), E('call', undefined, '#z_push')); out.push({ op: 'retw', push: true, fn: f, w: x.w }, E('add', 'z_sp', '#4')); if (f.hubFrame) out.push(...rebase()); } continue; }
      const d = x.dd; if (d) out.push(g.resHub ? E('rdlong', rec ? 'z_rv' : d, this.areg(g.fr, 0)) : E('mov', rec ? 'z_rv' : d, g.rResult));
      if (rec) { if (f.hubFrame) out.push(E('sub', 'z_sp', this.k(4 * f.frn + 4)), ...unbase()); out.push(E('sub', 'z_sp', '#4'), { op: 'retw', push: false, fn: f, w: x.w }); if (f.frame.length) out.push(...regs(), E('call', undefined, '#z_pop')); if (d) out.push(E('mov', d, 'z_rv')); }
    }
    return out;
  }
  // the trap's three steps as real instructions, for code in the cog or in the hub
  expand(x, hub) {
    const L = x.label !== undefined ? { label: x.label } : {}, w = { w: x.w };
    if (x.op === 'retw') return [Object.assign({ op: x.push ? 'wrlong' : 'rdlong', d: hub ? x.fn.rpc : x.fn.ret, s: 'z_sp' }, L, w)];      // the method's return address, to and from the stack
    if (x.op === 'trapset') return hub ? [Object.assign({ op: 'mov', d: x.d, s: 'z_trap' }, L, w), { op: 'mov', d: x.s, s: 'z_trpc' }, { op: 'mov', d: 'z_trpc', s: this.areg(x.tl, 0) }, { op: 'mov', d: 'z_trap', s: '#z_tr_hub' }]
      : [Object.assign({ op: 'mov', d: x.d, s: 'z_trap' }, L, w), { op: 'mov', d: 'z_trap', s: '#' + x.tl }].concat(this.kernel ? [{ op: 'mov', d: x.s, s: 'z_pc' }] : []);
    if (x.op === 'trapcatch') return hub || !this.kernel ? (x.label !== undefined ? [{ label: x.label }] : []) : [Object.assign({ op: 'mov', d: 'z_pc', s: x.d }, L, w)];
    if (x.op === 'trapend') return [Object.assign({ op: 'mov', d: 'z_trap', s: x.d }, L, w)].concat(hub ? [{ op: 'mov', d: 'z_trpc', s: x.s }] : []);
    return [x];
  }
  // a hub method's code as the kernel runs it: jumps move z_pc, calls into the hub go through z_call
  hubify(f, put, pad, blank) {
    const items = [], root = f === this.rootFn;
    if (!root) { f.rpc = this.C.uniq(f.label + '_rpc'); }
    let entry = !root; this.fcMax = this.fcMax || 0;
    const src = []; for (const x0 of f.code) for (const x of this.expand(x0, true)) src.push(x);
    const tgt = x => x.s && x.s[0] === '#' && /^(jmp|tjz|tjnz|djnz)$/.test(x.op) ? x.s.slice(1) : null;
    // a loop that can be loaded: small enough, hot enough, no call but to the cog's own routines, every jump inside it or to its exit
    const loadable = (a, b, mult) => {
      let n = 0; const inside = new Set(), exits = new Set();
      for (let k = a; k < b; k++) { const x = src[k]; if (x.label !== undefined) inside.add(x.label); if (x.op) n++; }
      for (let k = b; k < src.length; k++) { const x = src[k]; if (x.label !== undefined) exits.add(x.label); if (x.op) break; }
      if (!n || n + 1 > this.fcap || mult < 3) return null;
      for (let k = a; k < b; k++) { const x = src[k]; if (!x.op) continue; if (x.op === 'call' && (x.callee ? !this.closed(x.callee) : !/^#z_/.test(x.s))) return null; if (x.op === 'jmp' && !tgt(x)) return null; if (x.d === 'z_trap' || x.s === 'z_trap' || x.d === 'z_pc' || x.op === 'ret') return null; const t = tgt(x); if (t && !inside.has(t) && !exits.has(t)) return null; }
      return { n, exits };
    };
    for (let k = 0; k < src.length; k++) {
      const x = src[k];
      if (x.le !== undefined) continue;
      if (x.ls !== undefined) {
        let e = k + 1; while (src[e].le !== x.ls) e++; const L2 = this.fcap && !entry ? loadable(k + 1, e, x.mult) : null; if (!L2) continue;
        const fcx = this.C.uniq('fcx'); this.fcN++; this.fcMax = Math.max(this.fcMax, L2.n + 1);
        items.push({ cmt: "' a loop that is loaded into the cog (z_fc) and run there" }, { op: 'jmp', s: '#z_fc' }, { long: String(L2.n + 1) }, { dir: 'org     @@FCB@@' });
        for (let q = k + 1; q < e; q++) { const y = src[q]; if (y.ls !== undefined || y.le !== undefined) continue; if (!y.op) { items.push(y); continue; } const t = tgt(y); items.push(t && L2.exits.has(t) ? Object.assign({}, y, { s: '#' + fcx }) : y); }
        items.push({ label: fcx, op: 'jmp', s: '#z_lmm' }, { cmt: "' (back in the hub)" });
        k = e; continue;
      }
      if (!x.op) { items.push(x); continue; }
      const L = x.label !== undefined ? { label: x.label } : {}, target = x.s && x.s[0] === '#' ? x.s.slice(1) : null;
      if (entry) { items.push(Object.assign({}, L, { op: 'mov', d: f.rpc, s: 'z_lr' })); entry = false; delete L.label; }
      if (x.op === 'jmp' && target) items.push(Object.assign({}, L, { j: target, cc: x.cc }));
      else if (x.op === 'tjz' || x.op === 'tjnz') { items.push(Object.assign({}, L, { op: 'cmp', d: x.d, s: '#0', fx: 'wz', cc: x.cc })); items.push({ j: target, cc: x.op === 'tjz' ? 'z' : 'nz' }); if (x.cc) throw new SpinError('internal: a conditional test-and-jump in hub code'); }
      else if (x.op === 'djnz') { items.push(Object.assign({}, L, { op: 'sub', d: x.d, s: '#1', fx: 'wz' })); items.push({ j: target, cc: 'nz' }); }
      else if (x.op === 'call' && x.callee && !x.callee.inCog) { items.push(Object.assign({}, L, { op: 'jmp', s: '#z_call', note: "' " + x.callee.m.name })); items.push({ long: `@${x.callee.label} + 16` }); }
      else if (x.op === 'ret') items.push(Object.assign({}, L, { op: 'mov', d: 'z_pc', s: f.rpc }));
      else if (x.label !== undefined && L.label === undefined) { const y = Object.assign({}, x); delete y.label; items.push(y); }
      else items.push(x);
    }
    if (this.big) {            // a constant or an address is fetched from the long after the jump, into z_k1 / z_k2
      const lit = new Map(), kp = this.poolKeep; for (const [v, n] of this.kpool) if (!kp.has(n)) lit.set(n, v < 0 || v > 65535 ? '$' + hex(v) : String(v)); for (const [, a] of this.apool) if (!kp.has(a.name)) lit.set(a.name, a.text.replace(/^long\s+/, ''));
      for (let k = 0; k < items.length; k++) {
        const x = items[k]; if (!x.op) continue; let y = null, n = 0; const pre = [];
        for (const fld of ['d', 's']) if (typeof x[fld] === 'string' && lit.has(x[fld])) { n++; y = y || Object.assign({}, x); pre.push({ op: 'jmp', s: '#z_lit' + n }, { long: lit.get(x[fld]) }); y[fld] = 'z_k' + n; }
        if (!y) continue;
        if (x.label !== undefined) { pre[0].label = x.label; delete y.label; }
        items.splice(k, 1, ...pre, y); k += pre.length;
      }
    }
    // where every label is (in longs from the method's start); a jump is one long when its target is within 508 bytes
    const isCode = x => x.op || x.j !== undefined || x.long !== undefined; let far = new Set();
    for (;;) {
      const at = new Map(); let n = 0, pend = [];
      for (const x of items) { if (x.label !== undefined) pend.push(x.label); if (isCode(x)) { for (const l of pend) at.set(l, n); pend = []; x.at = n; n += x.j !== undefined && far.has(x) ? 2 : 1; } }
      for (const l of pend) at.set(l, n);
      let grew = false; for (const x of items) if (x.j !== undefined && !far.has(x)) { const t = at.get(x.j); if (t === undefined) throw new SpinError('internal: a jump out of ' + f.m.name + ' to ' + x.j); const d = (t - (x.at + 1)) * 4; x.delta = d; if (Math.abs(d) > 508) { far.add(x); grew = true; } }
      if (!grew) { f.hubLongs = n; break; }
    }
    this.text.push(`' ${f.m.name}`);
    for (const x of items) {
      if (x.j === undefined) { put(x); continue; }
      const lab = x.label !== undefined ? pad(x.label) : blank, cc = (x.cc ? 'if_' + x.cc + ' ' : '').padEnd(12);
      if (far.has(x)) { this.text.push(lab + cc + 'jmp     #z_jmp'); this.text.push(blank + 'long    @' + x.j + ' + 16'); }
      else if (x.delta === 0) this.text.push(lab + ''.padEnd(12) + 'nop');
      else this.text.push(lab + cc + (x.delta > 0 ? 'add' : 'sub').padEnd(8) + 'z_pc, #' + Math.abs(x.delta) + `   ' -> ${x.j}`);
    }
    return f.hubLongs;
  }
}
const DENSEST = 3;
const fmt = x => ((x.cc ? 'if_' + x.cc + ' ' : '').padEnd(12) + x.op.padEnd(8) + (x.d !== undefined ? x.d + (x.s !== undefined ? ', ' + x.s : '') : x.s !== undefined ? x.s : '') + (x.fx ? '  ' + x.fx : '')).trimEnd();

// ── one method in one cog's program ──
class Fn {
  constructor(im, m, inst) {
    this.w = 1; this.im = im; this.C = im.C; this.m = m; this.inst = inst; this.code = []; this.calls = new Set(); this.frame = []; this.tn = 0; this.tmax = 0; this.hn = 0; this.loops = [];
    const C = this.C;
    // A SHARED METHOD (a denser form, C.share): one copy serves every object of its file. Its VARs are reached through
    // a register that holds the object's VAR address (vb_file), set by whoever calls into the object from outside it.
    this.shared = C.share.has(inst.prog.key); if (this.shared && inst.varAt !== undefined) this.vb = im.vbReg(inst.prog);
    this.label = C.uniq(this.shared ? inst.prog.dprefix + m.name : (inst.path ? inst.path + '_' : '') + m.name); this.ret = this.label + '_ret'; C.used.add(this.ret);
    this.rResult = C.uniq(this.label + '_' + m.result); this.rParams = m.params.map(p => C.uniq(this.label + '_' + p)); this.rLocals = m.locals.map(l => C.uniq(this.label + '_' + l.name));
    // a local that is indexed or whose address is taken makes the method's variables live in the hub
    // THE FIRST SUCH VARIABLE AND ALL AFTER IT (Spin's order: result, parameters, locals) - a pointer to one reaches the
    // ones after it (Graphics hands @x to its cog, which reads x, y, ... from there). The ones before it are registers.
    const fi = loc => loc.kind === 'result' ? 0 : loc.kind === 'param' ? 1 + loc.i : 1 + m.params.length + loc.i; this.fi = fi;
    let from = Infinity; walk(m.body, x => { if (x.t === 'var' && x.scope === 'local' && (x.idx || x.as)) from = Math.min(from, fi(x.loc)); if (x.t === 'addr' && x.a.t === 'var' && x.a.scope === 'local') from = Math.min(from, fi(x.a.loc)); });
    m.locals.forEach((l, i) => { if (l.count > 1) from = Math.min(from, 1 + m.params.length + i); });
    if (C.opts.wholeFrame && from !== Infinity) from = 0;          // (a test: the old way, the whole frame in the hub)
    this.hubFrom = from; this.hubFrame = from !== Infinity; this.resHub = from === 0;
    { let n = 1 + m.params.length; this.lofs = m.locals.map(l => { const o = n * 4; n += l.count; return o; }); this.frAll = n; }
    if (this.hubFrame) {       // in the hub, in Spin's order
      this.frBase = from === 0 ? 0 : from <= m.params.length ? 4 * from : this.lofs[from - 1 - m.params.length];
      this.fr = C.uniq(this.label + '_fr'); const n = this.frAll - this.frBase / 4; this.frn = n; im.frOf.set(this.fr, this);
      // WHERE IT IS (14 Dec 2026, his "This needs fixing"): cog 0's methods have theirs at a fixed place in the program
      // (there is one cog 0). A cog that is STARTED has them IN THE STACK IT WAS GIVEN (PAR), after its parameters, laid
      // out by call depth as the registers are - so two cogs started on the same method each have their own, as they do
      // in bytecode, and the stack is asked for no more than the interpreter would use. Image.settle sets it up.
      if (im.n > 0 && !C.opts.fixedFrames) { this.frRel = true; im.relFr.set(this.fr, this); }
      else C.hubAdd((this.fr + ' ').padEnd(14) + `long    0[${n}]`, 4, 4 * n);
    }
    if (from > 0) this.frame.push(this.rResult); m.params.forEach((_, i) => { if (1 + i < from) this.frame.push(this.rParams[i]); }); m.locals.forEach((_, i) => { if (1 + m.params.length + i < from) this.frame.push(this.rLocals[i]); });
    this.usesResult = false; walk(m.body, x => { if (x.t === 'var' && x.scope === 'local' && x.loc.kind === 'result') this.usesResult = true; });
  }
  stub() { if (!this.stubLabel) { this.stubLabel = this.C.uniq(this.label + '_go'); this.C.used.add(this.stubLabel + '_ret'); this.C.used.add(this.stubLabel + '_bk'); this.C.used.add(this.stubLabel + '_th'); } return this.stubLabel; }
  // a jump to the very next instruction goes
  peep() {
    const c = this.code;
    for (let k = 0; k < c.length; k++) {
      const x = c[k]; if (x.op !== 'jmp' || !x.s) continue; const t = x.s.slice(1); let hit = false;
      for (let q = k + 1; q < c.length; q++) { if (c[q].label === t) { hit = true; break; } if (c[q].op) break; }
      if (hit) { if (x.label !== undefined) c[k] = { label: x.label }; else c.splice(k, 1); k = -1; }
    }
    if (!this.C.opts.noCoalesce) this.coalesce();
  }
  // A VALUE WORKED OUT IN A TEMPORARY AND THEN MOVED: worked out where it is going instead (mov t, a / add t, #4 /
  // mov x, t becomes mov x, a / add x, #4) - when the temporary is not read again on any way on from there.
  coalesce() {
    const c = this.code, T = this.im.temps, DEF = /^(mov|neg|abs|rdbyte|rdword|rdlong)$/, RMW = /^(add|sub|and|andn|or|xor|shl|shr|sar|rol|ror|rev|neg|abs|mins|maxs|min|max|adds|subs|sumc|negc|muxc|muxz|muxnc|muxnz)$/;
    const at = new Map(); const index = () => { at.clear(); c.forEach((x, i) => { if (x.label !== undefined) at.set(x.label, i); }); }; index();
    const target = x => typeof x.s === 'string' && x.s[0] === '#' && /^(jmp|tjz|tjnz|djnz)$/.test(x.op) ? x.s.slice(1) : null;
    // is t read, on some way on from instruction i, before it is written?
    const live = (t, i, seen, budget) => {
      for (; i < c.length; i++) {
        if (seen.has(i)) return false; seen.add(i); if (--budget.n < 0) return true;
        const x = c[i]; if (!x.op) continue;
        if (x.s === t) return true;
        if (x.d === t) { if (DEF.test(x.op) && !x.cc) return false; return true; }
        if (x.op === 'ret' && !x.cc) return false;
        if (/^(jmp|tjz|tjnz|djnz)$/.test(x.op)) { const l = target(x); if (l === null || !at.has(l)) return true; if (live(t, at.get(l), seen, budget)) return true; if (x.op === 'jmp' && !x.cc) return false; }
        else if (x.op === 'jmpret' || x.op === 'trapset' || x.op === 'trapcatch' || x.op === 'trapend' || x.op === 'spmark' || x.op === 'spunw' || x.op === 'spend') return true;
      }
      return false;
    };
    for (let j = 1; j < c.length; j++) {
      const y = c[j]; if (y.op !== 'mov' || y.cc || y.fx || y.label !== undefined || !T.has(y.s) || y.d === y.s || typeof y.d !== 'string' || REGS[y.d] !== undefined || (/^z\d*_/.test(y.d) && !/^z_(ma|mb|ha|hb|da|db|si|sv|ea|sa|rx|xp|xq|xv|xc)$/.test(y.d))) continue;
      const t = y.s, D = y.d; let k = j - 1, ok = false;
      for (; k >= 0; k--) { const x = c[k]; if (!x.op) { if (x.label !== undefined) break; continue; } if (x.d !== t || x.s === D || x.callee || x.op === 'call') break; if (DEF.test(x.op) && !x.cc && x.s !== t) { ok = k === j - 1 || true; break; } if (!RMW.test(x.op)) break; if (x.label !== undefined) break; }
      if (!ok || k < 0) continue;
      // (nothing between the first of them and the move may be anything but these, and none may carry a label after the first)
      let clean = true; for (let q = k + 1; q < j; q++) { const x = c[q]; if (!x.op) { if (x.label !== undefined) clean = false; continue; } if (x.d !== t || x.label !== undefined) clean = false; } if (!clean) continue;
      if (live(t, j + 1, new Set(), { n: 400 })) continue;
      for (let q = k; q < j; q++) { const x = c[q]; if (!x.op) continue; x.d = D; if (x.s === t) x.s = D; }
      c.splice(j, 1); index(); j = Math.max(0, k);
    }
  }
  // ── emitting ──
  e(op, d, s, fx, cc) { if (!op) throw new SpinError('internal: an instruction with no name (' + d + ', ' + s + ')'); if (this.dead && !this.pend) return {}; this.dead = false; const x = { op, d, s, fx, cc, w: this.w }; if ((op === 'jmp' || op === 'ret') && !cc) this.dead = true; if (this.pend) { x.label = this.pend; this.pend = null; } if (this.cmt) { x.cmt = this.cmt; this.cmt = null; } this.code.push(x); return x; }
  lab(l) { if (this.pend) this.code.push({ label: this.pend }); this.pend = l; this.dead = false; }
  flush() { if (this.pend) { this.code.push({ label: this.pend }); this.pend = null; } }
  note(s) { this.flush(); this.code.push({ cmt: s }); }
  jmp(l, cc) { this.e('jmp', undefined, '#' + l, undefined, cc); }
  // a register that lives for a whole loop (its counter, a case's selector)
  hid() { const n = this.hn++; if (!this.hregs) this.hregs = []; if (!this.hregs[n]) this.hregs[n] = this.C.uniq(this.label + '_h' + n); return this.hregs[n]; }
  unhid() { this.hn--; }
  err(msg, e) { throw new SpinError(msg, e && e.line); }
  compile() {
    const m = this.m; this.temps = []; this.tmpNames = [];
    // (temporaries are named as they are first needed; their frame slots are added at the end)
    this.tmp = () => { const n = this.tn++; if (!this.tmpNames[n]) { this.tmpNames[n] = this.C.uniq(this.label + '_t' + n); this.im.temps.add(this.tmpNames[n]); } return this.tmpNames[n]; };
    this.note(`' ${m.pub ? 'PUB' : 'PRI'} ${m.raw}${m.params.length ? '(' + m.params.join(', ') + ')' : ''}`);
    this.lab(this.label);
    if (this.isRoot) this.e('spinit');
    if (this.isRoot && this.vb) this.e('mov', this.vb, this.im.k(this.inst.varAt));
    // (the first cog's program is the last thing in the file, where the program's free memory is: that memory reads 0
    //  after a reset - a bitmap not yet drawn, a buffer never filled - so the program's first act is to clear its own
    //  image in the hub, the few bytes of the Spin statement that started it, the two longs the chip's booter leaves
    //  after those ($FFF9FFFF twice, for a Spin program that ends) and what that statement left on its stack. The cog
    //  has its copy.)
    if (this.isRoot && this.im.n === 0 && this.C.overlay) { const a = this.tmp(), n = this.tmp(), l = this.im.newLabel('ov'), im = this.im; im.ovEnd = this.C.uniq('z_ovend'); this.e('mov', a, im.areg(im.label, 0)); this.e('mov', n, im.ovreg()); this.lab(l); this.e('wrlong', im.kreg(0), a); this.e('add', a, '#4'); this.e('djnz', n, '#' + l); this.tn = 0; }
    if (this.isRoot && m.params.length && this.im.n === 0) { this.rParams.forEach((r, i) => { if (!this.paramHub(i)) this.e('mov', r, '#0'); }); }        // (the first method's own parameters: nothing gives them, they are 0)
    else if (this.isRoot && m.params.length) { const p = this.tmp(), t = this.hubFrame ? this.tmp() : null; this.e('mov', p, 'par'); m.params.forEach((_, i) => { if (this.paramHub(i)) { this.e('rdlong', t, p); this.e('wrlong', t, this.im.areg(this.fr, 4 + 4 * i - this.frBase)); } else this.e('rdlong', this.rParams[i], p); if (i < m.params.length - 1) this.e('add', p, '#4'); }); this.tn = 0; }
    // (a cog's first method finds its locals 0 in bytecode: they are on a stack that has not been used. Programs lean on
    //  it - the PE Kit's LedDutySweep reads duty before it sets it. A register holds whatever followed the program.)
    if (this.isRoot) m.locals.forEach((l, i) => { if (!this.inHub({ loc: { kind: 'local', i } })) this.e('mov', this.rLocals[i], '#0'); });
    this.exit = this.im.newLabel(this.label + '_x'); this.exitUsed = false;
    if (!this.isRoot && this.usesResult && this.needsZero()) { if (this.resHub) this.e('wrlong', this.im.kreg(0), this.im.areg(this.fr, 0)); else this.e('mov', this.rResult, '#0'); }
    this.block(m.body);
    if (this.exitUsed) this.lab(this.exit);
    if (this.isRoot) { const t = this.tmp(); this.e('cogid', t); this.e('cogstop', t); }
    else { this.lab(this.ret); this.e('ret'); }
    this.flush();
    this.frame.push(...(this.hregs || []), ...this.tmpNames);
  }
  // result must read 0 unless it is surely assigned first: the body's first statement assigns it, or every path returns a value
  needsZero() { const b = this.m.body; if (b.length && b[0].t === 'expr' && b[0].e.t === 'asg' && b[0].e.op === ':=' && b[0].e.a.t === 'var' && b[0].e.a.scope === 'local' && b[0].e.a.loc.kind === 'result' && !this.mentions(b[0].e.v, this.rResult)) return false; return true; }
  mentions(e, reg) { let r = false; walk(e, x => { if (x.t === 'var' && x.scope === 'local' && this.localReg(x) === reg) r = true; }); return r; }
  // a local's place in a hub frame (bytes from its start)
  lofs_(x) { return (x.loc.kind === 'result' ? 0 : x.loc.kind === 'param' ? 4 + 4 * x.loc.i : this.lofs[x.loc.i]) - this.frBase; }
  inHub(x) { return this.fi(x.loc) >= this.hubFrom; }
  paramHub(i) { return 1 + i >= this.hubFrom; }
  localReg(x) { return x.loc.kind === 'result' ? this.rResult : x.loc.kind === 'param' ? this.rParams[x.loc.i] : this.rLocals[x.loc.i]; }
  block(b) { for (const s of b) this.stmt(s); }
  src(line) { const t = this.inst.prog.srcLines && this.inst.prog.srcLines[line - 1]; if (t !== undefined && this.lastLine !== line) { this.lastLine = line; this.note("' " + t.replace(/\s+$/, '')); } }
  stmt(s) {
    this.tn = 0; this.src(s.line);
    switch (s.t) {
      case 'expr': { let n = 0; walk(s.e, x => { if (x !== s.e && (x.t === 'asg' || x.t === 'pre' || x.t === 'post') && x.a.t === 'var' && x.a.scope === 'local') n++; }); this.acache = n || this.hubFrame ? null : new Map(); this.effect(s.e); this.acache = null; break; }
      case 'if': {
        const end = this.im.newLabel('fi'); let endUsed = false;
        s.arms.forEach((a, i) => {
          const last = i === s.arms.length - 1 && !s.other, next = last ? end : this.im.newLabel('el'); if (last) endUsed = true;
          this.tn = 0; if (i) this.src(a.cond.line); this.jumpIf(a.cond, next, a.not); { const w = this.w; this.w = w * 0.5; this.block(a.body); this.w = w; }
          if (!last) { this.jmp(end); endUsed = true; this.lab(next); }
        });
        if (s.other) { const w = this.w; this.w = w * 0.5; this.block(s.other); this.w = w; }
        if (endUsed) this.lab(end); break;
      }
      case 'case': {
        const end = this.im.newLabel('esac'); let sel = this.val(s.sel); const keep = !isImm(sel) && this.isTemp(sel); let h = null;
        if (keep || this.isSpecial(sel)) { h = this.hid(); this.e('mov', h, sel); sel = h; }
        if (isImm(sel)) { h = this.hid(); this.e('mov', h, sel); sel = h; }
        for (const a of s.arms) {
          this.tn = 0; const body = this.im.newLabel('of'), next = this.im.newLabel('nx');
          a.matches.forEach((mt, i) => {
            const lastM = i === a.matches.length - 1;
            if (mt.v) { const o = this.val(mt.v); this.e('cmp', sel, o, 'wz'); if (lastM) this.jmp(next, 'ne'); else this.jmp(body, 'e'); }
            else {       // lo..hi (either order)
              let lo = mt.lo, hi = mt.hi; if (lo.t === 'num' && hi.t === 'num' && lo.v > hi.v) [lo, hi] = [hi, lo];
              const skip = lastM ? next : this.im.newLabel('rg');
              if (lo.t === 'num' && hi.t === 'num') { this.e('cmps', sel, this.val(lo), 'wc,wz'); this.jmp(skip, 'b'); this.e('cmps', sel, this.val(hi), 'wc,wz'); }
              else {       // (a bound that is worked out: which of the two is the lower is known only then - 13 Dec 2026, FloatString's -1..digits - 13)
                const tl = this.tmp(), th = this.tmp(), x = this.dsafe(this.val(lo)); this.e('mov', tl, x); this.e('mov', th, x); const y = this.val(hi); this.e('maxs', tl, y); this.e('mins', th, y);
                this.e('cmps', sel, tl, 'wc,wz'); this.jmp(skip, 'b'); this.e('cmps', sel, th, 'wc,wz');
              }
              if (lastM) this.jmp(next, 'a'); else { this.jmp(body, 'be'); this.lab(skip); }
            }
          });
          this.lab(body); { const w = this.w; this.w = w / (s.arms.length + 1); this.block(a.body); this.jmp(end); this.w = w; } this.lab(next);
        }
        if (s.other) this.block(s.other);
        this.lab(end); if (h) this.unhid(); break;
      }
      case 'repeat': this.repeat(s); break;
      case 'next': { const L = this.loops[this.loops.length - 1]; if (!L) this.err('NEXT outside a REPEAT', s); L.nextUsed = true; this.jmp(L.next); break; }
      case 'quit': { const L = this.loops[this.loops.length - 1]; if (!L) this.err('QUIT outside a REPEAT', s); L.quitUsed = true; this.jmp(L.quit); break; }
      case 'return': if (s.e) { if (this.resHub) this.wr({ size: 4, addr: this.im.areg(this.fr, 0) }, this.val(s.e)); else this.intoVar(s.e, this.rResult); } if (this.isRoot) { this.exitUsed = true; this.jmp(this.exit); } else this.jmp(this.ret); break;
      case 'abort': { this.im.rt.add('abort'); if (s.e) { const o = this.val(s.e); this.e('mov', 'z_abv', o); } else this.e('mov', 'z_abv', '#0'); this.e('jmp', undefined, 'z_trap'); this.dead = true; break; }
      default: this.err('statement ' + s.t, s);
    }
  }
  // the arguments of a routine in the cog into its registers: straight there when nothing after can disturb them
  hx(regs, args) { this.im.usedInner = true; const late = []; args.forEach((e, i) => { if (args.slice(i + 1).some(hasSE)) late.push([regs[i], this.fresh(e)]); else this.into(e, regs[i]); }); for (const [r, t] of late) this.e('mov', r, t); this.im.rt.add('hx'); }
  // the loop inside a fill, a move, STRSIZE or STRCOMP: hot like any loop, and one that hub code may load into the cog
  // (14 Dec 2026: run from the hub an instruction at a time it was slower than the interpreter's own, which is in its cog)
  inner() { this.im.usedInner = true; if (this.pend) { this.code.push({ label: this.pend }); this.pend = null; } const lid = ++this.im.loopN, w0 = this.w; this.code.push({ ls: lid, mult: 10 }); this.w = w0 * 10; return { lid, w0 }; }
  innerEnd(k) { this.code.push({ le: k.lid }); this.w = k.w0; }
  repeat(s) { const hs = this.hoist(s), w0 = this.w; this.w = w0 * (s.kind === 'count' && s.count.t === 'num' ? Math.min(10, Math.max(1, s.count.v)) : s.kind === 'from' && s.from.t === 'num' && s.to.t === 'num' ? Math.min(10, Math.abs(s.to.v - s.from.v) + 1) : 10); const lid = ++this.im.loopN; this.flush(); this.code.push({ ls: lid, mult: this.w / w0 }); this.repeat2(s); this.code.push({ le: lid }); this.w = w0; for (const h of hs.out) { delete h.pre; } for (let k = 0; k < hs.n; k++) this.unhid(); }
  // the addresses of hub variables that do not change while a loop runs are worked out once, before it
  hoist(s) {
    if (this.hubFrame) return { out: [], n: 0 };
    const assigned = new Set(), keys = new Map(); let n = 0;
    walk(s, x => {
      if ((x.t === 'asg' || x.t === 'pre' || x.t === 'post') && x.a.t === 'var' && x.a.scope === 'local') assigned.add(this.localReg(x.a));
      if (x.t === 'expr' && x.e.t === 'un' && x.e.a.t === 'var' && x.e.a.scope === 'local') assigned.add(this.localReg(x.e.a));
      if (x.t === 'repeat' && x.kind === 'from' && x.v.t === 'var' && x.v.scope === 'local') assigned.add(this.localReg(x.v));
    });
    const pure = e => e.t === 'num' || e.t === 'var' && e.scope === 'local' && !e.idx && !assigned.has(this.localReg(e)) || e.t === 'bin' && /^(\+|-|\*|<<|>>|&|\||\^)$/.test(e.op) && pure(e.a) && pure(e.b) || e.t === 'un' && e.op === '-' && pure(e.a);
    const out = [];
    walk(s, x => {
      if (x.pre || n >= 6) return; let ok = false;
      if (x.t === 'var' && x.scope !== 'local' && x.idx && x.idx.t !== 'num' && pure(x.idx)) ok = true;
      if (x.t === 'mem' && !(x.addr.t === 'num' && (!x.idx || x.idx.t === 'num')) && pure(x.addr) && (!x.idx || pure(x.idx)) && (x.idx || x.addr.t !== 'var')) ok = true;
      if (!ok) return;
      const key = this.akey(x); let h = keys.get(key);
      if (!h) { h = this.hid(); n++; keys.set(key, h); this.tn = 0; this.addrOf(x, h); }
      x.pre = h; out.push(x);
    });
    // (an @x[...] inside the loop must not have been given the register as if it were the variable's value: addrOf reads place)
    return { out, n };
  }
  akey(x) { return JSON.stringify(x, (k, v) => k === 'line' || k === 'pre' ? undefined : k === 'loc' ? this.localReg({ loc: v }) : v); }
  repeat2(s) {
    const top = this.im.newLabel('rep'), L = { next: this.im.newLabel('nxt'), quit: this.im.newLabel('out') }; this.loops.push(L);
    const done = () => { this.loops.pop(); if (L.quitUsed) this.lab(L.quit); };
    if (s.kind === 'forever') { this.lab(top); this.block(s.body); if (L.nextUsed) this.lab(L.next); this.jmp(top); L.next = top; done(); }
    // (repeat while / until, the test first: the test is put at the bottom and jumped to once, so a pass costs one jump, not two)
    else if (s.kind === 'pre') { if (this.C.opts.plainLoops || this.C.dense >= 3) {          // (the smallest form: one long less, a jump more a pass)
      this.lab(top); L.next = top; L.quitUsed = true; this.jumpIf(s.cond, L.quit, !s.until ? false : true); this.block(s.body); this.jmp(top); done(); } else { this.jmp(L.next); this.lab(top); this.block(s.body); this.lab(L.next); this.tn = 0; this.jumpIf(s.cond, top, !s.until); done(); } }
    else if (s.kind === 'post') { this.lab(top); this.block(s.body); if (L.nextUsed) this.lab(L.next); this.tn = 0; this.jumpIf(s.cond, top, !s.until); done(); }
    else if (s.kind === 'count') {
      const h = this.hid(); this.into(s.count, h); const c = s.count.t === 'num';
      if (c && s.count.v === 0) { this.loops.pop(); this.unhid(); return; }
      L.quitUsed = L.quitUsed || !c; if (!c) this.e('tjz', h, '#' + L.quit);
      this.lab(top); this.block(s.body); if (L.nextUsed) this.lab(L.next); this.e('djnz', h, '#' + top); done(); this.unhid();
    } else {
      // repeat v from a to b step c: v := a; body; then (from, to and step are evaluated again each pass) v steps towards b and the loop goes on while v is within a..b
      const v = s.v;
      const cf = s.from.t === 'num', ct = s.to.t === 'num', cs = !s.step || s.step.t === 'num';
      const isLocal = v.t === 'var' && v.scope === 'local' && !this.inHub(v);
      // THE PASSES COUNTED BEFOREHAND (13 Dec, the evening): v is a register the body does not set, the step is 1, from is a
      // constant and to cannot change while the loop runs (constants and registers the loop does not set). Then the count is
      // |to - from| + 1 and the way is known before the first pass: a pass ends with add v, step / djnz count.
      if (isLocal && cf && (!s.step || (s.step.t === 'num' && Math.abs(s.step.v) === 1)) && !this.C.opts.plainLoops && this.C.dense < 3) {
        const r = this.localReg(v), set = new Set();
        walk(s.body, x => { if ((x.t === 'asg' || x.t === 'pre' || x.t === 'post') && x.a && x.a.t === 'var' && x.a.scope === 'local') set.add(this.localReg(x.a)); if (x.t === 'expr' && x.e.t === 'un' && x.e.a.t === 'var' && x.e.a.scope === 'local') set.add(this.localReg(x.e.a)); if (x.t === 'repeat' && x.kind === 'from' && x.v.t === 'var' && x.v.scope === 'local') set.add(this.localReg(x.v)); });
        const fixed = e => e.t === 'num' || (e.t === 'var' && e.scope === 'local' && !e.idx && !e.as && !this.inHub(e) && this.localReg(e) !== r && !set.has(this.localReg(e))) || (e.t === 'bin' && /^(\+|-|<<|>>|&|\||\^)$/.test(e.op) && fixed(e.a) && fixed(e.b)) || (e.t === 'un' && e.op === '-' && fixed(e.a));
        if (!set.has(r) && fixed(s.to)) {
          const n = this.hid(), d = ct ? null : this.hid(), up = ct ? s.from.v <= s.to.v : true;
          this.assign(v, s.from);
          if (ct) this.e('mov', n, this.im.k(Math.abs(s.to.v - s.from.v) + 1));
          else { this.into(s.to, n); if (s.from.v) this.e('sub', n, this.im.k(s.from.v)); this.e('mov', d, '#1'); this.e('abs', n, n, 'wc'); this.e('neg', d, d, undefined, 'c'); this.e('add', n, '#1'); }
          // POINTERS THAT STEP WITH v (14 Dec 2026): a VAR or DAT array's element at v, v + k or v - k (k fixed in the loop) is
          // reached through a register that holds its address - worked out once, here, and moved by the element's size
          // where v is moved. arr[j] and arr[j + 1] in a sort's inner loop then cost nothing to find.
          const ptrs = [], pnodes = [], dsz = {};
          if (!this.hubFrame && !this.C.opts.noStep) {
            const isV = e => e.t === 'var' && e.scope === 'local' && !e.idx && !e.as && !this.inHub(e) && this.localReg(e) === r;
            const affine = e => isV(e) || (e.t === 'bin' && ((e.op === '+' && ((isV(e.a) && fixed(e.b)) || (fixed(e.a) && isV(e.b)))) || (e.op === '-' && isV(e.a) && fixed(e.b))));
            const keys = new Map();
            walk(s.body, x => {
              if (x.pre || x.t !== 'var' || x.scope === 'local' || !x.idx || !affine(x.idx)) return;
              const key = this.akey(x); let h = keys.get(key);
              if (!h) { if (ptrs.length >= 4) return; h = this.hid(); keys.set(key, h); this.tn = 0; this.addrOf(x, h); ptrs.push({ h, size: x.as || x.size }); }
              x.pre = h; pnodes.push(x);
            });
            if (!ct) for (const q of ptrs) if (q.size > 1 && !dsz[q.size]) { const g = this.hid(); dsz[q.size] = g; this.e('mov', g, d); this.e('shl', g, '#' + (q.size >> 1)); }
          }
          this.lab(top); this.block(s.body); if (L.nextUsed) this.lab(L.next); this.tn = 0;
          if (ct) this.e(up ? 'add' : 'sub', r, '#1'); else this.e('add', r, d);
          for (const q of ptrs) { if (ct) this.e(up ? 'add' : 'sub', q.h, '#' + q.size); else this.e('add', q.h, q.size > 1 ? dsz[q.size] : d); }
          this.e('djnz', n, '#' + top); done(); for (const x of pnodes) delete x.pre;
          for (let q = 0; q < ptrs.length + Object.keys(dsz).length; q++) this.unhid();
          this.unhid(); if (!ct) this.unhid(); return;
        }
      }
      this.assign(v, s.from); this.lab(top); this.block(s.body); if (L.nextUsed) this.lab(L.next); this.tn = 0;
      if (cf && ct && cs && isLocal) {
        const up = s.from.v <= s.to.v, st = Math.abs(s.step ? s.step.v : 1) | 0, r = this.localReg(v), lo = up ? s.from.v : s.to.v, hi = up ? s.to.v : s.from.v;
        const touched = this.assigns(s.body, r);
        this.e(up ? 'add' : 'sub', r, this.im.k(st));
        if (!touched) { this.e('cmps', r, this.im.k(up ? hi : lo), 'wc,wz'); this.jmp(top, up ? 'be' : 'ae'); }
        else { const o = this.im.newLabel('rx'); this.e('cmps', r, this.im.k(lo), 'wc,wz'); this.jmp(o, 'b'); this.e('cmps', r, this.im.k(hi), 'wc,wz'); this.jmp(top, 'be'); this.lab(o); }
      } else {
        const f = this.tmp(), t = this.tmp(), d = this.tmp(), cur = this.tmp(), o = this.im.newLabel('rx');
        this.into(s.step || { t: 'num', v: 1 }, d); this.into(s.from, f); this.into(s.to, t);
        this.e('cmps', t, f, 'wc'); this.e('neg', d, d, undefined, 'c');                         // to < from: the step the other way
        this.e('mov', cur, f, undefined, 'c'); this.e('mov', f, t, undefined, 'c'); this.e('mov', t, cur, undefined, 'c');      // f = low end, t = high end
        this.opAssign(v, '+', d, cur);
        this.e('cmps', cur, f, 'wc,wz'); this.jmp(o, 'b'); this.e('cmps', cur, t, 'wc,wz'); this.jmp(top, 'be'); this.lab(o);
      }
      done();
    }
  }
  assigns(body, reg) { let r = false; walk(body, x => { if ((x.t === 'asg' || x.t === 'pre' || x.t === 'post') && x.a.t === 'var' && x.a.scope === 'local' && this.localReg(x.a) === reg) r = true; if (x.t === 'repeat' && x.kind === 'from' && x.v.t === 'var' && x.v.scope === 'local' && this.localReg(x.v) === reg) r = true; }); return r; }
  isTemp(o) { return this.tmpNames.includes(o); }
  isSpecial(o) { return REGS[o] !== undefined; }
  // ── an expression for its effect only ──
  effect(e) {
    switch (e.t) {
      case 'asg': this.assignOp(e, null); return;
      case 'pre': case 'post': this.incdec(e, null); return;
      case 'call': this.call(e, null); return;
      case 'intr': this.intr(e, null); return;
      case 'un': if (['!', '-', '||', '^^', '|<', '>|'].includes(e.op) && ['var', 'mem', 'reg', 'spr'].includes(e.a.t)) { this.unaryAssign(e); return; } break;
      case 'num': return;
    }
    if (hasSE(e)) this.val(e);
  }
  // !x, -x ... as a statement: x := op x
  unaryAssign(e) { if (e.op === '!' && e.a.t === 'reg') { this.regWrite(e.a, null, 'toggle'); return; } const t = this.tmp(); this.into({ t: 'un', op: e.op, a: e.a }, t); this.store(e.a, t); }
  // ── values ──
  // an operand that holds e's value: #n, a register name (a local, a pooled constant, a temporary)
  val(e) {
    switch (e.t) {
      case 'num': return this.im.k(e.v);
      case 'opnd': return e.o;
      case 'asg': if (e.a.t === 'var' && e.a.scope === 'local' && !this.inHub(e.a)) { this.assignOp(e, null); return this.localReg(e.a); } break;
      case 'pre': if (e.a.t === 'var' && e.a.scope === 'local' && !this.inHub(e.a)) { this.incdec(e, null); return this.localReg(e.a); } break;
      case 'var': if (e.scope === 'local' && !this.inHub(e)) return this.localReg(e); break;
      case 'reg': if (e.hi === undefined) return e.name; break;
    }
    const t = this.tmp(); return this.into(e, t) || t;
  }
  // as val, but safe as a destination that is read (not cnt / ina / par / phsa ..., not an immediate)
  dval(e) { let o = this.val(e); if (isImm(o)) return this.im.kreg(+o.slice(1)); if (this.isSpecial(o) && !SHADOW_OK.has(o)) { const t = this.tmp(); this.e('mov', t, o); return t; } return o; }
  // a fresh register with e's value that may be changed
  fresh(e) { const t = this.tmp(); this.into(e, t); return t; }
  // the code that leaves e's value in register d
  into(e, d) {
    switch (e.t) {
      case 'num': this.loadK(d, e.v); return;
      case 'opnd': if (d !== e.o) this.e('mov', d, e.o); return;
      case 'var': case 'mem': case 'spr': this.load(e, d); return;
      case 'reg': if (e.hi === undefined) { if (d !== e.name) this.e('mov', d, e.name); } else this.regRead(e, d); return;
      case 'bin': this.bin(e, d); return;
      case 'un': this.un(e, d); return;
      case 'asg': this.assignOp(e, d); return;
      case 'pre': case 'post': this.incdec(e, d); return;
      case 'call': this.call(e, d); return;
      case 'intr': this.intr(e, d); return;
      case 'addr': this.addrOf(e.a, d); return;
      case 'str': { const n = this.C.uniq('s_' + (++this.C.strN)); this.C.hubAdd(n.padEnd(14) + 'byte    ' + e.bytes.concat(0).join(', '), 1, e.bytes.length + 1); this.e('mov', d, this.im.areg(n, 0)); return; }
      case 'lookup': this.lookup(e, d); return;
    }
    this.err('expression ' + e.t + ' is not compiled yet', e);
  }
  loadK(d, v) { v |= 0; if (v >= 0 && v <= 511) this.e('mov', d, '#' + v); else if (v < 0 && v >= -511) this.e('neg', d, '#' + -v); else this.e('mov', d, this.im.kreg(v)); }
  bin(e, d) {
    const op = e.op, im = this.im;
    if (SIMPLE[op]) {
      // (a constant on the left of + & | ^: the other way round)
      let a = e.a, b = e.b; if (a.t === 'num' && b.t !== 'num' && ['+', '&', '|', '^'].includes(op)) [a, b] = [b, a];
      if (op === '-' && a.t === 'num' && a.v === 0) { const o = this.val(b); this.e('neg', d, o); return; }
      if (this.mentionsReg(b, d)) { const t = this.tmp(); this.bin(e, t); this.e('mov', d, t); return; }
      this.into(a, d); let o = this.val(b);
      if (b.t === 'num') { if (/^(<<|>>|~>|<-|->)$/.test(op)) o = '#' + (b.v & 31); else if (op === '+' && b.v < 0 && b.v >= -511) { this.e('sub', d, '#' + -b.v); return; } else if (op === '-' && b.v < 0 && b.v >= -511) { this.e('add', d, '#' + -b.v); return; } else if (op === '&' && ~b.v >= 0 && ~b.v <= 511) { this.e('andn', d, '#' + ~b.v); return; } }
      this.e(SIMPLE[op], d, o); return;
    }
    if (CMP[op]) { this.compare(e); this.e('mov', d, '#0'); this.e('neg', d, '#1', undefined, this.cc); return; }
    switch (op) {
      case '><': { if (this.mentionsReg(e.b, d)) { const t = this.tmp(); this.bin(e, t); this.e('mov', d, t); return; } this.into(e.a, d); if (e.b.t === 'num') this.e('rev', d, '#' + (32 - e.b.v & 31)); else { const t = this.tmp(); this.e('neg', t, this.val(e.b)); this.e('rev', d, t); } return; }
      case 'and': case 'or': {
        const a = this.dval(e.a); let b; if (hasSE(e.b) && !this.isTemp(a)) { const t = this.tmp(); this.e('mov', t, a); b = this.dval(e.b); this.e('test', t, t, 'wz'); } else { b = this.dval(e.b); this.e('test', a, a, 'wz'); }
        this.e('test', b, b, 'wz', op === 'and' ? 'nz' : 'z'); this.e('mov', d, '#0'); this.e('neg', d, '#1', undefined, 'nz'); return;
      }
      case '*': {
        let a = e.a, b = e.b; if (a.t === 'num') [a, b] = [b, a];
        if (b.t === 'num') {
          const k = b.v; if (k === 0) { if (hasSE(a)) this.val(a); this.e('mov', d, '#0'); return; }
          // (by a negative constant: by the positive one, then negated - the same 32 bits)
          if (k < -1 && k > -0x40000000) { this.into({ t: e.t, op: '*', a, b: { t: 'num', v: -k } }, d); this.e('neg', d, d); return; }
          // (the value multiplied, where it can be read again and again: itself when it is a register that is not the
          //  place the product goes to, a copy otherwise)
          const src = () => { const o = this.val(a); if (o !== d && !isImm(o) && REGS[o] === undefined) return o; const t = this.tmp(); this.e('mov', t, o); return t; };
          const bits = []; for (let i = 0; i < 32; i++) if (k >>> i & 1) bits.push(i);
          if (k > 0 && bits.length === 1) { this.into(a, d); if (bits[0]) this.e('shl', d, '#' + bits[0]); return; }
          if (k > 0 && bits.length === 2) { const t = src(); this.e('mov', d, t); this.e('shl', d, '#' + (bits[1] - bits[0])); this.e('add', d, t); if (bits[0]) this.e('shl', d, '#' + bits[0]); return; }
          if (k > 0 && (k + 1 & k) === 0) { const t = src(); this.e('mov', d, t); this.e('shl', d, '#' + bits.length); this.e('sub', d, t); return; }      // 2^n - 1
          if (k > 0 && bits.length === 3) { const t = src(); this.e('mov', d, t); this.e('shl', d, '#' + (bits[2] - bits[1])); this.e('add', d, t); this.e('shl', d, '#' + (bits[1] - bits[0])); this.e('add', d, t); if (bits[0]) this.e('shl', d, '#' + bits[0]); return; }
          if (k === -1) { this.e('neg', d, this.val(a)); return; }
          { // the non-adjacent form: digits +1 / -1, no two next to each other
            const dg = []; let n = k, pos = 0; if (k > 0 && k < 0x40000000) { while (n) { if (n & 1) { const z = 2 - (n & 3); dg.push([pos, z]); n -= z; } n >>= 1; pos++; } }
            if (dg.length >= 2 && dg.length <= 5) { const t = src(); dg.reverse(); this.e('mov', d, t); for (let q = 1; q < dg.length; q++) { this.e('shl', d, '#' + (dg[q - 1][0] - dg[q][0])); this.e(dg[q][1] > 0 ? 'add' : 'sub', d, t); } if (dg[dg.length - 1][0]) this.e('shl', d, '#' + dg[dg.length - 1][0]); return; }
          }
        }
        im.rt.add('mul'); const ao = this.val(a), keep = hasSE(b) && !isImm(ao) && !this.isTemp(ao) ? (() => { const t = this.tmp(); this.e('mov', t, ao); return t; })() : ao, bo = this.val(b);
        // (the multiplier that runs out first ends the loop: a positive constant goes there)
        if (b.t === 'num' && b.v > 0) { this.e('mov', 'z_mb', keep); this.e('mov', 'z_ma', bo); } else { this.e('mov', 'z_ma', keep); this.e('mov', 'z_mb', bo); }
        this.e('call', undefined, '#z_mul'); this.e('mov', d, 'z_mr'); return;
      }
      case '**': { im.rt.add('mulh'); const ao = this.val(e.a), keep = hasSE(e.b) && !isImm(ao) && !this.isTemp(ao) ? (() => { const t = this.tmp(); this.e('mov', t, ao); return t; })() : ao, bo = this.val(e.b); this.e('mov', 'z_ha', keep); this.e('mov', 'z_hb', bo); this.e('call', undefined, '#z_mulh'); this.e('mov', d, 'z_hh'); return; }
      case '/': case '//': {
        if (e.b.t === 'num' && e.b.v > 0 && (e.b.v & e.b.v - 1) === 0) { const k = 31 - Math.clz32(e.b.v); this.e('abs', d, this.val(e.a), 'wc'); if (op === '/') { if (k) this.e('shr', d, '#' + k); } else this.e('and', d, im.k(e.b.v - 1)); this.e('negc', d, d); return; }
        // BY 10, 100 OR 1000 (14 Dec 2026): shifts and adds in place of the bit-by-bit divide (z_dv10: about 130 clocks
        // where z_div takes about 600) - a number being printed is divided by ten again and again. Checked for every
        // 32-bit value. Not in the smaller forms: the routine is 32 longs of the cog.
        if (e.b.t === 'num' && (e.b.v === 10 || e.b.v === 100 || e.b.v === 1000) && !this.C.dense && !this.C.opts.noDiv10) {
          im.rt.add('dv10'); const n = e.b.v === 10 ? 1 : e.b.v === 100 ? 2 : 3, ao = this.val(e.a); let xk = null;
          if (op === '//' && n > 1) { xk = this.tmp(); this.e('mov', xk, ao); }
          this.e('mov', 'z_da', xk || ao); this.e('call', undefined, '#z_dv10'); for (let i = 1; i < n; i++) { this.e('mov', 'z_da', 'z_db'); this.e('call', undefined, '#z_dv10'); }
          if (op === '/') { this.e('mov', d, 'z_db'); return; }
          if (n === 1) { this.e('mov', d, 'z_da'); return; }
          const t = this.tmp(); this.e('mov', t, 'z_db');
          if (n === 2) { this.e('shl', t, '#1'); this.e('add', t, 'z_db'); this.e('shl', t, '#3'); this.e('add', t, 'z_db'); this.e('shl', t, '#2'); }
          else { this.e('shl', t, '#5'); this.e('sub', t, 'z_db'); this.e('shl', t, '#2'); this.e('add', t, 'z_db'); this.e('shl', t, '#3'); }
          this.e('sub', xk, t); this.e('mov', d, xk); return;
        }
        im.rt.add('div'); const ao = this.val(e.a), keep = hasSE(e.b) && !isImm(ao) && !this.isTemp(ao) ? (() => { const t = this.tmp(); this.e('mov', t, ao); return t; })() : ao, bo = this.val(e.b);
        this.e('mov', 'z_da', keep); this.e('mov', 'z_db', bo); this.e('call', undefined, '#z_div'); this.e('mov', d, op === '/' ? 'z_db' : 'z_da'); return;
      }
    }
    this.err('operator ' + op + ' is not compiled yet', e);
  }
  mentionsReg(e, d) { if (REGS[d] !== undefined) { let r = false; walk(e, x => { if (x.t === 'reg' && x.name === d) r = true; }); return r; } if (this.isTemp(d)) return false; return this.mentions(e, d); }
  un(e, d) {
    switch (e.op) {
      case '-': this.e('neg', d, this.val(e.a)); return;
      case '||': this.e('abs', d, this.val(e.a)); return;
      case '!': { this.into(e.a, d); this.e('xor', d, this.im.kreg(-1)); return; }
      case '|<': { const o = this.val(e.a); if (o === d) { const t = this.tmp(); this.e('mov', t, o); this.e('mov', d, '#1'); this.e('shl', d, t); } else { this.e('mov', d, '#1'); this.e('shl', d, o); } return; }
      case '>|': { this.im.rt.add('enc'); this.e('mov', 'z_ea', this.val(e.a)); this.e('call', undefined, '#z_enc'); this.e('mov', d, 'z_er'); return; }
      case '^^': { this.im.rt.add('sqrt'); this.e('mov', 'z_sa', this.val(e.a)); this.e('call', undefined, '#z_sqrt'); this.e('mov', d, 'z_sr'); return; }
      case 'not': { const a = this.dval(e.a); this.e('test', a, a, 'wz'); this.e('mov', d, '#0'); this.e('neg', d, '#1', undefined, 'z'); return; }
      case '@@': { this.into(e.a, d); this.e('add', d, '#16'); return; }
    }
    this.err('operator ' + e.op + ' is not compiled yet', e);
  }
  // sets the flags for a comparison; this.cc is the condition under which it is true
  compare(e) {
    let op = e.op, a = e.a, b = e.b; if (a.t === 'num' && b.t !== 'num') { [a, b] = [b, a]; op = CMPSWAP[op]; }
    let ao = this.dval(a); if (hasSE(b) && !this.isTemp(ao)) { const t = this.tmp(); this.e('mov', t, ao); ao = t; }
    const bo = this.val(b);
    this.e(op === '==' || op === '<>' ? 'cmp' : 'cmps', ao, bo, op === '==' || op === '<>' ? 'wz' : 'wc,wz'); this.cc = CMP[op];
  }
  // jump to label when e's truth is `when`
  jumpIf(e, label, when) {
    if (e.t === 'num') { if (!!e.v === !!when) this.jmp(label); return; }
    if (e.t === 'un' && e.op === 'not') { this.jumpIf(e.a, label, !when); return; }
    if (e.t === 'bin' && CMP[e.op]) {
      // x == 0, x <> 0: one test-and-jump
      if ((e.op === '==' || e.op === '<>') && (e.b.t === 'num' && e.b.v === 0 || e.a.t === 'num' && e.a.v === 0)) { const x = e.b.t === 'num' ? e.a : e.b; const o = this.dval(x); this.e((e.op === '<>') === !!when ? 'tjnz' : 'tjz', o, '#' + label); return; }
      this.compare(e); this.jmp(label, when ? this.cc : CMPNOT[this.cc]); return;
    }
    if (e.t === 'bin' && (e.op === 'and' || e.op === 'or') && !hasSE(e.b)) {
      if ((e.op === 'and') === !when) { this.jumpIf(e.a, label, when); this.jumpIf(e.b, label, when); }      // and/false, or/true: either side decides
      else { const skip = this.im.newLabel('sc'); this.jumpIf(e.a, skip, !when); this.jumpIf(e.b, label, when); this.lab(skip); }
      return;
    }
    if (e.t === 'bin' && e.op === '&' && !hasSE(e.b)) { const a = this.dval(e.a), b = this.val(e.b); this.e('test', a, b, 'wz'); this.jmp(label, when ? 'nz' : 'z'); return; }
    if (e.t === 'reg' && e.hi !== undefined && e.lo === undefined && e.hi.t === 'num') { const m = this.im.kreg(1 << (e.hi.v & 31)); this.e('test', m, e.name, 'wz'); this.jmp(label, when ? 'nz' : 'z'); return; }
    const o = this.dval(e); this.e(when ? 'tjnz' : 'tjz', o, '#' + label);
  }
  // ── variables in the hub ──
  // where a variable is: { reg } (a cog register) or { size, addr: register holding its address } (code emitted to compute it)
  place(v) {
    if (v.t === 'var' && v.scope === 'local' && !this.inHub(v)) return { reg: this.localReg(v) };
    if (v.pre) return { size: v.t === 'mem' ? v.size : v.as || v.size, addr: v.pre };
    if (this.acache && (v.t === 'mem' || v.t === 'var') && !(v.t === 'var' && v.scope === 'local') && !(v.t === 'var' && (!v.idx || v.idx.t === 'num')) && !(v.t === 'mem' && v.addr.t === 'num' && (!v.idx || v.idx.t === 'num')) && !hasSE(v)) {
      const key = this.akey(v), c = this.acache.get(key); if (c) return c; const ac = this.acache; this.acache = null; const p = this.place(v); this.acache = ac; ac.set(key, p); return p;
    }
    if (v.t === 'reg') { if (v.hi !== undefined) return { field: v }; return { reg: v.name, special: true }; }
    if (v.t === 'spr') {        // SPR[n] is the register $1F0 + (n & 15): by name when n is constant, else through z_sprr / z_sprw (an instruction made for the index)
      const t = this.tmp(); this.into(v.idx, t); return { spr: t, size: 4 };
    }
    if (v.t === 'mem') {
      const size = v.size;
      if (v.addr.t === 'num' && (!v.idx || v.idx.t === 'num')) { const a = v.addr.v + (v.idx ? v.idx.v * size : 0); return { size, addr: a >= 0 && a <= 511 ? '#' + a : this.im.kreg(a) }; }
      const t = this.tmp();
      if (!v.idx) { const o = this.val(v.addr); return { size, addr: isImm(o) ? o : o }; }
      if (v.idx.t === 'num') { this.into(v.addr, t); if (v.idx.v) this.e('add', t, this.im.k(v.idx.v * size)); return { size, addr: t }; }
      this.into(v.idx, t); if (size > 1) this.e('shl', t, '#' + (size >> 1)); this.e('add', t, this.val(v.addr)); return { size, addr: t };
    }
    // a VAR or DAT symbol
    const L = v.scope === 'local', sym = L ? this.fr : this.symOf(v), size = v.as || (L ? 4 : v.size), o0 = L ? this.lofs_(v) : 0;
    if (this.vb && v.scope === 'var') {          // (a shared method: the object's VAR address + the variable's place in it)
      const off = this.inst.varMap[v.name][0] - this.inst.varAt, t = this.tmp();
      if (!v.idx || v.idx.t === 'num') { const o = off + (v.idx ? v.idx.v * size : 0); if (!o) return { size, addr: this.vb }; this.e('mov', t, this.vb); this.e(o < 0 ? 'sub' : 'add', t, this.im.k(Math.abs(o))); return { size, addr: t }; }
      this.into(v.idx, t); if (size > 1) this.e('shl', t, '#' + (size >> 1)); this.e('add', t, this.vb); if (off) this.e('add', t, this.im.k(off)); return { size, addr: t };
    }
    if (!v.idx) return { size, addr: this.im.areg(sym, o0) };
    if (v.idx.t === 'num') return { size, addr: this.im.areg(sym, o0 + v.idx.v * size) };
    const t = this.tmp(); this.into(v.idx, t); if (size > 1) this.e('shl', t, '#' + (size >> 1)); this.e('add', t, this.im.areg(sym, o0)); return { size, addr: t };
  }
  symOf(v) { return v.scope === 'var' ? this.inst.vsym[v.name] : this.inst.prog.dprefix + v.name; }
  rd(p, d) { if (p.spr) { this.im.rt.add('spr'); this.e('mov', 'z_si', p.spr); this.e('call', undefined, '#z_sprr'); this.e('mov', d, 'z_sv'); return; } this.e({ 1: 'rdbyte', 2: 'rdword', 4: 'rdlong' }[p.size], d, p.addr); }
  // an operand as a destination field that is read: not an immediate, not CNT / INA / PAR / PHSx (those read their shadow there)
  dsafe(o) { if (isImm(o)) return this.im.kreg(+o.slice(1)); if (this.isSpecial(o) && !SHADOW_OK.has(o)) { const t = this.tmp(); this.e('mov', t, o); return t; } return o; }
  wr(p, s) { if (p.spr) { this.im.rt.add('spr'); this.e('mov', 'z_si', p.spr); this.e('mov', 'z_sv', s); this.e('call', undefined, '#z_sprw'); return; } s = this.dsafe(s); this.e({ 1: 'wrbyte', 2: 'wrword', 4: 'wrlong' }[p.size], s, p.addr); }
  load(v, d) { const p = this.place(v); if (p.reg) { if (p.reg !== d) this.e('mov', d, p.reg); } else this.rd(p, d); }
  // v := the value in operand s
  store(v, s) {
    const p = this.place(v);
    if (p.field) { this.regWrite(v, s); return; }
    if (p.reg) { if (p.reg !== s) { if (isImm(s)) this.e('mov', p.reg, s); else this.e('mov', p.reg, s); } return; }
    this.wr(p, s);
  }
  // into a variable's own register: through a temporary when the expression itself changes that variable
  intoVar(e, r) { if (hasSE(e) && this.mentions(e, r)) { const t = this.tmp(); this.into(e, t); this.e('mov', r, t); } else this.into(e, r); }
  assign(v, e) { this.assignOp({ t: 'asg', op: ':=', a: v, v: e, line: v.line }, null); }
  // an assignment; d: the register that wants the new value (or null)
  assignOp(e, d) {
    const v = e.a, op = e.op;
    if (op === ':=') {
      if (v.t === 'var' && v.scope === 'local' && !this.inHub(v)) { const r = this.localReg(v); this.intoVar(e.v, r); if (d && d !== r) this.e('mov', d, r); return; }
      if (v.t === 'reg' && v.hi === undefined) { if (e.v.t === 'un' && e.v.op === '-' && !hasCall(e.v)) { const o = this.val(e.v.a); this.e('neg', v.name, o); if (d) this.e('neg', d, o); return; } const o = this.val(e.v); this.e('mov', v.name, o); if (d) this.e('mov', d, o); return; }
      if (v.t === 'reg') { if (e.v.t === 'num') { this.regWrite(v, null, e.v.v); if (d) this.loadK(d, e.v.v); return; } const o = this.val(e.v); this.regWrite(v, o); if (d) this.e('mov', d, o); return; }
      // the hub: the value first, then the address (as the interpreter does), then the write
      let o = this.val(e.v); const p = this.place(v); this.wr(p, o); if (d && o !== d) this.e('mov', d, o); return;
    }
    // x op= e
    const o = this.val(e.v); this.opAssign(v, op, o, d, e);
  }
  // v := v op (operand o); the new value also into d when given
  opAssign(v, op, o, d, e) {
    const p = this.place(v);
    if (p.field) { const t = this.tmp(); v.fkeep = true; this.regRead(v, t); this.applyOp(op, t, o, e); this.regWrite(v, t); delete v.fkeep; delete v.fdyn; if (d) this.e('mov', d, t); return; }
    if (p.reg && (!p.special || SHADOW_OK.has(p.reg)) && SIMPLE[op]) { this.applyOp(op, p.reg, o, e); if (d && d !== p.reg) this.e('mov', d, p.reg); return; }
    if (p.reg) { const t = this.tmp(); this.e('mov', t, p.reg); this.applyOp(op, t, o, e); this.e('mov', p.reg, t); if (d) this.e('mov', d, t); return; }
    const t = this.tmp(); this.rd(p, t); this.applyOp(op, t, o, e); this.wr(p, t); if (d) this.e('mov', d, t);
  }
  // register t := t op operand o
  applyOp(op, t, o, e) {
    if (SIMPLE[op]) { if (isImm(o) && /^(<<|>>|~>|<-|->)$/.test(op)) o = '#' + (+o.slice(1) & 31); this.e(SIMPLE[op], t, o); return; }
    const R = x => ({ t: 'opnd', o: x }), t2 = this.tmp(); this.bin({ t: 'bin', op, a: R(t), b: e && e.v && e.v.t === 'num' ? e.v : R(o), line: e && e.line }, t2); this.e('mov', t, t2);
  }
  incdec(e, d) {
    const v = e.a, op = e.op, p = this.place(v), isRnd = op === '?', post = e.t === 'post' && !isRnd, rev = e.t === 'post';      // (x? gives the new value too: only the direction differs)
    const step = (t, size) => {
      switch (op) {
        case '++': this.e('add', t, '#1'); break; case '--': this.e('sub', t, '#1'); break;
        case '~': if (post) this.e('mov', t, '#0'); else { this.e('shl', t, '#24'); this.e('sar', t, '#24'); } break;
        case '~~': if (post) this.e('neg', t, '#1'); else { this.e('shl', t, '#16'); this.e('sar', t, '#16'); } break;
        case '?': this.im.rt.add('rnd'); this.e('mov', 'z_rx', t); this.e('call', undefined, rev ? '#z_rndr' : '#z_rndf'); this.e('mov', t, 'z_rx'); break;
      }
    };
    if (p.field) {
      v.fkeep = true; const done = () => { delete v.fkeep; delete v.fdyn; };
      if (op === '~' && post || op === '~~' && post) { if (d) this.regRead(v, d); this.regWrite(v, null, op === '~' ? 0 : -1); done(); return; }
      const t = this.tmp(); this.regRead(v, t); if (d && post) this.e('mov', d, t); step(t); this.regWrite(v, t); if (d && !post) { if (op === '++' || op === '--') this.regRead(v, d); else this.e('mov', d, t); } done(); return;
    }
    if (p.reg && (!p.special || SHADOW_OK.has(p.reg))) { if (d && post) this.e('mov', d, p.reg); step(p.reg); if (d && !post) this.e('mov', d, p.reg); return; }
    if (p.reg) { const t = this.tmp(); this.e('mov', t, p.reg); if (d && post) this.e('mov', d, t); step(t); this.e('mov', p.reg, t); if (d && !post) this.e('mov', d, t); return; }
    const t = this.tmp(); this.rd(p, t);
    // (a byte or word read is zero-extended; ++ and -- wrap in the variable's own size; a post value is the old one)
    if (d && post) { this.e('mov', d, t); }
    step(t); this.wr(p, t);
    if (d && !post) { this.e('mov', d, t); if (p.size < 4 && (op === '++' || op === '--')) this.e('and', d, p.size === 1 ? '#255' : this.im.kreg(0xFFFF)); }
  }
  addrOf(v, d) {
    if (v.pre) { if (d !== v.pre) this.e('mov', d, v.pre); return; }
    if (v.t === 'var' && v.scope === 'local') { const p = this.place(v); this.e('mov', d, p.addr); return; }
    if (v.t === 'var' && v.scope === 'var' && this.vb) { const size = v.as || v.size, off = this.inst.varMap[v.name][0] - this.inst.varAt; if (v.idx && v.idx.t !== 'num') { this.into(v.idx, d); if (size > 1) this.e('shl', d, '#' + (size >> 1)); this.e('add', d, this.vb); if (off) this.e('add', d, this.im.k(off)); return; } const o = off + (v.idx ? v.idx.v * size : 0); this.e('mov', d, this.vb); if (o) this.e(o < 0 ? 'sub' : 'add', d, this.im.k(Math.abs(o))); return; }
    if (v.t === 'var' && v.scope !== 'local') { const sym = this.symOf(v), size = v.as || v.size; if (!v.idx) { this.e('mov', d, this.im.areg(sym, 0)); return; } if (v.idx.t === 'num') { this.e('mov', d, this.im.areg(sym, v.idx.v * size)); return; } this.into(v.idx, d); if (size > 1) this.e('shl', d, '#' + (size >> 1)); this.e('add', d, this.im.areg(sym, 0)); return; }
    if (v.t === 'mem') { const p = this.place(v); if (isImm(p.addr)) this.e('mov', d, p.addr); else if (p.addr !== d) this.e('mov', d, p.addr); return; }
    this.err('@ of this is not compiled yet', v);
  }
  // ── the pin registers' bit fields: reg[bit], reg[hi..lo] ──
  field(v) {
    if (v.hi.t !== 'num' || v.lo && v.lo.t !== 'num') {
      // (v.fkeep: the statement reads the field and writes it - outa[a++..b] += 1 - so the ends are worked out ONCE and what
      //  was found is kept in v.fdyn for the write; the order, which is in C, is kept in a register and put back)
      if (v.fkeep && v.fdyn) { if (v.fdyn.rv) this.e('test', v.fdyn.rv, '#1', 'wc'); return v.fdyn; }
      if (!v.lo) { if (!v.fkeep) return { varbit: v.hi }; const o = this.tmp(); this.e('mov', o, this.val(v.hi)); return v.fdyn = { varbit: v.hi, vbo: o }; }
      // A RANGE WHOSE ENDS ARE WORKED OUT WHEN IT RUNS (14 Dec 2026): reg[a..b]. The lowest bit, the width and the order
      // are found by instructions: lo = the lower of a & 31 and b & 31, m = the width's ones (2 << |a - b|) - 1, and C is
      // left set when a < b - the field is then taken the other way round (REV by 32 - width, in tr).
      const lo = this.tmp(), tr = this.tmp(), tn = this.tmp(), m = this.tmp();
      this.e('mov', lo, this.val(v.hi)); this.e('and', lo, '#31'); this.e('mov', tr, this.val(v.lo)); this.e('and', tr, '#31');
      this.e('mov', tn, lo); this.e('sub', tn, tr, 'wc'); this.e('abs', tn, tn); this.e('mov', lo, tr, undefined, 'nc');
      this.e('mov', m, '#2'); this.e('shl', m, tn); this.e('sub', m, '#1'); this.e('mov', tr, '#31'); this.e('sub', tr, tn);
      if (v.fkeep) { const rv = this.tmp(); this.e('mov', rv, '#0'); this.e('muxc', rv, '#1'); return v.fdyn = { dyn: true, lo, m, tr, rv }; }
      return { dyn: true, lo, m, tr };
    }
    const a = v.hi.v & 31, b = v.lo ? v.lo.v & 31 : a, lo = Math.min(a, b), n = Math.abs(a - b) + 1, mask = (n === 32 ? -1 : ((1 << n) - 1) << lo) | 0;
    return { lo, n, mask, rev: a < b };
  }
  regRead(v, d) {
    const f = this.field(v);
    if (f.varbit) { const t = this.tmp(); this.e('mov', t, v.name); this.e('shr', t, f.vbo || this.val(f.varbit)); this.e('and', t, '#1'); this.e('mov', d, t); return; }
    if (f.dyn) { const t = this.tmp(); this.e('mov', t, v.name); this.e('shr', t, f.lo); this.e('and', t, f.m); this.e('rev', t, f.tr, undefined, 'c'); this.e('mov', d, t); return; }
    this.e('mov', d, v.name); if (f.lo) this.e('shr', d, '#' + f.lo); if (f.n < 32) this.e('and', d, this.im.k((1 << f.n) - 1)); if (f.rev) this.e('rev', d, '#' + (32 - f.n));
  }
  // reg[field] := operand s (or the constant k; 'toggle' inverts the field)
  regWrite(v, s, k) {
    const f = this.field(v), r = v.name; if (!SHADOW_OK.has(r)) this.err(r.toUpperCase() + ' cannot be written by bits', v);
    if (f.varbit) {
      const m = this.tmp(); this.e('mov', m, '#1'); this.e('shl', m, f.vbo || this.val(f.varbit));
      if (k === 'toggle') this.e('xor', r, m); else if (k !== undefined) this.e(k & 1 ? 'or' : 'andn', r, m); else { const so = this.dsafe(s); this.e('test', so, '#1', 'wz'); this.e('muxnz', r, m); } return;
    }
    if (f.dyn) {          // (C from field(): the other way round)
      const mm = this.tmp(); this.e('mov', mm, f.m); this.e('shl', mm, f.lo);
      if (k === 'toggle') { this.e('xor', r, mm); return; }
      const t = this.tmp(); this.e('mov', t, k !== undefined ? this.im.k(k) : s); this.e('rev', t, f.tr, undefined, 'c'); this.e('shl', t, f.lo); this.e('xor', t, r); this.e('and', t, mm); this.e('xor', r, t); return;
    }
    const m = this.im.k(f.mask);
    if (k === 'toggle') { this.e('xor', r, m); return; }
    if (k !== undefined) { let kv = k & (f.n === 32 ? -1 : (1 << f.n) - 1); if (f.rev) kv = binop('><', kv, f.n); kv = kv << f.lo; if (kv === 0) this.e('andn', r, m); else if ((kv | 0) === (f.mask | 0)) this.e('or', r, m); else { const t = this.tmp(); this.e('mov', t, r); this.e('andn', t, m); this.e('or', t, this.im.k(kv)); this.e('mov', r, t); } return; }
    if (f.n === 1) { const so = this.dsafe(s); this.e('test', so, '#1', 'wz'); this.e('muxnz', r, m); return; }
    const t = this.tmp(); this.e('mov', t, s); if (f.rev) this.e('rev', t, '#' + (32 - f.n)); if (f.lo) this.e('shl', t, '#' + f.lo); this.e('xor', t, r); this.e('and', t, m); this.e('xor', r, t);
  }
  // ── calls ──
  call(e, d) {
    if (e.trap) {      // \\method(...): an ABORT anywhere below comes back here, its value as the call's
      const sv = this.hid(), sv2 = this.hid(), sv3 = this.hid(), cat = this.im.newLabel('catch'), done = this.im.newLabel('caught'), dd = d || this.tmp(); this.im.rt.add('abort');
      // (14 Dec 2026: an ABORT out of a recursion comes back with the recursion's stack where the trap was set - spmark keeps
      //  the place, spunw goes back to it and takes this method's own registers off it again - Image.settle)
      const at = this.code.length;
      this.e('trapset', sv, sv2).tl = cat; this.e('spmark', sv3); this.call(Object.assign({}, e, { trap: false }), dd); this.jmp(done);
      const rcs = this.code.slice(at).filter(x => x.op === 'rsave').map(x => x.rc);
      this.lab(cat); this.e('spunw').rcs = rcs; this.e('trapcatch', sv2); this.e('mov', dd, 'z_abv'); this.lab(done); this.e('spend', sv3); this.e('trapend', sv, sv2); this.unhid(); this.unhid(); this.unhid(); return;
    }
    let inst = this.inst;
    if (e.obj && e.oi && e.oi.t !== 'num') {      // obj[i].method(...): the index picks one of the calls (each object of the array has its own variables)
      const ks = inst.kids[e.obj] || [], h = this.hid(), end = this.im.newLabel('oi'), tn = this.tn; this.into(e.oi, h);
      ks.forEach((_, k) => { const nx = this.im.newLabel('oi'); this.e('cmp', h, this.im.k(k), 'wz'); this.jmp(nx, 'ne'); this.tn = tn; this.call(Object.assign({}, e, { oi: { t: 'num', v: k } }), d); this.jmp(end); this.lab(nx); });
      this.lab(end); this.unhid(); return;
    }
    if (e.obj) { const ks = inst.kids[e.obj]; let k = 0; if (e.oi) { k = e.oi.v; } inst = ks && ks[k]; if (!inst) this.err('no such object: ' + e.obj, e); }
    const m = inst.prog.methods.find(x => x.name === e.name && (!e.obj || x.pub)); if (!m) this.err('unknown method ' + (e.obj ? e.obj + '.' : '') + e.name, e);
    const f = this.im.fn(m, inst); this.calls.add(f);
    if (e.args.length !== m.params.length) this.err(`${m.name} takes ${m.params.length} parameter(s)`, e);
    // an argument goes straight into the callee's register unless a later argument could disturb it (a call)
    const later = e.args.map((_, i) => e.args.slice(i + 1).some(hasCall)), held = [];
    e.args.forEach((a, i) => { if (later[i] || f === this || hasCall(a) || f.paramHub(i)) { const o = this.val(a); held[i] = this.isTemp(o) || isImm(o) ? o : (() => { const t = this.tmp(); this.e('mov', t, o); return t; })(); } else this.into(a, f.rParams[i]); });
    this.e('rsave').rc = f;            // (a call that can come back into this method saves the method's registers first: Image.settle)
    held.forEach((o, i) => { if (o === undefined) return; if (f.paramHub(i)) this.e('wrlong', this.dsafe(o), this.im.areg(f.fr, 4 + 4 * i - f.frBase)); else this.e('mov', f.rParams[i], o); });
    if (f.vb && !(this.shared && inst === this.inst)) {          // into another object of a shared file: its VAR address first
      if (this.vb) { const dl = inst.varAt - this.inst.varAt; this.e('mov', f.vb, this.vb); if (dl) this.e(dl < 0 ? 'sub' : 'add', f.vb, this.im.k(Math.abs(dl))); }
      else if (this.shared) { /* (this object has no VARs: its sub-objects' are found from the caller's own object - not known here) */ this.err('internal: a shared object with no VAR calls one that has', e); }
      else this.e('mov', f.vb, this.im.k(inst.varAt));
    }
    this.e('call', undefined, '#' + f.label).callee = f;
    { const x = this.e('rrest'); x.rc = f; x.dd = d || null; }
  }
  // LOOKUP / LOOKUPZ / LOOKDOWN / LOOKDOWNZ. The list is gone through in order, as the interpreter does it: each value is
  // worked out and tried, and what comes after the one that fits is not worked out at all.
  // A RANGE a..b IS ARITHMETIC, NOT A LIST (14 Dec 2026, his "that range can be HUGE": $100..$10000000): it takes
  // |b - a| + 1 places; LOOKUP gives a + n or a - n for the n-th of them, LOOKDOWN gives the place of a value that
  // lies between the ends. Its ends may be anything that can be worked out. A list of constants with no more than 256
  // places in all is still a table in the hub for LOOKUP.
  lookup(e, d) {
    const z = /z$/.test(e.n) ? 0 : 1, down = /down/.test(e.n), im = this.im;
    const isK = x => x.t === 'num', small = e.list.every(x => x.v ? isK(x.v) : isK(x.lo) && isK(x.hi)) && e.list.reduce((n, x) => n + (x.v ? 1 : Math.abs(x.hi.v - x.lo.v) + 1), 0) <= 256;
    if (!down && small) {
      const flat = []; for (const x of e.list) { if (x.v) flat.push(x.v.v); else { const st = x.lo.v <= x.hi.v ? 1 : -1; for (let k = x.lo.v; k !== x.hi.v + st; k += st) flat.push(k); } }
      const n = this.C.uniq('tab_' + (++this.C.strN)); this.C.hubAdd(n.padEnd(14) + 'long    ' + flat.join(', '), 4, 4 * flat.length);
      const t = this.tmp(); this.into(e.sel, t); if (z) this.e('sub', t, '#1'); this.e('cmp', t, im.k(flat.length), 'wc'); this.e('shl', t, '#2'); this.e('add', t, im.areg(n, 0)); this.e('mov', d, '#0'); this.e('rdlong', d, t, undefined, 'c'); return;
    }
    // sel: the index (LOOKUP) or the value looked for (LOOKDOWN). The place reached so far is c, a constant, plus - once a
    // range whose length is only known as it runs has been passed - what is in pr.
    const sel = this.fresh(e.sel), end = im.newLabel('lk'), r = this.tmp(); let c = z, pr = null;
    // (an address worked out for one value of the list is not kept for the rest of the statement: only the values up to
    //  the one that is picked are worked out - 13 Dec, lookupz(i: 256, 16, b[j]) & (d // b[j]) read b[j] through junk)
    const fresh = x => { const ac = this.acache; this.acache = null; const o = isK(x) ? im.k(x.v) : this.fresh(x); this.acache = ac; return o; };
    this.e('mov', r, '#0');
    for (const x of e.list) {
      const nx = im.newLabel('lk'), tn0 = this.tn;
      if (x.v) {
        if (!down) {
          // (a value that changes something is worked out before it is tried, as the interpreter does; any other only when it fits)
          const pre = hasSE(x.v) ? fresh(x.v) : null;
          if (pr) { const t = this.tmp(); this.e('mov', t, sel); this.e('sub', t, pr); this.e('cmp', t, im.k(c), 'wz'); } else this.e('cmp', sel, im.k(c), 'wz');
          this.jmp(nx, 'ne'); if (pre) this.e('mov', r, pre); else { const ac = this.acache; this.acache = null; this.into(x.v, r); this.acache = ac; } this.jmp(end);
        } else {
          const xv = fresh(x.v); this.e('cmp', sel, xv, 'wz'); this.jmp(nx, 'ne'); this.e('mov', r, im.k(c)); if (pr) this.e('add', r, pr); this.jmp(end);
        }
        this.lab(nx); c++;
      } else {
        const kk = isK(x.lo) && isK(x.hi), end1 = y => kk ? im.k(y.v) : isK(y) ? im.kreg(y.v) : fresh(y), a = end1(x.lo), b = end1(x.hi), t = this.tmp(); let len = null;
        if (!kk) { len = this.tmp(); this.e('mov', len, b); this.e('sub', len, a); this.e('abs', len, len); }          // (len: the range's places less one)
        if (!down) {
          // the n-th place of the range: n = index - place, 0 .. |b - a|
          this.e('mov', t, sel); if (pr) this.e('sub', t, pr); if (c) this.e('sub', t, im.k(c));
          if (kk) { this.e('cmp', t, im.k(Math.abs(x.hi.v - x.lo.v) + 1), 'wc'); this.jmp(nx, 'nc'); this.e('mov', r, a); this.e(x.lo.v <= x.hi.v ? 'add' : 'sub', r, t); }
          else { this.e('cmp', len, t, 'wc'); this.jmp(nx, 'c'); this.e('cmps', b, a, 'wc'); this.e('mov', r, a); this.e('sumc', r, t); }
        } else {
          // a value between the ends: its place is how far it is from the first end
          this.e('mov', t, sel); this.e('sub', t, a);
          if (kk) { if (x.lo.v > x.hi.v) this.e('neg', t, t); this.e('cmp', t, im.k(Math.abs(x.hi.v - x.lo.v) + 1), 'wc'); this.jmp(nx, 'nc'); }
          else { this.e('cmps', b, a, 'wc'); this.e('negc', t, t); this.e('cmp', len, t, 'wc'); this.jmp(nx, 'c'); }
          this.e('mov', r, t); if (c) this.e('add', r, im.k(c)); if (pr) this.e('add', r, pr);
        }
        this.jmp(end); this.lab(nx);
        if (kk) c += Math.abs(x.hi.v - x.lo.v) + 1;
        else { if (!pr) { pr = this.hid(); this.e('mov', pr, len); } else this.e('add', pr, len); c++; }
      }
      this.tn = tn0;          // (the item's temporaries are done with)
    }
    this.lab(end); this.e('mov', d, r); if (pr) this.unhid();
  }
  intr(e, d) {
    const a = e.args, im = this.im, n = e.n, need = k => { if (a.length !== k) this.err(n.toUpperCase() + ' takes ' + k + ' value(s)', e); };
    switch (n) {
      case 'waitcnt': { need(1); let o = this.val(a[0]); if (isImm(o) || !this.frame.includes(o) && !this.isTemp(o)) { const t = this.tmp(); this.e('mov', t, o); o = t; } this.e('waitcnt', o, '#0'); return; }
      case 'waitpeq': case 'waitpne': { const st = this.dval(a[0]); this.e(n, st, this.val(a[1])); return; }
      case 'waitvid': { need(2); const c = this.dval(a[0]); this.e('waitvid', c, this.val(a[1])); return; }
      case 'clkfreq': this.e('rdlong', d, '#0'); return;
      case 'clkmode': this.e('rdbyte', d, '#4'); return;
      case 'chipver': this.e('rdbyte', d, im.kreg(0xFFFF)); return;          // (the last byte of the ROM: 1. It read $FFF9 until 13 Dec 2026 - the SD card engine's start asks)
      case 'cogid': this.e('cogid', d || this.tmp()); return;
      case 'cogstop': { need(1); const t = this.fresh(a[0]); this.e('cogstop', t); return; }
      case 'reboot': { const t = this.tmp(); this.e('mov', t, '#$80'); this.e('clkset', t); return; }
      case 'clkset': { need(2); const md = this.fresh(a[0]), fr = this.dval(a[1]); this.e('wrlong', fr, '#0'); this.e('wrbyte', md, '#4'); this.e('clkset', md); return; }
      case 'lockset': case 'lockclr': case 'lockret': case 'locknew': {
        const t = n === 'locknew' ? this.tmp() : this.fresh(a[0]);
        if (n === 'locknew') { this.e('locknew', t, undefined, 'wc'); this.e('neg', t, '#1', undefined, 'c'); if (d) this.e('mov', d, t); return; }
        if (n === 'lockret') { this.e('lockret', t); return; }
        this.e(n, t, undefined, d ? 'wc' : undefined); if (d) { this.e('mov', d, '#0'); this.e('neg', d, '#1', undefined, 'c'); } return;
      }
      case 'cognew': case 'coginit': {
        const k = n === 'coginit' ? 1 : 0, t = this.tmp(); let id = null; if (k) { id = this.val(a[0]); if (!isImm(id) && !this.isTemp(id)) { const h = this.tmp(); this.e('mov', h, id); id = h; } }
        const what = a[k], par = a[k + 1]; if (!what || !par) this.err(n.toUpperCase() + ' needs what to start and a value', e);
        if (what.t === 'call') {
          // a Spin method: its own program; the arguments are put where its stack was to be, and PAR points at them
          const m = this.inst.prog.methods.find(x => x.name === what.name); if (!m || what.obj) this.err('COGNEW starts a method of this object', what); const ci = this.C.image(m, this.inst); ci.started = true; const sp = this.fresh(par), p2 = this.tmp();
          if (what.args.length !== m.params.length) this.err(`${m.name} takes ${m.params.length} parameter(s)`, what);
          if (what.args.length) { this.e('mov', p2, sp); what.args.forEach((x, i) => { const o = this.dsafe(this.val(x)); this.e('wrlong', o, p2); if (i < what.args.length - 1) this.e('add', p2, '#4'); }); }
          this.e('mov', t, sp); this.e('shr', t, '#2'); this.e('shl', t, '#18'); this.e('or', t, im.creg(ci.label));
        } else {
          this.into(par, t); this.e('shr', t, '#2'); this.e('shl', t, '#18');
          if (what.t === 'addr' && what.a.t === 'var' && what.a.scope === 'dat' && !what.a.idx) this.e('or', t, im.creg(this.symOf(what.a)));
          else { const u = this.tmp(); this.into(what, u); this.e('shr', u, '#2'); this.e('shl', u, '#18'); this.e('shr', u, '#14'); this.e('or', t, u); }
        }
        if (k) this.e('or', t, id); else this.e('or', t, '#8');
        this.e('coginit', t, undefined, d ? 'wc,wr' : undefined); if (d) { this.e('neg', t, '#1', undefined, 'c'); this.e('mov', d, t); } return;
      }
      case 'bytefill': case 'wordfill': case 'longfill': { need(3); if (this.C.helpers) { this.hx(['z_xp', 'z_xv', 'z_xc'], a); im.rt.add('fill' + n[0]); this.e('call', undefined, '#z_fill' + n[0]); return; } const size = { b: 1, w: 2, l: 4 }[n[0]], p = this.fresh(a[0]), v = this.dval(a[1]), c = this.fresh(a[2]), top = im.newLabel('fl'), out = im.newLabel('fl'); this.e('tjz', c, '#' + out); const lk = this.inner(); this.lab(top); this.e({ 1: 'wrbyte', 2: 'wrword', 4: 'wrlong' }[size], v, p); this.e('add', p, '#' + size); this.e('djnz', c, '#' + top); this.innerEnd(lk); this.lab(out); return; }
      case 'bytemove': case 'wordmove': case 'longmove': {
        need(3); if (this.C.helpers) { this.hx(['z_xp', 'z_xq', 'z_xc'], a); im.rt.add('move' + n[0]); this.e('call', undefined, '#z_move' + n[0]); return; }
        const size = { b: 1, w: 2, l: 4 }[n[0]], dp = this.fresh(a[0]), sp = this.fresh(a[1]), c = this.fresh(a[2]) , x = this.tmp(), top = im.newLabel('mv'), out = im.newLabel('mv'), R = { 1: 'rdbyte', 2: 'rdword', 4: 'rdlong' }[size], W = { 1: 'wrbyte', 2: 'wrword', 4: 'wrlong' }[size];
        // (as the interpreter does it: upwards, but from the top down when the destination is above the source - so a move
        //  onto itself a little higher, the way a gap is opened in a buffer, copies every element before it is written over)
        const st = this.tmp();
        this.e('tjz', c, '#' + out); this.e('mov', st, '#' + size); this.e('cmp', sp, dp, 'wc'); this.e('mov', x, c, undefined, 'c'); this.e('sub', x, '#1', undefined, 'c'); if (size > 1) this.e('shl', x, '#' + (size >> 1), undefined, 'c'); this.e('add', sp, x, undefined, 'c'); this.e('add', dp, x, undefined, 'c'); this.e('neg', st, '#' + size, undefined, 'c');
        const lk = this.inner(); this.lab(top); this.e(R, x, sp); this.e('add', sp, st); this.e(W, x, dp); this.e('add', dp, st); this.e('djnz', c, '#' + top); this.innerEnd(lk); this.lab(out); return;
      }
      case 'strsize': { need(1); if (this.C.helpers) { this.hx(['z_xp'], a); im.rt.add('ssz'); this.e('call', undefined, '#z_ssz'); if (d) this.e('mov', d, 'z_xc'); return; } const p = this.fresh(a[0]), r = d || this.tmp(), c = this.tmp(), top = im.newLabel('ss'), out = im.newLabel('ss'); const rr = r === p ? this.tmp() : r; this.e('mov', rr, '#0'); const lk = this.inner(); this.lab(top); this.e('rdbyte', c, p); this.e('tjz', c, '#' + out); this.e('add', p, '#1'); this.e('add', rr, '#1'); this.jmp(top); this.innerEnd(lk); this.lab(out); if (d && rr !== d) this.e('mov', d, rr); return; }
      case 'strcomp': { need(2); if (this.C.helpers) { this.hx(['z_xp', 'z_xq'], a); im.rt.add('scmp'); this.e('call', undefined, '#z_scmp'); if (d) { this.e('cmp', 'z_xv', 'z_xc', 'wz'); this.e('mov', d, '#0'); this.e('neg', d, '#1', undefined, 'e'); } return; } const p = this.fresh(a[0]), q = this.fresh(a[1]), c1 = this.tmp(), c2 = this.tmp(), top = im.newLabel('sc'), out = im.newLabel('sc'); const lk = this.inner(); this.lab(top); this.e('rdbyte', c1, p); this.e('add', p, '#1'); this.e('rdbyte', c2, q); this.e('add', q, '#1'); this.e('cmp', c1, c2, 'wz'); this.jmp(out, 'ne'); this.e('tjnz', c1, '#' + top); this.innerEnd(lk); this.lab(out); if (d) { this.e('cmp', c1, c2, 'wz'); this.e('mov', d, '#0'); this.e('neg', d, '#1', undefined, 'e'); } return; }
    }
    this.err(n.toUpperCase() + ' is not compiled yet', e);
  }
}

// ── the routines a cog's program may need (only those used are put in) ──
const I = (label, cc, op, d, s, fx) => ({ label: label || undefined, cc: cc || undefined, op, d, s, fx });
const KERNEL = [{ cmt: "' the kernel: runs the code that lives in the hub, an instruction at a time (z_pc: where it is)" },
  I('z_lmm', 0, 'rdlong', 'z_i0', 'z_pc'), I(0, 0, 'add', 'z_pc', '#4'), I('z_i0', 0, 'nop'), I(0, 0, 'rdlong', 'z_i1', 'z_pc'), I(0, 0, 'add', 'z_pc', '#4'), I('z_i1', 0, 'nop'),
  I(0, 0, 'rdlong', 'z_i2', 'z_pc'), I(0, 0, 'add', 'z_pc', '#4'), I('z_i2', 0, 'nop'), I(0, 0, 'rdlong', 'z_i3', 'z_pc'), I(0, 0, 'add', 'z_pc', '#4'), I('z_i3', 0, 'nop'), I(0, 0, 'jmp', undefined, '#z_lmm'),
  I('z_jmp', 0, 'rdlong', 'z_pc', 'z_pc'), I(0, 0, 'jmp', undefined, '#z_lmm'),
  I('z_call', 0, 'rdlong', 'z_t', 'z_pc'), I(0, 0, 'add', 'z_pc', '#4'), I(0, 0, 'mov', 'z_lr', 'z_pc'), I(0, 0, 'mov', 'z_pc', 'z_t'), I(0, 0, 'jmp', undefined, '#z_lmm')];
const KLIT = [{ cmt: "' z_lit1 / z_lit2: the long that follows in the hub into z_k1 / z_k2 (a big program's constants and addresses)" },
  I('z_lit1', 0, 'rdlong', 'z_k1', 'z_pc'), I(0, 0, 'add', 'z_pc', '#4'), I(0, 0, 'jmp', undefined, '#z_lmm'), I('z_lit2', 0, 'rdlong', 'z_k2', 'z_pc'), I(0, 0, 'add', 'z_pc', '#4'), I(0, 0, 'jmp', undefined, '#z_lmm')];
const RUNTIME = {
  fb: { regs: ['z_fb'], code: () => [] },
  hx: { regs: ['z_xp', 'z_xq', 'z_xv', 'z_xc', 'z_xs', 'z_xt'], code: () => [] },
  fillb: { code: () => [{ cmt: "' z_fillb: z_xc elements at z_xp are set to z_xv" }, I('z_fillb', 0, 'tjz', 'z_xc', '#z_fillb_ret'), I('z_fillb_l', 0, 'wrbyte', 'z_xv', 'z_xp'), I(0, 0, 'add', 'z_xp', '#1'), I(0, 0, 'djnz', 'z_xc', '#z_fillb_l'), I('z_fillb_ret', 0, 'ret')] },
  moveb: { code: () => [{ cmt: "' z_moveb: z_xc elements from z_xq to z_xp (from the top down when the destination is the higher)" }, I('z_moveb', 0, 'tjz', 'z_xc', '#z_moveb_ret'), I(0, 0, 'mov', 'z_xs', '#1'), I(0, 0, 'cmp', 'z_xq', 'z_xp', 'wc'), I(0, 'c', 'mov', 'z_xt', 'z_xc'), I(0, 'c', 'sub', 'z_xt', '#1'), I(0, 'c', 'add', 'z_xq', 'z_xt'), I(0, 'c', 'add', 'z_xp', 'z_xt'), I(0, 'c', 'neg', 'z_xs', '#1'),
    I('z_moveb_l', 0, 'rdbyte', 'z_xt', 'z_xq'), I(0, 0, 'add', 'z_xq', 'z_xs'), I(0, 0, 'wrbyte', 'z_xt', 'z_xp'), I(0, 0, 'add', 'z_xp', 'z_xs'), I(0, 0, 'djnz', 'z_xc', '#z_moveb_l'), I('z_moveb_ret', 0, 'ret')] },
  fillw: { code: () => [{ cmt: "' z_fillw: z_xc elements at z_xp are set to z_xv" }, I('z_fillw', 0, 'tjz', 'z_xc', '#z_fillw_ret'), I('z_fillw_l', 0, 'wrword', 'z_xv', 'z_xp'), I(0, 0, 'add', 'z_xp', '#2'), I(0, 0, 'djnz', 'z_xc', '#z_fillw_l'), I('z_fillw_ret', 0, 'ret')] },
  movew: { code: () => [{ cmt: "' z_movew: z_xc elements from z_xq to z_xp (from the top down when the destination is the higher)" }, I('z_movew', 0, 'tjz', 'z_xc', '#z_movew_ret'), I(0, 0, 'mov', 'z_xs', '#2'), I(0, 0, 'cmp', 'z_xq', 'z_xp', 'wc'), I(0, 'c', 'mov', 'z_xt', 'z_xc'), I(0, 'c', 'sub', 'z_xt', '#1'), I(0, 'c', 'shl', 'z_xt', '#1'), I(0, 'c', 'add', 'z_xq', 'z_xt'), I(0, 'c', 'add', 'z_xp', 'z_xt'), I(0, 'c', 'neg', 'z_xs', '#2'),
    I('z_movew_l', 0, 'rdword', 'z_xt', 'z_xq'), I(0, 0, 'add', 'z_xq', 'z_xs'), I(0, 0, 'wrword', 'z_xt', 'z_xp'), I(0, 0, 'add', 'z_xp', 'z_xs'), I(0, 0, 'djnz', 'z_xc', '#z_movew_l'), I('z_movew_ret', 0, 'ret')] },
  filll: { code: () => [{ cmt: "' z_filll: z_xc elements at z_xp are set to z_xv" }, I('z_filll', 0, 'tjz', 'z_xc', '#z_filll_ret'), I('z_filll_l', 0, 'wrlong', 'z_xv', 'z_xp'), I(0, 0, 'add', 'z_xp', '#4'), I(0, 0, 'djnz', 'z_xc', '#z_filll_l'), I('z_filll_ret', 0, 'ret')] },
  movel: { code: () => [{ cmt: "' z_movel: z_xc elements from z_xq to z_xp (from the top down when the destination is the higher)" }, I('z_movel', 0, 'tjz', 'z_xc', '#z_movel_ret'), I(0, 0, 'mov', 'z_xs', '#4'), I(0, 0, 'cmp', 'z_xq', 'z_xp', 'wc'), I(0, 'c', 'mov', 'z_xt', 'z_xc'), I(0, 'c', 'sub', 'z_xt', '#1'), I(0, 'c', 'shl', 'z_xt', '#2'), I(0, 'c', 'add', 'z_xq', 'z_xt'), I(0, 'c', 'add', 'z_xp', 'z_xt'), I(0, 'c', 'neg', 'z_xs', '#4'),
    I('z_movel_l', 0, 'rdlong', 'z_xt', 'z_xq'), I(0, 0, 'add', 'z_xq', 'z_xs'), I(0, 0, 'wrlong', 'z_xt', 'z_xp'), I(0, 0, 'add', 'z_xp', 'z_xs'), I(0, 0, 'djnz', 'z_xc', '#z_movel_l'), I('z_movel_ret', 0, 'ret')] },
  ssz: { code: () => [{ cmt: "' z_ssz: z_xc := the length of the string at z_xp" }, I('z_ssz', 0, 'mov', 'z_xc', '#0'), I('z_ssz_l', 0, 'rdbyte', 'z_xt', 'z_xp'), I(0, 0, 'tjz', 'z_xt', '#z_ssz_ret'), I(0, 0, 'add', 'z_xp', '#1'), I(0, 0, 'add', 'z_xc', '#1'), I(0, 0, 'jmp', undefined, '#z_ssz_l'), I('z_ssz_ret', 0, 'ret')] },
  scmp: { code: () => [{ cmt: "' z_scmp: the strings at z_xp and z_xq compared; z_xv and z_xc are the same when they are" }, I('z_scmp', 0, 'rdbyte', 'z_xv', 'z_xp'), I(0, 0, 'add', 'z_xp', '#1'), I(0, 0, 'rdbyte', 'z_xc', 'z_xq'), I(0, 0, 'add', 'z_xq', '#1'), I(0, 0, 'cmp', 'z_xv', 'z_xc', 'wz'), I(0, 'ne', 'jmp', undefined, '#z_scmp_ret'), I(0, 0, 'tjnz', 'z_xv', '#z_scmp'), I('z_scmp_ret', 0, 'ret')] },
  fc: { regs: ['z_fn', 'z_fp', 'z_fk'], data: [['z_fd1', '$200'], ['z_ftag', '0']], code: () => [{ cmt: "' z_fc: the loop that follows in the hub (its length first) is copied into z_fcb, unless it is there already, and run" },
    I('z_fc', 0, 'rdlong', 'z_fn', 'z_pc'), I(0, 0, 'add', 'z_pc', '#4'), I(0, 0, 'cmp', 'z_ftag', 'z_pc', 'wz'), I(0, 'e', 'jmp', undefined, '#z_fgo'), I(0, 0, 'mov', 'z_ftag', 'z_pc'),
    I(0, 0, 'movd', 'z_fld', '#z_fcb'), I(0, 0, 'mov', 'z_fp', 'z_pc'), I(0, 0, 'mov', 'z_fk', 'z_fn'),
    I('z_fld', 0, 'rdlong', '0', 'z_fp'), I(0, 0, 'add', 'z_fld', 'z_fd1'), I(0, 0, 'add', 'z_fp', '#4'), I(0, 0, 'djnz', 'z_fk', '#z_fld'),
    I('z_fgo', 0, 'shl', 'z_fn', '#2'), I(0, 0, 'add', 'z_pc', 'z_fn'), I(0, 0, 'jmp', undefined, '#z_fcb')] },
  abort: { regs: ['z_abv', 'z_trpc', 'z_trsp'], data: [['z_trap', 'z_tr_none']], code: im => [{ cmt: "' ABORT with no trap set ends the cog; z_tr_hub goes back to a trap that is in hub code" },
    I('z_tr_none', 0, 'cogid', 'z_abv'), I(0, 0, 'cogstop', 'z_abv')].concat(im.kernel ? [I('z_tr_hub', 0, 'mov', 'z_pc', 'z_trpc'), I(0, 0, 'jmp', undefined, '#z_lmm')] : []) },
  mul: { regs: ['z_ma', 'z_mb', 'z_mr'], code: () => [{ cmt: "' z_mr := z_ma * z_mb (low 32 bits; ends when z_ma has run out)" },
    I('z_mul', 0, 'mov', 'z_mr', '#0'), I('z_mul_l', 0, 'shr', 'z_ma', '#1', 'wc,wz'), I(0, 'c', 'add', 'z_mr', 'z_mb'), I(0, 0, 'shl', 'z_mb', '#1'), I(0, 'nz', 'jmp', undefined, '#z_mul_l'), I('z_mul_ret', 0, 'ret')] },
  mulh: { regs: ['z_ha', 'z_hb', 'z_hh', 'z_hc', 'z_hs'], code: () => [{ cmt: "' z_hh := the high 32 bits of the signed z_ha * z_hb" },
    I('z_mulh', 0, 'abs', 'z_ha', 'z_ha', 'wc'), I(0, 0, 'muxc', 'z_hs', '#1'), I(0, 0, 'abs', 'z_hb', 'z_hb', 'wc'), I(0, 'c', 'xor', 'z_hs', '#1'),
    I(0, 0, 'mov', 'z_hh', '#0'), I(0, 0, 'mov', 'z_hc', '#32'), I(0, 0, 'shr', 'z_ha', '#1', 'wc'),
    I('z_mulh_l', 'c', 'add', 'z_hh', 'z_hb', 'wc'), I(0, 0, 'rcr', 'z_hh', '#1', 'wc'), I(0, 0, 'rcr', 'z_ha', '#1', 'wc'), I(0, 0, 'djnz', 'z_hc', '#z_mulh_l'),
    I(0, 0, 'test', 'z_hs', '#1', 'wz'), I(0, 'z', 'jmp', undefined, '#z_mulh_ret'), I(0, 0, 'neg', 'z_ha', 'z_ha', 'wz'), I(0, 0, 'neg', 'z_hh', 'z_hh'), I(0, 'nz', 'sub', 'z_hh', '#1'), I('z_mulh_ret', 0, 'ret')] },
  dv10: { regs: ['z_da', 'z_db', 'z_dt'], code: () => [{ cmt: "' z_dv10: z_db := z_da / 10, z_da := the remainder (signed, towards zero) by shifts and adds" },
    I('z_dv10', 0, 'abs', 'z_da', 'z_da', 'wc'), I(0, 0, 'mov', 'z_db', 'z_da'), I(0, 0, 'shr', 'z_db', '#1'), I(0, 0, 'mov', 'z_dt', 'z_da'), I(0, 0, 'shr', 'z_dt', '#2'), I(0, 0, 'add', 'z_db', 'z_dt'),
    I(0, 0, 'mov', 'z_dt', 'z_db'), I(0, 0, 'shr', 'z_dt', '#4'), I(0, 0, 'add', 'z_db', 'z_dt'), I(0, 0, 'mov', 'z_dt', 'z_db'), I(0, 0, 'shr', 'z_dt', '#8'), I(0, 0, 'add', 'z_db', 'z_dt'),
    I(0, 0, 'mov', 'z_dt', 'z_db'), I(0, 0, 'shr', 'z_dt', '#16'), I(0, 0, 'add', 'z_db', 'z_dt'), I(0, 0, 'shr', 'z_db', '#3'),
    I(0, 0, 'mov', 'z_dt', 'z_db'), I(0, 0, 'shl', 'z_dt', '#2'), I(0, 0, 'add', 'z_dt', 'z_db'), I(0, 0, 'shl', 'z_dt', '#1'), I(0, 0, 'sub', 'z_da', 'z_dt'),
    I(0, 0, 'mov', 'z_dt', 'z_da'), I(0, 0, 'add', 'z_dt', '#6'), I(0, 0, 'shr', 'z_dt', '#4'), I(0, 0, 'add', 'z_db', 'z_dt'),
    I(0, 0, 'shl', 'z_dt', '#1'), I(0, 0, 'sub', 'z_da', 'z_dt'), I(0, 0, 'shl', 'z_dt', '#2'), I(0, 0, 'sub', 'z_da', 'z_dt'),
    I(0, 0, 'negc', 'z_db', 'z_db'), I(0, 0, 'negc', 'z_da', 'z_da'), I('z_dv10_ret', 0, 'ret')] },
  div: { regs: ['z_da', 'z_db', 'z_dt', 'z_dc', 'z_ds'], code: () => [{ cmt: "' z_db := z_da / z_db, z_da := the remainder (signed, towards zero; by 0 both are 0)" },
    I('z_div', 0, 'mov', 'z_ds', '#0'), I(0, 0, 'abs', 'z_da', 'z_da', 'wc'), I(0, 0, 'muxc', 'z_ds', '#3'), I(0, 0, 'abs', 'z_db', 'z_db', 'wc,wz'), I(0, 'c', 'xor', 'z_ds', '#2'),
    I(0, 'z', 'mov', 'z_da', '#0'), I(0, 'z', 'jmp', undefined, '#z_div_ret'), I(0, 0, 'mov', 'z_dt', '#0'), I(0, 0, 'mov', 'z_dc', '#32'),
    I('z_div_a', 0, 'shr', 'z_db', '#1', 'wc,wz'), I(0, 0, 'rcr', 'z_dt', '#1'), I(0, 'nz', 'djnz', 'z_dc', '#z_div_a'),
    I('z_div_l', 0, 'cmpsub', 'z_da', 'z_dt', 'wc'), I(0, 0, 'rcl', 'z_db', '#1'), I(0, 0, 'shr', 'z_dt', '#1'), I(0, 0, 'djnz', 'z_dc', '#z_div_l'),
    I(0, 0, 'test', 'z_ds', '#2', 'wz'), I(0, 'nz', 'neg', 'z_db', 'z_db'), I(0, 0, 'test', 'z_ds', '#1', 'wz'), I(0, 'nz', 'neg', 'z_da', 'z_da'), I('z_div_ret', 0, 'ret')] },
  spr: { regs: ['z_si', 'z_sv'], code: () => [{ cmt: "' SPR[z_si]: z_sprr reads it into z_sv, z_sprw writes z_sv to it (the register's number is put into the instruction)" },
    I('z_sprr', 0, 'and', 'z_si', '#15'), I(0, 0, 'add', 'z_si', '#$1F0'), I(0, 0, 'movs', 'z_sprr_i', 'z_si'), I(0, 0, 'nop'), I('z_sprr_i', 0, 'mov', 'z_sv', '0'), I('z_sprr_ret', 0, 'ret'),
    I('z_sprw', 0, 'and', 'z_si', '#15'), I(0, 0, 'add', 'z_si', '#$1F0'), I(0, 0, 'movd', 'z_sprw_i', 'z_si'), I(0, 0, 'nop'), I('z_sprw_i', 0, 'mov', '0', 'z_sv'), I('z_sprw_ret', 0, 'ret')] },
  rec: { regs: ['z_sp', 'z_pa', 'z_pn', 'z_rv'], data: [['z_d1', '$200']], code: () => [{ cmt: "' recursion: z_push puts z_pn registers from z_pa on the stack in the hub (z_sp), z_pop takes them back" },
    I('z_push', 0, 'movd', 'z_push_i', 'z_pa'), I(0, 0, 'nop'), I('z_push_i', 0, 'wrlong', '0', 'z_sp'), I(0, 0, 'add', 'z_sp', '#4'), I(0, 0, 'add', 'z_push_i', 'z_d1'), I(0, 0, 'djnz', 'z_pn', '#z_push_i'), I('z_push_ret', 0, 'ret'),
    I('z_pop', 0, 'add', 'z_pa', 'z_pn'), I(0, 0, 'sub', 'z_pa', '#1'), I(0, 0, 'movd', 'z_pop_i', 'z_pa'), I('z_pop_l', 0, 'sub', 'z_sp', '#4'), I('z_pop_i', 0, 'rdlong', '0', 'z_sp'), I(0, 0, 'sub', 'z_pop_i', 'z_d1'), I(0, 0, 'djnz', 'z_pn', '#z_pop_l'), I('z_pop_ret', 0, 'ret')] },
  recm: { regs: ['z_pt'], code: () => [{ cmt: "' z_pushm / z_popm: the same for z_pn longs of the hub at z_pa (a method's variables that live there)" },
    I('z_pushm', 0, 'rdlong', 'z_pt', 'z_pa'), I(0, 0, 'add', 'z_pa', '#4'), I(0, 0, 'wrlong', 'z_pt', 'z_sp'), I(0, 0, 'add', 'z_sp', '#4'), I(0, 0, 'djnz', 'z_pn', '#z_pushm'), I('z_pushm_ret', 0, 'ret'),
    I('z_popm', 0, 'mov', 'z_pt', 'z_pn'), I(0, 0, 'shl', 'z_pt', '#2'), I(0, 0, 'add', 'z_pa', 'z_pt'),
    I('z_popm_l', 0, 'sub', 'z_pa', '#4'), I(0, 0, 'sub', 'z_sp', '#4'), I(0, 0, 'rdlong', 'z_pt', 'z_sp'), I(0, 0, 'wrlong', 'z_pt', 'z_pa'), I(0, 0, 'djnz', 'z_pn', '#z_popm_l'), I('z_popm_ret', 0, 'ret')] },
  enc: { regs: ['z_ea', 'z_er'], code: () => [{ cmt: "' z_er := >| z_ea (the highest 1 bit's number + 1; 0 for 0)" },
    I('z_enc', 0, 'mov', 'z_er', '#0'), I('z_enc_l', 0, 'shr', 'z_ea', '#1', 'wc,wz'), I(0, 'c_or_nz', 'add', 'z_er', '#1'), I(0, 'nz', 'jmp', undefined, '#z_enc_l'), I('z_enc_ret', 0, 'ret')] },
  sqrt: { regs: ['z_sa', 'z_sr', 'z_sb'], data: [['z_sk', '$40000000']], code: () => [{ cmt: "' z_sr := ^^ z_sa (the square root, unsigned)" },
    I('z_sqrt', 0, 'mov', 'z_sr', '#0'), I(0, 0, 'mov', 'z_sb', 'z_sk'),
    I('z_sqrt_l', 0, 'or', 'z_sr', 'z_sb'), I(0, 0, 'cmpsub', 'z_sa', 'z_sr', 'wc'), I(0, 0, 'sumnc', 'z_sr', 'z_sb'), I(0, 0, 'shr', 'z_sr', '#1'), I(0, 0, 'ror', 'z_sb', '#2', 'wc'), I(0, 'nc', 'jmp', undefined, '#z_sqrt_l'), I('z_sqrt_ret', 0, 'ret')] },
  rnd: { regs: ['z_rx', 'z_ra', 'z_rc'], data: [['z_rk', '$8000000B']], code: () => [{ cmt: "' z_rx := the next (z_rndf: ?x) or the one before (z_rndr: x?) in the interpreter's pseudo-random sequence" },
    I('z_rndf', 0, 'min', 'z_rx', '#1'), I(0, 0, 'mov', 'z_rc', '#32'),
    I('z_rndf_l', 0, 'test', 'z_rx', '#%10111', 'wc'), I(0, 0, 'rcr', 'z_rx', '#1'), I(0, 0, 'djnz', 'z_rc', '#z_rndf_l'), I('z_rndf_ret', 0, 'ret'),
    I('z_rndr', 0, 'min', 'z_rx', '#1'), I(0, 0, 'mov', 'z_rc', '#32'),
    I('z_rndr_l', 0, 'test', 'z_rx', 'z_rk', 'wc'), I(0, 0, 'rcl', 'z_rx', '#1'), I(0, 0, 'djnz', 'z_rc', '#z_rndr_l'), I('z_rndr_ret', 0, 'ret')] },
};
function compile(text, name, opts) { return new Compiler(text, name, opts).compile(); }
// THE REPORT OF A COMPILATION AS A TEXT (14 Dec 2026: cc.js writes it beside the output, NAME_PASM.txt): the size and the
// form, each cog's use of its 496 longs, and where every method went with its size and its heat (the compiler's own
// estimate of how much of the running time it is: loops x10, a method by its call sites).
function describe(out, name) {
  const L = [], f = out.fit, pad = (t, n) => String(t).padEnd(n), lp = (t, n) => String(t).padStart(n);
  L.push(`${name} compiled to PASM by Compile_Spin_to_PASM`, '');
  L.push(`SIZE  ${out.size} bytes of the 32768${out.sizeUnsure ? ' or more (a FILE in a DAT whose size was not given)' : ''}; with its stack (${f.stack} longs) and free memory (${f.free}): ${f.over > 0 ? f.over + ' LONGS TOO BIG' : 'it fits'}`);
  L.push('FORM  ' + (f.dense ? `${f.dense} - the standard form did not fit${f.first ? ' (' + f.first.over + ' longs over)' : ''}; what was done:` : 'standard')); for (const m of f.made || []) L.push('      - ' + m);
  if (out.shared) L.push(`      the methods of ${out.shared.join(', ')} are there once for all that file's objects (more then runs in the cog)`);
  for (const c of out.report) {
    L.push('', `COG ${c.root}: ${c.longs} of 496 longs (code ${c.code}, registers ${c.regs}, constants ${c.longs - c.code - c.regs})` + (c.kernel ? `; ${c.hub} longs of code in the hub, run by the kernel` + (c.loaded ? `; ${c.loaded} loop${c.loaded > 1 ? 's' : ''} loaded into the cog to run` : '') : '; nothing runs from the hub'));
    const tot = c.methods.reduce((n, m) => n + (m.heat || 0), 0) || 1;
    L.push('  ' + pad('method', 28) + pad('where', 20) + lp('longs', 6) + lp('heat', 8));
    for (const m of c.methods.slice().sort((a, b) => (b.heat || 0) - (a.heat || 0))) L.push('  ' + pad(m.name, 28) + pad(m.where === 'cog' ? 'in the cog' : m.where === 'hub' ? 'in the hub' : 'inside its caller', 20) + lp(m.longs === undefined ? '' : m.longs, 6) + lp(m.heat === undefined ? '' : Math.round(100 * m.heat / tot) + '%', 8));
  }
  return L.join('\n') + '\n';
}
module.exports = { compile, Compiler, SpinError, describe };
