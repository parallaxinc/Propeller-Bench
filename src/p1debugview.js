// ─────────────────────────────────────────────────────────────────────────────
//  The Virtual P1's step panel (the P2's is src/debugview.js): where the selected cog is, its code in cog RAM
//  around the instruction it runs next (P1Disasm), its flags and registers - the real PAR, CNT, INA, OUTA, DIRA,
//  counters and video registers, not their RAM shadows - and the registers the last step changed.
//  d: the P1 worker's debug state (src/p1sim-worker.js dbgState).
// ─────────────────────────────────────────────────────────────────────────────
const P1DebugView = (() => {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const hex = (v, n = 8) => window.spinPanel.hex(v, n);
  const COND_OK = (cond, c, z) => (cond >> ((c << 1) | z)) & 1;
  const STATE = { 1: 'reading S', 2: 'reading D', 4: 'fetching the next instruction', 8: 'writing the result', 16: 'waiting' };
  // what a waiting cog waits for - the short thing first (the line after the cog boxes is cut when the panel is narrow)
  function waitWhy(cog) {
    const op = cog.ix >>> 26;
    if (op <= 3) return 'waits for its hub slot (every 16 clocks)';
    if (op === 0x3C) return `WAITPEQ: waits for INA & ${hex(cog.s)} = ${hex(cog.d)}`;
    if (op === 0x3D) return `WAITPNE: waits for INA & ${hex(cog.s)} <> ${hex(cog.d)}`;
    if (op === 0x3E) return `WAITCNT: ${((cog.d - cog.cnt) >>> 0).toLocaleString('en-US')} clocks to go (CNT = ${hex(cog.d)})`;
    if (op === 0x3F) return 'WAITVID: waits for the video generator to take the next colours and pixels';
    return 'waiting';
  }
  // the registers the last step changed: this stop's cog RAM against the last stop's of the same cog
  function changes(prev, d) {
    const key = 'cog' + d.cog.id, last = prev[key], out = [];
    if (last && last.clock <= d.clock) for (let a = 0; a < 0x1F0; a++) if (last.regs[a] !== d.cog.regs[a]) out.push([a, d.cog.regs[a], last.regs[a]]);
    return out;
  }
  function render(el, d, opts = {}) {
    const cog = d.cog, prev = opts.prev || {}, next = { ...prev };
    // (v260-pre29) the panel's pieces are window.spinPanel's (src/debugview.js), one set for the three chips; where the cog stands is the badge's to say
    const Q = window.spinPanel, sp0 = cog.on && cog.run ? cog.spin : null;
    const note = !cog.on ? '' : !cog.run ? `loading its 496 longs from hub ${hex(cog.ptr * 4 & 0xFFFC, 4)} (512 hub slots, ~8,200 clocks), then it starts at $000`
      : cog.m === 16 ? waitWhy(cog) : cog.m !== 1 || cog.cancel ? `mid-instruction: ${STATE[cog.m] || 'starting'}${cog.cancel ? ' (the instruction it fetched after a jump not taken is cancelled)' : ''}` : sp0 && !(sp0.atLoop && sp0.line && sp0.line.at) ? (sp0.line ? 'inside the statement' : 'not in a statement of the program') : '';
    // (v242; Chip, 9 Dec 2026: "It's important that controls and views don't bounce all around when things are running, particularly buttons.") What the cog
    // is doing just now - waiting, mid-instruction, loading - is said after the cog boxes, in a place that is always there: nothing below moves for it.
    let h = Q.cogs(d.cogs.map((c, i) => ({ on: c.on, ...Q.cameBy(d.others, i), tip: `cog ${i}: ${c.on ? (c.spin ? 'Spin (the interpreter), ' : 'PASM, ') + (c.run ? (c.wait ? 'waiting' : 'at ' + hex(c.pc, 3)) : 'loading from hub') + (c.loc ? `, ${c.loc.file} line ${c.loc.line}` : '') : 'stopped'}` + Q.cameBy(d.others, i).say })), cog.id, note);
    if (!cog.on || !cog.run) h += Q.line('', '', false, cog.on ? `cog ${cog.id} is loading` : `cog ${cog.id} is not running`);
    if (cog.on && cog.run) {
      const pc = cog.pc;
      // a Spin cog: where it is in the Spin source, the interpreter's pointers, the bytecodes ahead, the method's frame
      const sp = cog.spin;
      if (sp) {
        // up: a caller pressed on the call path (src/vp2.js drawPanel) - its line, its pointers, its locals, its object's VAR; the stack's top is the cog's
        const up = sp.up || null, l = up ? up.loc : sp.line, F = up || sp, src = l && opts.source ? opts.source(l.file) || '' : '', text = l ? (src.split(/\r?\n/)[l.line - 1] || '').trim() : '';
        h += Q.line(text, l ? `${l.file} line ${l.line}` : '', !!up);
        const seen = (k, t) => { const was = prev[k]; if (!up) next[k] = t; return !up && was !== undefined && was !== t; };
        h += Q.pointers('p1', cog.id, [['PBASE', F.pbase], ['PCURR', up ? up.pc : sp.pcurr], ['VBASE', F.vbase], ['DBASE', F.dbase], ['DCURR', sp.dcurr]].map(([n, v]) => [n, v & 0xFFFF, seen(cog.id + ':' + n, v)]));
        // the frame's names: the method the cog is in (the compiler's map) - the one whose code the place is in; a caller's by the line it is declared on
        let fr = null, varRows = null;
        if (opts.map && opts.map.syms) {
          const o = opts.map.objects.find(o => o.base === F.pbase), sy = o && opts.map.syms[o.file];
          const m = sy && (up ? sy.methods.find(x => x.line === up.mline) : sy.methods.reduce((best, x) => o.base + x.at <= sp.opAt && (!best || x.at > best.at) ? x : best, null));
          if (m) fr = Q.p1Frame(src, m.line, m.locals);
          // (v260-pre11) the object's VAR: each variable in the order it is declared (the compiler places longs, then words, then bytes - its address is
          // VBASE + the map's offset), at its own size, an array as its first eight
          if (sy && sy.vars && sy.vars.length && F.vars) { const text = (opts.source && opts.source(opts.map.files[o.file])) || '', where = new Map();
            for (const v of sy.vars) { const mm = new RegExp('\\b' + v.name + '\\b', 'i').exec(text); where.set(v, mm ? [mm.index, mm[0]] : [1e9, v.name.toLowerCase()]); }
            varRows = [...sy.vars].sort((a, b) => where.get(a)[0] - where.get(b)[0]).map(v => ({ name: where.get(v)[1], at: v.at, size: v.size, count: v.count || 1, file: String(opts.map.files[o.file] || '').replace(/^.*[\\/]/, '') })); }
        }
        // (a binary with no source: what is on the stack - RESULT and the longs after it, by their places)
        if (!fr) fr = { method: '', rows: Array.from({ length: Math.max(1, Math.min(8, (sp.dcurr - sp.dbase) >> 2)) }, (_, i) => ({ name: i ? 'DBASE+' + i * 4 : 'result', off: i * 4, count: 1, kind: i ? '' : 'result' })) };
        const long = a => (a + 4 <= F.stack.length ? (F.stack[a] | F.stack[a + 1] << 8 | F.stack[a + 2] << 16 | F.stack[a + 3] << 24) >>> 0 : null);
        h += Q.head('Locals \u00b7', fr.method) + '<table>';
        for (const x of fr.rows) { const vals = []; for (let e = 0; e < Math.min(x.count, 8); e++) { const v = long(x.off + e * 4); if (v === null) break; vals.push(v | 0); } if (!vals.length) continue;
          const one = x.count === 1, t = vals.join(', ') + (x.count > vals.length ? ', \u2026' : ''), addr = (F.dbase + x.off) & 0xFFFF;
          h += Q.row({ name: x.name, addr, cog: cog.id, idx: one ? '' : `[${x.count}]`, text: t, hx: one ? hex(vals[0]) : '', kind: x.kind, set: one ? 'h:' + addr + ':4' : '', changed: seen(cog.id + ':f' + F.dbase + ':' + x.off, t) }); }
        h += '</table>';
        if (varRows) { h += Q.head('VAR \u00b7', varRows[0].file) + '<table>';
          for (const v of varRows) { const n = Math.min(v.count, 8), vals = [], B = F.vars; let ok = true;
            for (let e = 0; e < n; e++) { const a = v.at + e * v.size; if (a + v.size > B.length) { ok = false; break; } let x = 0; for (let q = v.size - 1; q >= 0; q--) x = x * 256 + B[a + q]; vals.push(v.size === 4 ? x | 0 : x); }
            if (!ok && !vals.length) continue; const t = vals.join(', ') + (v.count > vals.length ? ', \u2026' : ''), addr = (F.vbase + v.at) & 0xFFFF;
            h += Q.row({ name: v.name, addr, cog: cog.id, idx: v.count > 1 ? `[${v.count}]` : '', text: t, hx: v.count === 1 ? hex(vals[0] >>> 0, v.size * 2) : '', set: v.count === 1 ? 'h:' + addr + ':' + v.size : '', changed: seen(cog.id + ':v' + F.vbase + ':' + v.at, t), tip: `hub ${hex(addr, 4)}: ${v.count > 1 ? v.count + ' ' : ''}${['', 'byte', 'word', '', 'long'][v.size]}${v.count > 1 ? 's' : ''}` }); }
          h += '</table>'; }
        h += `<h4>Bytecodes</h4><div class="mono" title="hub RAM from PCURR: the next bytecodes">${sp.code.slice(0, 12).map(b => b.toString(16).toUpperCase().padStart(2, '0')).join(' ')}</div>`;
      } else h += Q.line(cog.file && cog.lines && cog.lines[pc] !== undefined && opts.source ? ((opts.source(cog.file) || '').split(/\r?\n/)[cog.lines[pc] - 1] || '').trim() || ' ' : '', cog.file && cog.lines && cog.lines[pc] !== undefined ? `${cog.file} line ${cog.lines[pc]}` : '');
      // (v267: the listing is codeTable(), which the real P1's debugger draws too - src/p1debug-ui.js renderPasm)
      if (!sp || opts.interp) { const srcLines = cog.file && cog.lines && opts.source ? (opts.source(cog.file) || '').split(/\r?\n/) : null;
        h += codeTable({ head: sp ? 'The interpreter in cog RAM' : 'Code in cog RAM', pc, c: cog.c, z: cog.z, names: cog.names, file: cog.file, reg: a => cog.regs[a],
          lineOf: a => cog.lines && cog.lines[a] !== undefined ? { line: cog.lines[a], data: !!(srcLines && /^\s*(?::?\w+\s+)?(long|word|byte|res)\b/i.test(srcLines[cog.lines[a] - 1] || '')) } : null }); }
    }
    if (cog.on) {
      const reg = (name, v, note) => { const s = hex(v), k = cog.id + ':' + name, was = prev[k]; next[k] = s; return Q.regRow(name, s, v, { changed: was !== undefined && was !== s, note, reg: SPRS[name], cog: cog.id }); };      // (v261: a register is a value of the panel - src/debugview.js regRow)
      // (v269-pre11; Chip, 1 Jan 2027, of the real P1's PASM stop - where it is, then the DAT labels, then the cog's own registers: "I'm glad you put the special
      // registers last in the debug display, with the DAT labels above." ... "Wait! Only the Real P1 does it." ... "The virtual P1/P2 need to be arranged like the
      // Real P1.") A PASM COG'S STOP IS IN THE REAL P1's ORDER: under the code "PASM" - PC and the flags - then the DAT labels, then "Registers", the cog's own
      // thirteen, LAST. (They were Registers - PC, C Z and the thirteen - and then the labels, a screen down.) A Spin cog's Registers are as they were: it has no labels.
      const pcRows = cog.run ? `<tr><td class="n">PC</td><td class="v">${hex(cog.pc, 3)}</td><td class="h">cog</td></tr><tr><td class="n">C Z</td><td class="v">${cog.c} ${cog.z}</td><td></td></tr>` : '', pasmCog = !!cog.run && !sp0;
      if (pasmCog) h += '<h4>PASM</h4><table>' + pcRows + '</table>';
      let regsH = '<h4>Registers</h4><table>' + (pasmCog ? '' : pcRows);
      regsH += sprRows({ PAR: cog.par, CNT: d.cnt, INA: d.ina, OUTA: cog.outa, DIRA: cog.dira, CTRA: cog.ctra, FRQA: cog.frqa, PHSA: cog.phsa, CTRB: cog.ctrb, FRQB: cog.frqb, PHSB: cog.phsb, VCFG: cog.vcfg, VSCL: cog.vscl },
        { cog: cog.id, freq: d.clkfreq || d.freq || 0, changed: (n, s1) => { const k = cog.id + ':' + n, was = prev[k]; next[k] = s1; return was !== undefined && was !== s1; } });      // (v268, item 1: the one table - sprRows, below)
      regsH += '</table>'; if (!pasmCog) { h += regsH; regsH = ''; }
      // (v261, lane 3 - Chip, 24 Dec: "Add it in for the Virtual P1") DAT LABELS, as the Virtual P2's panel has them: every label of the PASM program this cog runs - its long as
      // the cog holds it now, its decimal or (where it is an instruction) the instruction, and its register - in the one row both chips share (Q.labelRow, src/debugview.js)
      if (cog.run && !sp0 && cog.names) { const src = cog.file && cog.lines && opts.source ? (opts.source(cog.file) || '').split(/\r?\n/) : null, rows = [];
        // (v268-pre14; Chip, 31 Dec 2026: "The variable 'l' was not shown in the debugger list.") EVERY LABEL IS A ROW (cog.labels - the worker's datOf): two
        // names in one long - "k byte 1,2" and "l word 3" after it - are two rows of that register, as the real P1 and the Virtual P2 list them. A label's
        // register is its line's place rounded up to the line's own size (a P1 WORD or LONG, an instruction and a RES are aligned; the map gives the place
        // before the fill). Without the list (an older run) the registers' own names are the rows, as before.
        const isData = ln => !!(src && ln > 0 && /^\s*(?:dat\s+)?(?::?\w+\s+)?(long|word|byte|res)\b/i.test(src[ln - 1] || ''));
        const alOf = ln => { if (!src || !(ln > 0)) return 1; const t = (src[ln - 1] || '').replace(/'.*$/, '').trim().split(/\s+/).filter(Boolean); if (/^dat$/i.test(t[0] || '')) t.shift(); if (t.length < 2 && !/^(long|word|byte|res)$/i.test(t[0] || '')) return t.length && !isData(ln) && !/^\w+$/.test(t[0]) ? 4 : t.length === 1 ? 1 : 4;
          const m = /^\s*(?:dat\s+)?(?::?\w+\s+)?(long|word|byte|res)\b/i.exec(src[ln - 1] || ''); return !m ? 4 : /^word$/i.test(m[1]) ? 2 : /^byte$/i.test(m[1]) ? 1 : 4; };
        const list = Array.isArray(cog.labels) && cog.labels.length ? cog.labels.map(([org, nm, ln]) => { const al = alOf(ln), ab = (org + al - 1) & ~(al - 1); let nb = 0; try { nb = src && isData(ln) && typeof P1Debug !== 'undefined' && P1Debug.dataBytes ? P1Debug.dataBytes(src[ln - 1] || '') : 0; } catch (e) {} return { a: ab >> 2, b0: ab & 3, nb, nm, ln }; })      /* (v269-pre1: b0, nb - the label's own bytes in its register) */
          : Object.keys(cog.names).map(k => ({ a: +k, nm: cog.names[k], ln: cog.lines[+k] })).sort((x, y) => x.a - y.a);
        const had = new Set();
        for (const L of list) { const a = L.a, nm = L.nm; if (nm === undefined || nm === null || nm === '' || !(a >= 0 && a < 0x1F0) || had.has(a + ':' + nm) || rows.length >= 200) continue; had.add(a + ':' + nm);
          // (v268, item 2) a label of several longs: the registers up to the next line's, or what its RES / its elements say
          { let n = 1; if (isData(L.ln)) { const ks = Object.keys(cog.lines).map(Number).filter(k => k > a && cog.lines[k] !== L.ln).sort((x, y) => x - y); const tx = (src[L.ln - 1] || '').replace(/'.*$/, ''), rs = /\bres\s+(\d+)/i.exec(tx); n = rs ? +rs[1] : ks.length ? ks[0] - a : 1; if (!rs && !ks.length) { const el = /\b(?:long|word|byte)\b(.*)$/i.exec(tx), sz = /\bword\b/i.test(tx) ? 2 : /\bbyte\b/i.test(tx) ? 1 : 4; if (el) n = Math.max(1, (el[1].split(',').reduce((b, x) => b + sz * (+((/\[\s*(\d+)\s*\]/.exec(x) || [])[1]) || 1), 0) + 3) >> 2); } n = Math.max(1, Math.min(n, 0x1F0 - a)); }
            if (n > 1) { const vals = []; for (let q = 0; q < Math.min(n, 8); q++) vals.push(cog.regs[a + q] >>> 0); const sm = vals.join(','), km = cog.id + ':M' + a + ':' + nm, wm = prev[km]; next[km] = sm; rows.push(Q.labelMany({ name: nm, count: n, values: vals, reg: a, cog: cog.id, b0: L.b0, nb: L.nb, changed: wm !== undefined && wm !== sm })); continue; } }
          const w = cog.regs[a] >>> 0, r = P1Disasm.disasm(w, { names: cog.names }), isD = isData(L.ln) || (r.cond === 0 && w !== 0) || (!src && w < 0x10000);
          const s1 = hex(w), k = cog.id + ':L' + a, was = prev[k]; next[k] = s1; rows.push(Q.labelRow({ name: nm, v: w, dis: isD ? '' : P1Disasm.columns(r).replace(/^\s+/, ''), place: '@' + hex(a, 3), reg: a, cog: cog.id, b0: L.b0, nb: L.nb, changed: was !== undefined && was !== s1, set: 'p:' + cog.id + ':' + a })); }      // (set: the simulator takes a write to a cog's register - pokeReg, src/p1sim-worker.js)
        if (rows.length) h += '<h4>DAT labels</h4><table>' + rows.join('') + '</table>'; }
      h += regsH;      // (the cog's own registers, after a PASM cog's labels)
      const ch = changes(prev, d);
      if (ch.length) {
        h += `<h4>Changed since the last stop</h4><table class="dbg-recent">`;
        for (const [a, v, was] of ch.slice(0, 12)) h += `<tr title="cog register ${hex(a, 3)}: ${hex(was)} -> ${hex(v)}"><td class="n">${hex(a, 3)}</td><td class="changed">${hex(v)}</td><td class="h">was ${hex(was)}</td></tr>`;
        if (ch.length > 12) h += `<tr><td colspan="3" class="h">… and ${ch.length - 12} more</td></tr>`;
        h += '</table>';
      }
      next['cog' + cog.id] = { clock: d.clock, regs: cog.regs.slice() };
    }
    { const back = Q.hold(el); el.innerHTML = h; Q.fit(el); back(); }
    Q.chipsWire(el, opts.onSelect ? n => opts.onSelect(n) : null);
    return next;
  }
  // ── hovering a name in the editor (a snapshot from the worker, the compiler's map): its value now ──
  // a method's local / parameter / RESULT (the cog that is in that method), a VAR variable (the object's VAR, or
  // the instance a cog is running), a DAT label (the hub copy, and the register of each cog running that code)
  const SPRS = { PAR: 0x1F0, CNT: 0x1F1, INA: 0x1F2, OUTA: 0x1F4, DIRA: 0x1F6, CTRA: 0x1F8, CTRB: 0x1F9, FRQA: 0x1FA, FRQB: 0x1FB, PHSA: 0x1FC, PHSB: 0x1FD, VCFG: 0x1FE, VSCL: 0x1FF };
  function hover(snap, map, file, line, word, source, sel, rest) {
    if (!/^[A-Za-z_]\w*$/.test(word)) return null;
    const U = word.toUpperCase(), bin = (v, n) => '%' + (v >>> 0).toString(2).padStart(n, '0');
    const state = snap.running ? 'live' : 'stopped';
    // CLKFREQ / CLKMODE: hub long 0 and byte 4
    if (U === 'CLKFREQ') { const h = snap.hub, v = (h[0] | h[1] << 8 | h[2] << 16 | h[3] << 24) >>> 0; return { title: `clkfreq = ${v.toLocaleString('en-US')}`, detail: [hex(v), 'hub long $0000 (CLKSET changes it)'], note: state }; }
    if (U === 'CLKMODE') { const v = snap.hub[4]; return { title: `clkmode = ${hex(v, 2)}`, detail: [bin(v, 8), 'hub byte $0004: the CLK register\'s value'], note: state }; }
    // a cog's own registers: each running cog's, the cogs this code belongs to first (a Spin line: the Spin cogs; a
    // DAT line: the PASM cogs); a pin range after it (outa[0..3], dira[16]) as that field
    if (SPRS[U] !== undefined) {
      const lines = ((source && source(file)) || '').split(/\r?\n/); let inDat = false;
      for (let i = Math.min(line, lines.length) - 1; i >= 0; i--) { const m = /^(con|var|obj|pub|pri|dat)\b/i.exec(lines[i]); if (m) { inDat = m[1].toLowerCase() === 'dat'; break; } }
      const ks = [...snap.cogs.keys()].filter(k => snap.cogs[k].on).sort((a, b) => (b === sel) - (a === sel) || (snap.cogs[a].spin === inDat) - (snap.cogs[b].spin === inDat) || a - b);
      if (!ks.length) return { title: U, detail: [`cog register ${hex(SPRS[U], 3)}`], note: 'No cog is running.' };
      const fm = /^\s*\[\s*(\d+)\s*(?:\.\.\s*(\d+)\s*)?\]/.exec(rest || ''), a = fm ? +fm[1] : -1, b = fm ? (fm[2] !== undefined ? +fm[2] : a) : -1, ok = fm && a < 32 && b < 32;
      const field = v => { const n = Math.abs(a - b) + 1, lo = Math.min(a, b); let f = n === 32 ? v >>> 0 : (v >>> lo) & ((1 << n) - 1); if (a < b) { let r = 0; for (let i = 0; i < n; i++) r |= (f >>> i & 1) << (n - 1 - i); f = r >>> 0; } return { f, n }; };      // (outa[0..3]: bit 0 is the field's top bit)
      const shared = U === 'CNT' || U === 'INA', v0 = snap.cogs[ks[0]].spr[U] >>> 0;
      const detail = [`cog register ${hex(SPRS[U], 3)}${shared ? ' (the same for every cog)' : ''}`];
      for (const k of shared ? [ks[0]] : ks) { const v = snap.cogs[k].spr[U] >>> 0; detail.push(`${shared ? '' : `cog ${k}${snap.cogs[k].spin ? ' (Spin)' : ' (PASM)'}: `}${hex(v)}  ${bin(v, 32).replace(/(\d{8})(?=\d)/g, '$1_')}`); }
      if (U === 'CTRA' || U === 'CTRB') detail.push(ctrName(v0));
      if (ok) { const { f, n } = field(v0); return { title: `${word}[${a}${a !== b ? '..' + b : ''}] = ${f}  (${bin(f, n)})`, detail, note: `${shared ? '' : 'cog ' + ks[0] + ' · '}${state}` }; }
      return { title: `${word} = ${hex(v0)}`, detail, note: `${shared ? '' : 'cog ' + ks[0] + ' · '}${state}` };
    }
    if (!map || !map.syms) return null;
    const base = n => String(n).toLowerCase().replace(/\\/g, '/').split('/').pop().replace(/\.spin$/, '');
    const fi = map.files.findIndex(f => base(f) === base(file)); if (fi < 0) return null;
    const sy = map.syms[fi], W = word.toUpperCase(), hub = snap.hub;
    const rd = (a, size) => a < 0 || a + size > hub.length ? null : size === 1 ? hub[a] : size === 2 ? hub[a] | hub[a + 1] << 8 : (hub[a] | hub[a + 1] << 8 | hub[a + 2] << 16 | hub[a + 3] << 24) >>> 0;
    const show = (v, size) => v === null ? '?' : `${size === 4 ? v | 0 : v}`;
    const hx = (v, size) => v === null ? '' : hex(v, size * 2);
    const insts = map.objects.filter(o => o.file === fi);
    const order = [...snap.cogs.keys()].sort((a, b) => (b === sel) - (a === sel));          // the selected cog first
    const now = snap.running ? 'live' : 'stopped';
    // (v218) a Spin cog's frames, innermost first: the method it is in, then its callers. A call leaves four words
    // under the new DBASE - the caller's PBASE (with two flag bits), VBASE and DBASE, and the address it returns to;
    // the first method's frame returns into the ROM ($FFF9), which ends the walk.
    const frames = c => {
      const out = [{ pbase: c.pbase, vbase: c.vbase, dbase: c.dbase, pc: c.opAt, depth: 0 }]; let db = c.dbase;
      for (let n = 1; n < 2000 && db >= 8 && db <= hub.length; n++) {
        const pb = rd(db - 8, 2) & 0xFFFC, vb = rd(db - 6, 2), d2 = rd(db - 4, 2), pc = rd(db - 2, 2);
        if (pb >= 0x8000 || pc >= 0x8000 || pc < 1 || d2 >= db || d2 < 8) break;
        out.push({ pbase: pb, vbase: vb, dbase: d2, pc: pc - 1, depth: n }); db = d2;
      }
      // (v259-pre8) a caller looked at from the call path: its frame first
      const w = snap.callPick; if (w && snap.cogs[w.cog] === c) { const j = out.findIndex(f => f.dbase === w.db); if (j > 0) out.unshift(out.splice(j, 1)[0]); }
      return out;
    };
    const ms = sy.methods, mi = ms.reduce((best, m, i) => m.line <= line ? i : best, -1);
    const srcLines = () => ((source && source(map.files[fi])) || '').split(/\r?\n/);
    let conCache = null;                                   // this file's CON constants (worked out from its text), when an index needs one
    const consts = () => { if (!conCache) { try { conCache = typeof Spin1Const !== 'undefined' && typeof SPIN1_KEYWORDS !== 'undefined' ? Spin1Const.evaluateLines(srcLines(), new Spin2Lexer(SPIN1_KEYWORDS, { p1: true })) : new Map(); } catch (e) { conCache = new Map(); } } return conCache; };
    // where a name lives now: a local / parameter / RESULT of the method this line is in (the innermost frame of a cog
    // that is in that method - or in something it called), a VAR variable, a DAT label
    const locate = W => {
      if (mi >= 0) {
        const m = ms[mi], loc = W === 'RESULT' ? ['RESULT', 0] : m.locals.find(l => l[0] === W);
        if (loc) {
          const end = mi + 1 < ms.length ? ms[mi + 1].at : Infinity;
          // how many longs: up to the next local; the last one's from its declaration
          const after = m.locals.map(l => l[1]).filter(o => o > loc[1]).sort((x, y) => x - y)[0];
          let count = after !== undefined ? (after - loc[1]) >> 2 : 1;
          if (after === undefined && loc[1] > 0) { const dm = new RegExp('\\b' + W + '\\s*\\[([^\\]]+)\\]', 'i').exec((srcLines()[m.line - 1] || '').replace(/'.*$/, '')); const n = dm && typeof Spin1Const !== 'undefined' ? Spin1Const.evaluate(dm[1], x => consts().get(x) || null) : null; if (n && !n.f && n.v > 0) count = n.v; }
          // (v226, Chip: "differentiate between 'parameter' and 'local'") the declaration says how many parameters
          // there are: they come first, a long each, after the result
          const pm = /^\s*(?:pub|pri)\s+\w+\s*(?:\(([^)]*)\))?/i.exec((srcLines()[m.line - 1] || '').replace(/'.*$/, '')), np = pm && pm[1] && pm[1].trim() ? pm[1].split(',').length : 0;
          const role = loc[1] === 0 ? 'result' : loc[1] <= np * 4 ? 'parameter' : 'local';
          for (const k of order) {
            const c = snap.cogs[k]; if (!c.on || !c.spin) continue;
            for (const f of frames(c)) {
              const o = insts.find(o => o.base === f.pbase); if (!o) continue;
              if (f.pc < o.base + m.at || f.pc >= o.base + Math.min(end, o.size)) continue;
              return { kind: 'local', role, off: loc[1], a: f.dbase + loc[1], size: 4, count, cog: k, depth: f.depth };
            }
          }
          return { kind: 'local', role, off: loc[1], a: null, size: 4, count };
        }
      }
      const v = sy.vars.find(x => x.name === W);
      if (v && insts.length) {
        let vb = insts[0].vbase, who = insts.length > 1 ? 'the first instance of this object' : '';
        find: for (const k of order) { const c = snap.cogs[k]; if (!c.on || !c.spin) continue; for (const f of frames(c)) if (insts.some(o => o.base === f.pbase)) { vb = f.vbase; who = `the instance cog ${k} is ${f.depth ? 'in (a caller)' : 'running'}`; break find; } }
        return { kind: 'var', a: vb + v.at, size: v.size, count: v.count, who };
      }
      const d = map.dat.find(e => e[2] === fi && e[4] && e[4].toUpperCase() === W);
      if (d) {
        const src = srcLines()[d[3] - 1] || '', mm = /^\s*:?\w+\s+(long|word|byte|res)\b/i.exec(src);
        const what = mm ? mm[1].toLowerCase() : 'instruction', size = what === 'byte' ? 1 : what === 'word' ? 2 : 4, regs = [];
        for (const k of order) { const c = snap.cogs[k]; if (!c.on || c.spin || !c.names || base(c.file || '') !== base(map.files[fi])) continue; const r = Object.keys(c.names).find(r => c.names[r].toUpperCase() === W); if (r !== undefined) regs.push([k, +r]); }
        return { kind: 'dat', a: what === 'res' ? null : d[0], size, what, regs };
      }
      return null;
    };
    // name[index] (v218): the index worked out from numbers, this file's constants and names that have a value now
    const scalar = n => { const p = locate(n.toUpperCase()); if (!p) return null; if (p.kind === 'dat' && p.regs.length) return { v: snap.cogs[p.regs[0][0]].regs[p.regs[0][1]] | 0 }; const x = p.a === null ? null : rd(p.a, p.size); return x === null ? null : { v: x | 0 }; };
    let ix = null;
    { const t = rest || '', lead = /^\s*\[/.exec(t);
      if (lead) { let depth = 0, j = lead[0].length - 1, endAt = -1; for (; j < t.length; j++) { if (t[j] === '[') depth++; else if (t[j] === ']' && --depth === 0) { endAt = j; break; } }
        const ex = endAt > 0 ? t.slice(lead[0].length, endAt).trim() : '';
        if (ex && !ex.includes('..') && typeof Spin1Const !== 'undefined') { const r = Spin1Const.evaluate(ex.replace(/\b(byte|word|long)\b/gi, ' ? '), n => consts().get(n) || scalar(n)); if (r && !r.f) ix = { ex, v: r.v | 0, plain: /^\d+$/.test(ex) }; } } }
    const kindName = ['', 'byte', 'word', '', 'long'];
    const p = locate(W);
    if (!p) return null;
    const ixText = ix ? `${word}[${ix.ex}]` : word, ixNote = ix && !ix.plain ? [`${ix.ex} = ${ix.v}`] : [];
    if (p.kind === 'local') {
      const what = p.role || (p.off === 0 ? 'result' : 'local');
      if (p.a === null) return { title: word, detail: [p.role || 'local'], note: 'no cog is in this method now' };
      const where = `cog ${p.cog}${p.depth ? ` · ${p.depth === 1 ? 'caller' : p.depth + ' calls up'}` : ''} · ${now}`;      // (v226: the notes are kept short)
      if (ix) { const a = p.a + ix.v * 4, v = rd(a, 4), out = ix.v < 0 || ix.v >= p.count; return { title: `${ixText} = ${show(v, 4)}`, detail: [hx(v, 4), ...ixNote, `${what} · hub ${hex(a, 4)} (DBASE + ${p.off + ix.v * 4})`, out ? `outside ${word}'s ${p.count} long${p.count > 1 ? 's' : ''}: this is whatever follows it on the stack` : ''].filter(Boolean), note: where }; }
      if (p.count > 1) { const vals = []; for (let i = 0; i < Math.min(p.count, 8); i++) vals.push(rd(p.a + i * 4, 4)); return { title: `${word}[0..${p.count - 1}] = ${vals.map(x => show(x, 4)).join(', ')}${p.count > 8 ? ', …' : ''}`, detail: [vals.map(x => hx(x, 4)).join(' '), `local array · hub ${hex(p.a, 4)} (DBASE + ${p.off})`], note: where }; }
      const v = rd(p.a, 4);
      return { title: `${word} = ${show(v, 4)}`, detail: [hx(v, 4), `${what} · hub ${hex(p.a, 4)} (DBASE + ${p.off})`], note: where };
    }
    if (p.kind === 'var') {
      const kind = kindName[p.size];
      if (ix) { const a = p.a + ix.v * p.size, v = rd(a, p.size), out = ix.v < 0 || ix.v >= p.count; return { title: `${ixText} = ${show(v, p.size)}`, detail: [hx(v, p.size), ...ixNote, `VAR ${kind} · hub ${hex(a, 4)}${p.who ? ' · ' + p.who : ''}`, out ? `outside ${word}'s ${p.count} ${kind}${p.count > 1 ? 's' : ''}: this is what follows it in VAR` : ''].filter(Boolean), note: now }; }
      const vals = []; for (let i = 0; i < Math.min(p.count, 8); i++) vals.push(rd(p.a + i * p.size, p.size));
      return { title: p.count > 1 ? `${word}[0..${p.count - 1}] = ${vals.map(x => show(x, p.size)).join(', ')}${p.count > 8 ? ', …' : ''}` : `${word} = ${show(vals[0], p.size)}`,
        detail: [p.count > 1 ? vals.map(x => hx(x, p.size)).join(' ') : hx(vals[0], p.size), `VAR ${kind} · hub ${hex(p.a, 4)}${p.who ? ' · ' + p.who : ''}`], note: now };
    }
    // a DAT label: the hub copy and, for each cog running that code, its register; label[index] is the index-th
    // byte / word / long after it in hub RAM (and, for longs, the register that many on)
    {
      const n = ix ? ix.v : 0, detail = [], regs = [];
      for (const [k, r] of p.regs) { const rr = r + (p.size === 4 || !ix ? n : NaN); if (rr >= 0 && rr < 512) regs.push([k, rr, snap.cogs[k].regs[rr] >>> 0]); }
      for (const [k, r, val] of regs) detail.push(`cog ${k} register ${hex(r, 3)}: ${val | 0} (${hex(val)})`);
      const hv = p.a === null ? null : rd(p.a + n * p.size, p.size);
      if (hv !== null) detail.push(`${regs.length ? 'hub copy' : 'hub'} ${hex(p.a + n * p.size, 4)}: ${show(hv, p.size)} (${hx(hv, p.size)})`);
      const first = regs.length ? regs[0][2] : hv;
      return { title: first === null || first === undefined ? ixText : `${ixText} = ${regs.length ? first | 0 : show(first, p.size)}`, detail: [`DAT ${p.what}`, ...ixNote, ...detail], note: regs.length ? now : (p.what === 'res' ? 'No cog is running this code right now.' : now) };
    }
  }
  // a CTR value's mode, by the P1's counter mode table
  const MODES = ['off', 'PLL internal', 'PLL single-ended', 'PLL differential', 'NCO single-ended', 'NCO differential', 'DUTY single-ended', 'DUTY differential',
    'POS detector', 'POS detector with feedback', 'POSEDGE detector', 'POSEDGE detector with feedback', 'NEG detector', 'NEG detector with feedback', 'NEGEDGE detector', 'NEGEDGE detector with feedback'];
  function ctrName(v) {
    const m = v >>> 26 & 31;
    if (!m) return 'off';
    const a = v & 31, b = v >>> 9 & 31;
    if (m >= 16) return `LOGIC ${['NEVER', '!A & !B', 'A & !B', '!B', '!A & B', '!A', 'A <> B', '!A | !B', 'A & B', 'A == B', 'A', 'A | !B', 'B', '!A | B', 'A | B', 'ALWAYS'][m - 16]} (A P${a}, B P${b})`;
    return MODES[m] + (m >= 2 ? ` (A P${a}${(m & 1) || m >= 9 && (m & 1) ? ', B P' + b : ''})` : '') + (m <= 3 ? ` /${1 << (7 - (v >>> 23 & 7))}` : '');
  }
  // (v260-pre7) THE NAMES OF A SPIN COG'S MEMORY NOW, for the Memory window (rogloh, 22 Dec 2026: "the actual methods local or VAR variable names
  // listed next to the addresses"): each call's RESULT, parameters and locals at its DBASE - the method the cog is in, then its callers, by the
  // frames on its stack - and the VAR of each object those methods belong to, at its VBASE. [{ addr, size, count, name, kind, of, depth }]
  function names(snap, map, cogId, source) {
    const out = []; if (!map || !map.syms || !snap || !snap.cogs) return out; const c = snap.cogs[cogId]; if (!c || !c.on || !c.spin) return out;
    const hub = snap.hub, rd = (a, n) => a < 0 || a + n > hub.length ? null : n === 2 ? hub[a] | hub[a + 1] << 8 : hub[a];
    const fr = [{ pbase: c.pbase, vbase: c.vbase, dbase: c.dbase, pc: c.opAt }]; let db = c.dbase;
    for (let n = 1; n < 200 && db >= 8 && db <= hub.length; n++) { const pb = rd(db - 8, 2) & 0xFFFC, vb = rd(db - 6, 2), d2 = rd(db - 4, 2), pc = rd(db - 2, 2); if (pb >= 0x8000 || pc >= 0x8000 || pc < 1 || d2 >= db || d2 < 8) break; fr.push({ pbase: pb, vbase: vb, dbase: d2, pc: pc - 1 }); db = d2; }
    const seen = new Set(), texts = new Map(), text = fi => { if (!texts.has(fi)) texts.set(fi, (source && source(map.files[fi])) || ''); return texts.get(fi); };
    const cased = (fi, N) => { const m = new RegExp('\\b' + N + '\\b', 'i').exec(text(fi)); return m ? m[0] : N.toLowerCase(); };
    fr.forEach((f, depth) => { const o = map.objects.find(o => o.base === f.pbase); if (!o) return; const sy = map.syms[o.file]; if (!sy) return; const ms = sy.methods || [], obj = String(map.files[o.file] || '').replace(/^.*[\\/]/, '').replace(/\.spin$/i, '');
      const i = ms.findIndex((m, k) => f.pc >= o.base + m.at && f.pc < o.base + Math.min(k + 1 < ms.length ? ms[k + 1].at : Infinity, o.size));
      if (i >= 0) { const m = ms[i], head = ((text(o.file).split(/\r?\n/)[m.line - 1]) || '').replace(/'.*$/, ''), pm = /^\s*(?:pub|pri)\s+(\w+)\s*(?:\(([^)]*)\))?/i.exec(head), np = pm && pm[2] && pm[2].trim() ? pm[2].split(',').length : 0, meth = (pm ? pm[1] : 'method') + '()';
        const L = [['RESULT', 0], ...m.locals.filter(l => l[1] > 0)].sort((x, y) => x[1] - y[1]);
        L.forEach((l, k) => { let count = k + 1 < L.length ? (L[k + 1][1] - l[1]) >> 2 : 1; if (k + 1 === L.length && l[1] > 0) { const dm = new RegExp('\\b' + l[0] + '\\s*\\[\\s*(\\d+)\\s*\\]', 'i').exec(head); if (dm) count = +dm[1] || 1; }
          out.push({ addr: f.dbase + l[1], size: 4, count: Math.max(1, count), name: l[1] === 0 ? (/:\s*(\w+)/.exec(head) || [])[1] || 'result' : cased(o.file, l[0]), kind: l[1] === 0 ? 'result' : l[1] <= np * 4 ? 'parameter' : 'local', of: meth, depth, file: map.files[o.file], line: m.line }); }); }
      if (!seen.has(f.vbase)) { seen.add(f.vbase); for (const v of sy.vars || []) out.push({ addr: f.vbase + v.at, size: v.size, count: v.count || 1, name: cased(o.file, v.name), kind: 'VAR', of: obj, depth, file: map.files[o.file] }); } });
    return out;
  }
  // THE CODE AS THE COG HOLDS IT, twelve registers about the one that runs next: the address, the long, the instruction with the source's names (P1Disasm),
  // the arrow on the next to run. ONE FUNCTION FOR THE VIRTUAL P1 AND THE REAL ONE (v267; Chip, 29 Dec 2026: "A PASM cog stopped at a breakpoint under the real
  // P1's debugger should be shown as labelled instructions, the way the Virtual P1's stopped-cog view shows a PASM cog ... give it to the real P1 the same way
  // the Virtual P1 has it."). o: { head, pc, c, z, names: { addr: name }, file, reg(a) -> the long or undefined, lineOf(a) -> { line, data } or null,
  //   planted: { addr: { raw, watch } } (a real P1's breakpoint / watch place: reg() gives the PROGRAM'S instruction, raw is the jump the debugger keeps in the
  //   cog there), own: [lo, hi] (the debugger's own registers in a real cog) }.
  // A data line - LONG / WORD / BYTE / RES in the source, or a long that could never run - stands in the instruction's columns ("long" where a mnemonic would
  // be, its value where the operands would be; Chip, of the mock-up: "The \"long\" lines should be tabbed just like the instruction lines.").
  function codeTable(o) {
    const pc = o.pc; let h = `<h4>${esc(o.head || 'Code in cog RAM')}</h4><table class="dbg-code">`;
    let k0 = -3; if (pc + k0 < 0) k0 = -pc; if (pc + k0 + 11 > 0x1EF) k0 = 0x1EF - 11 - pc;
    for (let k = k0; k <= k0 + 11; k++) {
      const a = pc + k; if (a < 0 || a > 0x1FF) continue; const wv = o.reg(a); if (wv === undefined || wv === null) continue;
      const w = wv >>> 0, r = P1Disasm.disasm(w, { names: o.names }), L = o.lineOf ? o.lineOf(a) : null, pl = o.planted ? o.planted[a] : null, own = !!(o.own && a >= o.own[0] && a <= o.own[1]);
      const tip = [`cog register ${hex(a, 3)}${o.names && o.names[a] !== undefined ? ' (' + o.names[a] + ')' : ''}: ${hex(w)}`, r.text];
      if (L) tip.push(`${o.file} line ${L.line}`);
      const shown = ((L && L.data) || (r.cond === 0 && w && k !== 0)) ? ' '.repeat(13) + 'long'.padEnd(8) + hex(w) + (w < 0x10000 ? '  (' + w.toLocaleString('en-US') + ')' : '') : P1Disasm.columns(r);      // (never runs: most likely data)
      if (k === 0) tip.push('the next instruction to run' + (r.cond !== 15 ? ` - it runs if ${['never', 'C=0 and Z=0', 'C=0 and Z=1', 'C=0', 'C=1 and Z=0', 'Z=0', 'C≠Z', 'C=0 or Z=0', 'C=1 and Z=1', 'C=Z', 'Z=1', 'C=0 or Z=1', 'C=1', 'C=1 or Z=0', 'C=1 or Z=1'][r.cond]}: ${COND_OK(r.cond, o.c, o.z) ? 'so now it runs' : 'so now it does nothing (4 clocks)'} (C=${o.c} Z=${o.z})` : ''));
      if (pl) tip.push(`A ${pl.watch ? 'watch' : 'breakpoint'} is here. Shown is your program's instruction; the cog holds ${hex(pl.raw)}, the debugger's jump, until the ${pl.watch ? 'watch' : 'breakpoint'} is taken away.`);
      if (own) tip.push('The debugger\'s own: its monitor' + (o.own[0] < 0x1E1 ? ' and the watch\'s stub' : '') + ', in registers your program does not use.');
      h += `<tr class="${[k === 0 ? 'cur' : '', own ? 'dbgown' : ''].filter(Boolean).join(' ')}" title="${esc(tip.join('\n'))}"><td class="h">${k === 0 ? '▶' : ''}</td><td class="h${pl ? ' planted' + (pl.watch ? ' watch' : '') : ''}">${hex(a, 3)}</td><td class="h">${window.spinPanel.packed(w)}</td><td class="dis">${esc(shown)}</td></tr>`;
    }
    return h + '</table>';
  }
  // (v268; item 1 of the list of 31 Dec 2026) THE COG'S OWN REGISTERS, ONE TABLE FOR THE VIRTUAL P1 AND THE REAL P1: the same thirteen rows in the same
  // order - PAR, CNT, INA, OUTA, DIRA, CTRA, FRQA, PHSA, CTRB, FRQB, PHSB, VCFG, VSCL - each with the same short note beside it (where a register points,
  // a counter's mode, the video mode) and the long words of it in the note's hover (P1Win.sprWords). The real P1 listed PAR, OUTA, DIRA and only the
  // counters in use, with the long words in the cell; the Virtual P1 all of them with short notes. sprRows(R, { cog, freq, changed(name, hex), set(name) }).
  const SPR13 = ['PAR', 'CNT', 'INA', 'OUTA', 'DIRA', 'CTRA', 'FRQA', 'PHSA', 'CTRB', 'FRQB', 'PHSB', 'VCFG', 'VSCL'];
  function sprRows(R, o) { const Q = window.spinPanel; let W = {}; try { W = P1Win.sprWords(R, o.freq || 0); } catch (e) {}
    const note = n => n === 'PAR' ? 'hub ' + hex(R.PAR, 4) : n === 'INA' || n === 'OUTA' || n === 'DIRA' ? '' : n === 'CTRA' || n === 'CTRB' ? ctrName(R[n]) : n === 'VCFG' ? ((R.VCFG >>> 29 & 3) ? ['', 'VGA', 'composite (baseband)', 'composite (broadcast)'][R.VCFG >>> 29 & 3] : 'off') : n === 'VSCL' ? `${R.VSCL >>> 12 & 255} clocks a pixel, ${R.VSCL & 0xFFF} a frame` : undefined;
    return SPR13.filter(n => R[n] !== undefined && R[n] !== null).map(n => Q.regRow(n, hex(R[n]), R[n], { changed: o.changed ? o.changed(n, hex(R[n])) : false, note: note(n), noteTip: W[n] || '', set: o.set ? o.set(n) : '', reg: SPRS[n], cog: o.cog })).join(''); }
  return { render, hover, ctrName, names, codeTable, sprRows };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = P1DebugView;
