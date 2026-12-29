// ─────────────────────────────────────────────────────────────────────────────
//  The Virtual P1's breadboard: the parts of a program's { breadboard … } block (parsed in the page by the P2's
//  parser, P2.parseBreadboard: r, c, l, pot, led, d, npn, pnp, button, switch, asw, ldr, gen, wire) on the P1's pins, solved by nodal
//  analysis. A P1 pin is a plain digital pad (Chip): driven, it is 3.3 V or 0 V behind 45 ohms (the P8X32A datasheet's
//  VOH 2.85 V at 10 mA); not driven, it is open; it always reads its node against 1.65 V. Within a grid step the circuit
//  steps at each change of a pin's drive while they are few (up to RUNS stretches a step: an edge is an edge); a pin
//  changing faster is averaged over the step (a PWM pin into an RC gives its average; v193: for the Scope the nodes
//  under each drive the pins had in the step are solved too and given with the stretches' order - step's mix) and the LEDs' and diodes'
//  currents are then worked out for each drive the pins really had, weighted by its time (an LED on a fast PWM pin
//  glows by its duty, though the average is below its forward voltage). Each pin node has 5 pF and the pad's clamp diodes to 3.3 V and GND.
//  Capacitors and inductors by the trapezoidal rule - backward Euler for two steps after anything abrupt, and short
//  steps there where the circuit has an inductor or a transistor (take(), as the P2's bbStep) - generators as a
//  voltage behind r. Diodes, LEDs and transistors by their equations
//  (src/bbparts.js, shared with the P2's solver), solved by Newton's method each step.
//  With capacitors or generators the circuit steps on a grid of clocks (dt from its time constants, 25 ns .. 1 us,
//  fixed in clocks when built, so the steps land on the same clocks however a run is sliced);
//  without, it is solved when a pin's drive or a part changes. The state is plain data (so the run can be copied).
// ─────────────────────────────────────────────────────────────────────────────
const P1Circuit = (() => {
  const GEN_VMAX = 400;
  const BBParts = (typeof self !== 'undefined' && self.BBParts) || (typeof globalThis !== 'undefined' && globalThis.BBParts) || require('./bbparts.js');
  const R_PIN = 45, V_IO = 3.3, V_TH = 1.65, C_PIN = 5e-12, GMIN = 1e-12, CLOSED = 0.05, DT_MIN = 25e-9, DT_MAX = 1e-6, RUNS = 6, STATES = 6, FINE = 32, SEQ = 40, SHOWN = 12;
  const fix = r => r === -1 ? 0 : r === -2 ? V_IO : 0;
  // a generator's voltage at t seconds (as P2.srcValue, without noise and recordings)
  function genV(s, t) {
    let v = s.v;
    if (s.kind === 'sweep') {
      const w = ((t / s.dur) % 1) * s.dur, k = s.f1 / s.f0;
      const cyc = s.log && k > 0 && k !== 1 ? s.f0 * s.dur / Math.log(k) * (Math.pow(k, w / s.dur) - 1) : s.f0 * w + (s.f1 - s.f0) * w * w / (2 * s.dur);
      v += s.amp * Math.sin(2 * Math.PI * cyc);
    } else if (s.kind !== 'dc' && s.kind !== 'noise') {
      const ph = ((s.f * t + s.phase / 360) % 1 + 1) % 1;
      v += s.amp * (s.kind === 'sine' ? Math.sin(2 * Math.PI * ph) : s.kind === 'square' ? (ph < s.duty ? 1 : -1) : s.kind === 'triangle' ? 1 - 4 * Math.abs(ph - 0.5) : 2 * ph - 1);
    }
    return v < -GEN_VMAX ? -GEN_VMAX : v > GEN_VMAX ? GEN_VMAX : v;      // (bench equipment: to +-400 V, v190 - 250 V rms is 354 V at its peaks)
  }
  // the circuit from parsed parts (null if it has no parts but wires) at clock clk, freq Hz
  function build(parts, clk, freq) {
    parts = JSON.parse(JSON.stringify(parts || []));
    for (const p of parts) if (p.inner) p.nets = p.nets.concat([p.inner]);      // (v258-pre2: an op-amp's or comparator's hidden inner node)
    const up = new Map(), find = a => { while (up.get(a) !== a) a = up.get(a); return a; };
    for (const p of parts) for (const nm of p.nets) if (!up.has(nm)) up.set(nm, nm);
    for (const p of parts) if (p.kind === 'wire') { const a = find(p.nets[0]), b = find(p.nets[1]); if (a !== b) up.set(b, a); }
    const ref = {}, names = [], groups = new Map();
    for (const nm of up.keys()) { const r = find(nm); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(nm); }
    for (const g of groups.values()) {
      const r = g.includes('GND') ? -1 : g.includes('3V3') ? -2 : names.length;
      if (r >= 0) names.push(g.find(x => /^P\d+$/.test(x)) || g[0]);
      for (const nm of g) ref[nm] = r;
    }
    const user = parts.filter(p => p.kind !== 'wire');
    if (!user.length && !parts.length) return null;
    const pinNode = new Array(32).fill(-3), pins = [];
    for (const nm of Object.keys(ref)) if (/^P\d+$/.test(nm) && +nm.slice(1) < 32) { pinNode[+nm.slice(1)] = ref[nm]; pins.push(+nm.slice(1)); }
    pins.sort((a, b) => a - b);
    // (the unknowns: the nodes' voltages, then each inductor's current, then each capacitor's)
    const nv = names.length, nL = user.filter(p => p.kind === 'l').length, n = nv + nL + user.filter(p => p.kind === 'c').length;
    const c = { parts: user, wires: parts.filter(p => p.kind === 'wire'), names, ref, n, nv, pinNode, pins, x: new Array(n).fill(0), dev: [], fresh: true, t0: clk, last: clk, lastSec: 0,
      dtClk: 0, dyn: false, dense: 0, inMask: 0, inBits: 0,
      acc: { drv: new Array(32).fill(0), hi: new Array(32).fill(0), lvlD: new Array(32).fill(0), lvlH: new Array(32).fill(0), at: clk, runs: [], d: 0, h: 0, seq: [], over: 0 },
      ledI: {}, i: {}, glow: {}, glowAt: 0, asw: [], ind: [], cb: [], fl: 0, fastN: 0 };
    // (v239-pre15) AN ADD-ON'S NODES: parts of kind 'aon' (the thread adds one for each pin of an add-on that carries volts, on the
    // net its block names): the net is there by being named, and what the add-on puts on it is set by setNode
    c.terms = user.filter(p => p.kind === 'aon').map(p => ({ k: ref[p.nets[0]], net: p.nets[0], ao: p.ao, name: p.pin, g: 0, v: 0 }));
    // inductors and capacitors: each one's current from a to b is unknown k (see solveOne)
    for (const p of user) if (p.kind === 'l') c.ind.push({ a: ref[p.nets[0]], b: ref[p.nets[1]], l: p.l, r: p.rs || 0.5, isat: p.isat || 0, k: nv + c.ind.length, id: p.id });
    for (const p of user) if (p.kind === 'c') c.cb.push({ a: ref[p.nets[0]], b: ref[p.nets[1]], c: p.c, esr: p.esr || 0, k: nv + nL + c.cb.length });
    c.fastN = c.ind.length + user.filter(p => p.kind === 'npn' || p.kind === 'pnp' || p.kind === 'nmos' || p.kind === 'pmos' || p.kind === 'opamp' || p.kind === 'comp').length;
    // transistors (nets: collector, base, emitter), by their equations (src/bbparts.js)
    for (const p of user) if (p.kind === 'npn' || p.kind === 'pnp') { const [C, B, E] = p.nets.map(nm => ref[nm]); c.dev.push(BBParts.mkBjt(C, B, E, p.kind === 'pnp', BBParts.bjtModel(p.model, p.hfe, p.def), null)); }
    for (const p of user) if (p.kind === 'nmos' || p.kind === 'pmos') { const [D, G, S] = p.nets.map(nm => ref[nm]); c.dev.push(BBParts.mkFet(D, G, S, p.kind === 'pmos', p.def, null), BBParts.fetBody(D, S, p.kind === 'pmos', p.def, null)); }   // (v239: a MOSFET and its body diode)
    for (const p of user) if (p.kind === 'asw') c.asw.push({ a: ref[p.nets[0]], b: ref[p.nets[1]], ctl: ref[p.nets[2]], r: Math.max(1e-3, p.r || 50), inv: p.inv ? 1 : 0, on: 0 });      // analog switches
    for (const p of pins) c.inMask = (c.inMask | (1 << p)) >>> 0;
    // a capacitor's start: v0 across it
    for (const p of user) if (p.kind === 'c' && p.v0) { const a = ref[p.nets[0]], b = ref[p.nets[1]]; if (a >= 0 && b < 0) c.x[a] = fix(b) + p.v0; else if (b >= 0 && a < 0) c.x[b] = fix(a) - p.v0; }
    const devOf = {}; for (const p of user) if (p.kind === 'led' || p.kind === 'd') { c.dev.push(BBParts.mkDiode(ref[p.nets[0]], ref[p.nets[1]], BBParts.partDiode(p), p.id)); devOf[p.id.toUpperCase()] = c.dev.length - 1; }
    for (const p of pins) { const k = pinNode[p]; if (k >= 0) c.dev.push(BBParts.mkDiode(k, -2, BBParts.CLAMP, null), BBParts.mkDiode(-1, k, BBParts.CLAMP, null)); }
    // (v258-pre2) the op-amps and comparators, and the regulators (as the P2's bbBuild; part null: not an LED to this solver)
    for (const p of user) if (p.kind === 'opamp' || p.kind === 'comp') { const [P, N, O, H, L, I] = p.nets.map(nm => ref[nm]); c.dev.push(Object.assign(BBParts.mkAmp(P, N, O, H, L, I, p.def, null), { pid: p.id })); }
      else if (p.kind === 'vreg') { const [A, B, G] = p.nets.map(nm => ref[nm]); c.dev.push(Object.assign(BBParts.mkVreg(A, B, G, p.def, null), { pid: p.id })); }
    // (v258-pre1) the phototransistors last, after the LEDs they take their light from (as the P2's bbBuild); their part is null
    // here - a device with a part is an LED or a diode to this solver - so each is found by its id (pid)
    for (const p of user) if (p.kind === 'photo') { const j = p.led ? devOf[p.led.toUpperCase()] : undefined;
      c.dev.push(Object.assign(BBParts.mkPhoto(ref[p.nets[0]], ref[p.nets[1]], j === undefined ? -1 : j, p.ctr ?? 1, p.led ? 0 : (p.iph ?? 2e-3) * (p.light ?? 0.5), null), { pid: p.id })); }
    // the time step: an eighth of the shortest time constant a capacitor sees through the parts, a 32nd of a generator's period
    let dt = DT_MAX, dyn = false;
    const lin = linOf(c).concat(c.asw.map(w => [w.a, w.b, 1 / w.r]));      // (for the time step: an analog switch as closed)
    for (const p of user) {
      if (p.kind === 'c') {
        dyn = true;
        let g = 0; for (const nm of p.nets) { const k = ref[nm]; if (k < 0) continue; let s = 0; for (const [a, b, gg] of lin) if (a === k || b === k) s += gg; g = Math.max(g, s); }
        if (g > 0) dt = Math.min(dt, p.c / g / 8);
      } else if (p.kind === 'l') {
        dyn = true;
        let g = 0; for (const nm of p.nets) { const k = ref[nm]; if (k < 0) continue; let s = 0; for (const [a, b, gg] of lin) if (a === k || b === k) s += gg; g = Math.max(g, s); }
        if (g > 0) dt = Math.min(dt, p.l * g / 8);
        for (const q of user) if (q.kind === 'c') dt = Math.min(dt, 2 * Math.PI * Math.sqrt(p.l * q.c) / 64);
      } else if (p.kind === 'npn' || p.kind === 'pnp' || p.kind === 'nmos' || p.kind === 'pmos') dyn = true;      // (a transistor's charges take time)
      else if (p.kind === 'opamp' || p.kind === 'comp') { dyn = true; if (c.parts.some(g => g.kind === 'gen' && !/^(dc|sine)$/.test(g.spec.kind))) dt = Math.min(dt, 1 / (2 * Math.PI * p.def.gbw * 5)); }      // (v258-pre2: its inner node's pole - only where a generator has edges; else a jump's finer steps, fastN)
      else if (p.kind === 'gen') { dyn = true; const s = p.spec; dt = Math.min(dt, 1 / (32 * Math.max(1, s.kind === 'sweep' ? Math.max(s.f0, s.f1) : s.f || 1))); }
    }
    for (const d of c.dev) if (d.t === 'm' && d.g >= 0 && d.m.cgs + d.m.cgd > 0) { let g = 0; for (const [a, b, gg] of lin) if (a === d.g || b === d.g) g += gg; if (g > 0) dt = Math.min(dt, (d.m.cgs + d.m.cgd) / g / 8); }   // (v239: a MOSFET's gate through a resistor)
    c.dyn = dyn; c.hasGen = c.parts.some(p => p.kind === 'gen'); c.dtSec = Math.max(DT_MIN, dt); regrid(c, clk, freq);
    return c;
  }
  // the grid's step in clocks at this clock rate, counted from clock clk
  function regrid(c, clk, freq) { c.still = 0; c.t0 = clk; c.freq = freq; c.dtClk = Math.max(1, Math.round(c.dtSec * freq)); }
  // the parts' fixed conductances: [a, b, g]
  function linOf(c) {
    const ref = c.ref, lin = [];
    for (const p of c.parts) {
      const [A, B, C] = p.nets.map(nm => ref[nm]);
      if (p.kind === 'r') lin.push([A, B, 1 / Math.max(1e-3, p.r)]);
      else if (p.kind === 'pot') { lin.push([A, B, 1 / Math.max(1, p.r * (1 - p.pos))]); lin.push([B, C, 1 / Math.max(1, p.r * p.pos)]); }
      else if (p.kind === 'button') { if (!!p.pressed !== !!p.nc) lin.push([A, B, 1 / CLOSED]); }
      else if (p.kind === 'switch') { if (p.throws) lin.push(p.on ? [A, B, 1 / CLOSED] : [A, C, 1 / CLOSED]); else if (p.on) lin.push([A, B, 1 / CLOSED]); }      // (v258: a toggle with two throws)
      else if (p.kind === 'ldr') lin.push([A, B, 1 / (Math.pow(p.dark, 1 - p.light) * Math.pow(p.bright, p.light))]);
    }
    return lin;
  }
  // a pin's drive changed at clock t (from the P1's pin log): its driven / high time so far is added up
  function pinEdge(c, t, out, dir) {
    const A = c.acc;
    for (const p of c.pins) {
      const d = dir >>> p & 1, h = d & (out >>> p & 1);
      if (d === A.lvlD[p] && h === A.lvlH[p]) continue;
      const w = t - A.at;
      if (w > 0) { for (const q of c.pins) { A.drv[q] += A.lvlD[q] * w; A.hi[q] += A.lvlH[q] * w; } if (c.dyn) addRun(A, w); }
      A.at = t;
      for (const q of c.pins) { A.lvlD[q] = dir >>> q & 1; A.lvlH[q] = A.lvlD[q] & (out >>> q & 1); }
      A.d = (dir & c.inMask) >>> 0; A.h = (dir & out & c.inMask) >>> 0;
      c.still = 0;
      return true;
    }
    return false;
  }
  // a stretch of w clocks at the drive now (A.d driven, A.h high): kept in order while they are few, then by drive
  function addRun(A, w) {
    const R = A.runs, Q = A.seq || (A.seq = []);
    if (Q.length < SEQ * 3) Q.push(w, A.d, A.h); else A.over = 1;      // (the stretches in their order, for the Scope: step's mix)
    if (R.length <= RUNS) { R.push([w, A.d, A.h]); return; }
    for (const r of R) if (r[1] === A.d && r[2] === A.h) { r[0] += w; return; }
    R.push([w, A.d, A.h]);
  }
  // one solve: the circuit dt seconds on from the voltages x0 with the pins' drive fd / fh (the driven and the high
  // fraction of each pin, by pin number), generators at sec; asw: the analog switches' states (changed in place). The new voltages.
  // Newton's method on the diodes and transistors: each a tangent at the last round's voltages, until every one's
  // current is what its tangent said (BBParts.update)
  // tr: capacitors and inductors by the trapezoidal rule (else backward Euler) - the equations are the P2's bbComp's.
  // AB (after it): something changed abruptly in the step (an analog switch, a diode or transistor switching).
  let AB = false;
  function solveOne(c, x0, dt, fd, fh, sec, asw, tr) {
    const n = c.n;
    const G = new Float64Array(n * n), I = new Float64Array(n);
    const g2 = (a, b, g) => { if (a >= 0) G[a * n + a] += g; if (b >= 0) G[b * n + b] += g; if (a >= 0 && b >= 0) { G[a * n + b] -= g; G[b * n + a] -= g; } if (a >= 0 && b < 0) I[a] += g * fix(b); if (b >= 0 && a < 0) I[b] += g * fix(a); };
    const src = (a, b, i) => { if (a >= 0) I[a] += i; if (b >= 0) I[b] -= i; };      // a current i into a, out of b
    for (let k = 0; k < n; k++) G[k * n + k] += GMIN;
    for (const [a, b, g] of linOf(c)) g2(a, b, g);
    // the pins' own capacitance: C / dt with its voltage now (backward Euler)
    const V = k => k >= 0 ? x0[k] : fix(k);
    for (const p of c.pins) { const k = c.pinNode[p]; if (k >= 0) { const g = C_PIN / dt; g2(k, -1, g); src(k, -1, g * V(k)); } }
    // capacitors and inductors: Va - Vb - z i = rhs, the current i out of a and into b
    const br = (a, b, k, z, rhs) => {
      if (a >= 0) { G[a * n + k] += 1; G[k * n + a] += 1; } else rhs -= fix(a);
      if (b >= 0) { G[b * n + k] -= 1; G[k * n + b] -= 1; } else rhs += fix(b);
      G[k * n + k] -= z; I[k] += rhs;
    };
    for (const q of c.cb) {
      const i0 = x0[q.k], vc0 = V(q.a) - V(q.b) - q.esr * i0, w = dt / q.c;
      if (tr) br(q.a, q.b, q.k, q.esr + w / 2, vc0 + w / 2 * i0); else br(q.a, q.b, q.k, q.esr + w, vc0);
    }
    for (const q of c.ind) {
      const i0 = x0[q.k], L = q.isat ? q.l * Math.max(0.05, 1 / (1 + (i0 / q.isat) * (i0 / q.isat))) : q.l, w = L / dt;
      if (tr) br(q.a, q.b, q.k, q.r + 2 * w, -2 * w * i0 - (V(q.a) - V(q.b) - q.r * i0)); else br(q.a, q.b, q.k, q.r + w, -w * i0);
    }
    // the pins' drives: driven fraction / 45 ohms to 0 V, and the high fraction's current from 3.3 V
    for (const p of c.pins) { const k = c.pinNode[p]; if (k < 0) continue; if (fd[p] > 0) { g2(k, -1, fd[p] / R_PIN); src(k, -1, fh[p] * V_IO / R_PIN); } }
    // generators: their voltage at the step's end behind r
    for (const p of c.parts) if (p.kind === 'gen') { const a = c.ref[p.nets[0]], b = c.ref[p.nets[1]], g = 1 / p.r; g2(a, b, g); src(a, b, genV(p.spec, sec) * g); }
    for (const q of c.terms) if (q.g && q.k >= 0) { g2(q.k, -1, q.g); src(q.k, -1, q.g * q.v); }      // (v239-pre15: an add-on's node - the volts it puts there, behind its resistance, to ground)
    let x = x0.slice();
    const dev = c.dev; BBParts.prep(dev, x0, c.fresh ? 0 : dt); c.fresh = false;      // (a circuit just built: where its devices rest)
    let flip = false;
    for (let it = 0; it < 60; it++) {
      const Gd = G.slice(), Id = I.slice();
      BBParts.stamp(dev, Gd, Id, n);
      // analog switches that are closed: their on resistance between the two ends (a fixed end as a source)
      for (const w of asw) if (w.on) {
        const g = 1 / w.r, a = w.a, b = w.b;
        if (a >= 0) Gd[a * n + a] += g; if (b >= 0) Gd[b * n + b] += g; if (a >= 0 && b >= 0) { Gd[a * n + b] -= g; Gd[b * n + a] -= g; }
        if (a >= 0 && b < 0) Id[a] += g * fix(b); if (b >= 0 && a < 0) Id[b] += g * fix(a);
      }
      x = solve(Gd, Id, n);
      let again = !BBParts.update(dev, x);
      for (const w of asw) { const hi = (w.ctl >= 0 ? x[w.ctl] : fix(w.ctl)) > V_TH ? 1 : 0, on = hi ^ w.inv; if (on !== w.on && it < 16) { w.on = on; again = flip = true; } }
      if (!again) break;
    }
    AB = flip || BBParts.switched(dev);
    return x;
  }
  // the circuit dt seconds on (c.x), the pins driven fd / fh throughout. jumped: the drive changed where this stretch
  // begins. Trapezoidal steps; after anything abrupt two backward Euler steps (c.fl bits 0..1), and with an inductor
  // or a transistor in the circuit the stretch after such a change in short steps (a 32nd twice, then doubling;
  // c.fl bit 2). cur / wgt: each LED's / diode's current is added to cur, weighted wgt x the part of the stretch.
  // (v241-pre5) NOTHING MOVING: a stretch with the same drive over the same length as the one before, which moved no
  // node (1e-12 V) and left nothing abrupt behind, is the same answer again - it is not solved (the P2's solver has
  // done so since v181: bbStep's "same && c.steady"). Two MOSFET stages with gate resistors make steps of 6 clocks,
  // every one a full solve: the Virtual P1 ran such a circuit, sitting still, at a hundredth of real time. Not with a
  // generator or an add-on's node in the circuit (they move by themselves). A part's setting changed: solved again.
  // EVERY (for the check): solve every stretch, as before.
  let EVERY = false;
  function take(c, dt, fd, fh, sec, jumped, cur, wgt) {
    const quiet = c.dyn && !jumped && !c.fl && !c.terms.length && !c.hasGen;
    let same = quiet && dt === c.sDt && !!c.sFd; if (same) for (const p of c.pins) if (fd[p] !== c.sFd[p] || fh[p] !== c.sFh[p]) { same = false; break; }
    if (same && c.still && !EVERY) { if (cur) for (const k in c.sCur) cur[k] = (cur[k] || 0) + c.sCur[k] * wgt; return; }
    const xb = c.x;
    let be = Math.max(c.fl & 3, jumped ? 2 : 0), sw = false, m = 1;
    if (c.fastN && c.dyn && (jumped || (c.fl & 4))) { m = FINE; while (m > 1 && dt / m < DT_MIN / 2) m >>= 1; }
    for (let f = 1 / m, acc = 0, first = true; acc < 1 - 1e-9;) {
      c.x = solveOne(c, c.x, dt * f, fd, fh, sec - dt * (1 - acc - f), c.asw, be > 0 || !c.dyn ? 0 : 1);
      if (cur) for (const dd of c.dev) if (dd.part) cur[dd.part] = (cur[dd.part] || 0) + dioI(dd, c.x) * wgt * f;
      if (be > 0) be--;
      if (AB) { sw = true; be = 2; }
      acc += f; if (first) first = false; else f *= 2;
    }
    c.fl = be | (sw ? 4 : 0);
    c.still = 0;
    if (c.dyn) {
      if (same && !c.fl && m === 1) { let dv = 0; for (let k = 0; k < c.x.length; k++) dv = Math.max(dv, Math.abs(c.x[k] - xb[k])); if (dv <= 1e-12) { c.still = 1; c.sCur = {}; for (const dd of c.dev) if (dd.part) c.sCur[dd.part] = dioI(dd, c.x); } }
      c.sDt = dt; if (!c.sFd) { c.sFd = new Array(32).fill(0); c.sFh = new Array(32).fill(0); } for (const p of c.pins) { c.sFd[p] = fd[p]; c.sFh[p] = fh[p]; }
    }
  }
  const dioI = (d, x) => Math.max(0, BBParts.diodeI(d, x));
  const bitsOf = (m, f) => { for (let p = 0; p < 32; p++) f[p] = m >>> p & 1; return f; };
  const copyOn = L => L.map(o => ({ ...o }));
  // the circuit as it would stand a clock on with the pins driven as d / h (masks), nothing kept: its voltages
  // (from: the voltages to go on from, where not c.x - a second clock, by which a pin's 5 pF has settled)
  function snap(c, d, h, sec, from) { return solveOne(c, from || c.x, Math.min(1 / c.freq, DT_MIN), bitsOf(d, FD), bitsOf(h, FH), sec, copyOn(c.asw), 0); }
  const FD = new Array(32).fill(0), FH = new Array(32).fill(0);
  // step the circuit to clock t (seconds `sec` there): node voltages at t. sub(clock): called after each step
  // taken inside (at a pin's edge), with c.x there
  function step(c, t, sec, freq, sub, show) {
    const A = c.acc;
    if (t <= c.last) return;
    const w = t - A.at;
    for (const q of c.pins) { A.drv[q] += A.lvlD[q] * w; A.hi[q] += A.lvlH[q] * w; }
    const span = t - c.last, dt = span / freq;
    const R = A.runs; if (c.dyn && R.length && w > 0) addRun(A, w);
    const cur = {};                                  // each LED's / diode's current over the step
    c.dense = 0; c.mix = null;
    if (c.dyn && R.length > 1 && R.length <= RUNS) {
      // few changes: a step for each stretch, the drive as it was
      let at = c.last;
      for (let j = 0; j < R.length; j++) {
        const [wj, d, h] = R[j]; at += wj;
        take(c, wj / freq, bitsOf(d, FD), bitsOf(h, FH), sec - (t - at) / freq, j > 0, cur, wj / span);      // (after the first: a stretch that begins at an edge)
        if (j < R.length - 1 && sub) sub(at);
      }
    } else {
      // none (the drive as it is), or too many: the drive averaged over the step
      for (const p of c.pins) { FD[p] = c.dyn ? A.drv[p] / span : A.lvlD[p]; FH[p] = c.dyn ? A.hi[p] / span : A.lvlH[p]; }
      // (v224; findings 4) A circuit with nothing in it that takes time (resistors, buttons, LEDs) is solved only when
      // something changes, so that solve has to be where it SETTLES. It was one step of the time since the last solve:
      // a pull-up's node, a clock after its button let go, was at 0.66 V on its way up (10k into the pin's 5 pF) and was
      // never looked at again - the pin went on reading the button as pressed. Now such a circuit is solved settled.
      take(c, c.dyn ? dt : 1, FD, FH, sec, !c.dyn || R.length > RUNS, cur, 1);
      if (c.dyn && R.length > RUNS) c.dense = 1;      // (the window then shows the voltages of the moment: view)
      const led = c.dense && c.dev.some(dd => dd.part);
      if (c.dense && (led || show)) {
        // ... and the LEDs' / diodes' currents for each drive the pins had in it, by its time (the longest STATES of them)
        const all = R.reduce((m, r) => { const o = m.find(q => q[1] === r[1] && q[2] === r[2]); if (o) o[0] += r[0]; else m.push(r.slice()); return m; }, []).sort((a, b) => b[0] - a[0]);
        const S = all.slice(0, STATES), xs = [];
        if (led) {
          let tot = 0; for (const r of S) tot += r[0];
          for (const k of Object.keys(cur)) cur[k] = 0;
          for (const [wj, d, h] of S) { const x = snap(c, d, h, sec); xs.push(x); for (const dd of c.dev) if (dd.part) cur[dd.part] += dioI(dd, x) * wj / tot; }
        }
        // FOR DISPLAYS ONLY (show; the simulation goes on from the averaged step): what each node was under each
        // drive the pins had in this step (the longest SHOWN of them), and the stretches in their order - each
        // [clocks, which drive] - while they were few enough to keep and every one's drive is among those solved.
        // mix: { t0: the step's first clock, span, xs: [voltages for a drive], runs: [clocks, drive, ...] | null }
        if (show) {
          const T = all.slice(0, SHOWN), ys = T.map((r, j) => snap(c, r[1], r[2], sec, xs[j] || snap(c, r[1], r[2], sec)));      // (two clocks on: settled)
          let runs = null; const Q = A.seq;
          if (Q && !A.over && all.length <= SHOWN) { runs = []; for (let j = 0; j < Q.length; j += 3) runs.push(Q[j], T.findIndex(q => q[1] === Q[j + 1] && q[2] === Q[j + 2])); }
          c.mix = { t0: c.last, span, xs: ys, runs };
        }
      }
    }
    // LED / diode currents (for their glow: a 30 ms average) and every part's current
    // (stepped on a grid, the step's current held over the step; solved at changes, the current before held up to the change)
    const a = Math.exp(-dt / 0.03), x = c.x;
    for (const d of c.dev) if (d.part) {
      const i = cur[d.part] || 0, held = c.dyn ? i : c.i[d.part] || 0;
      c.ledI[d.part] = held + ((c.ledI[d.part] || 0) - held) * a; c.i[d.part] = i; ledRec(c, d.part, c.dyn ? c.lastSec : sec, i, sec);
    }
    for (const q of c.pins) { A.drv[q] = 0; A.hi[q] = 0; }
    R.length = 0; if (A.seq) A.seq.length = 0; A.over = 0;
    A.at = t; c.last = t; c.lastSec = sec;
    let bits = 0; for (const p of c.pins) { const k = c.pinNode[p]; if ((k >= 0 ? x[k] : fix(k)) > V_TH) bits |= 1 << p; }
    c.inBits = bits >>> 0;
  }
  // (v241-pre5) A STILL CIRCUIT TAKEN ON TO GRID CLOCK g WITH NO SOLVE AND NO CALL A STEP: what its steps to there would
  // have left - each one take()'s way out above (the same drive, the same length, nothing moving), so only the LEDs'
  // glow moves, step by step as step() moves it (the same numbers). False: not still, or not from a grid clock at
  // this rate - the caller steps it as ever.
  // (v258-pre19; Chip, 21 Dec 2026: "On the Propeller 1 program, I can turn the pot to 0% and it takes almost a second of
  // simulation time for the current on the bottom LED to reach 0 amps. It just drifts down slowly, like a capacitor is
  // somewhere in the circuit.") AN LED'S SHOWN CURRENT IS ITS AVERAGE OVER THE LAST 30 ms, as the P2 shows it (circView's
  // avgLed) - not the exponential of 30 ms it had been, whose tail took most of a second to reach "0 A" (the nodes moved at
  // once: it was only what was shown). ledRec keeps each LED's current as steps of (from this second, this current).
  const LED_WIN = 0.03;
  function ledRec(c, id, from, i, now) {
    const L = c.lh || (c.lh = {}), q = L[id] || (L[id] = []), last = q[q.length - 1];
    if (!last || Math.abs(last[1] - i) > 1e-12 * Math.max(1, Math.abs(i))) q.push([from, i]);
    let k = 0; while (k + 1 < q.length && q[k + 1][0] <= now - LED_WIN) k++; if (k) q.splice(0, k);
  }
  function ledAvg(c, id, now, win) {
    const q = c.lh && c.lh[id]; if (!q || !q.length) return null;
    win = Math.min(LED_WIN, win > 0 ? win : LED_WIN); const a0 = now - win; let s = 0;
    for (let k = 0; k < q.length; k++) { const t0 = Math.max(a0, q[k][0]), t1 = Math.min(now, k + 1 < q.length ? q[k + 1][0] : now); if (t1 > t0) s += q[k][1] * (t1 - t0); }
    return s / win;
  }
  function skip(c, g, sec, freq) {
    if (EVERY || !c.dyn || !c.still || g <= c.last || freq !== c.freq || (c.last - c.t0) % c.dtClk || (g - c.t0) % c.dtClk) return false;
    const A = c.acc, dt = c.dtClk / freq; if (dt !== c.sDt || A.at !== c.last || A.runs.length) return false;
    for (const p of c.pins) if (A.lvlD[p] !== c.sFd[p] || A.lvlH[p] !== c.sFh[p]) return false;
    const n = (g - c.last) / c.dtClk, a = Math.exp(-dt / 0.03);
    for (const d of c.dev) if (d.part) { const i = c.sCur[d.part] || 0; let v = c.ledI[d.part] || 0; for (let k = 0; k < n && v !== i; k++) v = i + (v - i) * a; c.ledI[d.part] = v; c.i[d.part] = i; ledRec(c, d.part, sec, i, sec); }
    c.dense = 0; c.mix = null; A.at = g; c.last = g; c.lastSec = sec;
    return true;
  }
  // the clock stopped for secs seconds (a CLKSET's stall): the circuit goes on, the pins driven as they are
  function hold(c, secs) {
    if (!c.dyn) return;
    const A = c.acc;
    for (let left = secs; left > 1e-12;) { const dt = Math.min(left, c.dtSec); left -= dt; c.lastSec += dt; take(c, dt, bitsOf(A.d, FD), bitsOf(A.h, FH), c.lastSec, false, null, 0); }
    let bits = 0; for (const p of c.pins) { const k = c.pinNode[p]; if ((k >= 0 ? c.x[k] : fix(k)) > V_TH) bits |= 1 << p; }
    c.inBits = bits >>> 0;
  }
  function solve(G, I, n) {
    const M = G.slice(), b = I.slice();
    for (let i = 0; i < n; i++) {
      let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r * n + i]) > Math.abs(M[p * n + i])) p = r;
      if (p !== i) { for (let k = 0; k < n; k++) { const t = M[i * n + k]; M[i * n + k] = M[p * n + k]; M[p * n + k] = t; } const t = b[i]; b[i] = b[p]; b[p] = t; }
      const d = M[i * n + i] || 1e-30;
      for (let r = i + 1; r < n; r++) { const f = M[r * n + i] / d; if (!f) continue; for (let k = i; k < n; k++) M[r * n + k] -= f * M[i * n + k]; b[r] -= f * b[i]; }
    }
    const x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let k = i + 1; k < n; k++) s -= M[i * n + k] * x[k]; x[i] = s / (M[i * n + i] || 1e-30); }
    return x;
  }
  // a part's settings changed ({ pos, pressed, on, light, r, c, vf, spec })
  function setPart(c, id, props) {
    const p = c.parts.find(q => q.id.toUpperCase() === String(id).toUpperCase()); if (!p) return false;
    for (const k of ['pos', 'light']) if (props[k] !== undefined) p[k] = Math.max(0, Math.min(1, +props[k]));
    for (const k of ['pressed', 'on']) if (props[k] !== undefined) p[k] = !!props[k];
    for (const k of ['r', 'c', 'vf']) if (props[k] !== undefined && +props[k] > 0) p[k] = +props[k];
    if (props.spec) p.spec = Object.assign({}, p.spec, props.spec);
    if (p.kind === 'photo' && props.light !== undefined && !p.led) for (const d of c.dev) if (d.t === 'p' && d.pid === p.id) d.iph = (p.iph ?? 2e-3) * p.light;      // (v258: its light)
    c.still = 0;                                        // (the circuit is another one now: solved again)
    return true;
  }
  // what the breadboard window draws (as P2.circView): node voltages, each part's current and voltage, the pins
  // a circuit solved only at changes: its LEDs' glow brought up to clock t (their currents held since the last change)
  function glow(c, t, freq) {
    if (c.dyn || t <= c.last) return;
    const a = Math.exp(-(t - (c.glowAt > c.last ? c.glowAt : c.last)) / freq / 0.03);
    for (const d of c.dev) if (d.part) { const i = c.i[d.part] || 0; c.glow[d.part] = i + ((c.glowAt > c.last ? c.glow[d.part] : c.ledI[d.part] || 0) - i) * a; }
    c.glowAt = t;
  }
  // (t: the clock now - a stepped circuit is shown as it stands there, with the pins' drive of that moment: a copy
  // taken on from the last step, and where the pins change too fast for steps, a clock at the drive they have now)
  // (v259; Chip, 21 Dec 2026: "The LEDs take maybe 1/2 second to turn off ... 30ms would be fine" - win: the LEDs' averaging window in
  // the chip's seconds, which the worker makes 30 ms OF THE WATCHER'S TIME (shorter where the run is slower than real time); freq: the
  // clock's frequency now - c.freq is the one the circuit was built at, the RC clock of a boot, for a circuit with no steps)
  function view(c, t, win, freq) {
    let xv = c.x;
    if (c.dyn && t !== undefined && t > c.last) {
      const k = JSON.parse(JSON.stringify(c));
      step(k, t, c.lastSec + (t - c.last) / c.freq, c.freq);
      xv = k.dense ? snap(k, k.acc.d, k.acc.h, k.lastSec) : k.x;
    } else if (c.dyn && c.dense) xv = snap(c, c.acc.d, c.acc.h, c.lastSec);
    const V = nm => { const r = c.ref[nm]; return r >= 0 ? xv[r] : fix(r); };
    const nodes = {}; for (const nm of Object.keys(c.ref)) if (nm[0] !== '~') nodes[nm] = V(nm);      // (v258-pre2: not an op-amp's inner node)
    const parts = c.parts.filter(p => p.kind !== 'aon').map(p => {
      const o = { id: p.id, kind: p.kind, nets: p.inner ? p.nets.slice(0, -1) : p.nets };
      for (const k of ['r', 'c', 'pos', 'pressed', 'nc', 'on', 'light', 'color', 'vf']) if (p[k] !== undefined) o[k] = p[k];
      if (p.spec) o.spec = p.spec;
      const va = V(p.nets[0]), vb = V(p.nets[1]);
      if (p.kind === 'led' || p.kind === 'd') { const now = c.lastSec + (t !== undefined && t > c.last ? (t - c.last) / (freq || c.freq) : 0), av = c.lh ? ledAvg(c, p.id, now, win) : null;
        o.glowI = (av !== null ? av : (!c.dyn && c.glowAt > c.last ? c.glow[p.id] : c.ledI[p.id])) || 0; o.i = c.i[p.id] || 0; }      // (v258-pre20: i now, as a resistor's; glowI the 30 ms average)
      else if (p.kind === 'r') o.i = (va - vb) / p.r;
      else if (p.kind === 'pot') o.i = (V(p.nets[0]) - V(p.nets[2])) / p.r;
      else if (p.kind === 'asw') { o.inv = !!p.inv; o.closed = (V(p.nets[2]) > V_TH) !== !!p.inv; o.i = o.closed ? (va - vb) / p.r : 0; }
      else if (p.kind === 'l') { const q = c.ind.find(q => q.id === p.id); o.l = p.l; o.rs = p.rs; o.i = q ? xv[q.k] : 0; }
      else if (p.kind === 'npn' || p.kind === 'pnp') Object.assign(o, { model: p.model }, BBParts.bjtView(BBParts.bjtModel(p.model, p.hfe, p.def), p.kind === 'pnp', va, vb, V(p.nets[2])));
      else if (p.kind === 'nmos' || p.kind === 'pmos') Object.assign(o, { model: p.model }, BBParts.fetView(p.def, p.kind === 'pmos', va, vb, V(p.nets[2])));
      else if (p.kind === 'opamp' || p.kind === 'comp') Object.assign(o, { model: p.model }, BBParts.ampView(p.def, p.nets.map(nm => V(nm))));
      else if (p.kind === 'vreg') Object.assign(o, { model: p.model, vout: p.def.v }, BBParts.vregView(p.def, p.nets.map(nm => V(nm))));
      else if (p.kind === 'photo') Object.assign(o, { led: p.led, ctr: p.ctr, iph: p.iph }, BBParts.photoView(p.led ? (p.ctr ?? 1) * Math.max(0, (!c.dyn && c.glowAt > c.last ? c.glow[p.led] : c.ledI[p.led]) || 0) : (p.iph ?? 2e-3) * (p.light ?? 0.5), va - vb));
      if (p.kind === 'switch' && p.throws) o.throws = 2;
      if (p.model && !o.model) o.model = p.model;
      o.v = va - vb;
      return o;
    });
    const pins = {}; for (const p of c.pins) pins[p] = V('P' + p);
    return { nodes, parts, pins, jumpers: [], dt: c.dtClk, pads: {}, user: c.parts.some(p => p.kind !== 'aon') };
  }
  // what an add-on puts on one of its nodes from now on: g siemens to ground, v volts behind it (g 0: it lets go)
  function setNode(c, ao, name, g, v) { const q = c.terms.find(x => x.ao === ao && x.name === name); if (!q) return false; q.g = g; q.v = v; return true; }
  // a node's volts as last solved (GND and 3V3 as they are)
  function nodeV(c, ao, name) { const q = c.terms.find(x => x.ao === ao && x.name === name); if (!q) return 0; return q.k >= 0 ? c.x[q.k] : fix(q.k); }
  return { build, regrid, step, skip, hold, glow, pinEdge, setPart, setNode, nodeV, view, genV, R_PIN, V_TH, everyStep(v) { EVERY = !!v; } };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = P1Circuit;
