// The breadboard's semiconductors as they really curve (v181): diodes, LEDs and transistors by their equations, for
// both chips' solvers (src/p2sim.js bbStep / bbSnap, src/p1circuit.js solveOne). Until v180 they were straight
// pieces (a diode: nothing under its forward voltage, a resistance above; a transistor: off / gain x base current /
// saturated) - right for "does the LED light", wrong for picking a resistor: a real LED's voltage moves with its
// current, a real transistor's gain with its collector current.
//
//  A DIODE (and an LED, and a pin's clamp diodes): the junction's law i = Is (e^(vj / n Vt) - 1) behind a series
//  resistance rs (the bulk and the leads: what bends the curve at high current). Given the voltage across both,
//  the junction's own voltage is found by Newton's method on vj + rs i(vj) = v, from above (the function is convex:
//  it comes down onto the answer and cannot overshoot).
//  A TRANSISTOR: Gummel-Poon without the Early effect and without terminal resistances - the two junction currents
//  If, Ir (saturation current IS), the gain falling at low current (the base's leakage ISE, NE) and at high current
//  (the knee IKF), reverse gain BR (so it saturates by itself: no "saturated" state), and its charges: the junction
//  capacitances CJE / CJC (at their zero-bias value) and the stored charge TF If, TR Ir - switching takes the time
//  it takes (a 2N3904 comes out of saturation in a few hundred ns). The numbers are the usual SPICE models' of the
//  2N3904 and 2N3906; hfe= in the breadboard's line makes the gain that number at every current (BF, no ISE).
//  Left out: the Early effect (the collector current rising a few % with its voltage), RB / RC / RE, breakdown,
//  temperature (everything is at 27 C: Vt = 25.85 mV).
//  A MOSFET (v239): the square law (SPICE's level 1) - nothing below its threshold VTO, K (vgs - VTO) vds - K vds^2 / 2
//  while vds is below vgs - VTO (it is a resistance there: switched on), K / 2 (vgs - VTO)^2 above (it limits the
//  current) - behind a resistance RD in its drain (the silicon and the package: what is left of RDS(on) when the gate
//  is driven hard); the channel conducts both ways; three fixed capacitances (gate-source, gate-drain, drain-source);
//  and its body diode, which is a diode as above. EVERY NUMBER COMES FROM FIGURES A DATA SHEET STATES (fetFrom): the
//  threshold, RDS(on) at one or more gate voltages (or the transconductance), Ciss / Coss / Crss, the diode's forward
//  voltage - Chip, 6 Dec 2026: "The first MOSFET model should be one that AI can fill from a datasheet."
//  Left out: conduction below the threshold, the capacitances' change with voltage (so the Miller plateau's length is
//  that of the Crss the sheet gives at ITS voltage, usually too short), the gate's own resistance, breakdown, the
//  diode's recovery, temperature.
//
//  PARTS BY NUMBER (v239): a part is a name, a kind (d, npn, pnp, nmos, pmos) and the figures of its data sheet, on
//  one line - "AO3400A nmos vth=1.05 rds=0.018@10 rds=0.024@2.5 ciss=630p ..." (definePart). The parts the app knows
//  are such lines (LIBRARY, below); a program brings its own in its breadboard block ("part NAME KIND ..."), so a
//  part an AI worked out from a data sheet travels with the program that uses it.
//
//  The solvers use these by Newton's method: each device is a tangent (a conductance and a current) at the voltages
//  of the last round, the circuit is solved, the devices are looked at again at the new voltages, until every one's
//  current is what its tangent said. A device object carries its tangent between rounds and nothing between steps:
//  prep() starts each step from the voltages the step starts from, so a step taken again is the same step.
//  Nodes: an index >= 0 into x, -1 = 0 V, -2 = 3.3 V. G is n x n by rows, I its right side: G x = I.
(function (root) {
  const VT = 0.025852, GMIN = 1e-12;
  const ex = x => Math.exp(x > 80 ? 80 : x);
  const fix = r => r === -2 ? 3.3 : 0;
  const V = (x, k) => k >= 0 ? x[k] : fix(k);

  // ── diodes ──
  // a diode through one point of its curve: v volts at i amps, with emission coefficient n and series resistance rs
  const through = (v, i, n, rs) => ({ is: i / (ex((v - i * rs) / (n * VT)) - 1), n, rs });
  const DIODES = {
    '1n4148': { is: 2.52e-9, n: 1.752, rs: 0.568 },      // the small signal diode: 0.6 V at 1 mA, 0.72 V at 10 mA
    '1n4001': { is: 14.11e-9, n: 1.984, rs: 0.0339 },    // a 1 A rectifier
    '1n5817': { is: 31.7e-6, n: 1.373, rs: 0.051 },      // a 1 A Schottky: 0.2 V at 10 mA, 0.32 V at 100 mA
  };
  DIODES.schottky = DIODES['1n5817'];
  // an LED by its colour's forward voltage (the breadboard's vf: where the old model's knee was): through vf + 0.2 V
  // at 10 mA, n = 2, 8 ohms - a 5 mm LED's curve (red: 1.81 V at 1 mA, 2.0 V at 10 mA, 2.12 V at 20 mA)
  const led = vf => through(vf + 0.2, 0.01, 2, 8);
  // a diode given only a forward voltage (d A K vf=0.3): that voltage at 10 mA, shaped as a 1N4148
  const byVf = vf => through(vf, 0.01, 1.752, 0.568);
  // the pad's clamp diodes to 3.3 V and GND (0.55 V at 10 mA, 5 ohms)
  const CLAMP = through(0.55, 0.01, 1, 5);
  // a parsed part's diode: an LED by its colour's vf (rs= its series ohms); a diode by its type, or vf= alone
  const partDiode = p => p.kind === 'led' ? through(p.vf + 0.2, 0.01, 2, p.rs > 0 ? p.rs : 8) : p.vf != null ? byVf(p.vf) : p.def || DIODES[p.type] || DIODES['1n4148'];
  // i and di/dv of a diode model at v volts (across junction and series resistance): [i, g] into o.i, o.g
  function diodeAt(m, v, o) {
    const nvt = m.n * VT; let vj = v;
    if (v > 0 && m.rs > 0 && m.rs * m.is * ex(v / nvt) > 1e-9 * nvt) {
      vj = Math.min(v, nvt * Math.log(1 + v / (m.rs * m.is)));      // (an upper bound: rs i <= v)
      for (let k = 0; k < 40; k++) {
        const e = m.is * ex(vj / nvt), f = vj + m.rs * (e - m.is) - v, d = f / (1 + m.rs * e / nvt);
        vj -= d; if (Math.abs(d) < 1e-13) break;
      }
    }
    const e = m.is * ex(vj / nvt), gj = e / nvt;
    o.i = e - m.is + GMIN * v; o.g = gj / (1 + gj * m.rs) + GMIN;
    return o;
  }

  // ── transistors ──
  const BJTS = {
    '2N3904': { is: 6.734e-15, bf: 416.4, br: 0.7371, ikf: 0.06678, ise: 6.734e-15, ne: 1.259, cje: 4.493e-12, cjc: 3.638e-12, tf: 301.2e-12, tr: 239.5e-9 },
    '2N3906': { is: 1.41e-15, bf: 180.7, br: 4.977, ikf: 0.08, ise: 0, ne: 1.5, cje: 8.063e-12, cjc: 9.728e-12, tf: 179.3e-12, tr: 33.42e-9 },
  };
  // a transistor's model: the type's, or with hfe given that gain at every current below the knee
  // (v239: def - a part's own model, from its line - in place of the type's)
  const bjtModel = (type, hfe, def) => { const m = def || BJTS[type] || BJTS['2N3904']; return hfe > 0 ? Object.assign({}, m, { bf: hfe, ise: 0 }) : m; };
  // the currents into collector and base, and the charges on the two junctions, at vbe / vbc (as an NPN's): into o
  function bjtAt(m, vbe, vbc, o) {
    const If = m.is * (ex(vbe / VT) - 1), Ir = m.is * (ex(vbc / VT) - 1);
    const qb = m.ikf && If > 0 ? (1 + Math.sqrt(1 + 4 * If / m.ikf)) / 2 : 1;
    const ibc = Ir / m.br, ibe = If / m.bf + (m.ise ? m.ise * (ex(vbe / (m.ne * VT)) - 1) : 0);
    o.ic = (If - Ir) / qb - ibc + GMIN * (vbe - vbc) - GMIN * vbc; o.ib = ibe + ibc + GMIN * vbe + GMIN * vbc;
    o.qbe = m.tf * (If > 0 ? If : 0) + m.cje * vbe; o.qbc = m.tr * (Ir > 0 ? Ir : 0) + m.cjc * vbc;
    return o;
  }
  // SPICE's limit on a junction voltage's change in one round (the exponential would run away)
  function pnjlim(vn, vo, nvt, vcrit) {
    if (vn > vcrit && Math.abs(vn - vo) > 2 * nvt) {
      if (vo > 0) { const a = 1 + (vn - vo) / nvt; vn = a > 0 ? vo + nvt * Math.log(a) : vcrit; }
      else vn = nvt * Math.log(vn / nvt);
    }
    return vn;
  }

  // ── MOSFETs (v239) ──
  // the channel's current (drain to source, an N-channel's) for vds >= 0, with its slopes: o.i, o.gm (by vgs), o.gd (by vds).
  // The drain's resistance is inside: i = F(vgs, vds - i rd), found by Newton's method (F is concave in its voltage, so
  // the steps come onto the answer from one side).
  function chan(m, vgs, vds, o) {
    const vov = vgs - m.vto;
    if (!(vov > 0)) { o.i = 0; o.gm = 0; o.gd = 0; return o; }
    const kp = m.kp, la = m.lambda || 0, rd = m.rd || 0;
    let i = 0, Fv = 0, Fg = 0;
    for (let k = 0; k < 40; k++) {
      const v = vds - i * rd, b = 1 + la * v; let F;
      if (v < vov) { const a = vov * v - v * v / 2; F = kp * a * b; Fv = kp * ((vov - v) * b + a * la); Fg = kp * v * b; }
      else { F = kp / 2 * vov * vov * b; Fv = kp / 2 * vov * vov * la; Fg = kp * vov * b; }
      if (!rd) { i = F; break; }
      const dI = (i - F) / (1 + rd * Fv); i -= dI;
      if (Math.abs(dI) <= 1e-13 + 1e-11 * Math.abs(i)) break;
    }
    const q = 1 + rd * Fv; o.i = i; o.gm = Fg / q; o.gd = Fv / q;
    return o;
  }
  // the same for either sign of vds (the channel is symmetric: with vds < 0 the drain is its source)
  function fetAt(m, vgs, vds, o) {
    if (vds >= 0) chan(m, vgs, vds, o);
    else { chan(m, vgs - vds, -vds, o); const gm = o.gm; o.i = -o.i; o.gm = -gm; o.gd = gm + o.gd; }
    o.i += GMIN * vds; o.gd += GMIN;
    return o;
  }
  // its resistance switched fully on at a gate voltage (what a data sheet calls RDS(on)); Infinity below the threshold
  const fetRon = (m, vgs) => Math.abs(vgs) > m.vto ? (m.rd || 0) + 1 / (m.kp * (Math.abs(vgs) - m.vto)) : Infinity;
  // A MOSFET'S MODEL FROM ITS DATA SHEET'S FIGURES. f: { vth, rds: [[ohms, vgs], ...], gfs: [siemens, amps], ciss, coss,
  // crss, vsd: [volts, amps], lambda } - or the model's own vto / kp / rd, which win. Signs do not matter (a P-channel's
  // figures are written negative in its sheet): magnitudes are taken. Returns the model with `fit`: each RDS(on) given
  // beside what the model makes of it, and `notes`: what was assumed. Throws with what is missing.
  //   one RDS(on):            the channel alone carries it (RD = 0) - unless gfs is given: then K is the transconductance's
  //                           (gfs^2 / 2 ID) and RD is what is left
  //   two or more RDS(on):    RDS = RD + 1 / (K (vgs - VTO)) laid through them (least squares)
  function fetFrom(f) {
    const A = Math.abs, notes = [], vto = f.vto != null ? A(f.vto) : f.vth != null ? A(f.vth) : NaN;
    if (!(vto >= 0)) throw new Error('a MOSFET needs its threshold: vth=volts (VGS(th), typical)');
    let kp = f.kp > 0 ? +f.kp : 0, rd = f.rd >= 0 ? +f.rd : 0;
    const all = (f.rds || []).map(([r, v]) => [A(r), A(v)]).filter(([r, v]) => r > 0 && v > 0), pts = all.filter(([, v]) => v > vto + 0.05).sort((a, b) => a[1] - b[1]);
    if (all.length > pts.length) notes.push('an RDS(on) at a gate voltage not above the threshold was left out');
    const gfs = f.gfs && A(f.gfs[0]) > 0 && A(f.gfs[1]) > 0 ? [A(f.gfs[0]), A(f.gfs[1])] : null;
    if (!kp) {
      const u = pts.map(([, v]) => 1 / (v - vto));
      if (pts.length >= 2 && pts[pts.length - 1][1] - pts[0][1] > 0.2) {
        const n = pts.length, mu = u.reduce((a, b) => a + b, 0) / n, mr = pts.reduce((a, p) => a + p[0], 0) / n;
        let suu = 0, sur = 0; for (let k = 0; k < n; k++) { suu += (u[k] - mu) * (u[k] - mu); sur += (u[k] - mu) * (pts[k][0] - mr); }
        let slope = sur / suu; rd = mr - slope * mu;
        if (!(slope > 0) || rd < 0) {        // (the points do not lie as RD + 1 / (K vov) does: the channel alone, through them as well as it goes)
          let a = 0, b = 0; for (let k = 0; k < n; k++) { a += u[k] * pts[k][0]; b += u[k] * u[k]; } slope = a / b; rd = 0;
          notes.push('the RDS(on) figures do not leave a drain resistance (RD = 0): look at `fit`');
        }
        kp = 1 / slope;
      } else if (pts.length && gfs) {
        kp = gfs[0] * gfs[0] / (2 * gfs[1]); rd = pts[0][0] - 1 / (kp * (pts[0][1] - vto));
        if (rd < 0) { rd = 0; kp = u[0] / pts[0][0]; notes.push('gfs would make RDS(on) lower than the sheet\'s: K is from RDS(on) alone'); }
      } else if (pts.length) { kp = u[0] / pts[0][0]; rd = 0; notes.push('one RDS(on) and no gfs: all of it is taken as the channel\'s (a second rds= at a lower gate voltage tells them apart)'); }
      else if (gfs) { kp = gfs[0] * gfs[0] / (2 * gfs[1]); notes.push('no RDS(on): K from gfs alone, no drain resistance'); }
      else throw new Error('a MOSFET needs rds=ohms@vgs (RDS(on) at a gate voltage; twice, at two gate voltages, is better) or gfs=siemens@amps');
    }
    const crss = A(f.crss || 0), ciss = A(f.ciss || 0), coss = A(f.coss || 0);
    if (!ciss) notes.push('no ciss / coss / crss: the gate switches in no time');
    let body;
    if (f.vsd && A(f.vsd[0]) > 0 && A(f.vsd[1]) > 0) { const v = A(f.vsd[0]), i = A(f.vsd[1]); body = through(v, i, 1, 0.05 * v / i); }
    else { body = through(0.8, 0.5, 1, 0.08); notes.push('no vsd=volts@amps: the body diode is a plain silicon one (0.8 V at 0.5 A)'); }
    const m = { vto, kp, rd, lambda: f.lambda > 0 ? +f.lambda : 0, cgs: Math.max(0, ciss - crss), cgd: crss, cds: Math.max(0, coss - crss), body };
    m.fit = pts.map(([r, v]) => ({ vgs: v, sheet: r, model: fetRon(m, v) }));
    m.notes = notes;
    return m;
  }

  // ── parts by number (v239) ──
  // a number as the breadboard writes it, with its unit if any: 4k7 is not taken here (figures are written 0.018, 630p, 300M)
  const SI = { p: 1e-12, n: 1e-9, u: 1e-6, 'µ': 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9 };
  // (v258-pre1: also 4k7, and henries - a part's own line now gives a capacitor's, an inductor's, a resistor's figures)
  const num = t => { t = String(t).trim(); const k = /^([+-]?\d+)([pnuµmkKMGR])(\d+)$/.exec(t); if (k) return +(k[1] + '.' + k[3]) * (k[2] === 'R' ? 1 : SI[k[2]]);
    const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([pnuµmkKMG]?)(?:ohms?|Ω|F|H|Hz|V|A|S)?$/.exec(t); return m ? +m[1] * (m[2] ? SI[m[2]] : 1) : NaN; };
  // (v258-pre1; Chip, 20 Dec 2026, 05:11: "Can we just give a resistor an Rname next to it, like in SPICE?" - 05:12 "yes" to this form:
  // a part line for c, l, led, ldr, asw (r too) with the kind's own settings, and the drawing writes the name where the value goes)
  //   part ELKO100 c 100u esr=0.1 v0=0         part LDR_GL55 ldr dark=1M bright=1k         part HIBRIGHT led color=white vf=3.0
  // A plain value still works. Such a part's figures are the kind's line's own settings (its first number the value).
  const KINDS = ['d', 'npn', 'pnp', 'nmos', 'pmos', 'r', 'c', 'l', 'led', 'ldr', 'asw', 'opamp', 'comp', 'vreg'], KIND_SAYS = { d: 'a diode', npn: 'an NPN transistor', pnp: 'a PNP transistor', nmos: 'an N-channel MOSFET', pmos: 'a P-channel MOSFET',
    r: 'a resistor', c: 'a capacitor', l: 'an inductor', led: 'an LED', ldr: 'a light-dependent resistor', asw: 'an analog switch', opamp: 'an op-amp', comp: 'a comparator', vreg: 'a voltage regulator' };
  const KIND_WORD = { d: 'd', diode: 'd', schottky: 'd', npn: 'npn', pnp: 'pnp', nmos: 'nmos', nfet: 'nmos', nch: 'nmos', nchannel: 'nmos', pmos: 'pmos', pfet: 'pmos', pch: 'pmos', pchannel: 'pmos',
    r: 'r', res: 'r', resistor: 'r', c: 'c', cap: 'c', capacitor: 'c', l: 'l', ind: 'l', inductor: 'l', led: 'led', ldr: 'ldr', photocell: 'ldr', photoresistor: 'ldr', asw: 'asw', analogswitch: 'asw',
    opamp: 'opamp', comp: 'comp', comparator: 'comp', vreg: 'vreg', regulator: 'vreg', ldo: 'vreg' };
  const FIRST = { r: 'r', c: 'c', l: 'l', asw: 'r', vreg: 'v' };       // (the kind's value, when the line gives a bare number: part ELKO100 c 100u)
  const AMP_DEF = { opamp: { gain: 1e5, gbw: 1e6, sr: 1e6, vos: 0, hi: 0.02, lo: 0.02, rout: 10, ilim: 0.02, iq: 1e-4 }, comp: { gain: 2e5, gbw: 6e7, sr: 1e7, vos: 0, hi: 0.02, lo: 0.02, rout: 10, ron: 50, ilim: 0.02, iq: 1e-4, oc: 0 } };
  const KEYS = {
    r: ['r'], c: ['c', 'esr', 'v0'], l: ['l', 'r', 'rs', 'isat'], led: ['vf', 'rs', 'color'], ldr: ['dark', 'bright', 'light'], asw: ['r'],
    opamp: ['gain', 'gbw', 'sr', 'vos', 'hi', 'lo', 'rout', 'ilim', 'iq'], comp: ['gain', 'gbw', 'sr', 'vos', 'hi', 'lo', 'rout', 'ron', 'ilim', 'iq', 'oc'], vreg: ['v', 'drop', 'ilim', 'iq', 'rout'],
    d: ['vf', 'is', 'n', 'rs'],
    q: ['hfe', 'vbe', 'is', 'bf', 'br', 'ikf', 'ise', 'ne', 'cje', 'cjc', 'cibo', 'cobo', 'ft', 'tf', 'tr'],
    m: ['vth', 'vto', 'rds', 'ron', 'gfs', 'ciss', 'coss', 'crss', 'vsd', 'lambda', 'kp', 'rd'],
  };
  // a diode from its figures: is= n= [rs=] as a SPICE model has them; or vf=volts@amps - once (a 1N4148's shape through
  // that point), twice (the junction through both: IS and N), three times (the highest current gives RS)
  function diodeFrom(f) {
    const notes = [];
    if (f.is > 0) return { is: +f.is, n: f.n > 0 ? +f.n : 1, rs: f.rs >= 0 ? +f.rs : 0, notes };
    const P = (f.vf || []).map(([v, i]) => [Math.abs(v), Math.abs(i)]).filter(([v, i]) => v > 0 && i > 0).sort((a, b) => a[1] - b[1]);
    if (!P.length) throw new Error('a diode needs vf=volts@amps (its forward voltage at a current; twice, at two currents, gives its curve) or is= n= rs=');
    if (P.length === 1) { const [v, i] = P[0], d = through(v, i, 1.752, Math.min(0.568, 0.1 * v / i)); notes.push('one forward voltage: the curve is a 1N4148\'s, moved through that point'); return { is: d.is, n: d.n, rs: d.rs, notes }; }
    const [v1, i1] = P[0], [v2, i2] = P[1]; let rs = f.rs >= 0 ? +f.rs : 0;
    let is = 0, n = 0;                       // i = IS (e^(vj / N Vt) - 1) through both: N from their ratio, IS from the first, round and round (the "- 1" matters for a Schottky)
    for (let k = 0; k < 40; k++) {
      n = (v2 - v1 - rs * (i2 - i1)) / (VT * Math.log((i2 + is) / (i1 + is)));
      if (!(n > 0.5 && n < 5)) throw new Error('these two forward voltages do not lie on a junction\'s curve (it would need N = ' + (+n).toFixed(2) + '): check them' + (rs ? ', or rs=' : ''));
      is = i1 / (ex((v1 - rs * i1) / (n * VT)) - 1);
    }
    if (P.length > 2 && !(f.rs >= 0)) { const [v3, i3] = P[P.length - 1], vj = n * VT * Math.log(i3 / is + 1); rs = Math.max(0, (v3 - vj) / i3); }
    return { is, n, rs, notes };
  }
  // a transistor from its figures: hfe=gain (bf), vbe=volts@amps (IS), cibo= / cobo= (the junctions' capacitances),
  // ft=hertz (the transit time), ikf= (where the gain bends) - or the SPICE model's own names, which win
  function bjtFrom(f) {
    const notes = [], m = { is: 1e-14, bf: 200, br: 1, ikf: 0, ise: 0, ne: 1.5, cje: 5e-12, cjc: 4e-12, tf: 4e-10, tr: 5e-8 };
    if (f.hfe > 0) m.bf = +f.hfe; else if (!(f.bf > 0)) notes.push('no hfe=: the gain is 200');
    if (f.vbe && f.vbe[0] > 0 && f.vbe[1] > 0) m.is = Math.abs(f.vbe[1]) / (ex(Math.abs(f.vbe[0]) / VT) - 1); else if (!(f.is > 0)) notes.push('no vbe=volts@amps: IS is 1e-14 A (0.65 V at 1 mA)');
    if (f.cibo > 0) m.cje = +f.cibo; if (f.cobo > 0) m.cjc = +f.cobo;
    if (f.ft > 0) m.tf = 1 / (2 * Math.PI * f.ft);
    for (const k of ['is', 'bf', 'br', 'ikf', 'ise', 'ne', 'cje', 'cjc', 'tf', 'tr']) if (f[k] > 0) m[k] = +f[k];
    m.notes = notes;
    return m;
  }
  // A PART'S LINE: NAME KIND key=value ...  ' where the figures are from
  //   AO3400A nmos vth=1.05 rds=0.018@10 rds=0.019@4.5 rds=0.024@2.5 gfs=33@5.7 ciss=630p coss=75p crss=50p vsd=0.7@1
  // Returns { name, kind, m (the model), fig (the figures as read), from, line } - or { error }.
  function definePart(line) {
    const cm = /('|\/\/)(.*)$/.exec(String(line)), code = cm ? line.slice(0, cm.index) : String(line), from = cm ? cm[2].trim() : '';
    const toks = code.trim().split(/[\s,]+/).filter(Boolean);
    const name = toks.shift() || '', kw = (toks.shift() || '').toLowerCase(), kind = KIND_WORD[kw];
    if (!/^[A-Za-z0-9][\w.+-]*$/.test(name) || !/[A-Za-z]/.test(name)) return { error: 'a part needs a name (part AO3400A nmos vth=1.05 rds=0.024@2.5 ...)' };
    if (!kind) return { error: `"${name}" needs its kind after its name: ${KINDS.join(', ')}` };
    const fam = kind === 'd' ? 'd' : kind === 'npn' || kind === 'pnp' ? 'q' : kind === 'nmos' || kind === 'pmos' ? 'm' : kind, fig = {}, simple = !'dqm'.includes(fam);
    for (const t of toks) {
      if (simple && FIRST[kind] && fig[FIRST[kind]] === undefined && !/=/.test(t)) { const v = num(t); if (Number.isNaN(v)) return { error: `${name}: can't read "${t}"` }; fig[FIRST[kind]] = v; continue; }
      if (simple && kind === 'led' && /^[a-z]+$/i.test(t) && !/=/.test(t)) { fig.color = t.toLowerCase(); continue; }
      if (simple && kind === 'comp' && /^oc$/i.test(t)) { fig.oc = 1; continue; }      // (an open-collector output: it only pulls down)
      const kv = /^([A-Za-z]\w*)=(.+)$/.exec(t); if (!kv) return { error: `${name}: "${t}" is not key=value` };
      let k = kv[1].toLowerCase(); if (k === 'ron' && fam === 'm') k = 'rds'; if (k === 'beta') k = 'hfe';
      if (!KEYS[fam].includes(k)) return { error: `${name}: ${KIND_SAYS[kind]} has no "${kv[1]}" (it takes ${KEYS[fam].join(', ')})` };
      if (simple) { if (k === 'color') { fig.color = kv[2].toLowerCase(); continue; }
        const db = /^([+-]?\d+\.?\d*)\s*dB$/i.exec(kv[2]), us = /^(.*?)\s*V\/[uµ]s$/i.exec(kv[2]);      // (v258-pre2: a gain in dB, a slew rate in V/us)
        const pc = /^(\d+\.?\d*)%$/.exec(kv[2]), v = db ? Math.pow(10, +db[1] / 20) : us ? num(us[1]) * 1e6 : pc ? +pc[1] / 100 : num(kv[2]); if (Number.isNaN(v)) return { error: `${name}: can't read "${t}"` }; fig[k === 'rs' && kind === 'l' ? 'r' : k] = v; continue; }
      const at = kv[2].split('@'), v = num(at[0]), c = at.length > 1 ? num(at[1]) : undefined;
      if (Number.isNaN(v) || (at.length > 1 && Number.isNaN(c)) || at.length > 2) return { error: `${name}: can't read "${t}"` };
      const pair = ['rds', 'vf', 'vsd', 'gfs', 'vbe'].includes(k);
      if (pair && k !== 'vf' && c === undefined) return { error: `${name}: ${k} needs where it was measured: ${k}=${at[0]}@${k === 'rds' ? 'gate volts' : 'amps'}` };
      if (k === 'rds' || k === 'vf') (fig[k] = fig[k] || []).push([v, c === undefined ? 0.01 : c]);     // (vf alone: at 10 mA, as the breadboard's d ... vf= is)
      else fig[k] = pair ? [v, c] : v;                                                                // (hfe=290@2m: the current is read and not used)
    }
    if (simple && (kind === 'opamp' || kind === 'comp')) return { name, kind, m: ampModel(kind, fig), fig, from, line: (name + ' ' + kind + ' ' + toks.join(' ')).trim() };
    if (simple && kind === 'vreg') return { name, kind, m: vregModel(fig), fig, from, line: (name + ' ' + kind + ' ' + toks.join(' ')).trim() };
    if (simple) { const need = { r: 'r', c: 'c', l: 'l' }[kind];
      if (need && !(fig[need] > 0)) return { error: `${name}: ${KIND_SAYS[kind]} needs its value (part ${name} ${kind} ${{ r: '10k', c: '100u', l: '1m' }[kind]} ...)` };
      return { name, kind, m: Object.assign({ notes: [] }, fig), fig, from, line: (name + ' ' + kind + ' ' + toks.join(' ')).trim() }; }
    try { return { name, kind, m: fam === 'd' ? diodeFrom(fig) : fam === 'q' ? bjtFrom(fig) : fetFrom(fig), fig, from, line: (name + ' ' + kind + ' ' + toks.join(' ')).trim() }; }
    catch (e) { return { error: name + ': ' + e.message }; }
  }
  // THE PARTS THE APP KNOWS, as such lines: each from the data sheet named, typical figures where the sheet has them
  const LIBRARY = [
    "2N7000  nmos vth=2.1  rds=1.2@10 rds=1.8@4.5 gfs=0.32@0.2 ciss=20p coss=11p crss=4p vsd=0.85@0.2   ' onsemi 2N7000/2N7002/NDS7002A (typical: VGS(th) at 1 mA; RDS(on) at 10 V 500 mA and 4.5 V 75 mA; C at VDS 25 V); the diode: Supertex 2N7000, 0.85 V at 0.2 A",
    "BS170   nmos vth=2.1  rds=1.2@10 gfs=0.32@0.2 ciss=24p coss=17p crss=7p                            ' onsemi (Fairchild) BS170/MMBF170 (typical: RDS(on) at 10 V 200 mA, gfs at 200 mA; C at VDS 10 V); the sheet gives no diode voltage",
    "BS250   pmos vth=-2.0 rds=3.5@-10 gfs=0.15@-0.2 ciss=60p coss=20p crss=5p vsd=-0.85@-0.12           ' General Semiconductor BS250 (typical: RDS(on) at -10 V -0.2 A, gm at -0.2 A, Ciss, VF at 0.12 A); Coss, Crss: Philips BS250. Makers differ much on this part (Philips: 9 ohms typical)",
    "IRLZ44N nmos vth=1.5  rds=0.022@10 rds=0.025@5 rds=0.035@4 ciss=1700p coss=400p crss=150p vsd=1.3@25 ' Infineon IRLZ44NPbF: the sheet gives MAXIMUM RDS(on) and VSD only, and VGS(th) as 1.0 .. 2.0 V (its middle is used); C at VDS 25 V",
    "AO3400A nmos vth=1.05 rds=0.018@10 rds=0.019@4.5 rds=0.024@2.5 gfs=33@5.7 ciss=630p coss=75p crss=50p vsd=0.7@1   ' Alpha & Omega AO3400A (typical; C at VDS 15 V)",
    "AO3401A pmos vth=-0.9 rds=0.041@-10 rds=0.047@-4.5 rds=0.060@-2.5 gfs=17@-4 ciss=645p coss=80p crss=55p vsd=-0.7@-1 ' Alpha & Omega AO3401A rev 3 (typical; C at VDS -15 V)",
  ];
  // (v258-pre2) THE OP-AMPS, COMPARATORS AND REGULATORS THE APP KNOWS: typical figures from the data sheet named. A comparator's gbw
  // and sr are not on its sheet: they are worked out from its response times - the time for its inner node to come from the rail
  // to the middle (3 V at a 5 V supply) at 5 mV overdrive (gbw) and with a large one (sr).
  LIBRARY.push(
    "LM358    opamp gain=100dB gbw=0.7M sr=0.3V/us vos=3m hi=1.5 lo=0.005 ilim=30m iq=0.35m rout=10   ' TI LM358 (typical, 5 V): Aol 100 dB, 0.7 MHz, 0.3 V/us, VIO 3 mV; it swings to VCC - 1.5 V and to 5 mV; 40 mA / 20 mA short-circuit; 0.7 mA for two",
    "MCP6002  opamp gain=112dB gbw=1M sr=0.6V/us vos=0 hi=0.015 lo=0.015 ilim=15m iq=0.1m rout=10   ' Microchip MCP6001/2/4 (typical): rail to rail in and out (within 25 mV at 10k, its maximum), 1 MHz, 0.6 V/us, Aol 112 dB, ISC 6 .. 23 mA, 100 uA",
    "LM393    comp oc gain=200k gbw=73M sr=10V/us vos=2m ron=62 iq=0.2m   ' TI LM393 (typical, 5 V): open collector, 200 V/mV, response 1.3 us at 5 mV overdrive and 0.3 us large signal, VOL 250 mV at 4 mA; 0.4 mA for two",
    "MCP6541  comp gain=200k gbw=1.2M sr=0.75V/us vos=1.5m hi=0.2 lo=0.2 rout=10 ilim=30m iq=0.6u   ' Microchip MCP6541 (typical, 5 V): push-pull, rail to rail out (VOH VDD - 0.2 V at 2 mA), 4 us propagation delay at 100 mV overdrive, 0.6 uA",
    "LM1117-3.3 vreg 3.3 drop=1.1 ilim=1.2 iq=5m rout=0.01   ' TI LM1117-3.3 (typical): dropout 1.1 V at 800 mA, current limit 1.2 A, ground current 5 mA, load regulation 1 mV",
    "AMS1117-3.3 vreg 3.3 drop=1.1 ilim=1.1 iq=5m rout=0.01   ' Advanced Monolithic Systems AMS1117-3.3 (typical): dropout 1.1 V at 1 A, current limit 1.1 A, quiescent 5 mA",
    "MCP1700-3.3 vreg 3.3 drop=0.178 ilim=0.4 iq=1.6u rout=0.1   ' Microchip MCP1700-3302 (typical): dropout 178 mV at 250 mA (250 mA its rating), short circuit 408 mA, 1.6 uA",
    "LM7805   vreg 5 drop=2 ilim=2.2 iq=5m rout=0.01   ' TI LM340 / LM7805 (typical): dropout 2 V at 1 A, peak current 2.2 A, quiescent 5 mA");
  const PARTS = {};                                       // by lower-case name: { name, kind, m, fig, from, line, builtin }
  for (const l of LIBRARY) { const p = definePart(l); if (p.error) throw new Error('BBParts.LIBRARY: ' + p.error); p.builtin = true; PARTS[p.name.toLowerCase()] = p; }
  const partByName = (name, defs) => { const k = String(name || '').toLowerCase(); return (defs && defs[k]) || PARTS[k] || null; };

  // ── device objects for the solvers ──
  // diode: a -> k. part: whatever the solver wants to remember (its part's index, or -1)
  const mkDiode = (a, k, model, part) => ({ t: 'd', a, k, m: model, part, v: 0, i: 0, g: 0, ok: false });
  // transistor: collector, base, emitter; pnp: the same equations with every voltage and current turned round
  const mkBjt = (c, b, e, pnp, model, part) => ({ t: 'q', c, b, e, s: pnp ? -1 : 1, m: model, part,
    vbe: 0, vbc: 0, ic: 0, ib: 0, gce: 0, gcc: 0, gbe: 0, gbc: 0, q0e: 0, q0c: 0, dt: 1, vcrit: VT * Math.log(VT / (Math.SQRT2 * model.is)), ok: false });
  // MOSFET (v239): drain, gate, source; p: -1 for a P-channel (every voltage and current turned round, as a PNP's).
  // Its body diode is a diode of its own beside it (fetBody): the solvers push both.
  const mkFet = (d, g, s, pmos, model, part) => ({ t: 'm', d, g, s, p: pmos ? -1 : 1, m: model, part,
    vgs: 0, vds: 0, id: 0, ig: 0, ich: 0, gds: 0, gdg: 0, gdd: 0, ggg: 0, ggd: 0, v0gs: 0, v0ds: 0, dt: Infinity, ok: false });
  const fetBody = (d, s, pmos, model, part) => pmos ? mkDiode(d, s, model.body, part) : mkDiode(s, d, model.body, part);   // (N: anode at the source)
  // (v258-pre1; Chip, 20 Dec 2026: the phototransistor is supported - "yes") A PHOTOTRANSISTOR: collector c, emitter e, its light from
  // an LED of the same circuit (li: that LED's device's place among the devices - its current, times ctr, is the collector's
  // current) or from a level of light (iph amps at full light, times light). The current comes down to nothing as the
  // collector comes down to the emitter - tanh(vce / 0.1 V): 96% at 0.2 V, as a transistor saturates - and turned round it
  // conducts a hundredth as much. Instant (a real one takes some microseconds). The LED's current is taken at each round of
  // Newton's method, so an LED and its phototransistor settle together.
  const PH_VS = 0.1;
  const mkPhoto = (c, e, li, ctr, iph, part) => ({ t: 'p', c, e, li, ctr, iph, part, vce: 0, i: 0, g: 0, iset: 0, ok: false });
  const photoSet = (devs, d) => d.li >= 0 && devs[d.li] ? d.ctr * Math.max(0, devs[d.li].i) : d.iph;
  function photoAt(iset, v, o) { const s = v >= 0 ? 1 : 0.01, t = Math.tanh(v / PH_VS); o.i = s * iset * t + GMIN * v; o.g = s * iset * (1 - t * t) / PH_VS + GMIN; return o; }
  // as the windows show it: st 'off' | 'on' | 'sat' (the collector come down to where its current falls short), i amps into the collector
  // ── (v258-pre2) OP-AMPS, COMPARATORS, VOLTAGE REGULATORS ──
  // Chip, 20 Dec 2026, 02:23: "Yes, lets do the comparator and vreg, too." - and what he was told: "a built-in part - out = gain x
  // (in+ - in-), held between its supply rails, rolled off by a gain-bandwidth figure and a slew rate; a few values (gain, GBW, slew,
  // offset, how near the rails it swings) so common parts go by name as the FETs do; a COMPARATOR is nearly the same with no
  // roll-off; a REGULATOR is another, simpler model (a fixed output while the input is high enough, dropout, a current limit)".
  // THE OP-AMP (and the comparator) is the usual macro-model: an inner node behind a transconductance - gm (in+ - in- + vos) into
  // 1 ohm and a capacitance Cint (an unknown of its own: the solvers give each one a hidden node, ~ID.int, so it is kept and taken
  // back as the voltages are) - so its gain at DC is gain, its pole is at gbw / gain (one pole: the gain-bandwidth product holds),
  // and the transconductor's current is limited to sr x Cint, which is its slew rate. The inner node is held within half a volt of
  // the rails (a real one's inner stage cannot swing far past them, so it comes out of saturation as one does). The output is that
  // node clamped smoothly between the rails less hi and lo (how near each it swings), behind rout, its current limited to ilim; it
  // is drawn from vcc while it sources and goes into vee while it sinks, and iq flows from vcc to vee. The inputs take no current.
  // A COMPARATOR is the same with no compensation: its gbw and sr stand for its response times (a small overdrive's and a large
  // one's). An OPEN-COLLECTOR one (oc) only pulls its output down, through ron, while in+ is below in-.
  // THE REGULATOR: its output is held at v above its gnd while its input is more than drop above that (else input less drop), behind
  // rout, its current limited to ilim (it only sources: it sinks a thousandth as well); iq flows from in to gnd. Instant.
  function ampModel(kind, f) {
    const m = Object.assign({ kind, notes: [] }, AMP_DEF[kind]); for (const k in f) if (k in m || k === 'oc') m[k] = +f[k];
    m.a0 = Math.max(1, m.gain); m.cint = m.a0 / (2 * Math.PI * Math.max(1, m.gbw)); m.isat = Math.max(1e-9, m.sr) * m.cint; m.oc = m.oc ? 1 : 0;
    return m;
  }
  function vregModel(f) { const m = Object.assign({ kind: 'vreg', notes: [], v: 3.3, drop: 0.3, ilim: 0.5, iq: 1e-3, rout: 0.05 }, f); for (const k of ['v', 'drop', 'ilim', 'iq', 'rout']) m[k] = +m[k]; m.ilim = Math.max(1e-6, m.ilim); m.rout = Math.max(1e-4, m.rout); return m; }
  const SP = (y, s) => y > 30 * s ? y : y < -30 * s ? s * Math.exp(y / s) : s * Math.log1p(Math.exp(y / s));      // (a smooth max(0, y))
  // the currents leaving an op-amp's / comparator's terminals [in+, in-, out, vcc, vee, inner] at the voltages v, into o
  function ampI(d, v, o) {
    const m = d.m, vp = v[0], vn = v[1], vo = v[2], vh = v[3], vl = v[4], vi = v[5], vd = vp - vn + m.vos;
    const ig = m.isat * Math.tanh(m.a0 * vd / m.isat), ic = d.h === Infinity ? 0 : m.cint * (vi - d.vi0) / d.h;
    const lo = vl + m.lo, hi = Math.max(lo, vh - m.hi), held = 1e6 * (SP(vi - hi - 0.5, 0.01) - SP(lo - 0.5 - vi, 0.01));      // (the inner node held near the rails)
    o[5] = vi + ic - ig + held;
    let iload;
    if (m.oc) { const on = 1 / (1 + Math.exp((vi - (lo + hi) / 2) / 0.05)); iload = -(vo - vl) * on / Math.max(1e-3, m.ron) - GMIN * vo; }
    else { const f = lo + SP(vi - lo, 0.02) - SP(vi - hi, 0.02), x = (f - vo) / m.rout; iload = m.ilim * Math.tanh(x / m.ilim) + 1e-4 * (f - vo); }      // (past its limit, 10k)
    const src = SP(iload, 1e-6);
    o[2] = -iload; o[3] = src + m.iq; o[4] = iload - src - m.iq; o[0] = 0; o[1] = 0;
  }
  // a regulator's [in, out, gnd]
  function vregI(d, v, o) {
    const m = d.m, vin = v[0], vo = v[1], vg = v[2], top = vin - vg - m.drop, vt = vg + top - SP(top - m.v, 0.01);      // (the smaller of v and in - drop)
    const x = (vt - vo) / m.rout, iload = m.ilim * Math.tanh(SP(x, 0.01 * m.ilim) / m.ilim) + 1e-4 * (vt - vo), src = SP(iload, 1e-6);
    o[1] = -iload; o[0] = src + m.iq; o[2] = iload - src - m.iq;
  }
  // a general device of several terminals (T: their nodes), its currents f(d, v, o) and their slopes by small steps (J, by rows)
  const gV = (d, x) => { for (let k = 0; k < d.T.length; k++) d.v[k] = V(x, d.T[k]); };
  function gEval(d) {
    const n = d.T.length, f = d.t === 'a' ? ampI : vregI, w = d.w || (d.w = new Array(n).fill(0)), u = d.u || (d.u = new Array(n).fill(0));      // (plain arrays: the P1's solver copies its circuit as JSON)
    f(d, d.v, d.i);
    for (let b = 0; b < n; b++) { const h = 1e-6 * Math.max(1, Math.abs(d.v[b])); for (let k = 0; k < n; k++) u[k] = d.v[k]; u[b] += h; f(d, u, w); for (let a = 0; a < n; a++) d.J[a * n + b] = (w[a] - d.i[a]) / h; }
  }
  const Z = n => new Array(n).fill(0);
  const mkAmp = (P, N, O, H, L, I, model, part) => ({ t: 'a', T: [P, N, O, H, L, I], m: model, part, v: Z(6), i: Z(6), J: Z(36), vi0: 0, h: Infinity, ok: false });
  const mkVreg = (IN, OUT, G, model, part) => ({ t: 'g', T: [IN, OUT, G], m: model, part, v: Z(3), i: Z(3), J: Z(9), ok: false });
  // as the windows show them
  function ampView(model, v) { const d = { m: model, h: Infinity, vi0: 0 }, o = Z(6); ampI(d, v, o); const lo = v[4] + model.lo, hi = v[3] - model.hi; if (model.kind === 'comp') { const up = v[0] - v[1] + model.vos > 0; return { i: -o[2], st: model.oc ? (up ? 'off' : 'on (low)') : up ? 'high' : 'low' }; }      // (v258-pre2: a comparator says which way it has gone, not 'linear' under a load)
    return { i: -o[2], st: v[2] >= hi - 0.03 ? 'high' : v[2] <= lo + 0.03 ? 'low' : 'linear' }; }
  function vregView(model, v) { const o = Z(3); vregI({ m: model }, v, o); const lim = -o[1] > 0.98 * model.ilim; return { i: -o[1], st: lim ? 'current limit' : v[0] - v[2] - model.drop < model.v - 0.005 ? 'dropout' : 'regulating' }; }
  function photoView(iset, vce) { const o = photoAt(iset, vce, { i: 0, g: 0 }); return { st: iset < 1e-7 ? 'off' : o.i < 0.9 * iset ? 'sat' : 'on', i: o.i, iset }; }
  const FT = { i: 0, gm: 0, gd: 0 };
  // a MOSFET's currents into drain and gate (the channel's, and its three capacitances' over dt) and their slopes, at d.vgs / d.vds
  function fetLin(d) {
    const m = d.m, k = d.dt === Infinity ? 0 : 1 / d.dt, cgs = m.cgs * k, cgd = m.cgd * k, cds = m.cds * k, dgs = d.vgs - d.v0gs, dds = d.vds - d.v0ds;
    fetAt(m, d.vgs, d.vds, FT);
    d.ich = FT.i; d.gds = FT.gd;
    d.id = FT.i + cgd * (dds - dgs) + cds * dds; d.ig = cgs * dgs + cgd * (dgs - dds) + GMIN * d.vgs;
    d.gdg = FT.gm - cgd; d.gdd = FT.gd + cgd + cds; d.ggg = cgs + cgd + GMIN; d.ggd = -cgd;
  }
  const T = { ic: 0, ib: 0, qbe: 0, qbc: 0 }, T2 = { ic: 0, ib: 0, qbe: 0, qbc: 0 }, D = { i: 0, g: 0 };
  // a transistor's total currents (with its charges' currents over dt) and their slopes, at d.vbe / d.vbc
  function bjtLin(d) {
    const m = d.m, h = 1e-6, dt = d.dt;
    bjtAt(m, d.vbe, d.vbc, T);
    const ic = T.ic - (T.qbc - d.q0c) / dt, ib = T.ib + (T.qbe - d.q0e + T.qbc - d.q0c) / dt;
    bjtAt(m, d.vbe + h, d.vbc, T2);
    d.gce = (T2.ic - (T2.qbc - d.q0c) / dt - ic) / h; d.gbe = (T2.ib + (T2.qbe - d.q0e + T2.qbc - d.q0c) / dt - ib) / h;
    bjtAt(m, d.vbe, d.vbc + h, T2);
    d.gcc = (T2.ic - (T2.qbc - d.q0c) / dt - ic) / h; d.gbc = (T2.ib + (T2.qbe - d.q0e + T2.qbc - d.q0c) / dt - ib) / h;
    d.ic = ic; d.ib = ib;
  }
  // start a step: every device's tangent at the voltages x0 the step starts from; dt: the step's seconds - or none
  // (0, or the solvers' 1 ps "settle" step): the charges are left out, the devices are where they would rest. A
  // junction found far above where one can be (a circuit just built, every node at 0 V) starts its tangent at vcrit:
  // from 3 V Newton's method comes down 26 mV a round.
  function prep(devs, x0, dt) {
    const dc = !(dt > 2e-12);
    for (const d of devs) {
      if (d.t === 'd') { d.v = V(x0, d.a) - V(x0, d.k); diodeAt(d.m, d.v, D); d.i = D.i; d.g = D.g; }
      else if (d.t === 'p') { d.vce = V(x0, d.c) - V(x0, d.e); d.iset = photoSet(devs, d); photoAt(d.iset, d.vce, D); d.i = D.i; d.g = D.g; }
      else if (d.t === 'a' || d.t === 'g') { gV(d, x0); if (d.t === 'a') { d.h = dc ? Infinity : dt; d.vi0 = d.v[5]; } gEval(d); d.ok = false; continue; }
      else if (d.t === 'm') {
        d.vgs = d.p * (V(x0, d.g) - V(x0, d.s)); d.vds = d.p * (V(x0, d.d) - V(x0, d.s)); d.dt = dc ? Infinity : dt; d.v0gs = d.vgs; d.v0ds = d.vds;
        fetLin(d);
      } else {
        d.vbe = d.s * (V(x0, d.b) - V(x0, d.e)); d.vbc = d.s * (V(x0, d.b) - V(x0, d.c)); d.dt = dc ? Infinity : dt;
        bjtAt(d.m, d.vbe, d.vbc, T); d.q0e = T.qbe; d.q0c = T.qbc;
        if (d.vbe > d.vcrit) d.vbe = d.vcrit; if (d.vbc > d.vcrit) d.vbc = d.vcrit;
        bjtLin(d);
      }
      d.ok = false;
      if (d.t === 'd' || d.t === 'p') { d.g0 = d.g; d.i0 = d.i; } else if (d.t === 'm') { d.g0 = d.gds; d.i0 = d.ich; } else { d.g0 = d.gce; d.i0 = d.ic; }
    }
  }
  // after a step's solve: did a device switch in it - its slope four times what it was when the step began (or a
  // quarter), with more than 20 uA flowing before or after? (A diode taking over an inductor's current, a transistor
  // turning off: what follows is fast, and the solvers take short steps and backward Euler's for a moment.)
  function switched(devs) {
    for (const d of devs) {
      if (d.t === 'a' || d.t === 'g') continue;
      const g = d.t === 'd' || d.t === 'p' ? d.g : d.t === 'm' ? d.gds : d.gce, i = d.t === 'd' || d.t === 'p' ? d.i : d.t === 'm' ? d.ich : d.ic;
      if (Math.max(Math.abs(i), Math.abs(d.i0)) > 2e-5 && (Math.abs(g) > 4 * Math.abs(d.g0) || Math.abs(d.g0) > 4 * Math.abs(g))) return true;
    }
    return false;
  }
  // g x (V(p) - V(m)) leaving node `row`
  function vc(G, I, n, row, p, m, g) {
    if (row < 0) return;
    if (p >= 0) G[row * n + p] += g; else I[row] -= g * fix(p);
    if (m >= 0) G[row * n + m] -= g; else I[row] += g * fix(m);
  }
  // the devices' tangents into G / I
  function stamp(devs, G, I, n) {
    for (const d of devs) {
      if (d.t === 'd') {
        const i0 = d.i - d.g * d.v;                       // the current from a to k: g (Va - Vk) + i0
        vc(G, I, n, d.a, d.a, d.k, d.g); vc(G, I, n, d.k, d.k, d.a, d.g);
        if (d.a >= 0) I[d.a] -= i0; if (d.k >= 0) I[d.k] += i0;
      } else if (d.t === 'a' || d.t === 'g') {      // (leaving node a: i_a + sum of J_ab (v_b - v0_b))
        const T = d.T, n2 = T.length;
        for (let a = 0; a < n2; a++) { const ra = T[a]; if (ra < 0) continue; let c0 = d.i[a];
          for (let b = 0; b < n2; b++) { const j = d.J[a * n2 + b]; if (!j) continue; c0 -= j * d.v[b]; const rb = T[b]; if (rb >= 0) G[ra * n + rb] += j; else c0 += j * fix(rb); }
          I[ra] -= c0; }
      } else if (d.t === 'p') {
        const i0 = d.i - d.g * d.vce;                     // the current from c to e: g (Vc - Ve) + i0
        vc(G, I, n, d.c, d.c, d.e, d.g); vc(G, I, n, d.e, d.e, d.c, d.g);
        if (d.c >= 0) I[d.c] -= i0; if (d.e >= 0) I[d.e] += i0;
      } else if (d.t === 'm') {
        // into the drain: gdg (Vg - Vs) + gdd (Vd - Vs) + p (id - gdg vgs - gdd vds); the gate alike; the source the rest
        const p = d.p, c0 = p * (d.id - d.gdg * d.vgs - d.gdd * d.vds), b0 = p * (d.ig - d.ggg * d.vgs - d.ggd * d.vds);
        vc(G, I, n, d.d, d.g, d.s, d.gdg); vc(G, I, n, d.d, d.d, d.s, d.gdd); if (d.d >= 0) I[d.d] -= c0;
        vc(G, I, n, d.g, d.g, d.s, d.ggg); vc(G, I, n, d.g, d.d, d.s, d.ggd); if (d.g >= 0) I[d.g] -= b0;
        vc(G, I, n, d.s, d.g, d.s, -(d.gdg + d.ggg)); vc(G, I, n, d.s, d.d, d.s, -(d.gdd + d.ggd)); if (d.s >= 0) I[d.s] += c0 + b0;
      } else {
        // into the collector: gce (Vb - Ve) + gcc (Vb - Vc) + s (ic - gce vbe - gcc vbc); the base alike; the emitter the rest
        const s = d.s, c0 = s * (d.ic - d.gce * d.vbe - d.gcc * d.vbc), b0 = s * (d.ib - d.gbe * d.vbe - d.gbc * d.vbc);
        vc(G, I, n, d.c, d.b, d.e, d.gce); vc(G, I, n, d.c, d.b, d.c, d.gcc); if (d.c >= 0) I[d.c] -= c0;
        vc(G, I, n, d.b, d.b, d.e, d.gbe); vc(G, I, n, d.b, d.b, d.c, d.gbc); if (d.b >= 0) I[d.b] -= b0;
        vc(G, I, n, d.e, d.b, d.e, -(d.gce + d.gbe)); vc(G, I, n, d.e, d.b, d.c, -(d.gcc + d.gbc)); if (d.e >= 0) I[d.e] += c0 + b0;
      }
    }
  }
  // after a solve: each device at the new voltages x. True when every device's current there is what its tangent
  // said (the round's answer stands); the tangents are moved to the new voltages (limited) either way.
  function update(devs, x) {
    let all = true;
    for (const d of devs) {
      if (d.t === 'd') {
        let v = V(x, d.a) - V(x, d.k); const lin = d.i + d.g * (v - d.v);
        let lim = false; if (v > d.v + 0.3 && v > 0.25) { v = Math.max(d.v + 0.3, 0.25); lim = true; }
        diodeAt(d.m, v, D);
        d.ok = !lim && Math.abs(D.i - lin) <= 1e-9 + 1e-6 * Math.abs(D.i);
        d.v = v; d.i = D.i; d.g = D.g;
      } else if (d.t === 'a' || d.t === 'g') {
        const n2 = d.T.length, lin = d.w2 || (d.w2 = Z(n2)), nv = d.u2 || (d.u2 = Z(n2));
        for (let k = 0; k < n2; k++) nv[k] = V(x, d.T[k]);
        for (let a = 0; a < n2; a++) { let s2 = d.i[a]; for (let b = 0; b < n2; b++) s2 += d.J[a * n2 + b] * (nv[b] - d.v[b]); lin[a] = s2; }
        // (its output stage and its inner node swing between the rails and are flat beyond them: a round that throws one far is taken in
        // steps - its next tangent is where it would be a fifth of the way across the rails on - so a loop closed around it is found)
        let lim = false; const span = d.t === 'a' ? Math.max(0.25, Math.abs(d.v[3] - d.v[4])) : 2.5;
        for (const k of d.t === 'a' ? [2, 5] : [1]) { const st = 0.2 * span; if (nv[k] > d.v[k] + st) { nv[k] = d.v[k] + st; lim = true; } else if (nv[k] < d.v[k] - st) { nv[k] = d.v[k] - st; lim = true; } }
        if (d.t === 'g') { const top = nv[0] - nv[2] - d.m.drop, vt = nv[2] + top - SP(top - d.m.v, 0.01);      // (a regulator's output across the point it holds: taken to that point - its tangent there is its own)
          if ((d.v[1] - vt) * (nv[1] - vt) < 0 && Math.abs(d.v[1] - vt) > 0.05 * d.m.ilim * d.m.rout + 1e-3) {      // (v258-pre2: only from afar - near its knee, unloaded, the snap went back and forth for ever)
          nv[1] = vt - 0.01 * d.m.ilim * d.m.rout; lim = true; } }
        for (let k = 0; k < n2; k++) d.v[k] = nv[k]; gEval(d); d.ok = !lim;
        for (let a = 0; a < n2; a++) if (Math.abs(d.i[a] - lin[a]) > 1e-9 + 1e-6 * Math.abs(d.i[a])) { d.ok = false; break; }
      } else if (d.t === 'p') {
        // (its current is nearly flat above the saturation - the tangent there says "the same current at any voltage", and a solve
        // with it throws the collector volts away: so a round moves vce by half of what it is at most, as a junction's is limited)
        let v = V(x, d.c) - V(x, d.e); const lin = d.i + d.g * (v - d.vce), is2 = photoSet(devs, d), lm = Math.max(0.2, 0.5 * Math.abs(d.vce));
        let lim = false; if (v < d.vce - lm) { v = d.vce - lm; lim = true; } else if (v > d.vce + lm) { v = d.vce + lm; lim = true; }
        photoAt(is2, v, D);
        d.ok = !lim && Math.abs(D.i - lin) <= 1e-9 + 1e-6 * Math.abs(D.i) && Math.abs(is2 - d.iset) <= 1e-10 + 1e-6 * is2;
        d.vce = v; d.i = D.i; d.g = D.g; d.iset = is2;
      } else if (d.t === 'm') {
        let vgs = d.p * (V(x, d.g) - V(x, d.s)); const vds = d.p * (V(x, d.d) - V(x, d.s));
        const li = d.id + d.gdg * (vgs - d.vgs) + d.gdd * (vds - d.vds), lg = d.ig + d.ggg * (vgs - d.vgs) + d.ggd * (vds - d.vds);
        let lim = false; if (Math.abs(vgs - d.vgs) > 4) { vgs = d.vgs + (vgs > d.vgs ? 4 : -4); lim = true; }      // (a gate thrown far in one round: in steps)
        d.vgs = vgs; d.vds = vds; fetLin(d);
        d.ok = !lim && Math.abs(d.id - li) <= 1e-9 + 1e-6 * Math.abs(d.id) && Math.abs(d.ig - lg) <= 1e-10 + 1e-6 * Math.abs(d.ig);
      } else {
        const vbe = d.s * (V(x, d.b) - V(x, d.e)), vbc = d.s * (V(x, d.b) - V(x, d.c));
        const lc = d.ic + d.gce * (vbe - d.vbe) + d.gcc * (vbc - d.vbc), lb = d.ib + d.gbe * (vbe - d.vbe) + d.gbc * (vbc - d.vbc);
        const le = pnjlim(vbe, d.vbe, VT, d.vcrit), lcc = pnjlim(vbc, d.vbc, VT, d.vcrit), lim = le !== vbe || lcc !== vbc;
        d.vbe = le; d.vbc = lcc; bjtLin(d);
        d.ok = !lim && Math.abs(d.ic - lc) <= 1e-9 + 1e-6 * Math.abs(d.ic) && Math.abs(d.ib - lb) <= 1e-10 + 1e-6 * Math.abs(d.ib);
      }
      if (!d.ok) all = false;
    }
    return all;
  }
  // a diode's current at the voltages x (for an LED's glow)
  const diodeI = (d, x) => diodeAt(d.m, V(x, d.a) - V(x, d.k), D).i;
  // a transistor as the window shows it, from its three voltages: st 'off' | 'on' | 'sat', i (collector), ib (base):
  // amps as they flow into an NPN / out of a PNP. Saturated: the collector's junction conducting forward (0.45 V).
  function bjtView(model, pnp, vc_, vb, ve) {
    const s = pnp ? -1 : 1, vbe = s * (vb - ve), vbc = s * (vb - vc_); bjtAt(model, vbe, vbc, T);
    const st = Math.abs(T.ic) < 1e-6 && T.ib < 1e-7 ? 'off' : vbc > 0.45 ? 'sat' : 'on';
    return { st, i: T.ic, ib: T.ib, hfe: T.ib > 1e-12 ? T.ic / T.ib : 0 };
  }
  // a MOSFET as the window shows it, from its three voltages: st 'off' | 'on' (switched on: a resistance, ron ohms) |
  // 'lim' (it limits the current: the gate is not driven far enough for this load) | 'rev' (its body diode conducts);
  // i: amps from drain to source through the channel (an N-channel's; a P-channel's from source to drain)
  function fetView(model, pmos, vd, vg, vs) {
    const p = pmos ? -1 : 1, vgs = p * (vg - vs), vds = p * (vd - vs); fetAt(model, vgs, vds, FT);
    const on = vgs > model.vto, st = !on ? (vds < -0.45 ? 'rev' : 'off') : Math.abs(vds) - Math.abs(FT.i) * (model.rd || 0) < vgs - model.vto - 1e-9 || Math.abs(FT.i) < 1e-7 ? 'on' : 'lim';
    return { st, i: FT.i, vgs, vds, ron: on ? fetRon(model, vgs) : null };
  }
  // the parts known by name: the app's own, then a program's (defs, from its block's part lines) - for a window's list, an AI
  const partsList = defs => Object.values(Object.assign({}, PARTS, defs || {})).map(p => ({ name: p.name, kind: p.kind, builtin: !!p.builtin, line: p.line, from: p.from, notes: (p.m && p.m.notes) || [] }));
  for (const [k, m] of Object.entries(DIODES)) if (k !== 'schottky') PARTS[k] = { name: k.toUpperCase(), kind: 'd', m, fig: null, from: 'the usual SPICE model', line: '', builtin: true };
  PARTS['2n3904'] = { name: '2N3904', kind: 'npn', m: BJTS['2N3904'], fig: null, from: 'the usual SPICE model', line: '', builtin: true };
  PARTS['2n3906'] = { name: '2N3906', kind: 'pnp', m: BJTS['2N3906'], fig: null, from: 'the usual SPICE model', line: '', builtin: true };
  const BBParts = { VT, DIODES, BJTS, CLAMP, partDiode, led, byVf, through, diodeAt, bjtAt, bjtModel, mkDiode, mkBjt, prep, stamp, update, switched, diodeI, bjtView,
    fetAt, fetRon, fetFrom, fetView, mkFet, fetBody, diodeFrom, bjtFrom, definePart, partByName, partsList, PARTS, LIBRARY, KINDS, KIND_WORD, num, mkPhoto, photoView,
    mkAmp, mkVreg, ampModel, vregModel, ampView, vregView, AMP_DEF };

  // ── LISTEN: THE ONE RECORDER (v242; Chip, 9 Dec 2026: "The Listener module seems like it's full of caveats. Is there
  // a way to generalize its approach for I/O pins?"). Listen plays a pin's or a node's VOLTAGE as a speaker's filter
  // would leave it. Whatever sets a voltage says so here - note(key, seconds, volts): "from this second on it is at
  // this many volts" - a plain pin's change, a smart pin's edges or its share of the time high, a DAC's level, a
  // breadboard node at each of the solver's steps. It is added up in 1/48000 s boxes (each box the mean voltage over
  // its time), the last 12 s kept. key: a pin's number, or a node's name as a string. A source is followed only from
  // its 16th change (one that is set once, or blinks, costs nothing); a pin's boxes are 16 bits over 0..3.3 V
  // (1.1 MB a pin), a node's are floats (it may be at 24 V). Both chips' threads use this one (it is here because
  // both load this file). A time before the last one noted: from there again (a solver's step retaken).
  function listenRec(opt) {
    const RATE = (opt && opt.rate) || 48000, RING = RATE * ((opt && opt.seconds) || 12), WAIT = 15, PK = 65535 / 3.3;
    let pins = [], nodes = new Map(), cnt = new Map();
    const upTo = (a, sec) => {
      if (sec <= a.t) { if (sec < a.t) { a.t = sec; a.bin = Math.floor(sec * RATE); a.acc = a.lv * (sec - a.bin / RATE); if (a.bin < a.from) a.from = a.bin; } return; }
      let t = a.t; const lv = a.lv, k = a.k;
      if (sec - t > RING / RATE + 0.5) { a.buf.fill(k ? Math.max(0, Math.min(65535, Math.round(lv * k))) : lv); a.bin = Math.floor(sec * RATE); a.acc = lv * (sec - a.bin / RATE); a.t = sec; return; }
      for (;;) { const bEnd = (a.bin + 1) / RATE;
        if (sec < bEnd) { a.acc += lv * (sec - t); break; }
        a.acc += lv * (bEnd - t); const m = a.acc * RATE; a.buf[a.bin % RING] = k ? (m <= 0 ? 0 : m >= 3.3 ? 65535 : Math.round(m * k)) : m; a.acc = 0; a.bin++; t = bEnd; }
      a.t = sec;
    };
    const get = key => typeof key === 'number' ? pins[key] : nodes.get(key);
    function note(key, sec, v) {
      let a = typeof key === 'number' ? pins[key] : nodes.get(key);
      if (!a) {
        const c = cnt.get(key); if (c === undefined) { cnt.set(key, { n: 0, v }); return; }
        if (v === c.v) return; c.v = v; if (++c.n < WAIT) return;
        const pin = typeof key === 'number';
        if (!pin && nodes.size >= 24) return;      // (at most 24 nodes followed: 2.3 MB each)
        a = { buf: pin ? new Uint16Array(RING) : new Float32Array(RING), k: pin ? PK : 0, bin: Math.floor(sec * RATE), acc: 0, t: sec, lv: v, n: 0, from: 0 };
        a.from = a.bin; a.acc = 0; a.t = a.bin / RATE; a.lv = 0; upTo(a, sec); a.lv = v;
        if (pin) pins[key] = a; else nodes.set(key, a); return;
      }
      upTo(a, sec); if (v !== a.lv) { a.lv = v; a.n++; }
    }
    // the sources followed: [[key, changes]]
    const list = () => { const out = []; pins.forEach((a, q) => { if (a) out.push([q, a.n + WAIT]); }); for (const [k, a] of nodes) out.push([k, a.n + WAIT]); return out; };
    // one source's boxes up to nowSec: { key, buf (volts, a Float32Array), rate, seconds, changes } or { key, none: true }
    function answer(key, seconds, nowSec) {
      const a = get(key); if (!a) return { key, none: true };
      upTo(a, Math.max(a.t, nowSec));
      const n = Math.max(0, Math.min(a.bin - a.from, RING, Math.round((+seconds || 2) * RATE))), buf = new Float32Array(n), k = a.k;
      for (let i = 0; i < n; i++) { const x = a.buf[(a.bin - n + i) % RING]; buf[i] = k ? x / k : x; }
      return { key, buf, rate: RATE, seconds: n / RATE, changes: a.n + WAIT };
    }
    const reset = () => { pins = []; nodes = new Map(); cnt = new Map(); };
    return { note, list, answer, reset, rate: RATE };
  }
  BBParts.listenRec = listenRec;
  if (typeof module !== 'undefined' && module.exports) module.exports = BBParts;
  root.BBParts = BBParts;
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : this);
