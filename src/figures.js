// ─────────────────────────────────────────────────────────────────────────────
//  INTERLOPERS (called Figures until v221; the file, the api window.spin2figures and the storage keys keep that word).
//  v218; an experiment of 25 Nov 2026 that Chip kept, which became snakes, looters and hippos.
//
//  A transparent SVG layer over the editor; clicks and typing go straight through. Nothing here ever changes the
//  text: a piece that is "taken", "eaten" or "smashed" is simply left undrawn by the editor (ed.hiddenRanges), and
//  the first keystroke - or any button - brings every one back. A PIECE is a run of text with no space in it.
//    SNAKES   thirty: in over any edge, from word to word, coiling round one (passing BEHIND its letters) or
//             swallowing it whole, swelling as it goes, and leaving slowly with the lump; one snake to a word.
//    LOOTERS  fifteen, six in pajama pants: in from a side at a run, a word scooped up in stride and carried off at
//             its own angle (big ones are a struggle; a quarter are kicked to bits); they sidestep a hippo if they
//             notice it in time.
//    HIPPOS   three, each crossing with its own pace and face: a trot along a line, chomping about half the words at
//             mouth height and barging aside those above and below; now and then one stops and sprays. One snake in
//             three that it meets it bites, shakes and throws; a looter in its way is flung and his word bursts.
//             In "All three" they wait ten seconds. Whatever has landed on the page gets thrown again, then fades.
//  They come out after a while without typing (two minutes unless set otherwise) and leave when nothing is left.
//  The control is the last row of the Styles window: Interlopers (None / Snakes / Looters / Hippos / All three),
//  "after" (5 seconds .. 10 minutes) and "Come out now". None is the default. localStorage: spin2.figures,
//  spin2.figures.idle.
//  (v221-pre16: the cats and people the looters were first made from are gone from this file - their states, poses,
//  hops and meetings; about 9 KB. They are in git at v220.)
// ─────────────────────────────────────────────────────────────────────────────
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (tag, attrs, parent) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (parent) parent.appendChild(n); return n; };
  const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // a two-part limb hanging down from (px,py): the upper part turns at the body, the lower at the knee / elbow
  function limb(parent, px, py, l1, l2, w, color, end) {
    const a = mk('g', {}, parent); mk('line', { x1: 0, y1: 0, x2: 0, y2: l1, stroke: color, 'stroke-width': w, 'stroke-linecap': 'round' }, a);
    const b = mk('g', {}, a); mk('line', { x1: 0, y1: 0, x2: 0, y2: l2, stroke: color, 'stroke-width': w * 0.9, 'stroke-linecap': 'round' }, b);
    if (end) end(b, l2);
    return { a, b, px, py, l1 };
  }
  const setLimb = (L, t, s) => { L.a.setAttribute('transform', `translate(${L.px},${L.py}) rotate(${t.toFixed(1)})`); L.b.setAttribute('transform', `translate(0,${L.l1}) rotate(${s.toFixed(1)})`); };

  // poses: angles in degrees for a figure facing right (a negative angle swings a limb forward), smoothed toward each frame
  const REST = { y: 0, lean: 0, tF: 0, sF: 0, tB: 0, sB: 0, aF: 8, eF: -10, aB: -8, eB: -10, turn: 1, headTilt: 0 };
  // (v222-pre3; Chip: "The looters need to move at the same rate they are running. When their feet are on the ground, they
  // are slipping a bit. It doesn't look believable.") The legs swung as two sine waves, which only roughly matched the
  // ground going by, and were eased toward their angles besides - so a planted foot drifted. Now, running, each foot is
  // PUT where it has to be and the hip and knee are worked out from that (as the hippos' are): for RUN_ST of each
  // stride a foot is on the ground and goes back under him exactly as fast as he goes forward - it does not move on
  // the page - then it is picked up, tucked and carried through to the front. Between one foot leaving and the other
  // landing he is in the air. The stride's length comes from the same number that turns distance into the gait's
  // phase (K.stride), so it holds at any speed, loaded or not.
  const ARM1 = 7, ARM2 = 6.6,      /* (v222-pre12; Chip: "Can you make the looters arms longer? They need to look better when they run." They were 5 and 4.6: the hands ended at the waist. Now the hand hangs to mid-thigh, as a person's does.) */ RUN_ST = 0.3, LEG1 = 10.5, LEG2 = 9.9, UP = LEG1 + LEG2 - 13.6;      /* (v222-pre5; Chip: "Their legs need to be about 50% longer. They are too short for their torsos." Thigh 10.5 and shin 9.9, were 7 and 6.6. Everything above the hips is carried UP = 6.8 units higher on them, so a looter stands 51 units tall, was 44.) */      // (v222-pre4; Chip: "it seems like they are crouching all the time now." To keep a foot in reach through a long time on the ground the body had been dropped 3.2 units. With a shorter time on the ground - 0.30 of the stride, was 0.36 - the foot has less far to go back, so he can run 1.8 down: legs all but straight at landing and push-off, a knee's give in between, upright in the air.)
  function runLegs(f, p, stride) { const STR = 2 * Math.PI * stride * RUN_ST, H = LEG1 + LEG2 - p.y, base = (f.ph || 0) / (2 * Math.PI) - 0.25, D2R = Math.PI / 180;
    for (const [tk, sk, off] of [['tF', 'sF', 0], ['tB', 'sB', 0.5]]) { const c = (((base + off) % 1) + 1) % 1; let fx, fy;
      if (c < RUN_ST) { fx = STR * (0.5 - c / RUN_ST); fy = H; }
      else { const w = (c - RUN_ST) / (1 - RUN_ST), e = w * w * (3 - 2 * w), up = Math.sin(Math.PI * w); fx = STR * (e - 0.5); fy = H - 8 * up - 2.4 * Math.sin(Math.PI * Math.min(1, w * 2.2)) * (1 - w); }      /* (the heel kicks up behind first, then the knee comes through) */
      fx += 0.3; const d = Math.min(LEG1 + LEG2 - 0.05, Math.max(3, Math.hypot(fx, fy))), phi = Math.atan2(fx, fy), a1 = Math.acos(clamp((LEG1 * LEG1 + d * d - LEG2 * LEG2) / (2 * LEG1 * d), -1, 1)), a2 = Math.acos(clamp((LEG2 * LEG2 + d * d - LEG1 * LEG1) / (2 * LEG2 * d), -1, 1));
      p[tk] = -(phi + a1) / D2R - p.lean; p[sk] = (a1 + a2) / D2R; } }
  const drawHuman = G => function (g, p, t) {
    g.body.setAttribute('transform', `translate(0,${(p.y - UP).toFixed(2)}) rotate(${p.lean.toFixed(1)},0,${G.hip})`);
    g.head.setAttribute('transform', `rotate(${p.headTilt.toFixed(1)},0,${G.neck})` + (g.hk ? ` translate(0,${G.neck}) scale(${g.hk}) translate(0,${-G.neck})` : ''));      /* (v223) heads differ less than heights do */
    if (g.wob) g.wob(g.bb || 0);
    g.eyes.setAttribute('transform', (t * 0.31) % 1 < 0.03 ? `translate(0,${G.eye}) scale(1,0.15) translate(0,${-G.eye})` : '');      // a blink now and then
    setLimb(g.legF, p.tF, p.sF); setLimb(g.legB, p.tB, p.sB); setLimb(g.armF, p.aF, p.eF); setLimb(g.armB, p.aB, p.eB);
  };
  // ── LOOTERS (Chip: "looters in hoodies ... who come out and start stealing all your code, word by word") ──
  // They only LOOK as if they take the words: a patch in the page's colour is laid over a word and a copy of it goes
  // off over a looter's head. The text is never touched, and the first keystroke puts everything back.
  // fifteen of them (Chip: "5x more of them at a time, going after random words, no order"): six hoodies, three kinds of trousers and shoes
  // (v220-pre13; Chip: "Can you give some of the looters colorful crazy-patterned pajama pants?") Six patterns, each a
  // small tile that fills the leg: [what it is, the cloth's colour, a function that draws one tile into a <pattern>].
  const PJS = [
    ['spots', 2.4, 0, (P) => { mk('rect', { width: 2.4, height: 2.4, fill: '#ff4fa3' }, P); mk('circle', { cx: 0.6, cy: 0.6, r: 0.45, fill: '#ffe94a' }, P); mk('circle', { cx: 1.8, cy: 1.8, r: 0.45, fill: '#4af0ff' }, P); }],
    ['stripes', 1.6, 35, (P) => { mk('rect', { width: 1.6, height: 1.6, fill: '#22d3c5' }, P); mk('rect', { width: 0.55, height: 1.6, fill: '#ff7a1a' }, P); mk('rect', { x: 0.8, width: 0.25, height: 1.6, fill: '#fff6d0' }, P); }],
    ['checks', 2, 0, (P) => { mk('rect', { width: 2, height: 2, fill: '#ffe14a' }, P); mk('rect', { width: 1, height: 1, fill: '#7a3cff' }, P); mk('rect', { x: 1, y: 1, width: 1, height: 1, fill: '#ff3c6e' }, P); }],
    ['zigzag', 2, 0, (P) => { mk('rect', { width: 2, height: 2, fill: '#3c7bff' }, P); mk('path', { d: 'M0,0.5 L0.5,0 L1,0.5 L1.5,0 L2,0.5', fill: 'none', stroke: '#ffffff', 'stroke-width': 0.32 }, P); mk('path', { d: 'M0,1.5 L0.5,1 L1,1.5 L1.5,1 L2,1.5', fill: 'none', stroke: '#ff8ad8', 'stroke-width': 0.32 }, P); }],
    ['crosses', 2.2, 20, (P) => { mk('rect', { width: 2.2, height: 2.2, fill: '#8aff5a' }, P); mk('path', { d: 'M0.2,0.6 h0.8 M0.6,0.2 v0.8 M1.3,1.7 h0.8 M1.7,1.3 v0.8', stroke: '#e0218a', 'stroke-width': 0.3 }, P); }],
    ['confetti', 2.6, 0, (P) => { mk('rect', { width: 2.6, height: 2.6, fill: '#ff8a1a' }, P); for (const [x, y, c] of [[0.5, 0.5, '#3cff9a'], [1.8, 0.4, '#ffffff'], [1.2, 1.4, '#7a3cff'], [0.4, 2.0, '#ffe94a'], [2.1, 2.1, '#22b8ff']]) mk('rect', { x, y, width: 0.5, height: 0.32, fill: c, transform: `rotate(${(x * 97) % 90} ${x} ${y})` }, P); }]];
  let pjn = 0, pjid = 0;
  const LOOTERS = (() => { const hoods = [['#3b4252', '#2a2f3c'], ['#5a2f2f', '#3f2020'], ['#2f5a3a', '#1f3f28'], ['#4a3a6a', '#33284a'], ['#6a5a2a', '#4a3f1c'], ['#26262a', '#18181c']],
      FAT = [0.72, 1, 1.55, 0.85, 2.15, 1.15, 0.76, 1.75, 1, 2.4, 0.9, 1.35, 0.7, 1.95, 1.1],      /* (v222-pre13; Chip: "Can you make the looters different sizes, from skinny to obese?") each one's girth: 1 is the build they all had; under 0.8 a beanpole, over 1.9 a belly out past his hands */ TALL = [1.12, 0.92, 1.04, 0.84, 0.96, 1.18, 0.9, 1.1, 1, 1.06, 0.82, 0.94, 1.2, 0.86, 1.02],      /* (v223; Chip's list: "different heights") each one's height against the 51 units they all stood: 0.82 to 1.2, and not in step with the girth - there is a tall thin one, a short fat one, a tall fat one and a short thin one */ legs = ['#20242e', '#1f2a3a', '#2a2a2a'], shoes = ['#f4f4f4', '#ffd84a', '#ff5a5a'], skins = ['#e8b98f', '#b9825a', '#f2cfae', '#8a5a3c'], out = [];
    for (let i = 0; i < 15; i++) out.push({ hood: hoods[i % 6][0], hood2: hoods[i % 6][1], fat: FAT[i], tall: TALL[i], legs: legs[i % 3], shoe: shoes[(i * 2 + 1) % 3], skin: skins[i % 4], pj: i % 5 === 1 || i % 5 === 3 ? PJS[pjn++ % PJS.length] : null });      /* (six of the fifteen came out in their pajama bottoms) */
    return out; })();
  function buildLooter(svg, look) {
    const root = mk('g', { class: 'fig looter' }, svg), O = { stroke: 'rgba(0,0,0,0.45)', 'stroke-width': 0.3 };
    const G = look.fat || 1, GL = Math.pow(G, 0.9),      /* (v222-pre14; Chip: "The legs and arms need to match the body in fatness." They were 0.6 + 0.4 G: the fattest had legs only half as thick again under a belly more than twice the size. Now limbs go very nearly as the girth does - more than twice as thick on the fattest, three quarters on the thinnest.) */ shadow = mk('ellipse', { cx: 0.8 * (G - 1), cy: 0.3, rx: 5.4 * (0.75 + 0.25 * G), ry: 1, fill: 'rgba(0,0,0,0.35)' }, root);
    const carry = mk('text', { x: 0, y: -45 - UP, 'text-anchor': 'middle', display: 'none' }, root), carry2 = mk('text', { display: 'none' }, root), carry3 = mk('text', { display: 'none' }, root);
    const flip = mk('g', {}, root), body = mk('g', {}, flip);
    // (v222-pre16; Chip sent a close-up of two of them: the shoes were thin red slivers stuck across the leg.) The lower leg is a
    // thick line with a ROUND end, which hung below the shoe - on a fat leg by two units - so the shoe was a stripe across a
    // blob. Now the leg stops short, its round end exactly on the ground line, and the shoe is built round it from the
    // leg's own width: a heel cup behind the ankle, an upper as tall as three quarters of the leg's width, a toe out front.
    const shoe = (g, l) => { const w = lw * 0.9, hw = w / 2 + 0.25, sole = l + 0.7, top = sole - Math.max(1.7, w * 0.8), toe = hw + 1.7 + 0.5 * w, n = v => v.toFixed(2); g.firstChild.setAttribute('y2', n(l - Math.max(0, w / 2 - 0.7)));
      return mk('path', { d: `M${n(-hw)},${n(top)} L${n(hw * 0.7)},${n(top)} C${n(hw + 0.3)},${n(top + 0.1)} ${n(toe)},${n(sole - 1.5)} ${n(toe)},${n(sole - 0.5)} Q${n(toe)},${n(sole)} ${n(toe - 0.5)},${n(sole)} L${n(-hw + 0.4)},${n(sole)} Q${n(-hw)},${n(sole)} ${n(-hw)},${n(sole - 0.4)} Z`, fill: look.shoe, ...O }, g); }, hand = (g, l) => mk('circle', { cx: 0, cy: l, r: 1, fill: look.skin }, g);
    const AW = 2.3 * Math.pow(G, 0.85), armB = limb(body, -2.6, -28, ARM1, ARM2, AW, look.hood2, hand);
    let cloth = look.legs, lw = 2.5 * GL;
    if (look.pj) { const defs = svg._defs || (svg._defs = mk('defs', {}, svg)), id = 'pj' + (pjid++), P = mk('pattern', { id, width: look.pj[1], height: look.pj[1], patternUnits: 'userSpaceOnUse', patternTransform: `rotate(${look.pj[2]})` }, defs); look.pj[3](P); cloth = `url(#${id})`; lw = 3.5 * GL; }      /* (the pattern is laid out in each leg's own space, so it swings with the leg; pajamas are cut loose) */
    const legB = limb(body, -1.5, -14, LEG1, LEG2, lw, cloth, shoe);
    const legF = limb(body, 1.5, -14, LEG1, LEG2, lw, cloth, shoe);
    if (look.pj) for (const L of [legB, legF]) mk('line', { x1: -lw * 0.42, y1: LEG2 - 0.3, x2: lw * 0.42, y2: LEG2 - 0.3, stroke: 'rgba(0,0,0,0.35)', 'stroke-width': 0.3 }, L.b);      // the cuff
    // the hoodie, seen from the side: the back nearly straight, the front a belly that grows with his girth - flat on a thin
    // one, out past his hands and hanging below his waistband on a fat one, with a seat behind to match
    // (v223; Chip's list: "looters' bellies bouncing") On a fat one the belly's lower curve and the pocket riding on it are redrawn as
    // he runs: wob(b), b from -1 (up) to 1 (down), moves the hang of the belly by up to 1.6 units on the fattest, nothing on a thin one.
    let wob = null, hoodEl = null;
    { const n = v => v.toFixed(2), sh = 3.3 + 0.9 * Math.min(G, 1.6), over = Math.max(0, G - 1), B = 4.6 * Math.min(G, 1) + 5.6 * over, bk = 4.6 * Math.min(G, 1) + 2.6 * over, sag0 = 2.2 * over, py0 = -21.5 + 0.6 * over, amp = 1.15 * Math.pow(over, 0.8);
      const dHood = b => { const sag = sag0 + amp * b, py = py0 + 0.45 * amp * b, Bx = B - 0.2 * amp * b; return `M${n(-sh)},-29.4 Q0,-31.4 ${n(sh)},-29.4 C${n(sh + 0.5 * (Bx - sh))},-27.4 ${n(Bx + 0.2 * over)},${n(py - 2.5)} ${n(Bx + 0.3 * over)},${n(py + 3)} C${n(Bx + 0.2 * over)},${n(-15 + sag)} ${n(Bx * 0.75)},${n(-13.4 + sag)} ${n(Bx * 0.35)},${n(-13.3 + sag)} Q${n(-bk * 0.5)},${n(-12.8 + 0.4 * sag)} ${n(-bk)},-14.6 C${n(-bk - 0.5 * over)},-19 ${n(-sh - 0.6 * over)},-25 ${n(-sh)},-29.4 Z`; },
        tPocket = b => `translate(${n(0.55 * (B - 4.6))},${n(0.8 * (sag0 + amp * b))}) scale(${n(0.8 + 0.2 * Math.min(G, 1.8))})`;
      const hood = mk('path', { d: dHood(0), fill: look.hood, ...O }, body); hoodEl = hood;
      const pocket = mk('path', { d: 'M-2.6,-19.6 Q0,-20.6 2.6,-19.6 L3.2,-15.6 L-3.2,-15.6 Z', fill: look.hood2, opacity: 0.8, transform: tPocket(0) }, body);      // its pocket, round on the belly
      if (amp > 0.12) { let was = 0; wob = b => { if (Math.abs(b - was) < 0.03) return; was = b; hood.setAttribute('d', dHood(b)); pocket.setAttribute('transform', tPocket(b)); }; } }
    const armF = limb(body, 2.6, -28, ARM1, ARM2, AW, look.hood, hand); for (const [gr, len, w] of [[armF.a, ARM1, AW], [armF.b, ARM2, AW * 0.9]]) gr.insertBefore(mk('line', { x1: 0, y1: 0, x2: 0, y2: len, stroke: 'rgba(0,0,0,0.38)', 'stroke-width': w + 0.9, 'stroke-linecap': 'round' }, gr), gr.firstChild);      /* (v222-pre12) the near arm is the colour of the hoodie it swings across, so only the hand showed: a dark edge round the sleeve */
    const head = mk('g', {}, body);
    mk('path', { d: 'M-5,-30.2 C-6.4,-39.4 5.6,-41.4 5.6,-34.4 C5.6,-32 4.6,-30.4 3.4,-29.4 Q0,-28.4 -5,-30.2 Z', fill: look.hood, ...O }, head);     // the hood, up
    mk('ellipse', { cx: 1.5, cy: -34.2, rx: 3.3, ry: 3.6, fill: '#0e0f14' }, head);                                                                  // nothing to see inside it
    const eyes = mk('g', {}, head);
    mk('ellipse', { cx: 0.5, cy: -34.6, rx: 0.6, ry: 0.75, fill: '#f6f6f6' }, eyes); mk('ellipse', { cx: 2.9, cy: -34.6, rx: 0.6, ry: 0.75, fill: '#f6f6f6' }, eyes);
    mk('path', { d: 'M0.6,-30 l-0.3,3 M2.4,-30 l0.3,3', stroke: '#e8e8e8', 'stroke-width': 0.35, 'stroke-linecap': 'round' }, body);                 // the drawstrings
    return { root, shadow, flip, body, poop: mk('g', {}, body), armB, armF, legB, legF, head, eyes, carry, carries: [carry, carry2, carry3], hood: hoodEl, wob, bb: 0, hk: look.tall && look.tall !== 1 ? +Math.pow(look.tall, -0.45).toFixed(3) : 0 };
  }
  const LOOTER = {
    scale: 1, half: 4, rest: REST, build: buildLooter, looks: LOOTERS, stride: 7.2, loot: true,      /* (v221-pre13; Chip: "Can you give the looters a bigger stride with knee movement?" The thighs swing 58 degrees each way (42 before), so a step covers half as much ground again and the legs turn over two thirds as often; the knee of the leg coming through folds right up (86 degrees, was 52) and the leg taking the weight gives a little.) */
    pose(f, P, t, m) {
      const st = f.state === 'flee' ? 'walk' : f.state, s = m.s, c = m.c;
      // (v221-pre8; Chip: "When the rioters get flung through the air, their extremities should be out and flailing around.")
      // Sent flying by a hippo: spread-eagled - arms flung wide and windmilling, legs kicked apart and pedalling, each
      // limb on a beat of its own so no two throws look alike; head thrown back and rolling. (He used to go up with
      // his arms and legs at his sides.)
      if (st === 'flung') { const q = f.seed || 0, w = (k, p) => Math.sin(t * k + q * p);
        P.aF = -118 + 58 * w(19, 1); P.eF = -14 + 34 * w(27, 2.3); P.aB = 122 + 58 * w(16.5, 3.1); P.eB = 16 + 34 * w(24, 4.2);
        P.tF = -56 + 34 * w(15, 5.3); P.sF = 34 + 30 * w(22, 6.1); P.tB = 50 + 34 * w(17.5, 7.7); P.sB = 30 + 30 * w(25, 8.9);
        P.lean = -6 + 8 * w(9, 1.7); P.headTilt = -16 + 18 * w(13, 2.9); P.y = 0; return; }
      if (st === 'walk') { const A = 58, upw = f.yBase > 0, r = upw ? 0 : f.reach || 0, ru = upw ? f.reach || 0 : 0, k = f.carry ? f.carry.k : 0; P.tF = -A * s; P.sF = 12 + 74 * Math.pow(Math.max(0, c), 0.8) + 8 * Math.max(0, -c) * Math.max(0, s); P.tB = A * s; P.sB = 12 + 74 * Math.pow(Math.max(0, -c), 0.8) + 8 * Math.max(0, c) * Math.max(0, -s); P.lean = 19 + 2.5 * Math.sin(2 * (f.ph || 0)) + 22 * r * (1 - k); P.headTilt = -9;      /* (v222-pre6; Chip: "their torsos need to be pitched forward a bit to show they are really running." 19 degrees, was 7, rocking a little with each step, chin up so he is looking where he is going) */ P.y = 1.8 + 1.0 * Math.cos(4 * Math.PI * ((f.ph || 0) / (2 * Math.PI) - 0.25 - RUN_ST / 2)) + 7 * r * (1 - k);      /* (v222-pre3) lowest with a foot under him in mid-stride, highest in the air between steps; the legs themselves are placed by runLegs() below */
        if (f.stumble > 0) { const w = Math.sin(t * 21 + f.seed); P.lean = -20 + 12 * w; P.aF = -120 + 70 * w; P.eF = -20; P.aB = 120 - 70 * w; P.eB = 20; P.y = 1.5; P.headTilt = 14 * w; P.sF += 20; P.sB += 20; }      // run into: reeling, arms going
        else if (f.kick > 0 && !f.carry) { const q = Math.sin(Math.min(1, (0.5 - f.kick) / 0.5) * Math.PI); P.tF = -30 - 70 * q; P.sF = 30 * (1 - q); P.tB = 14; P.sB = 12; P.lean = 8 - 18 * q; P.y = -2.5 * q; P.aF = 60 * q; P.aB = -70 * q; }      // the boot going through the word
        else if (f.threw > 0) { P.aF = -28; P.eF = -6; P.lean += 12; P.headTilt = -6; }                                                        // the arm comes through after the throw
        else if (f.carry && f.carry.scrap) { P.aF = -30 - 176 * k; P.eF = -30 + 24 * k; P.lean = 10 - 16 * k; }                           // wound up, the scrap behind his head
        else if (f.carry) { const hv = f.carry.heavy, w = Math.sin(t * 8.5 + f.seed), up = 1 - 0.3 * hv;                                  // both hands under it, swinging it up; a big word is held lower, bends his knees and rocks him back
          P.aF = -30 - 78 * k * up + 8 * hv * w; P.eF = -20 - 30 * k; P.aB = -20 - 66 * k * up - 8 * hv * w; P.eB = -20 - 36 * k; P.lean = 10 + (upw ? 0 : 20 * (1 - k)) - 16 * hv * k + 5 * hv * w; P.y += (upw ? 0 : 3 * (1 - k)) + 2.2 * hv;
          if (hv) { P.sF += 26 * hv; P.sB += 26 * hv; P.tF = P.tF * (1 - 0.35 * hv) - 12 * hv; P.tB = P.tB * (1 - 0.35 * hv) - 12 * hv; P.headTilt = 8 * hv * w; } }
        else if (ru) { P.aF = 46 * s * (1 - ru) - 172 * ru; P.eF = -60 + 54 * ru; P.aB = -46 * s * (1 - ru) - 160 * ru; P.eB = -60 + 54 * ru; P.y -= 1.5 * ru; P.lean = 10 - 8 * ru; P.headTilt = -14 * ru; }      // up on his toes, both hands high, for a word on a line above
        else { P.aF = (6 + 50 * s) * (1 - r) - 34 * r; P.eF = (-82 - 14 * s) * (1 - r) - 16 * r; P.aB = (6 - 50 * s) * (1 - r) - 22 * r; P.eB = (-82 + 14 * s) * (1 - r) - 16 * r; }      /* (v222-pre12) a runner's arms: elbows held near a right angle, each arm driving forward as the opposite leg does, the elbow closing a little as the fist comes up in front and opening as it goes back */
        if (f.kick > 0 && f.carry && !(f.stumble > 0)) { const q = Math.sin(Math.min(1, (0.5 - f.kick) / 0.5) * Math.PI); P.tF = -30 - 70 * q; P.sF = 30 * (1 - q); P.tB = 14; P.sB = 12; P.lean -= 12 * q; P.y = -2.5 * q; }      /* (v222-pre7) a kick with his arms full: the boot goes through the word, the hands stay under what he has */
        // (v223) the next word of the trip, on whatever line: the near hand goes out to where it is - straight up for one above his
        // head, forward for one at his chest, and for one at his knees or his feet he bends down to it - while the other arm keeps
        // what he already has. A word he breaks up there gets a swipe of the same arm.
        { const rn = f.state === 'flee' && !(f.stumble > 0) && !(f.kick > 0) ? (f.swat > 0 ? 1 : f.rn || 0) : 0;
          if (rn > 0) { const h = (f.swat > 0 ? f.sh : f.rh) || 0, low = clamp((20 - h) / 27, 0, 1), full = f.carry ? 0.6 : 1; P.lean += 26 * low * rn * full; P.y += 5 * low * rn * full;
            let W = -Math.atan2(7, 28 + UP - P.y - h) * 180 / Math.PI - P.lean; if (f.swat > 0) W += 55 * Math.cos(Math.PI * (1 - f.swat / 0.36));
            P.aF += (W - P.aF) * rn; P.eF += (-8 - P.eF) * rn; if (h > 26) P.headTilt += (-22 - P.headTilt) * rn; } } }
    },
    draw: drawHuman({ hip: -14, neck: -29.5, eye: -34.6 }),
  };

  // ── SNAKES (Chip: "Snakes wrapping around things and squirming along") ── drawn as a line that follows its head: see start()
  // thirty of them (Chip: "We need 10x more snakes on the scene"), in ten colourings
  const SNAKES = (() => { const C = [['#3fae4a', '#d9f26a', '#184f22'], ['#d8452e', '#ffd84a', '#2a1212'], ['#4a7cf0', '#c4e4ff', '#182a66'], ['#e0a020', '#3a2a10', '#5a3c08'], ['#9a5be0', '#f0d0ff', '#3a1c66'],
      ['#20b8a8', '#eafff8', '#0c4a44'], ['#e86aa8', '#ffe0f0', '#6a1c44'], ['#8a8f9a', '#f0f0f0', '#2a2c33'], ['#c8d84a', '#3a4a10', '#4a5a14'], ['#f07a30', '#1a1a1a', '#5a2a0a']], out = [];
    for (let i = 0; i < 30; i++) out.push({ body: C[i % 10][0], band: C[i % 10][1], dark: C[i % 10][2] });
    return out; })();



  function start(ed) {
    const host = ed.host; if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    const svg = mk('svg', { class: 's2e-figures', 'aria-hidden': 'true' }); svg.style.cssText = 'position:absolute;top:0;bottom:0;right:0;pointer-events:none;overflow:hidden;z-index:3';
    host.appendChild(svg);
    const api0 = {};
    const cast = (K, name) => K.looks.map((look, i) => ({ K, cast: name, g: K.build(svg, look), L: -1, x: 0, dir: i % 2 ? -1 : 1, state: K.loot ? 'gone' : 'lost', spd: rnd(0.8, 1.3) * (look.fat ? clamp(1.22 - 0.22 * look.fat, 0.65, 1.1) : 1),      /* (a fat one is slower, a thin one a touch quicker) */ t: 0, dur: 0, ph: rnd(0, 6), pose: { ...K.rest }, away: 9, seed: rnd(0, 10), tall: look.tall || 1 }));
    const figs = [...cast(LOOTER, 'looters')];                                           // (the cats are retired - Chip, 25 Nov; their drawing is still above)
    const MODES = ['off', 'snakes', 'looters', 'hippos', 'all'];
    let mode = 'off', last = 0, raf = 0;
    const on = m => mode === m || mode === 'all';                                         // 'all': snakes, hippos and looters on the page together (Chip)
    // (Chip, 25 Nov: "the cats need to come out after two minutes of no editing. Once you start typing, they scram.")
    // out: nobody has typed for idleMs, or the Figures button was just clicked (so a click shows them at once)
    let idleMs = 120000, lastEdit = performance.now(), summon = false, out = false;
    /* (v225; Chip, 28 Nov: "they go away when another element of the app gains the focus, but if the entire app loses focus, the Interlopers can keep doing their thing") the editor is the app's focused element - whether or not the app's window is the one in front. Nobody NEW comes while the window is not in front (appFront): the wait starts when it is again */ const focused = () => document.activeElement === ed.ta, appFront = () => document.hasFocus(), toEditor = () => { try { ed.ta.focus({ preventScroll: true }); } catch (e) { /* no focus to be had */ } };      // (v222-pre19) they are only ever out while the editor has the focus; "Come out now" and choosing a kind put it there
    const typed = e => { if (e && e.type === 'keydown' && ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return; lastEdit = performance.now(); summon = false; };
    for (const ev of ['keydown', 'input', 'paste', 'cut']) ed.ta.addEventListener(ev, typed, true);
    // (v221-pre2; Chip: "any command button should terminate the action.") Any button, menu entry, drop-down or tab
    // pressed anywhere in the app, and any key pressed anywhere (F10, a shortcut, typing in another box), sends them
    // off exactly as typing in the editor does - only while they are out, and not the Figures row's own controls.
    const cmd = e => { if (!out) return; if (e.type === 'keydown') return typed(e); const t = e.target; if (!t || !t.closest) return;
      if (t.closest('.sp-figures')) return; if (host.contains(t)) return typed();      /* (v223-pre3; Chip: "The interlopers need to leave as soon as the editor gets a mouse click.") a press anywhere in the editor - the text, the line numbers, its scroll bars - sends them off as a keystroke does */ if (t.closest('button, select, summary, [role="menuitem"], [role="tab"], [role="button"], .tab, a[href]')) typed(); };
    document.addEventListener('pointerdown', cmd, true); document.addEventListener('keydown', cmd, true);

    const lineH = L => (ed.tops[L + 1] - ed.tops[L] - (ed._rooms && ed._rooms.get(L) || 0)) || ed.fontSize * 1.4;
    const unit0 = () => 2 * (ed.tops[1] - ed.tops[0] || ed.fontSize * 1.4) / 40;        // px per drawing unit: two text lines tall
    let unit = unit0;                                                                  // (set per figure in step: a cast has its own size)
    const floorY = L => ed.tops[L] + lineH(L) * 0.2;                                   // the top of the letters on line L
    // where a figure can stand on line L: each run of words (a gap of more than three characters ends a run, so nobody
    // stands in the empty stretch between the code and its comment), in px from the start of the text
    function segs(L) {
      const e = ed.lex[L]; if (!e || !e.tokens.length) return [];
      const xs = ed.layout(L).xs, cw = ed.adv * ed.fontSize, out = []; let a = xs[e.tokens[0].s], b = xs[e.tokens[0].e];
      for (let i = 1; i < e.tokens.length; i++) { const t = e.tokens[i]; if (xs[t.s] - b > cw * 3.5) { if (b - a >= cw * 3) out.push({ a, b }); a = xs[t.s]; } b = xs[t.e]; }
      if (b - a >= cw * 3) out.push({ a, b });
      return out;
    }
    function floor(L, x) {                                                             // the run on line L nearest to x (any run, when x is not given), or null
      const ss = segs(L); if (!ss.length) return null; if (x === undefined) return pick(ss);
      let best = ss[0], bd = 1e9; for (const g of ss) { const d = x < g.a ? g.a - x : x > g.b ? x - g.b : 0; if (d < bd) { bd = d; best = g; } }
      return best;
    }
    function seen() { const sT = ed.scroller.scrollTop, bot = sT + ed.scroller.clientHeight, out = []; const n = ed.lex.length;
      let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (ed.tops[m + 1] <= sT) lo = m + 1; else hi = m; }
      for (let L = lo; L < n && ed.tops[L] < bot; L++) if (floorY(L) - 40 * unit() >= sT - 4 && ed.tops[L + 1] <= bot && segs(L).length) out.push(L);
      return out; }
    const go = (f, state, dur, extra) => { f.state = state; f.t = 0; f.dur = dur || 0; Object.assign(f, extra || {}); };
    // ── snakes: a head that travels, and a body that follows where the head has been ──
    // Along the top of a line it squirms; at a word it winds round it (the turns that would pass behind the word are
    // simply not drawn, which reads as wrapped); to change lines it slides down or up in an S; now and then it rears
    // up and tastes the air.
    const covers = mk('g', {}, null), snakeLayer = mk('g', {}, null);
    svg.insertBefore(covers, svg.firstChild); svg.appendChild(snakeLayer);
    // ── looters: what has been "taken" (a patch over the word; the text itself is never changed) ──
    const stolen = new Map(), coverPool = [];
    const tokText = (L, t) => (ed.buf.lines[L] || '').slice(t.s, t.e);
    // (v221-pre4; Chip: "all text that is picked up, eaten, or smashed must not have spaces in it. Spaces effectively create
    // separate pieces of text.") What the figures take is a PIECE: a run of characters with no space in it. Most tokens are
    // one piece and stand for themselves; a comment or a string with spaces in it is several, each made from its token (so
    // it has the token's style) with its own start and end. words(L) is line L's pieces; everything below that takes,
    // eats, barges or bursts text goes by them, and the editor is told which stretches of a line are gone
    // (ed.hiddenRanges), not which tokens.
    const wcache = new WeakMap();
    function words(L) { const e = ed.lex[L]; if (!e) return []; const text = ed.buf.lines[L] || ''; const c = wcache.get(e); if (c && c.text === text) return c.w; const w = [];
      for (const t of e.tokens) { const str = text.slice(t.s, t.e); if (!/\s/.test(str)) { w.push(t); continue; } const re = /\S+/g; let m; while ((m = re.exec(str))) { const p = Object.create(t); p.s = t.s + m.index; p.e = p.s + m[0].length; w.push(p); } }
      wcache.set(e, { text, w }); return w; }
    const lootKey = (L, t) => L + ':' + t.s + ':' + tokText(L, t);
    // what is still there to take: words (two characters or more) first; once those are all gone, the scraps (single characters)
    // (every line in view counts, the top ones too: a looter cannot stand on those without his head leaving the page,
    // so he runs a line or two lower and reaches UP for the word - Chip: "Maybe they need to be able to grab above, too")
    function inView() { const sT = ed.scroller.scrollTop, bot = sT + ed.scroller.clientHeight, out = [], n = ed.lex.length; let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (ed.tops[m + 1] <= sT) lo = m + 1; else hi = m; }
      for (let L = lo; L < n && ed.tops[L + 1] <= bot; L++) if (ed.tops[L] >= sT - 2 && ed.lex[L].tokens.length) out.push(L); return out; }
    // (v222-pre7; Chip: "The looters need to grab thing earlier. Many are nearly leaving the screen before they pick something
    // up.") The side he comes in from is chosen FIRST, and the word is one in the two fifths of the page nearest that side; if
    // nothing is left there, the first word he would come to on some line. The word used to be any in view and the side a
    // coin toss, so half of them ran most of the way across before taking anything.
    function lootPick(f, scraps, d) { const c = [], W = svg._w || 800, off = ed.padLeft - ed.scroller.scrollLeft; let left = false;
      for (const L of inView()) { const xs = ed.layout(L).xs; for (const t of words(L)) { if ((t.e - t.s < 2) !== scraps || stolen.has(lootKey(L, t))) continue; left = true; const o = t.claim; if (o && o !== f && o.target && o.target.t === t && o.state === 'walk') continue;
        const x = (xs[t.s] + xs[t.e]) / 2, fr = clamp((off + x) / W, 0, 1); c.push({ L, t, x, xa: xs[t.s], xb: xs[t.e], scrap: scraps, far: d > 0 ? fr : 1 - fr }); } }
      let pool = c.filter(k => k.far <= 0.4); if (!pool.length) { const first = new Map(); for (const k of c) { const b = first.get(k.L); if (!b || k.far < b.far) first.set(k.L, k); } pool = [...first.values()]; }
      return { tg: pool.length ? pick(pool) : null, left }; }
    // (v222-pre7; Chip: "they need to break and steal more, not just one thing per trip") What he does to a word he has reached:
    // takes it, or puts his boot through it. With a word already in his hands the next one goes on top (three at most) or is
    // kicked to bits. lootNext() is the next word ahead of him on his line; the run out goes through two to four of them, if the line has them.
    function lootTake(f, tg, u) { if (!tg || !ed.lex[tg.L]) return; const t = words(tg.L).find(w => w.s === tg.t.s && w.e === tg.t.e); if (!t || stolen.has(lootKey(tg.L, t))) return;
      const text = tokText(tg.L, t), st = ed.style(ed.kindOf(t)), fill = [].concat(st.fill || '#ddd')[0], weight = st.weight || 400, y = ed.tops[tg.L] + lineH(tg.L) * 0.74, c = f.carry; stolen.set(lootKey(tg.L, t), { L: tg.L, s: t.s, text }); api.taken++; if (tg.L !== f.L) api.reached++;
      const it = { text, fill, weight, k: 0, gi: Math.floor((text.length - 1) / 2), x0: tg.x, y0: y - floorY(f.L >= 0 && ed.tops[f.L] !== undefined ? f.L : tg.L) - (f.yOff || 0) }, full = c && (c.scrap || c.more.length >= 2);
      if (!tg.scrap && (full || Math.random() < (c ? 0.5 : 0.25))) { burst(text, fill, weight, tg.xa, (tg.xb - tg.xa) / Math.max(1, text.length), y, f.dir, 1); if (tg.h > 3) { f.swat = 0.36; f.sh = tg.h; api.swatted++; } else f.kick = 0.5; api.kicked++; }      /* (v223) one up at his knees or his head gets the back of his hand, not his boot */      /* a kick: the word goes to pieces */
      else if (c) { c.more.push(it); c.hvT = clamp((c.text.length + c.more.reduce((a, m) => a + m.text.length, 0) - 6) / 9, 0, 1); }
      else f.carry = Object.assign(it, { ang: rnd(10, 70), heavy: clamp((text.length - 6) / 9, 0, 1), hvT: 0, scrap: !!tg.scrap, throwAt: rnd(0.45, 0.9), more: [] }); }
    // (v223; Chip's list: "reaching onto neighbouring lines") The next word need not be on the line he is running along: any word
    // ahead of him that his hand can get to counts - from the line at his feet up to as high as he can stretch (44 of his own
    // units, so a tall one reaches a line higher than a short one). h is how far above his feet the word is, in his units.
    function lootNext(f, u) { const L0 = f.L; if (L0 < 0 || !ed.lex[L0] || !(f.more > 0)) return null; const W = svg._w || 800, off = ed.padLeft - ed.scroller.scrollLeft, sT = ed.scroller.scrollTop, bot = sT + ed.scroller.clientHeight, feet = floorY(L0) + (f.yOff || 0); let best = null;
      for (let L = Math.max(0, L0 - 8), n = Math.min(ed.lex.length - 1, L0 + 8); L <= n; L++) { if (!ed.lex[L] || ed.tops[L] < sT - 2 || ed.tops[L + 1] > bot) continue; const h = (feet - (ed.tops[L] + lineH(L) * 0.55)) / u; if (h < -8 || h > 44) continue; const xs = ed.layout(L).xs;
        for (const t of words(L)) { if (t.e - t.s < 2 || stolen.has(lootKey(L, t))) continue; const x = (xs[t.s] + xs[t.e]) / 2, a = (x - f.x) * f.dir; if (a < 12 * u || off + x < 0 || off + x > W) continue; const o = t.claim; if (o && o !== f && o.target && o.target.t === t && o.state === 'walk') continue; if (!best || a < best.a) best = { L, t, x, xa: xs[t.s], xb: xs[t.e], scrap: false, a, h }; } }
      return best; }
    function lootStart(f, now) { f.L = -1; f.next = null; const d = Math.random() < 0.5 ? 1 : -1; let r = lootPick(f, false, d); if (!r.tg && !r.left) r = lootPick(f, true, d);
      if (!r.tg) { f.state = 'gone'; f.enterAt = r.left ? now + 500 : Infinity; return false; }
      const tg = r.tg, u = unit(), W = svg._w || 800, sL = ed.scroller.scrollLeft; tg.t.claim = f; api.trips++; f.more = 2 + Math.floor(Math.random() * 3); f.target = tg; f.carry = null; f.threw = 0; f.scram = false;
      f.L = tg.L; f.x = sL - ed.padLeft + (d > 0 ? -14 * u : W + 14 * u); f.dir = d; go(f, 'walk', 0, { tx: tg.x, skip: true, then: 'grab' });
      const short = ed.scroller.scrollTop + 2 - (floorY(tg.L) - (40 + UP) * u), lh = lineH(tg.L); f.yBase = short > 0 ? Math.ceil(short / lh) * lh : 0; f.slopeIn = Math.random() < 0.6 ? rnd(-0.4, 0.4) : 0; f.yOff = f.yBase; f.slope = 0; f.kick = 0; f.swat = 0; f.rn = 0; f.stumble = 0; return true; }      /* yOff: how far below the word's own line he runs */
    // scraps in the air, and the few that came down on the page: { text, fill, weight, px, x, y (in the document), vx, vy, rot, vr, land }
    const flying = [], scrapLayer = mk('g', {}, null), scrapPool = []; svg.insertBefore(scrapLayer, covers.nextSibling);
    // MORE CHAOS (Chip: "The looters need to cause more chaos"): a quarter of the raids are a kick, not a carry - the word
    // bursts into its letters; carried words shed letters behind the runner; runners leave the page on a slant, up or
    // down through the lines; and two that run into each other stagger while whatever they were carrying goes everywhere.
    function fling(text, fill, weight, x, y, vx, vy, stay) { const G = 1500, o = { text, fill, weight, px: ed.fontSize, x, y, vx, vy, rot: rnd(0, 360), vr: rnd(-900, 900), G };
      if (Math.random() < stay) { const T = rnd(0.7, 1.2), W = svg._w || 800, H = ed.scroller.clientHeight, tx = ed.scroller.scrollLeft - ed.padLeft + rnd(0.06, 0.94) * W, ty = ed.scroller.scrollTop + rnd(0.1, 0.94) * H; o.vx = (tx - x) / T; o.vy = (ty - y) / T - 0.5 * G * T; o.land = T; o.t = 0; }
      flying.push(o); return o; }
    function burst(text, fill, weight, xa, step, y, dir, lift) { for (let i = 0; i < text.length; i++) { if (text[i] === ' ') continue; fling(text[i], fill, weight, xa + (i + 0.5) * step, y, dir * rnd(80, 760) + rnd(-320, 320), -rnd(260, 1150) * lift, 0.04); } }
    function throwScrap(f, c, u) { const H = ed.scroller.clientHeight, W = svg._w || 800, sT = ed.scroller.scrollTop, sL = ed.scroller.scrollLeft, x = f.x + f.dir * 2 * u, y = floorY(f.L) + (f.yOff || 0) - 38 * u, G = 1500;
      const o = { text: c.text, fill: c.fill, weight: c.weight, px: ed.fontSize, x, y, rot: rnd(0, 360), vr: rnd(-900, 900), G };
      if (Math.random() < 0.12) { const T = rnd(0.7, 1.2), x0s = sL - ed.padLeft, ahead = f.dir > 0 ? x0s + 0.96 * W - x : x - (x0s + 0.04 * W), tx = ahead > 60 * u ? x + f.dir * rnd(0.25, 1) * ahead : x0s + rnd(0.08, 0.92) * W, ty = sT + rnd(0.12, 0.92) * H; o.vx = (tx - x) / T; o.vy = (ty - y) / T - 0.5 * G * T; o.land = T; o.t = 0; }      // this one stays on the page
      else { const a = rnd(-72, -18) * Math.PI / 180, v = rnd(650, 1300); o.vx = f.dir * (Math.cos(a) * v + 150); o.vy = Math.sin(a) * v; }      /* (v222-pre18; Chip: "When the looters throw stuff, they always throw it backward, even though their throwing movement is forward." The direction was anywhere in the upper half-circle, so half went back over his shoulder, and against his own run those looked like all of them. Now it leaves the way the arm goes: ahead of him, 18 to 72 degrees up; and one that is to land on the page lands ahead of him too.) */
      flying.push(o); }
    const LIE = 5;      // seconds a landed piece lies before it fades
    function drawScraps(dt) { const sT = ed.scroller.scrollTop, sL = ed.scroller.scrollLeft, H = ed.scroller.clientHeight, W = svg._w || 800; let n = 0;
      for (let i = flying.length - 1; i >= 0; i--) { const o = flying[i];
        if (o.down) { o.age = (o.age || 0) + dt; if (o.age > LIE + 1.2) { flying.splice(i, 1); continue; } }      /* (v221-pre2; Chip: "The looter/snake/hippo action often leaves behind remnants after it ends." A piece that has landed lies there a few seconds - long enough for a hippo to kick it up again - then fades and is gone. They used to lie there until the next keystroke.) */
        if (!o.down) { o.x += o.vx * dt; o.y += o.vy * dt; o.vy += o.G * dt; o.rot += o.vr * dt; if (o.land !== undefined) { o.t += dt; if (o.t >= o.land) { o.down = true; o.age = 0; o.rot = Math.round(o.rot / 15) * 15 + rnd(-8, 8); } }
          else { const sx = ed.padLeft - sL + o.x, sy = o.y - sT; if (sx < -80 || sx > W + 80 || sy > H + 80 || sy < -900) { flying.splice(i, 1); continue; } } }
        const el = scrapPool[n] || (scrapPool[n] = mk('text', { 'text-anchor': 'middle' }, scrapLayer)); n++; if (el._t !== o.text + o.fill) { el._t = o.text + o.fill; el.textContent = o.text; el.setAttribute('fill', o.fill); el.setAttribute('font-weight', o.weight); el.setAttribute('font-family', ed.fontFamily); el.setAttribute('font-size', o.px); }
        el.setAttribute('display', 'inline'); el.setAttribute('opacity', o.down && o.age > LIE ? Math.max(0, 1 - (o.age - LIE) / 1.2).toFixed(2) : '1'); el.setAttribute('transform', `translate(${(ed.padLeft - sL + o.x).toFixed(1)},${(o.y - sT).toFixed(1)}) rotate(${o.rot.toFixed(0)})`); }
      for (; n < scrapPool.length; n++) scrapPool[n].setAttribute('display', 'none'); }
    // (v220-pre12; Chip: "Is there another way to do this where those patches don't get left behind where the text was?")
    // There were rectangles in the page's colour laid over each taken word - and wherever the page was NOT one flat
    // colour (the cursor's line, a selection, a block's shading fading into the next) the rectangle showed. Now the
    // editor is told which words are gone (ed.hiddenToks, keys "line:start") and does not draw them: there is nothing
    // laid over anything. A rectangle is used only while a snake is part-way through swallowing a word.
    const hidden = new Map(), ranges = new Map(); let hidSig = ''; ed.hiddenToks = hidden; ed.hiddenRanges = ranges;      /* (v221-pre4) hidden: 'line:start' -> true, for counting; ranges: line -> [[start, end], ...], what the editor reads */
    function unhide() { if (hidden.size) { hidden.clear(); ranges.clear(); hidSig = ''; ed.requestDraw(); } }
    function drawCovers() { let n = 0, sig = ''; const sT = ed.scroller.scrollTop, sL = ed.scroller.scrollLeft, H = ed.scroller.clientHeight; hidden.clear(); ranges.clear();
      for (const [key, c] of stolen) { const e = ed.lex[c.L], t = e && words(c.L).find(t => t.s === c.s); if (!t || tokText(c.L, t) !== c.text) { stolen.delete(key); continue; }
        const xs = ed.layout(c.L).xs, part = c.x0 !== undefined && (c.x0 > xs[t.s] + 0.5 || c.x1 < xs[t.e] - 0.5);
        if (!part) { hidden.set(c.L + ':' + c.s, true); const r = ranges.get(c.L); if (r) r.push([t.s, t.e]); else ranges.set(c.L, [[t.s, t.e]]); sig += c.L + ':' + c.s + ','; continue; }
        const y = ed.tops[c.L] - sT, h = lineH(c.L); if (y > H || y + h < 0) continue;
        const r = coverPool[n] || (coverPool[n] = mk('rect', {}, covers)); n++; r.setAttribute('display', 'inline'); const xa = c.x0, xb = c.x1;
        r.setAttribute('x', (ed.padLeft - sL + xa).toFixed(1)); r.setAttribute('y', y.toFixed(1)); r.setAttribute('width', Math.max(0, xb - xa).toFixed(1)); r.setAttribute('height', h.toFixed(1));
        r.setAttribute('fill', (ed._band && ed._band(e, c.L)) || ed.theme.background || '#101216'); }
      for (; n < coverPool.length; n++) coverPool[n].setAttribute('display', 'none');
      if (sig !== hidSig) { hidSig = sig; ed.requestDraw(); } }
    // A coiled snake passes BEHIND the letters, not behind the whole word (Chip: "they need to be behind the pixels of the
    // words, only"): the turns at the back are drawn, and then the word itself is drawn again on top of them - the
    // same letters at the same places in the same font, weight, slant and colours - so the snake shows between and
    // around the letters. The turns at the front go on top of that.
    let sid = 0;
    const snakes = SNAKES.map((look, i) => { const root = mk('g', { display: 'none' }, snakeLayer), B = { fill: look.body, stroke: 'rgba(0,0,0,0.55)', 'stroke-linejoin': 'round' }, S = { fill: 'none', stroke: look.band, 'stroke-linecap': 'round' };
      const back = mk('g', {}, root), words = mk('g', {}, root), front = mk('g', {}, root);
      const g = { root, back, front, bfill: mk('path', B, back), bstripes: mk('path', S, back), fill: mk('path', B, front), belly: mk('path', { fill: 'none', stroke: look.dark, 'stroke-linecap': 'round', opacity: 0.35 }, front), stripes: mk('path', S, front), head: mk('g', {}, front), slots: [] };
      for (let k = 0; k < 3; k++) { const id = 'snk-w' + (sid++), gr = mk('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 }, words); g.slots.push({ gr, id, el: mk('text', { display: 'none' }, words), key: '' }); }
      g.tongue = mk('path', { d: 'M3,0 L6.4,0 L7.8,-1.1 M6.4,0 L7.8,1.1', fill: 'none', stroke: '#ff4a6a', 'stroke-width': 0.45, 'stroke-linecap': 'round' }, g.head);
      g.mouth = mk('path', { fill: '#7a1024', stroke: 'rgba(0,0,0,0.5)', 'stroke-width': 0.25, display: 'none' }, g.head);
      g.lower = mk('g', {}, g.head); mk('path', { d: 'M-3,-0.2 L-3,2 C-1,2.9 2.2,2.6 3.9,0.9 Q4.4,0.4 4.4,0 Z', fill: look.body, stroke: 'rgba(0,0,0,0.55)', 'stroke-width': 0.3 }, g.lower);
      g.upper = mk('g', {}, g.head); mk('path', { d: 'M-3,0.2 L-3,-2 C-1,-2.9 2.2,-2.6 3.9,-0.9 Q4.4,-0.4 4.4,0 Z', fill: look.body, stroke: 'rgba(0,0,0,0.55)', 'stroke-width': 0.3 }, g.upper);
      mk('path', { d: 'M-2.4,-0.9 Q0.6,-1.7 3,-0.8', fill: 'none', stroke: look.band, 'stroke-width': 0.5, 'stroke-linecap': 'round' }, g.upper);
      mk('circle', { cx: 1.5, cy: -1.25, r: 0.75, fill: '#fff8c0' }, g.upper); mk('ellipse', { cx: 1.6, cy: -1.25, rx: 0.24, ry: 0.65, fill: '#101010' }, g.upper);
      return { look, g, state: 'gone', trail: [], hx: 0, hy: 0, L: -1, t: 0, ph: rnd(0, 6), seed: rnd(0, 9), enterAt: 0, away: 0, belly: 0, bpos: 0, jaw: 0 }; });
    // the word a snake is wound round, drawn again in one of its three slots
    function sWord(slot, ref) { const L = ref.L, t = ref.t, e = ed.lex[L]; if (!e || !words(L).includes(t)) { slot.el.setAttribute('display', 'none'); return; }
      const st = ed.style(ed.kindOf(t)), xs = ed.layout(L).xs, px = Math.round(ed.fontSize * ed.scaleOf(t.k) * 100) / 100, text = tokText(L, t), cols = [].concat(st.fill || ed.theme.styles.text.fill || '#ddd');
      const key = [L, t.s, text, px, st.weight, st.slant, cols.join(), ed.tops[L], xs[t.s]].join('|'); slot.el.setAttribute('display', 'inline'); if (key === slot.key) return; slot.key = key;
      while (slot.gr.firstChild) slot.gr.removeChild(slot.gr.firstChild); cols.forEach((c, i) => mk('stop', { offset: cols.length > 1 ? i / (cols.length - 1) : 0, 'stop-color': c }, slot.gr));
      const k = -Math.tan(((st.slant || 0) * Math.PI) / 180), xl = []; for (let c = t.s; c < t.e; c++) xl.push((xs[c] - xs[t.s]).toFixed(2));
      slot.el.textContent = text; slot.el.setAttribute('x', xl.join(' ')); slot.el.setAttribute('y', 0); slot.el.setAttribute('font-family', ed.fontFamily); slot.el.setAttribute('font-size', px); slot.el.setAttribute('font-weight', st.weight || 400);
      slot.el.setAttribute('fill', cols.length > 1 ? `url(#${slot.id})` : cols[0]); slot.el.setAttribute('xml:space', 'preserve'); slot.el.style.whiteSpace = 'pre';
      slot.el.setAttribute('transform', `matrix(1,0,${k.toFixed(4)},1,${(xs[t.s] + k * 0.33 * px).toFixed(2)},${ed._baseline(L).toFixed(2)})`); }
    const sBase = L => floorY(L) - 3.6 * unit0();                                       // where a snake's spine runs along line L
    const SLEN = 170, SWID = 5.6;                                                      // a snake's length and thickness, in drawing units
    // in over any edge of the page - top, bottom or either side, anywhere along it (Chip: "The snakes need to come from
    // every direction, not just the sides") - and straight for a word, in a curve
    function sEnter(sn, now) { const vis = seen(); if (!vis.length) return; const u = unit0(), W = svg._w || 800, H = ed.scroller.clientHeight, sT = ed.scroller.scrollTop, x0 = ed.scroller.scrollLeft - ed.padLeft, len = (SLEN + 10) * u;
      const side = Math.floor(Math.random() * 4), a = rnd(-0.5, 0.5); let dx = 0, dy = 0;                                  // (dx,dy): the way it is heading as it comes in, a little off square
      if (side === 0) { sn.hx = x0 - 6 * u; sn.hy = sT + rnd(0.05, 0.95) * H; dx = Math.cos(a); dy = Math.sin(a); sn.L = pick(vis); }
      else if (side === 1) { sn.hx = x0 + W + 6 * u; sn.hy = sT + rnd(0.05, 0.95) * H; dx = -Math.cos(a); dy = Math.sin(a); sn.L = pick(vis); }
      else if (side === 2) { sn.hx = x0 + rnd(0.05, 0.95) * W; sn.hy = sT - 8 * u; dx = Math.sin(a); dy = Math.cos(a); sn.L = vis[0]; }
      else { sn.hx = x0 + rnd(0.05, 0.95) * W; sn.hy = sT + H + 8 * u; dx = Math.sin(a); dy = -Math.cos(a); sn.L = vis[vis.length - 1]; }
      if (side < 2) { let best = sn.L, bd = 1e9; for (const L of vis) { const d = Math.abs(floorY(L) - sn.hy); if (d < bd) { bd = d; best = L; } } sn.L = best; }
      sn.trail = [{ x: sn.hx, y: sn.hy }, { x: sn.hx - dx * len, y: sn.hy - dy * len }];
      sn.state = 'slither'; sn.fast = true; sn.full = false; sn.belly = 0; sn.bpos = 0; sn.t = 0; sn.away = 0; sn.next = null; sn.last = null;
      sChoose(sn, true); if (sn.state === 'slither') { const fl = floor(sn.L, sn.hx); sn.tx = fl ? rnd(fl.a, fl.b) : sn.hx; } }
    // a snake's life: pick a word nearby (this line or a few up or down), slide over to it in a curve, and either coil
    // round it from one end to the other or - one time in four - swallow it whole and wander off slowly with the lump
    // inside (Chip: "You could have them sometimes swallow words and wander away slowly, all filled up")
    function sHeading(sn, dflt) { const tr = sn.trail, q = tr[Math.min(tr.length - 1, 6)] || tr[0], hl = tr.length > 1 ? Math.hypot(tr[0].x - q.x, tr[0].y - q.y) : 0; return hl > 0.5 ? [(tr[0].x - q.x) / hl, (tr[0].y - q.y) / hl] : [dflt || 1, 0]; }
    // off the page at any angle at all (Chip: "They need to all leave at random angles, as well"): turning from the way
    // it was heading into a straight run that takes its whole length out of sight. why: 'flee' (someone is typing: fast),
    // 'full' (it has eaten: slowly), 'done' (nothing left to wind round or eat)
    function sLeave(sn, why) { const u = unit0(), W = svg._w || 800, H = ed.scroller.clientHeight, sT = ed.scroller.scrollTop, x0 = ed.scroller.scrollLeft - ed.padLeft, a = rnd(0, Math.PI * 2), dx = Math.cos(a), dy = Math.sin(a), [hx, hy] = sHeading(sn, dx);
      const tx = Math.abs(dx) < 1e-3 ? 1e9 : ((dx > 0 ? x0 + W : x0) - sn.hx) / dx, ty = Math.abs(dy) < 1e-3 ? 1e9 : ((dy > 0 ? sT + H : sT) - sn.hy) / dy, total = Math.max(0, Math.min(tx > 0 ? tx : 1e9, ty > 0 ? ty : 1e9)) + (SLEN + 24) * u;
      const r1 = Math.min(40 * u, total * 0.3); if (sn.claim) sn.claim = null;
      sn.state = 'climb'; sn.leaving = why; sn.k = 0; sn.next = null; sn.toL = sn.L; sn.fast = false;
      sn.c = [{ x: sn.hx, y: sn.hy }, { x: sn.hx + hx * r1, y: sn.hy + hy * r1 }, { x: sn.hx + dx * total * 0.45, y: sn.hy + dy * total * 0.45 }, { x: sn.hx + dx * total, y: sn.hy + dy * total }]; }
    // a snake's life: pick a word that no other snake is on, slide over to it in a curve, and either coil round it from one
    // end to the other or - one time in three - swallow it whole and wander off slowly with the lump inside (Chip: "You
    // could have them sometimes swallow words and wander away slowly, all filled up"). One snake to a word, so they do
    // not pile up; with every word taken it roams; with no words left at all it goes.
    function sChoose(sn, entering) { const u = unit0(), cw = ed.adv * ed.fontSize; sn.t = 0; sn.next = null; sn.claim = null; sn.leaving = null;
      if (!entering && sn.state !== 'rear' && Math.random() < 0.1 && floor(sn.L, sn.hx)) { sn.state = 'rear'; sn.dur = rnd(2.5, 4.5); sn.y0 = sn.hy; return; }
      const c = []; let any = false; for (const L of seen()) { const xs = ed.layout(L).xs; for (const t of words(L)) { if (xs[t.e] - xs[t.s] < cw * 3 || stolen.has(lootKey(L, t))) continue; any = true;
        if (t === sn.last || (t.snk && t.snk !== sn && t.snk.claim === t && t.snk.state !== 'gone')) continue; if (!entering && Math.abs(L - sn.L) > 6) continue;
        const mid = (xs[t.s] + xs[t.e]) / 2, d = Math.abs(mid - sn.hx) + Math.abs(L - sn.L) * 40 * u; if (d < (entering ? 900 : 520) * u) c.push({ L, t, a: xs[t.s], b: xs[t.e], d }); } }
      const [hxn, hyn] = sHeading(sn, 1);
      if (!c.length) { if (!any) return entering ? (sn.state = 'gone', sn.enterAt = Infinity) : sLeave(sn, 'done');                                   // nothing left on the page for a snake
        const W = svg._w || 800, H = ed.scroller.clientHeight, vis = seen(), L = pick(vis), tx = ed.scroller.scrollLeft - ed.padLeft + rnd(0.08, 0.92) * W, ty = sBase(L), r = Math.min(40 * u, Math.hypot(tx - sn.hx, ty - sn.hy) * 0.5), dd = Math.sign(tx - sn.hx) || 1;      // every word has its snake: go for a wander
        sn.state = 'climb'; sn.k = 0; sn.toL = L; sn.c = [{ x: sn.hx, y: sn.hy }, { x: sn.hx + hxn * r, y: sn.hy + hyn * r }, { x: tx - dd * r, y: ty }, { x: tx, y: ty }]; return; }
      c.sort((p, q) => p.d - q.d); const w = c[Math.floor(Math.random() * Math.min(c.length, 24))], h = lineH(w.L), eat = Math.random() < 0.33, wrapR = rnd(0.38, 0.5), R = h * wrapR, mid = ed.tops[w.L] + h * 0.56, top = eat ? mid : mid - R;
      const fromA = sn.hx < (w.a + w.b) / 2, e0 = fromA ? w.a : w.b, e1 = fromA ? w.b : w.a, d1 = fromA ? 1 : -1;
      const reach = Math.min(34 * u, Math.max(10 * u, Math.hypot(e0 - sn.hx, top - sn.hy) * 0.5)), x0 = eat ? e0 - d1 * 5 * u : e0;
      sn.last = w.t; sn.claim = w.t; w.t.snk = sn; sn.state = 'climb'; sn.k = 0; sn.toL = w.L; sn.c = [{ x: sn.hx, y: sn.hy }, { x: sn.hx + hxn * reach, y: sn.hy + hyn * reach }, { x: x0 - d1 * reach, y: top }, { x: x0, y: top }];
      sn.next = eat ? { eat: { e0, e1, L: w.L, t: w.t, y: mid } } : { wrap: { e0, e1, R: wrapR, ref: { L: w.L, t: w.t } } }; }
    function sStep(sn, dt, now) {
      const u = unit0(), g = sn.g, len = SLEN * u, wd = SWID * u, sT = ed.scroller.scrollTop, sL = ed.scroller.scrollLeft, W = svg._w || 800, H = ed.scroller.clientHeight;
      sn.t += dt; let v = (sn.full ? 11 : 24) * u, moving = true, hide = false;
      if (!sn.leaving && sn.state !== 'gone' && (sn.L >= ed.lex.length || ed.tops[sn.L] === undefined)) { sn.state = 'gone'; sn.enterAt = 0; }
      if (sn.state === 'gone') { g.root.setAttribute('display', 'none'); if (out && now >= sn.enterAt) sEnter(sn, now); if (sn.state === 'gone') return; }
      const vis = (sn.hy > sT - 20 && sn.hy < sT + H + 20) || sn.state === 'bitten' || sn.state === 'flung'; sn.away = vis ? 0 : sn.away + dt; if (sn.away > 3 && !sn.leaving) { sn.state = 'gone'; sn.enterAt = now + 400; return; }
      if (sn.full) { sn.bpos = Math.min(0.36, sn.bpos + dt * 0.11); sn.belly = Math.min(1, sn.belly + dt * 2.2); }
      // (v221-pre3; Chip: "if a hippo runs into a snake, it bites it and flings it around a few times before it goes flying")
      // 'bitten': the head end is in the hippo's jaws and goes where they go - and since the body is drawn along where the
      // head has been, the rest of the snake cracks after it like a whip. 'flung': let go at the top of a swing, it sails
      // off across the page, writhing, and is gone; it comes back later, as a snake that has eaten does.
      // The body is a ROPE while this lasts (sn.rope: points a fixed distance apart, each carrying on the way it was
      // going, pulled down a little, and held to its neighbours) - so with one end in the jaws the rest swings out and
      // cracks back as the head is thrown about, and once let go the whole snake tumbles through the air.
      if (sn.state === 'bitten' || sn.state === 'flung') { const h = sn.by, M = 26, seg = len / (M - 1), h2 = Math.min(dt, 1 / 30); moving = true;
        if (!sn.rope) { const tr = sn.trail && sn.trail.length ? sn.trail : [{ x: sn.hx, y: sn.hy }]; let ti = 0, sg = 0, px = tr[0].x, py = tr[0].y; sn.rope = [];
          for (let n = 0; n < M; n++) { sn.rope.push({ x: px, y: py, px, py }); let need = seg; while (need > 0 && ti < tr.length - 1) { const a = tr[ti], b = tr[ti + 1], sl = Math.hypot(b.x - a.x, b.y - a.y) || 1e-6, left = sl - sg; if (left > need) { sg += need; need = 0; } else { need -= left; ti++; sg = 0; } const k = sg / sl; px = a.x + (b.x - a.x) * k; py = a.y + (b.y - a.y) * k; } if (need > 0) px -= need * 0.5; } }
        const R = sn.rope;
        if (sn.state === 'bitten' && (!h || h.state !== 'charge' || !(h.shake > 0))) { sn.state = 'flung'; sn.t = 0; const vx = (h ? h.dir : 1) * rnd(420, 760) * (Math.random() < 0.25 ? -0.7 : 1) + rnd(-90, 90), vy = -rnd(760, 1200);      /* (one in four goes back over his shoulder) */ for (const q of R) { q.px -= vx * h2; q.py -= vy * h2; } sn.by = null; if (h) h.bit = null; }      /* let go: the whole rope is given the throw, on top of whatever swing it had */
        for (const q of R) { const vx = (q.x - q.px) * 0.996, vy = (q.y - q.py) * 0.996; q.px = q.x; q.py = q.y; q.x += vx; q.y += vy + (sn.state === 'flung' ? 1250 : 450) * h2 * h2; }
        for (let it = 0; it < 12; it++) { if (sn.state === 'bitten') { const m0 = hMouthPt(h), my = hMouthY(h.M), m = { x: m0.x, y: my + (m0.y - my) * 1.5 }, k = Math.min(1, sn.t / 0.1); R[0].x += (m.x - R[0].x) * k; R[0].y += (m.y - R[0].y) * k; }      /* (v222-pre2: held at the very front of the teeth, which swing half as far again as the middle of the mouth; twice the passes, so the pull reaches the tail) */
          for (let n = 1; n < M; n++) { const a = R[n - 1], b = R[n], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-6, e = (d - seg) / d; if (n === 1 && sn.state === 'bitten') { b.x -= dx * e; b.y -= dy * e; } else { a.x += dx * e * 0.5; a.y += dy * e * 0.5; b.x -= dx * e * 0.5; b.y -= dy * e * 0.5; } } }
        sn.hx = R[0].x; sn.hy = R[0].y; sn.trail = R.map(q => ({ x: q.x, y: q.y, hide: false }));
        if (sn.state === 'flung') { let offs = true; for (const q of R) { const sx = ed.padLeft - sL + q.x, sy = q.y - sT; if (sx > -30 && sx < W + 30 && sy < H + 30) { offs = false; break; } }
          if (offs || sn.t > 7) { sn.state = 'gone'; sn.rope = null; sn.full = false; sn.belly = 0; sn.away = 0; sn.trail = []; sn.enterAt = out ? now + rnd(4000, 9000) : Infinity; g.root.setAttribute('display', 'none'); return; } } }
      else if (sn.rope) sn.rope = null;
      if (sn.state === 'slither' || sn.state === 'flee') {
        if (sn.state === 'flee') v = 190 * u; else if (sn.fast) v = 90 * u;                     // (in from the side of the page at a good lick)
        const d = sn.tx - sn.hx, mv = Math.min(Math.abs(d), v * dt); sn.hx += Math.sign(d) * mv; if (sn.state === 'slither') sn.hy += (sBase(sn.L) - sn.hy) * Math.min(1, dt * (sn.full ? 1.2 : 5));
        if (Math.abs(d) <= mv + 0.01) { if (sn.state === 'flee' || sn.full) { const full = sn.full; sn.state = 'gone'; sn.full = false; sn.enterAt = full && out ? now + rnd(3000, 7000) : Infinity; g.root.setAttribute('display', 'none'); return; }
          if (sn.t > 0.3) { sn.fast = false; sChoose(sn); } else sn.tx = sn.hx + (Math.random() < 0.5 ? -1 : 1) * 0.01; }
      } else if (sn.state === 'wrap') {
        const w = sn.w, h = lineH(sn.L), cy = ed.tops[sn.L] + h * 0.56, R = h * (w.R || 0.46), span = sn.th1 - Math.PI / 2, dxdth = (w.e1 - w.e0) / span;
        sn.th += v * dt / Math.sqrt(R * R + dxdth * dxdth); if (sn.th >= sn.th1) { sn.th = sn.th1; }
        sn.hx = w.e0 + dxdth * (sn.th - Math.PI / 2); sn.hy = cy - R * Math.sin(sn.th); hide = Math.cos(sn.th) > 0.15 ? w.ref : false;
        if (sn.th >= sn.th1) sChoose(sn);
      } else if (sn.state === 'climb') {
        const c = sn.c, L3 = Math.hypot(c[3].x - c[0].x, c[3].y - c[0].y) * 1.25 + 30 * u; if (sn.fast) v = 70 * u; if (sn.leaving) v = (sn.leaving === 'flee' ? 200 : sn.leaving === 'full' ? 15 : 34) * u; sn.k = Math.min(1, sn.k + v * dt / L3); const k = sn.k, q = 1 - k;
        sn.hx = q * q * q * c[0].x + 3 * q * q * k * c[1].x + 3 * q * k * k * c[2].x + k * k * k * c[3].x; sn.hy = q * q * q * c[0].y + 3 * q * q * k * c[1].y + 3 * q * k * k * c[2].y + k * k * k * c[3].y;
        if (k >= 1 && sn.leaving) { const why = sn.leaving; sn.leaving = null; sn.state = 'gone'; sn.full = false; sn.belly = 0; sn.enterAt = why === 'full' && out ? now + rnd(3000, 8000) : Infinity; g.root.setAttribute('display', 'none'); return; }
        if (k >= 1) { sn.L = sn.toL; sn.t = 1; sn.fast = false; const nx = sn.next; sn.next = null;
          if (nx && nx.wrap) { const w = nx.wrap, pitch = pick([rnd(16, 24), rnd(24, 36), rnd(36, 52)]) * u, n = Math.max(1, Math.round(Math.abs(w.e1 - w.e0) / pitch)); /* a tight coil, a middling one or a long lazy one (Chip: "coil at varying pitches") */ sn.state = 'wrap'; sn.w = w; sn.th = Math.PI / 2; sn.th1 = Math.PI / 2 + 2 * Math.PI * n; }
          else if (nx && nx.eat && ed.lex[nx.eat.L] && words(nx.eat.L).includes(nx.eat.t) && !stolen.has(lootKey(nx.eat.L, nx.eat.t))) { const e = nx.eat; sn.state = 'eat'; sn.e = e; e.key = lootKey(e.L, e.t); stolen.set(e.key, { L: e.L, s: e.t.s, text: tokText(e.L, e.t), x0: e.e0, x1: e.e0 }); }
          else sChoose(sn); }
      } else if (sn.state === 'eat') {                                                  // mouth wide, straight through the word: it goes as the head passes over it
        const e = sn.e, d = e.e1 - sn.hx, mv = Math.min(Math.abs(d), 13 * u * dt); sn.hx += Math.sign(d) * mv; sn.hy += (e.y - sn.hy) * Math.min(1, dt * 8);
        const c = stolen.get(e.key); if (c) { c.x0 = Math.min(e.e0, sn.hx); c.x1 = Math.max(e.e0, sn.hx); }
        { const fr = Math.abs(sn.hx - e.e0) / (Math.abs(e.e1 - e.e0) || 1); sn.belly += (Math.min(1, 0.45 + 0.75 * fr) - sn.belly) * Math.min(1, dt * 9); sn.bw = Math.max(18 * u, fr * Math.abs(e.e1 - e.e0)); sn.bpos = (sn.bw / 2 + 7 * u) / len; }      /* (v221-pre4; Chip: "a snake should get fatter WHILE it's eating a word, not after." It did swell in step with the word, but from nothing, so most of the fattening came at the end. Now there is a plain bulge behind the head from the first letter, nearly full size by two thirds of the way.) */      /* it swells behind the head as the word goes in */
        if (Math.abs(d) <= mv + 0.01) { if (c) { delete c.x0; delete c.x1; } sn.full = true; sn.bw = Math.abs(e.e1 - e.e0); sn.belly = 1; sLeave(sn, 'full'); }        /* full: away at whatever angle, slowly, with the lump working its way down */
      } else if (sn.state === 'rear') {
        const up = Math.min(1, sn.t / 0.8), dn = Math.max(0, (sn.t - (sn.dur - 0.8)) / 0.8), k = Math.min(up, 1 - dn); sn.hy = sn.y0 - 13 * u * k * k * (3 - 2 * k); sn.hx += Math.sin(now / 420 + sn.seed) * u * 0.12; moving = sn.t < 0.8 || dn > 0;
        if (sn.t >= sn.dur) { sn.hy = sn.y0; sChoose(sn); }
      }
      // the trail: where the head has been, newest first, no longer than the snake (tr[0] is the head itself)
      const tr = sn.trail; if (!tr.length) tr.push({ x: sn.hx, y: sn.hy, hide });
      tr[0].x = sn.hx; tr[0].y = sn.hy; tr[0].hide = hide; if (!sn.rope && (tr.length < 2 || Math.hypot(tr[0].x - tr[1].x, tr[0].y - tr[1].y) > 1.2)) tr.unshift({ x: sn.hx, y: sn.hy, hide });
      let acc = 0, cut = tr.length; for (let i = 1; i < tr.length; i++) { acc += Math.hypot(tr[i].x - tr[i - 1].x, tr[i].y - tr[i - 1].y); if (acc > len + 4 * u) { cut = i + 1; break; } } tr.length = Math.min(tr.length, cut);
      // the spine: N points along the trail, smoothed, each pushed sideways by a wave that runs down the body
      const N = 60, ds = len / N; let pts = []; let ti = 0, seg = 0, px = tr[0].x, py = tr[0].y, ph = tr[0].hide || false;
      for (let n = 0; n <= N; n++) { pts.push({ x: px, y: py, hide: ph }); let need = ds;
        while (need > 0 && ti < tr.length - 1) { const a = tr[ti], b = tr[ti + 1], sl = Math.hypot(b.x - a.x, b.y - a.y) || 1e-6, left = sl - seg; if (left > need) { seg += need; need = 0; } else { need -= left; ti++; seg = 0; } const k = seg / sl; px = a.x + (b.x - a.x) * k; py = a.y + (b.y - a.y) * k; ph = (k < 0.5 ? a.hide : b.hide) || false; } }
      if (sn.state !== 'wrap') for (let pass = 0; pass < 2; pass++) pts = pts.map((p, n) => n === 0 || n === N ? p : { x: (pts[n - 1].x + 2 * p.x + pts[n + 1].x) / 4, y: (pts[n - 1].y + 2 * p.y + pts[n + 1].y) / 4, hide: p.hide });      // (rounds the corners where it turned)
      // (v221-pre9; Chip: "The snakes need to wiggle a lot more to make their progress across the screen believable.")
      // The bends are two and a half times as deep, and they now run back along the body exactly as fast as the snake
      // goes forward (a little faster: it slips) - so each bend stays where it is on the page while the snake pours
      // through it, which is how a snake gets along. Before, small ripples ran down it at one fixed rate whatever its
      // speed: three times too fast at a crawl. Standing still it only breathes.
      const KW = 0.3; { const moved = sn.lhx === undefined ? 0 : Math.min(60 * u, Math.hypot(sn.hx - sn.lhx, sn.hy - sn.lhy)); sn.lhx = sn.hx; sn.lhy = sn.hy; sn.ph += sn.rope ? dt * 9 : KW * (moved / ds) * 1.12 + dt * (moving ? 0.9 : 1.6); }
      // (v221-pre10; Chip: "Sometimes snakes suddenly straighten out all at once in a single frame and it is very distracting, unnatural." The depth of the bends was set outright by what the snake was doing - 6 crawling, 1.6 eating, 0.3 coiled - so the moment it reached a word the whole body snapped straight. Now the depth EASES to its new value over about a second, out as well as in.)
      const Awant = (sn.state === 'flung' ? 1.6 : sn.state === 'bitten' ? 1.2 : sn.state === 'wrap' ? 0.3 : sn.state === 'eat' ? 1.6 : sn.full ? 3.4 : 6); sn.amp = sn.amp === undefined || sn.rope ? Awant : sn.amp + (Awant - sn.amp) * Math.min(1, dt * 2.2); const A = sn.amp * u, sp = [], nb = sn.bpos * N, sig = Math.max(2.5, Math.min(16, (sn.bw || 0) / ds / 2.2)), lump = sn.belly * Math.min(lineH(Math.max(0, sn.L)) * 0.42, wd * 1.5);
      for (let n = 0; n <= N; n++) { const a = pts[Math.max(0, n - 1)], b = pts[Math.min(N, n + 1)], tl = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / tl, ny = (b.x - a.x) / tl, s = n / N;
        const wv = A * Math.min(1, n / 9) * (1 - 0.35 * Math.pow(n / N, 3)) * Math.sin(n * KW - sn.ph), z = (n - nb) / sig;
        const hw = wd / 2 * (s < 0.05 ? 0.8 : s < 0.25 ? 0.8 + (s - 0.05) : 1 - Math.pow((s - 0.25) / 0.75, 2.4) * 0.93) + (lump ? lump / (1 + z * z * z * z) : 0);
        sp.push({ x: pts[n].x + nx * wv, y: pts[n].y + ny * wv, nx, ny, hw, hide: pts[n].hide }); }
      // the body: an outline with its own thickness all the way down (so the tail tapers and a meal shows), one piece per visible stretch
      const f1 = v => v.toFixed(1), smooth = q => { let d = ''; for (let i = 1; i < q.length - 1; i++) d += `Q${f1(q[i][0])},${f1(q[i][1])} ${f1((q[i][0] + q[i + 1][0]) / 2)},${f1((q[i][1] + q[i + 1][1]) / 2)}`; return d + `L${f1(q[q.length - 1][0])},${f1(q[q.length - 1][1])}`; };
      const D = { f: ['', ''], b: ['', ''] }; let dBelly = '', run = [], cur = false; const refs = [];
      const flush = () => { if (run.length > 1) { const Lp = run.map(p => [p.x + p.nx * p.hw, p.y + p.ny * p.hw]), Rp = run.map(p => [p.x - p.nx * p.hw, p.y - p.ny * p.hw]).reverse(), o = cur ? D.b : D.f;
          o[0] += `M${f1(Lp[0][0])},${f1(Lp[0][1])}` + smooth(Lp) + `L${f1(Rp[0][0])},${f1(Rp[0][1])}` + smooth(Rp) + 'Z';
          if (!cur) dBelly += `M${f1(run[0].x)},${f1(run[0].y)}` + smooth(run.map(p => [p.x, p.y])); } run = []; };
      for (let n = 0; n <= N; n++) { const p = sp[n], back = !!p.hide; if (back && !refs.includes(p.hide)) refs.push(p.hide);
        if (n && back !== cur) { run.push(p); flush(); run = [sp[n - 1]]; } cur = back; run.push(p);                     // (the two pieces share a point, so the body has no gap where it goes behind)
        if (n % 3 === 1 && n > 2 && n < N - 4) { const k = 0.78; (back ? D.b : D.f)[1] += `M${f1(p.x + p.nx * p.hw * k)},${f1(p.y + p.ny * p.hw * k)}L${f1(p.x - p.nx * p.hw * k)},${f1(p.y - p.ny * p.hw * k)}`; } }
      flush();
      g.root.setAttribute('display', 'inline'); g.root.setAttribute('transform', `translate(${(ed.padLeft - sL).toFixed(1)},${(-sT).toFixed(1)})`);
      g.fill.setAttribute('d', D.f[0] || 'M0,0'); g.fill.setAttribute('stroke-width', (0.5 * u).toFixed(2)); g.bfill.setAttribute('d', D.b[0] || 'M0,0'); g.bfill.setAttribute('stroke-width', (0.5 * u).toFixed(2));
      g.stripes.setAttribute('d', D.f[1] || 'M0,0'); g.stripes.setAttribute('stroke-width', (1.5 * u).toFixed(2)); g.bstripes.setAttribute('d', D.b[1] || 'M0,0'); g.bstripes.setAttribute('stroke-width', (1.5 * u).toFixed(2));
      g.belly.setAttribute('d', dBelly || 'M0,0'); g.belly.setAttribute('stroke-width', (0.5 * u).toFixed(2));
      g.slots.forEach((sl, k) => { if (refs[k]) sWord(sl, refs[k]); else sl.el.setAttribute('display', 'none'); });
      const p0 = sp[0], p1 = sp[2], ang = Math.atan2(p0.y - p1.y, p0.x - p1.x), rearing = sn.state === 'rear' && sn.t > 0.6, eating = sn.state === 'eat';
      // the jaws: they open as it closes on a word it means to eat, stay wide while the word goes in, and shut after
      const want = eating ? 1 : sn.state === 'climb' && sn.next && sn.next.eat ? clamp((sn.k - 0.55) / 0.35, 0, 1) : 0; sn.jaw += (want - sn.jaw) * Math.min(1, dt * 9);
      const ja = 36 * sn.jaw, jr = ja * Math.PI / 180, face = rearing ? (sn.face || 1) : (Math.cos(ang) < 0 ? -1 : 1), hs = u * (SWID / 3.3) * (1.02 + 0.22 * sn.jaw); if (!rearing) sn.face = face;
      const hp = p0.hide ? g.back : g.front; if (g.head.parentNode !== hp) hp.appendChild(g.head);
      g.upper.setAttribute('transform', `rotate(${(-ja).toFixed(1)},-2.6,0)`); g.lower.setAttribute('transform', `rotate(${(ja * 0.8).toFixed(1)},-2.6,0)`);
      g.mouth.setAttribute('display', 'none'); if (false) g.mouth.setAttribute('d', `M-2.6,0 L${(-2.6 + 6.6 * Math.cos(jr)).toFixed(2)},${(-6.6 * Math.sin(jr)).toFixed(2)} Q${(-2.6 + 4.4 * Math.cos(jr * 0.1)).toFixed(2)},0 ${(-2.6 + 6.6 * Math.cos(jr * 0.8)).toFixed(2)},${(6.6 * Math.sin(jr * 0.8)).toFixed(2)} Z`);
      g.head.setAttribute('transform', rearing ? `translate(${p0.x.toFixed(1)},${p0.y.toFixed(1)}) scale(${(hs * face).toFixed(3)},${hs.toFixed(3)}) rotate(${(8 * Math.sin(now / 500 + sn.seed)).toFixed(1)})`
        : `translate(${p0.x.toFixed(1)},${p0.y.toFixed(1)}) rotate(${(ang * 180 / Math.PI).toFixed(1)}) scale(${hs.toFixed(3)},${(hs * face).toFixed(3)})`);
      g.tongue.setAttribute('display', sn.jaw < 0.1 && !sn.full && Math.sin(now / 1000 * (rearing ? 9 : 2.3) + sn.seed) > (rearing ? 0 : 0.8) ? 'inline' : 'none');
    }

    // ── HIPPOS (Chip: "Let's add raging hippos that knock words out of the way and chomp them in pieces. Make it really
    // fluid. We need the occasional to spray poop all over after smashing things.") ──
    // Three of them, each about two and a half lines tall, charging across the page from either side at a gallop. The
    // line at mouth height gets chomped - jaws swing open as a word comes up and snap on it, and it falls away in bits;
    // the words on the line above and the line below are barged aside, whole, spinning. Now and then one that has
    // smashed enough digs in, slides to a stop, whirls its tail and showers the page behind it, then charges on.
    // Like the looters and the snakes they only cover words over: the text is never changed, and a keystroke undoes it all.
    const hippoLayer = mk('g', {}, svg), splatLayer = mk('g', {}, null), splats = [], blobs = [], splatPool = []; svg.insertBefore(splatLayer, covers.nextSibling);
    // (v220; Chip, 25 Nov 2026, with two cartoon hippos for reference: "Can you make the hippos look more like these?") Round and
    // glossy now, not furious: a barrel of a body on short thick legs with white toenails, a great rounded muzzle with
    // freckles and a nostril on its own bump, big bright eyes standing up out of the top of the head, small round ears
    // with colour inside, a wide grin that shows the inside of the mouth, a tongue and two peg teeth. The joints are
    // where they were, so the trot, the chomp and the spray are unchanged.
    const HIP = [{ body: '#8d8a9c', belly: '#d3a4b6', dark: '#5f5c6e', muzzle: '#a09db0', ear: '#e8663e', iris: '#8a4a22', nail: '#f4f1ea' },      // slate grey, a little violet
      { body: '#8a6f62', belly: '#c9a193', dark: '#5a443b', muzzle: '#d2a698', ear: '#e9a59a', iris: '#19b6a0', nail: '#e9dccb' },                 // brown, with a peach muzzle and green eyes
      { body: '#7d8d9c', belly: '#d6aebd', dark: '#4f5c69', muzzle: '#95a5b3', ear: '#f08fa0', iris: '#3b6fd0', nail: '#f4f1ea' }];                // blue-grey
    const HLONG = 8, HDROP = 7, HNOD = 7;      /* (v222-pre9; Chip's screen recording of a hippo running: the head hangs well below the line of the back, the muzzle pointing forward and DOWN, and the belly nearly brushes the grass - only the bottom quarter of the animal is leg. So the head 7 lower (was 4) and tipped 7 degrees nose-down at rest, the belly a tenth deeper (not more: Chip asked on v220 for daylight between belly and legs).) */ //      // (v222-pre8) how much further out each end of the hippo is than it was, and how much lower the head is carried
    function buildHippo(look) { const root = mk('g', { display: 'none' }, hippoLayer), O = { stroke: look.dark, 'stroke-width': 0.45, 'stroke-linejoin': 'round' }, shine = { fill: 'none', stroke: '#ffffff', 'stroke-linecap': 'round' };
      const shadow = mk('ellipse', { cx: 1.5, cy: 0.7, rx: 34, ry: 1.75, fill: 'rgba(0,0,0,0.3)' }, root), flip = mk('g', {}, root), body = mk('g', {}, flip);
      // (each foot has a joint of its own, so it can lie flat on the ground while the leg above it turns)
      const leg = (px, py, w, c) => { const L = limb(body, px, py, 8, 7.4, w, c, (g, l) => { g._foot = mk('g', {}, g); mk('path', { d: 'M-5.2,1 C-5.8,-1.4 -3.6,-3.4 0,-3.4 C3.8,-3.4 6.2,-1.4 5.6,1 Z', fill: c }, g._foot); for (const th of [22, 47, 72]) { const r = w / 2 - 0.25, a = th * Math.PI / 180, x = r * Math.cos(a), y = r * Math.sin(a); mk('path', { d: 'M-1.05,0 Q0,-3 1.05,0 Q0,0.5 -1.05,0 Z', fill: look.nail, stroke: 'rgba(0,0,0,0.3)', 'stroke-width': 0.15, transform: `translate(${x.toFixed(2)},${y.toFixed(2)}) rotate(${(th - 90) * 0.55})` }, g._foot); } });      /* a rounded pad with three big white toenails. (v221-pre17; Chip: "The hippos' toenails need to be lower." They were on the pad's flat line, but the leg's round end hangs 5 units below that, so they sat half-way up the foot. Now they are round the front of the foot's bottom edge, where it meets the ground.) */ L.foot = L.b._foot; L.l2 = 7.4; return L; };
      const legFB = leg(23.5, -13.4, 9.6, look.dark), legHB = leg(-20.5, -13.4, 10, look.dark);
      // (v220-pre4; Chip: "a bit of a gap between their legs and their bellies. They should look fat, but powerful.") The whole
      // trunk - barrel, belly, back, tail, head - is carried RISE units higher on longer, thicker legs, so there is daylight
      // under the belly and a good length of leg showing; the drawing inside keeps its old coordinates.
      const RISE = 5, HEADK = 1.15,      /* (v220-pre7; Chip, with a third cartoon for reference: "Now they really look like dogs. Look at this hippo." What that one has: a long sagging barrel, pink underneath, on four short pillars set well apart; a great head carried on a neck as thick as the body, with folds in it - no ball on a stalk; a tuft on the tail. So: the barrel a tenth longer, the legs further apart and shorter, a neck, the head big again.) */ /* (v222-pre8; Chip, with three photographs of real hippos running: "we need to change their body shape to be longer and more realistic." What the photographs have that the drawing did not: a barrel more than twice as long as it is deep, the legs at its two ends, and the head carried LOW - its top no higher than the back, the back's line running straight on into it, no raised neck. So: the trunk half as long again (scale 1.5, was 1.12), each pair of legs 8 further out, the head 8 further forward and HDROP lower, the neck's hump taken off.) */ trunk = mk('g', { transform: `translate(0,${-RISE}) scale(1.5,1)` }, body);
      const tail = limb(trunk, -21, -19, 3.4, 2.8, 1.5, look.dark, (g, l) => mk('path', { d: `M0,${l - 0.6} C-2.4,${l} -2.2,${l + 3.6} -0.8,${l + 4.2} L-0.3,${l + 2.6} L0.3,${l + 4.6} L0.9,${l + 2.6} L1.6,${l + 4} C2.6,${l + 2.6} 2,${l} 0,${l - 0.6} Z`, fill: '#2a2026' }, g));      /* a tuft */
      /* (v222-pre11; Chip: "higher, rounder rump ... would be good" - in his video the highest point of the animal is over the hips, and the back runs gently DOWN from there to the shoulder) */ mk('path', { d: 'M-22,-14.5 C-24.6,-27.5 -16,-33.4 -8,-32.6 C0,-32 10,-30 17.5,-25.4 C19,-24.2 19.8,-22.6 20.2,-21 C22.6,-14 20.6,-5.6 13.7,-3.2 C5,-0.5 -9,-0.4 -15.8,-3.2 C-20.2,-5.2 -21.7,-9.8 -22,-14.5 Z', fill: look.body, ...O }, trunk);
      // (v220-pre2; Chip: "Can you make their bellies bounce up and down as they run.") The belly is a part of its own, hung
      // under the barrel: hStep stretches it downward from its top edge, a little behind the body's own rise and fall.
      const belly = mk('g', {}, trunk); mk('path', { d: 'M-17.5,-12 C-17,-5.5 -12,-1.3 -1,-1.3 C9,-1.3 14.6,-5.5 15.4,-12 Z', fill: look.body }, belly);
      mk('path', { d: 'M-17.6,-6.2 C-9,-0.9 8,-1 15.6,-5.4 C8,-10 -9,-10.4 -17.6,-6.2 Z', fill: look.belly, opacity: 0.8 }, belly);
      mk('path', { d: 'M-16.9,-7.6 C-14.6,-3.2 -9,-1.3 -1,-1.3 C7,-1.3 12.6,-3.2 14.8,-7.6', fill: 'none', ...O, 'stroke-linecap': 'round' }, belly);
      // (v220-pre3; Chip: "I think the back needs to bounce a little, too.") The top of the barrel is a part too, and heaves up
      // from y=-20 half a beat after the belly swings down. The shine along the back rides on it.
      const back = mk('g', {}, trunk); mk('path', { d: 'M-22.45,-20.00 C-21.97,-29.16 -14.77,-33.28 -8.00,-32.60 C0,-32 10,-30 17.5,-25.4 L17.5,-20 Z', fill: look.body }, back);
      mk('path', { d: 'M-22.45,-20.00 C-21.97,-29.16 -14.77,-33.28 -8.00,-32.60 C0,-32 10,-30 17.5,-25.4', fill: 'none', ...O, 'stroke-linecap': 'round' }, back);
      mk('path', { d: 'M-17,-28.4 C-11,-30.8 2,-30 11,-27', ...shine, 'stroke-width': 1.5, opacity: 0.32 }, back);                                  // the shine along the back
      mk('path', { d: 'M-19.6,-18 C-19.4,-13 -17.8,-9.4 -15.6,-7.6', ...shine, 'stroke-width': 0.9, opacity: 0.22 }, trunk);                              // and down the rump
      mk('path', { d: 'M7.5,-27.6 C10.6,-22 10.8,-12 8,-5 M11.4,-26 C13.6,-21 13.8,-13 11.8,-7', fill: 'none', stroke: look.dark, 'stroke-width': 0.6, 'stroke-linecap': 'round', opacity: 0.5 }, trunk);      // the folds behind the shoulder
      mk('path', { d: 'M5,-30.6 C10,-30.4 16,-29 21,-26.4 L24,-7.6 C21,-3.4 12,-3 7.5,-6.4 Z', fill: look.body }, trunk);                                   // the neck: as deep as the barrel, running up into the head
      mk('path', { d: 'M11.5,-9.4 C14,-5 20,-4.4 24.6,-8.4 C22,-12.6 15,-13 11.5,-9.4 Z', fill: look.belly, opacity: 0.8 }, trunk);                        // pink under the throat
      mk('path', { d: 'M24,-7.6 C22.6,-5.2 18,-3.6 12,-4 M5,-30.6 C8,-30.5 12,-29.8 16,-28.6', fill: 'none', ...O, 'stroke-linecap': 'round' }, trunk);
      mk('path', { d: 'M13.4,-27.6 C15.6,-23 15.6,-14 13.2,-8 M16.6,-26.6 C18.4,-22 18.2,-15 16.4,-10', fill: 'none', stroke: look.dark, 'stroke-width': 0.6, 'stroke-linecap': 'round', opacity: 0.5 }, trunk);      // its folds
      mk('path', { d: 'M-19.4,-12.6 C-18.6,-19.4 -8.4,-20 -6.2,-12.8 M5.6,-12.4 C6.6,-18 14.6,-18.4 16.4,-13', fill: 'none', stroke: look.dark, 'stroke-width': 0.55, 'stroke-linecap': 'round', opacity: 0.45 }, trunk);      // the haunch and the shoulder: the muscle over each near leg
      const legF = leg(20.5, -13.2, 10.2, look.body), legH = leg(-24, -13.2, 10.8, look.body);
      const head = mk('g', {}, mk('g', { transform: `translate(${19 + HLONG},${-19 - RISE + HDROP}) scale(${HEADK}) translate(-14,17)` }, body)),      /* (v220-pre5; Chip: "The hippos look too much like dogs." What says hippo is the HEAD - a third of the animal, with a muzzle like a suitcase - on legs like pillars, short and nearly straight. So: the head 1.3 times the size, from the neck; legs half as thick again, shorter, with broad pads.) */ cavity = mk('path', { fill: '#7a1f33', stroke: look.dark, 'stroke-width': 0.3, 'stroke-linejoin': 'round' }, head)      /* the inside of the mouth: all that shows of it, shut, is the dark line of the grin */
        ; mk('path', { d: 'M35.2,-12.6 L35.2,-9.4 Q36.5,-8.2 37.8,-9.4 L37.8,-12.6 Z M30.4,-12.6 L30.4,-10 Q31.5,-9 32.6,-10 L32.6,-12.6 Z', fill: '#fffdf4', stroke: 'rgba(0,0,0,0.4)', 'stroke-width': 0.25, 'stroke-linejoin': 'round' }, head);      /* (v220-pre8) two upper teeth, behind the lower jaw until it drops */
      const jaw = mk('g', {}, head);
      mk('path', { d: 'M22,-13.4 C26,-15 34,-15 39.4,-13.4 L39.4,-11.6 L22,-11.6 Z', fill: '#f2869a' }, jaw);                                            // the tongue (behind the upper lip until the jaw drops)
      mk('path', { d: 'M18.6,-13 L39,-13 C43,-13 43.6,-8.4 40,-7.2 C36,-6 32,-5.6 28.4,-4.6 C23.6,-3.2 18.4,-4.6 17.4,-9 C17.1,-10.6 17.6,-12 18.6,-13 Z', fill: look.muzzle, ...O }, jaw);      /* (v222-pre10) the jowl: deep under the hinge, shallower toward the chin */
      mk('path', { d: 'M26,-7 C30,-7.2 35,-8 39.6,-9.2', ...shine, 'stroke-width': 0.7, opacity: 0.25 }, jaw);
      mk('path', { d: 'M33.2,-12.6 L33.9,-18.4 Q34.9,-20 35.9,-18.2 L36.6,-12.6 Z M28.2,-12.6 L28.7,-16.2 Q29.5,-17.4 30.3,-16 L30.8,-12.6 Z', fill: '#fffdf4', stroke: 'rgba(0,0,0,0.4)', 'stroke-width': 0.25, 'stroke-linejoin': 'round' }, jaw);      // two peg teeth
      // (v222-pre10; Chip: "Think carefully about how a hippo's eye are positioned and the shape of a hippo face.") A hippo's
      // eyes, ears and nostrils are all on the TOP of its head, so they can be the only things above water. The eye is SMALL
      // and sits in a raised bony turret that stands up out of the skull line, well back - just ahead of the ear; the two
      // turrets are far apart, so from the side the far one shows only as a second bump, no eye. Ahead of the eye the face
      // DIPS (a long dished bridge), then swells into a muzzle wider and deeper than the skull, with the nostrils raised
      // on its top front corner and a heavy upper lip hanging over the lower jaw. The lower jaw is deepest at the BACK -
      // the jowl under the eye - and hinges far back. The drawing had two great white balls standing on a round dome
      // over a muzzle like a box. Joints, hinge and mouth line are where they were, so the chomp and the faces still work.
      const EX = 22.6, EY = -29.5, ER = 2.05, arc = (r, a1, a2, grow) => { const P = (t, k) => `${(EX + (r + k) * Math.cos(t * Math.PI / 180)).toFixed(2)},${(EY + (r + k) * Math.sin(t * Math.PI / 180)).toFixed(2)}`; return [`M${P(a1, 0)} A${r},${r} 0 0 1 ${P(a2, 0)} Z`, `M${P(a1, grow)} L${P(a2, grow)}`]; };
      mk('ellipse', { cx: 27, cy: -30.3, rx: 2.5, ry: 2.3, fill: look.dark, ...O }, head);                                                              // the far eye's turret: a bump on the far side of the head, no more
      mk('ellipse', { cx: 18.9, cy: -30.6, rx: 1.9, ry: 2.5, fill: look.dark, ...O, transform: 'rotate(6 18.9 -30.6)' }, head);                         // the far ear, showing over the crown
      const earA = mk('g', {}, head); mk('ellipse', { cx: 16.6, cy: -28.8, rx: 2.2, ry: 2.7, fill: look.body, ...O, transform: 'rotate(-14 16.6 -28.8)' }, earA); mk('ellipse', { cx: 16.7, cy: -28.6, rx: 1.15, ry: 1.6, fill: look.ear, transform: 'rotate(-14 16.7 -28.6)' }, earA);
      // the head: skull, the near eye's turret, the dished bridge, the nostrils' rise, the great hanging lip
      mk('path', { d: 'M12.6,-20 C12.2,-24.6 13.4,-27.8 16.6,-28.4 C18,-28.6 18.8,-29.6 19.6,-30.8 C20.8,-32.8 24.6,-32.9 25.7,-30.6 C26.4,-29.2 27.4,-28 29,-27.2 C31,-26.2 33,-26 34.6,-26.6 C36,-29 41.8,-30 43.8,-26.8 C46.8,-23.4 47,-16 44.8,-12.8 C43.4,-11 40.6,-11.2 39,-12 L20,-12 C15.2,-12.4 12.8,-15.4 12.6,-20 Z', fill: look.body, ...O }, head);
      mk('path', { d: 'M30.5,-24.6 C33.6,-26 41.4,-27.2 44.2,-24.2 C46.2,-20.4 46,-14.4 44,-12.9 C42.4,-11.8 40.4,-12 39,-12.4 L26.4,-12.4 C26.4,-17.6 27.6,-22 30.5,-24.6 Z', fill: look.muzzle, opacity: 0.85 }, head);      // the muzzle's own colour
      mk('path', { d: 'M29.6,-25.4 C31.4,-24.6 33.4,-24.4 35,-24.8', ...shine, 'stroke-width': 0.9, opacity: 0.3 }, head);
      mk('path', { d: 'M17.2,-25.4 C15.6,-21.6 16,-16.8 18.2,-13.6', fill: 'none', stroke: look.dark, 'stroke-width': 0.6, 'stroke-linecap': 'round', opacity: 0.45 }, head);      // the fold where the jowl meets the neck
      // (v220-pre3; Chip: "their noses should be really flared.") The nostrils stand up off the top front corner of the
      // muzzle, each a raised rim around a dark hole; hStep opens them wider still with every snort.
      const nose = mk('g', {}, head);
      mk('ellipse', { cx: 37.2, cy: -28.2, rx: 2.3, ry: 1.9, fill: look.body, ...O, transform: 'rotate(-12 37.2 -28.2)' }, nose);      // the far one: only its bump, from this side
      mk('ellipse', { cx: 41.6, cy: -27.2, rx: 3.1, ry: 2.6, fill: look.muzzle, ...O, transform: 'rotate(-20 41.6 -27.2)' }, nose); mk('ellipse', { cx: 42, cy: -27.4, rx: 2.1, ry: 1.6, fill: '#2a1a22', transform: 'rotate(-20 42 -27.4)' }, nose);
      mk('path', { d: 'M39.4,-29 C40.6,-30 42.6,-30.2 43.8,-29.2', ...shine, 'stroke-width': 0.55, opacity: 0.4 }, nose);
      for (const [x, y] of [[38.4, -20.4], [41, -19], [43.6, -20.6], [40, -16.4], [43, -16.2]]) mk('circle', { cx: x, cy: y, r: 0.42, fill: look.dark, opacity: 0.7 }, head);      // the whisker pits
      mk('path', { d: 'M20.4,-12.3 C18.2,-12.8 16.6,-14.4 16.4,-16.6', fill: 'none', stroke: look.dark, 'stroke-width': 0.75, 'stroke-linecap': 'round' }, head);      // the corner of the mouth, turned up
      mk('circle', { cx: 16.6, cy: -18.6, r: 1.5, fill: look.ear, opacity: 0.3 }, head);                                                                  // a touch of colour on the jowl
      // the near eye: small, in its turret, a ring of pink skin round it
      mk('circle', { cx: EX, cy: EY, r: ER + 0.75, fill: look.ear, opacity: 0.35 }, head); mk('circle', { cx: EX, cy: EY, r: ER, fill: '#fffdf6', ...O }, head); mk('circle', { cx: EX + 0.45, cy: EY + 0.15, r: 1.3, fill: look.iris }, head); mk('circle', { cx: EX + 0.65, cy: EY + 0.15, r: 0.75, fill: '#16100e' }, head); mk('circle', { cx: EX + 0.1, cy: EY - 0.55, r: 0.36, fill: '#ffffff' }, head);
      // The faces (v220-pre20 menace, v221-pre6 three moods and the squint), on the one eye that shows: MEAN - a heavy lid
      // across the top of it, sloping down toward the nose, a dark brow along it (scowl), and when he is worked up a lower
      // one that leaves a slit (glare); HAPPY - no lid, a brow arched high; PLAIN - neither. Squint: the eye screwed shut.
      const scowl = mk('g', {}, head), glare = mk('g', { opacity: 0 }, head);
      { const [d, l] = arc(ER + 0.15, -142, -20, 0.8); mk('path', { d, fill: look.body, ...O }, scowl); mk('path', { d: l, fill: 'none', stroke: look.dark, 'stroke-width': 0.85, 'stroke-linecap': 'round' }, scowl); }
      { const [d, l] = arc(ER + 0.15, -160, 12, 0.8); mk('path', { d, fill: look.body, ...O }, glare); mk('path', { d: l, fill: 'none', stroke: look.dark, 'stroke-width': 1.1, 'stroke-linecap': 'round' }, glare); }
      const happy = mk('g', { opacity: 0 }, head); mk('path', { d: `M${EX - 2.6},${EY - 3.3} Q${EX},${EY - 5.2} ${EX + 2.7},${EY - 3.4}`, fill: 'none', stroke: look.dark, 'stroke-width': 0.8, 'stroke-linecap': 'round' }, happy);
      const squint = mk('g', { opacity: 0 }, head);
      mk('circle', { cx: EX, cy: EY, r: ER + 0.3, fill: look.body, ...O }, squint); mk('path', { d: `M${EX - 1.9},${EY + 0.5} Q${EX},${EY - 1.5} ${EX + 1.9},${EY + 0.4} M${EX - 1.9},${EY + 0.5} L${EX - 3},${EY - 0.3} M${EX - 1.9},${EY + 0.7} L${EX - 3.1},${EY + 1} M${EX - 1.7},${EY + 1} L${EX - 2.5},${EY + 1.9}`, fill: 'none', stroke: look.dark, 'stroke-width': 0.8, 'stroke-linecap': 'round' }, squint);
      const puffs = [0, 1, 2, 3, 4, 5].map(() => mk('circle', { fill: '#ffffff', opacity: 0 }, head));      /* (v220-pre14: "steam coming from both hippo nostrils" - Chip) three puffs from the near nostril, three from the far */
      return { root, shadow, flip, body, belly, back, nose, legF, legH, legFB, legHB, tail, head, jaw, cavity, earA, puffs, scowl, glare, happy, squint }; }
    const HREST = { pose: 0, y: 0, lean: 0, f1: 0, f2: 0, fb1: 0, fb2: 0, h1: 0, h2: 0, hb1: 0, hb2: 0, head: 0, jaw: 4, ear: 0 };
    const HEAD = 10000;      // (v220) "All three": the hippos start coming out ten seconds in, "giving the rioters a head start" - Chip
    const hippos = HIP.map((look, i) => ({ g: buildHippo(look), state: 'gone', x: 0, M: -1, dir: 1, v: 0, ph: rnd(0, 6), pose: { ...HREST }, tailA: 60, seed: rnd(0, 9), enterAt: 0, hits: 0, snap: 0, toss: 0, t: 0 }));
    const hSc = () => unit0() * 1.78;      /* (v220-pre2: "about 2/3 the current size" - Chip; it was 2.67) */ //                                                    // px per drawing unit: about two and a half lines tall
    const hMouthPt = h => { const sc = hSc(), a = (h.pose.head || 0) * Math.PI / 180; return { x: h.x + h.dir * (19 + HLONG + 30 * Math.cos(a) + (h.lunge || 0)) * sc, y: hMouthY(h.M) + 30 * sc * Math.sin(a) }; };      /* (v221-pre3) where the front of his mouth is, in the page's coordinates, as his head turns */
    const hMouthY = M => ed.tops[M] + lineH(M) * 0.56, hFeetY = M => hMouthY(M) + (18.7 - HDROP) * hSc();
    function hStart(h, now) { const sT = ed.scroller.scrollTop, live = new Set(); let any = false, all = 0, left = 0; const cnt = new Map();
      for (const L of inView()) for (const t of words(L)) { all++; if (!stolen.has(lootKey(L, t))) { any = true; live.add(L); left++; cnt.set(L, (cnt.get(L) || 0) + 1); } }
      // (v223-pre2; Chip: "Let's not have the hippos linger for two minutes. Once there's nothing left, they can leave.") Sparing half of
      // what he passes on EVERY crossing meant the last few words took crossing after crossing. The half holds while the page is
      // more than half full; from there the odds of sparing a word fall with what is left (a quarter left: one in four), and with
      // under a tenth left he takes everything in his path - the stragglers go in a pass or two and the hippos are gone.
      const fr = all ? left / all : 0; h.spareP = fr < 0.1 ? 0 : Math.min(0.5, fr);
      // (v220-pre14; Chip: "After there's nothing left, the hippos should just leave, like the rioters.") He used to pick ANY line in view, so with a few words left the three of them went on thundering across bare lines for as long as it took to chance on those. Now a charge is only ever along a line where it will hit something (that line, the two above or the one below); with nothing left anywhere, nobody comes back.
      const vis = inView().filter(L => ed.tops[L] - lineH(L) * 0.7 >= sT - 2 && (live.has(L) || live.has(L - 1) || live.has(L - 2) || live.has(L + 1)));
      if (!any || !vis.length) { h.state = 'gone'; h.enterAt = any ? now + 800 : Infinity; return; }                                                       // nothing left to smash: they do not come back
      const sc = hSc(), W = svg._w || 800, x0 = ed.scroller.scrollLeft - ed.padLeft; h.M = pick(vis);
      // and with under half the page left he goes where the most is still standing (counting the lines he barges as well as his own),
      // keeping off the lines another hippo is already charging along - no more crossings spent on one last comma
      if (fr < 0.5) { const reach = L => (cnt.get(L - 2) || 0) + (cnt.get(L - 1) || 0) + (cnt.get(L) || 0) + (cnt.get(L + 1) || 0), busy = hippos.filter(o => o !== h && o.state === 'charge').map(o => o.M); let pool = vis.filter(L => !busy.some(M => Math.abs(M - L) < 3)); if (!pool.length) pool = vis;
        const top = Math.max(...pool.map(reach)); h.M = pick(pool.filter(L => reach(L) >= 0.8 * top)); }
      h.dir = Math.random() < 0.5 ? 1 : -1; h.x = h.dir > 0 ? x0 - 56 * sc : x0 + W + 56 * sc;
      h.bit = null; h.shake = 0; h.fate = new Map(); { const r = Math.random(); h.mood = r < 0.4 ? 'mean' : r < 0.75 ? 'happy' : 'plain'; h.squints = Math.random() < 0.5; h.sq = 0; }      /* (v221-pre6) a face for this crossing */ h.pace = Math.random() < 0.25 ? rnd(1.15, 1.4) : rnd(0.5, 1.1);      /* (v220-pre17: "The hippos sometimes run too fast." - Chip. The chargers were 1.5 - 2.1 and a dash doubled that; now nothing goes over 1.6 times the old speed.) */ h.w1 = rnd(0.5, 1.4); h.w2 = rnd(1.8, 3.4); h.chR = rnd(1.5, 3.3); h.burst = 0; h.burstAt = rnd(1, 4);      /* (v220-pre9; Chip: "Give the hippos more varied and varying speed, so they all look more unique.") each crossing has a pace of its own - a plodder, a trotter, one in four a real charger - that surges and slackens as it goes, with a sudden dash now and then; and its own rate of chomping */
      h.hurry = fr < 0.3; if (h.hurry) h.pace = fr < 0.15 ? rnd(1.3, 1.5) : rnd(1.05, 1.4);      /* (v223-pre2) mopping up, nobody plods: every crossing is a charger's, and he is back sooner */ h.state = 'charge'; h.v = 150 * unit0() * h.pace; h.t = 0; h.hits = 0; h.sprayed = false; h.sprayAt = Math.random() < 0.4 ? x0 + rnd(0.3, 0.7) * W : null; }
    function hBite(h, sn) { if (sn.state === 'eat' && sn.e) { const c = stolen.get(sn.e.key); if (c) { c.x0 = undefined; c.x1 = undefined; } sn.full = true; sn.bw = Math.abs(sn.e.e1 - sn.e.e0); }      /* (a word half swallowed is gone whole) */
          if (sn.claim) { if (sn.claim.snk === sn) sn.claim.snk = null; sn.claim = null; } sn.next = null; sn.leaving = null; sn.fast = false;      /* (v222-pre1; Chip: "Can you make the snakes remain fat, if they are, when the hippos get them and fling them?" The bite used to empty it - full and belly were cleared here. Now a snake with a word inside keeps its lump, at the size it had reached, through the shaking and the flight; it is only emptied when it has left the page.) */
          sn.state = 'bitten'; sn.t = 0; sn.by = h; h.bit = sn; h.shakeF = 3.6 * rnd(0.75, 1.3);      /* (v222-pre2; Chip: "Can the hippos fling snakes more violently. It seems like the flinging has slowed down." It had: the random rate went as low as 1.6 swings a second. Now 2.7 to 4.7 (faster than that and the snake's body cannot keep up, so it only shivers), the head through a wider arc and lunging forward and back with it, the rope livelier, and the throw at the end half as hard again.) */      /* (v221-pre7; Chip: "whip the snakes around about 50% faster, but still make the rate random +/- by maybe 50%" - it was 2.1 swings a second, every time; now 3.15 on average, anywhere from 1.6 to 4.7) */ h.shake = rnd(0.75, 1.15);      /* (v221-pre5: "about half the time they do now flinging it around" - it was 1.5 - 2.3 s) */ h.shakeT = 0; h.eatT = 0.3; api.bites++; }
    function hHit(h, sc) { const front = h.x + h.dir * (50 + HLONG) * sc, rear = h.x - h.dir * (18 + HLONG) * sc, lo = Math.min(front, rear), hi = Math.max(front, rear), cw = ed.adv * ed.fontSize; let ahead = false;
      for (const L of [h.M - 2, h.M - 1, h.M, h.M + 1]) { const e = ed.lex[L]; if (!e || !e.tokens.length) continue; const xs = ed.layout(L).xs, yb = ed.tops[L] + lineH(L) * 0.74;
        for (const t of words(L)) { const xa = xs[t.s], xb = xs[t.e], near = h.dir > 0 ? xa : xb; if (stolen.has(lootKey(L, t))) continue;
          // (v221-pre7; Chip: "The hippos should not wreck every word they pass by, but maybe half of them.") Each word is settled once per crossing, as it comes within reach: wrecked or left alone, even odds. One he leaves, he neither opens his mouth for nor touches; another crossing may get it.
          { const d = (near - front) * h.dir; if (d < 60 * sc) { const fate = h.fate || (h.fate = new Map()), key = lootKey(L, t); let spare = fate.get(key); if (spare === undefined) { spare = Math.random() < (h.spareP === undefined ? 0.5 : h.spareP); fate.set(key, spare); if (spare) api.spared++; } if (spare) continue; } }
          if (L === h.M && t.e - t.s >= 2 && (near - front) * h.dir > 0 && (near - front) * h.dir < 50 * sc) ahead = true;                                 // a word coming up at mouth height: open wide
          if ((near - front) * h.dir > 0 && (near - front) * h.dir < 60 * sc) h.eatT = 0.45;      /* (v220-pre10) something within reach, on his line or the ones he barges: that is when the mouth works */
          if (near < lo || near > hi) continue;
          const text = tokText(L, t), st = ed.style(ed.kindOf(t)), fill = [].concat(st.fill || '#ddd')[0], wt = st.weight || 400; stolen.set(lootKey(L, t), { L, s: t.s, text }); h.hits++;
          if (L === h.M && text.length >= 2) { h.snap = 0.2;                                                                                              // chomped: it comes apart in bites of one to three letters, and drops from his jaws
            for (let i = 0; i < text.length;) { const n = Math.min(text.length - i, 1 + Math.floor(Math.random() * 3)); fling(text.slice(i, i + n), fill, wt, xa + (i + n / 2) * cw, yb, h.dir * rnd(20, 420) + rnd(-140, 140), -rnd(80, 620), 0.05); i += n; } }
          else { h.toss = 0.3; const o = fling(text, fill, wt, (xa + xb) / 2, yb, h.dir * rnd(260, 820), -rnd(380, 1050) * (L < h.M ? 1.15 : 0.8), 0.07); }                // barged aside in one piece
        } }
      // (anything that has come down and is still on the page - a word, a bite of one - gets thrown about again when a hippo
      // goes through it, and again, until it is off the page: Chip)
      const top = hFeetY(h.M) - 34 * sc, bot = hFeetY(h.M) + 2 * sc;
      for (const o of flying) { if (!o.down || o.x < lo || o.x > hi || o.y < top || o.y > bot) continue;
        o.down = false; o.land = undefined; o.vx = h.dir * rnd(220, 860) + rnd(-260, 260); o.vy = -rnd(420, 1150); o.vr = rnd(-700, 700); h.toss = 0.3;
        if (Math.random() < 0.12) { const T = rnd(0.7, 1.2), W = svg._w || 800, tx = ed.scroller.scrollLeft - ed.padLeft + rnd(0.06, 0.94) * W, ty = ed.scroller.scrollTop + rnd(0.1, 0.94) * ed.scroller.clientHeight; o.vx = (tx - o.x) / T; o.vy = (ty - o.y) / T - 0.5 * o.G * T; o.land = T; o.t = 0; } }
      // (v221-pre3) a snake in the way: he takes it in his jaws (any part of it within reach of his mouth) and shakes it
      if (on('snakes') && !h.bit && !(h.biteCD > performance.now())) { const m = hMouthPt(h), R = 15 * sc;
        for (const sn of snakes) { if (sn.state === 'gone' || sn.state === 'bitten' || sn.state === 'flung' || sn.leaving === 'flung') continue; const tr = sn.trail || [];
          let hit = Math.hypot(sn.hx - m.x, sn.hy - m.y) < R; for (let i = 0; !hit && i < tr.length; i += 4) hit = Math.hypot(tr[i].x - m.x, tr[i].y - m.y) < R; if (!hit) continue;
          // (v221-pre5; Chip: "The hippos should bite the snakes randomly about 1/3 of the time, on average.") One throw of the dice per meeting: a snake he has let pass stays let pass for as long as it is still within reach (and 2.5 s after).
          { const nowT = performance.now(), sk = sn.skip || (sn.skip = new Map()), until = sk.get(h) || 0; if (nowT < until) { sk.set(h, nowT + 2500); continue; } if (Math.random() >= 1 / 3) { sk.set(h, nowT + 2500); api.passes++; continue; } }
          hBite(h, sn); break; } }
      // (v220; Chip: "The hippos can fling the rioters when crashing into them, causing whatever the rioter is carrying to
      // break into pieces and fly everywhere. It's a raucous scene.") Anybody in the way goes up and over, turning, arms
      // going; the word he had is letters in the air. He comes down, bounces, and staggers off empty-handed - unless
      // another hippo gets him first.
      if (on('looters')) { const u = unit0(), hy = hFeetY(h.M), cw2 = ed.adv * ed.fontSize;
        for (const f of figs) { if (!f.K.loot || f.L < 0 || f.state === 'gone' || f.state === 'lost' || performance.now() < (f.hitCD || 0)) continue;
          const fy = f.state === 'flung' ? f.fy : floorY(f.L) + (f.yOff || 0) + (f.dg || 0); if (fy < hy - 38 * sc || fy - (44 + UP) * u * (f.tall || 1) > hy + 2 * sc) continue; if (f.state !== 'flung' && (f.x - front) * h.dir > 0 && (f.x - front) * h.dir < 60 * sc) h.eatT = 0.45; if (f.x < lo - 5 * u || f.x > hi + 5 * u) continue;
          // (v242-pre23; Chip: "Can you make the hippos only knock away half the looters that they currently do, on a random
          // basis?") A coin is tossed once for each looter a hippo comes upon: heads, the hippo goes by him and he is let
          // alone (f.spH, the hippo; f.spT, kept alive while they still overlap, so the one toss holds for the whole pass);
          // tails, he is flung as before. One already in the air is not tossed for again.
          if (f.state !== 'flung') { const nowS = performance.now(); if (f.spH === h && nowS < f.spT) { f.spT = nowS + 700; continue; } if (Math.random() < 0.5) { f.spH = h; f.spT = nowS + 700; api.missed++; continue; } f.spH = null; }
          const c = f.carry; if (c) { [c].concat(c.more || []).forEach((w, i) => burst(w.text, w.fill, w.weight, f.x - w.text.length * cw2 / 2, cw2, fy - (31 + UP) * u - i * ed.fontSize, h.dir, 1.25)); f.carry = null; api.smashed++; } f.next = null;
          if (f.target) { if (f.target.t.claim === f) f.target.t.claim = null; f.target = null; }
          if (f.state !== 'flung') { f.fy0 = fy - (f.dg || 0); f.fy = fy; f.dg = 0; f.dgv = 0; f.yBase = f.yOff || 0; f.slope = 0; f.slopeIn = 0; f.fspin = 0; }
          f.state = 'flung'; f.t = 0; f.then = null; f.reach = 0; f.kick = 0; f.threw = 0; f.bounced = false; f.stumble = 9; f.hitCD = performance.now() + 900;
          f.fvx = h.dir * rnd(260, 720) + rnd(-90, 90); f.fvy = -rnd(620, 1150); f.fvr = (Math.random() < 0.5 ? -1 : 1) * rnd(420, 1100); if (Math.random() < 0.55) { h.buck = 0.55; api.bucks++; }      /* (v220-pre10; Chip: "Sometimes, when they buck looters, make their head go through the bucking motion.") a little over half the time: the head drops, then whips up and back */ h.flung = (h.flung || 0) + 1; api.flung++; } }
      return ahead; }
    function hStep(h, dt, now) { const g = h.g, sc = hSc(), u = unit0(), W = svg._w || 800, sT = ed.scroller.scrollTop, x0 = ed.scroller.scrollLeft - ed.padLeft, P = { ...HREST }, t = now / 1000 + h.seed;
      if (h.state === 'gone') { g.root.setAttribute('display', 'none'); if (out && now >= h.enterAt) hStart(h, now); if (h.state === 'gone') return; }
      if (h.M >= ed.lex.length || ed.tops[h.M] === undefined) { h.state = 'gone'; h.enterAt = now + 500; return; }
      h.t += dt; if (h.snap > 0) h.snap -= dt; if (h.toss > 0) h.toss -= dt; if (h.eatT > 0) h.eatT -= dt; if (h.buck > 0) h.buck -= dt; if (h.shake > 0) { h.shake -= dt; h.shakeT += dt; if (h.shake <= 0) h.biteCD = performance.now() + 1500; }
      let vt = 165 * u, ahead = false;
      if (h.state === 'charge') { ahead = hHit(h, sc); if (h.burst > 0) h.burst -= dt; else if (h.t > h.burstAt) { h.burst = rnd(0.5, 1.1); h.burstAt = h.t + rnd(1.5, 5); }
        vt = 165 * u * Math.min(1.6, (h.pace || 1) * Math.max(0.3, 1 + 0.3 * Math.sin(t * (h.w1 || 1)) + 0.18 * Math.sin(t * (h.w2 || 2.3) + 2 * h.seed)) * (h.burst > 0 ? 1.4 : 1)); if (h.shake > 0) vt *= 0.18;      /* (he all but stops to shake a snake) */
        if (h.sprayAt !== null && !h.sprayed && h.hits >= 4 && (h.x - h.sprayAt) * h.dir > 0) { h.state = 'spray'; h.t = 0; h.sprayed = true; h.dur = rnd(1.5, 2.3); } }
      else if (h.state === 'spray') { vt = 0;
        if (h.t > 0.35 && h.t < h.dur - 0.25) { h.em = (h.em || 0) + dt * 34; while (h.em >= 1) { h.em -= 1; const a = rnd(-1.25, 0.5), sp = rnd(160, 1000);                 // out behind, mostly up and back, some of it anywhere
            blobs.push({ x: h.x - h.dir * (20 + HLONG + 2) * sc, y: hFeetY(h.M) - 22 * sc, vx: -h.dir * Math.cos(a) * sp + rnd(-120, 120), vy: Math.sin(a) * sp - rnd(0, 260), r: rnd(1.6, 4.2) * u * 1.3, T: rnd(0.25, 1.05), t: 0 }); } }
        if (h.t >= h.dur) { h.state = 'charge'; h.hits = 0; } }
      else if (h.state === 'flee') vt = 430 * u;
      h.v += (vt - h.v) * Math.min(1, dt * (h.state === 'spray' ? 4.5 : 2.6));                                                                          // (it gathers and sheds speed; nothing starts or stops dead)
      const STR = 14.5, ST = 0.56,      /* (v220-pre22; Chip: "The hippos need a longer stride. They keep looking like bulldogs." It was 9: short quick steps. Now each foot reaches well out ahead and pushes well back, and the legs turn over two thirds as often for the same ground covered.) */  mv = h.v * dt; h.x += h.dir * mv; h.ph += mv / (sc * STR / ST);      /* (one cycle of the legs carries the body exactly as far as a planted foot is passed over: no sliding) */
      const sx = ed.padLeft - ed.scroller.scrollLeft + h.x; if ((h.dir > 0 && sx > W + 60 * sc) || (h.dir < 0 && sx < -60 * sc)) { h.state = 'gone'; h.enterAt = out ? now + (h.hurry ? rnd(200, 700) : rnd(700, 3200)) : Infinity; g.root.setAttribute('display', 'none'); return; }
      // THE GAIT (Chip: "The hippo gait needs to be more realistic"). A trot: the legs go in diagonal pairs - near fore with
      // far hind, then the other two - each pair on the ground a little over half the time, so there is a moment in
      // every step with all four down. A foot is PLACED: while it bears weight it stays where it was set down and the
      // body travels over it; then the heel peels up, the foot lifts and is carried forward toe-down, the toe comes up,
      // and it is set down flat a stride on. Both joints of each leg are worked out from where its foot has to be:
      // a foreleg folds with its knee forward, a hind leg with its hock back. The body is lowest as each pair takes
      // the weight and rises as it pushes off, twice a cycle, and pitches a little with it.
      const run = Math.min(1.25, h.v / (150 * u)), cyc = h.ph, c = Math.cos(2 * Math.PI * cyc), bob = (0.5 - 0.5 * Math.cos(4 * Math.PI * (cyc - 0.07))) * run, bodyY = 0.9 * run - 1.9 * bob;
      const legAt = (L, off, knee, fore) => { const q = ((cyc + off) % 1 + 1) % 1; let fx, fy = 0, toe = 0;
        if (q < ST) { const w = q / ST; fx = STR / 2 - STR * w; if (w > 0.82) { const e = (w - 0.82) / 0.18; toe = 22 * e * e; fy = -0.5 * e * e; } }                 // on the ground, then the heel peeling up to push off
        else { const w = (q - ST) / (1 - ST), e = w * w * (3 - 2 * w); fx = -STR / 2 + STR * e; fy = -0.5 - 4.6 * Math.sin(Math.PI * w) * (0.35 + 0.65 * run); if (fore) { const k = clamp((w - 0.3) / 0.7, 0, 1), out = Math.sin(Math.PI * k); fx += 3.4 * out * run; fy *= 1 - 0.6 * out; }      /* (v222-pre11; Chip: "the foreleg reaching out straighter") a foreleg is THROWN forward: through the second half of its swing the foot goes out past where it will land, low, the leg all but straight, and comes back under him as it is set down */ toe = w < 0.6 ? 22 + 14 * Math.sin(Math.PI * w / 0.6) : 22 * (1 - (w - 0.6) / 0.4) - 12 * Math.sin(Math.PI * (w - 0.6) / 0.4); }   // lifted and carried forward
        const dx = fx, dy = -L.py + fy * (0.2 + 0.8 * run) - bodyY, l1 = L.l1, l2 = L.l2, d = Math.min(l1 + l2 - 0.02, Math.max(1, Math.hypot(dx, dy)));
        const base = -Math.atan2(dx, dy) * 180 / Math.PI, al = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)) * 180 / Math.PI, bend = 180 - Math.acos(clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1)) * 180 / Math.PI;
        return [base - knee * al, knee * bend, toe * run]; };
      { const sag = (0.5 + 0.5 * Math.cos(4 * Math.PI * (cyc - 0.19))) * run, ky = 1.12 + 0.36 * sag, kx = 1 - 0.05 * sag; { const up = (0.5 + 0.5 * Math.cos(4 * Math.PI * (cyc - 0.44))) * run; g.back.setAttribute('transform', `translate(0,-20) scale(1,${(1 + 0.17 * up).toFixed(3)}) translate(0,20)`); const fl = 1 + 0.16 * (0.5 + 0.5 * Math.sin(t * 9)) * (0.4 + 0.6 * run); g.nose.setAttribute('transform', `translate(40.5,-25.6) scale(${fl.toFixed(3)}) translate(-40.5,25.6)`); }      /* (v220-pre3) the back heaves; the nostrils work */ h.sag = sag; g.belly.setAttribute('transform', `translate(-1,-12) scale(${kx.toFixed(3)},${ky.toFixed(3)}) translate(1,12)`); }      /* (v220-pre2) the belly swings down as the weight comes onto each pair of legs */
      const IK = { f: legAt(g.legF, 0, 1, true), hb: legAt(g.legHB, 0.03, -1), fb: legAt(g.legFB, 0.5, 1, true), h: legAt(g.legH, 0.53, -1) };
      P.pose = 0;
      P.lean = 2.2 * run * Math.sin(4 * Math.PI * (cyc - 0.02)); P.y = bodyY; P.head = HNOD - 4.5 * run * Math.sin(4 * Math.PI * (cyc - 0.16)) + (h.toss > 0 ? -22 : 0) + (h.snap > 0 ? 7 : 0); P.ear = Math.sin(t * 6.3) > 0.8 ? 24 : 0;
      // (v220-pre8; Chip: "We need more gaping maw and chomping action.") All the way across he is at it: the jaw drops
      // to sixty-odd degrees and the head goes up and back with it, held a moment, then CLACK - shut in one frame with a
      // nod - about two and a half times a second. A word coming up at mouth height and he holds it wider still.
      // (v220-pre10; Chip: "Do the hippo mouth movement mostly when there is something to eat or buck.") With a word or a
      // looter within reach (h.eatT) he gapes and chomps as above; with nothing there the mouth is all but shut, a little
      // slack and working as he breathes - and once in a long while he snaps at nothing.
      { const eating = h.eatT > 0 || h.snap > 0 || ahead; if (!eating && h.state === 'charge' && !(h.idleCh > 0) && Math.random() < dt * 0.12) h.idleCh = 0.5; if (h.idleCh > 0) h.idleCh -= dt;
        if (eating || h.idleCh > 0) { h.ch = ((h.ch || 0) + dt * ((h.chR || 2.3) + 0.5 * run)) % 1; const q = h.ch, open = q < 0.6 ? Math.sin(Math.PI * Math.min(1, q / 0.38) / 2) : q < 0.74 ? 0 : (q - 0.74) / 0.26 * 0.5, shut = h.snap > 0 || (q >= 0.6 && q < 0.74);
          P.jaw = shut ? 0 : ahead ? 74 : 8 + 58 * open; P.head += shut ? 8 : -(ahead ? 17 : 14 * open); }
        else { h.ch = 0.75; P.jaw = 3 + 2.5 * Math.sin(t * 4.2); }
        if (h.buck > 0) { const k = 1 - h.buck / 0.55; P.jaw = 4; P.head += k < 0.16 ? 16 * (k / 0.16) : -46 * Math.pow(Math.sin(Math.PI * (k - 0.16) / 0.84), 0.7); P.lean -= 5 * Math.sin(Math.PI * k); }      /* the buck: down, then up and back hard, the forequarters lifting with it */
        if (h.shake > 0) { P.jaw = 7; const f = h.shakeF || 3.6, w = 2 * Math.PI * f * h.shakeT; P.head = -10 + 48 * Math.sin(w) * Math.min(1, h.shakeT / 0.1); P.lean += 6 * Math.sin(w); P.y += 1.6 * Math.cos(2 * w); h.lunge = 9 * Math.sin(w + 1.3) * Math.min(1, h.shakeT / 0.1); } else h.lunge = 0;      /* (v221-pre3) jaws clamped on the snake, the head thrown up and down about twice a second - three to five swings - and let go on the last */
        h.gape = P.jaw; }
      if (h.state === 'spray') { const k = Math.min(1, h.t / 0.35) * Math.min(1, (h.dur - h.t) / 0.25); P.pose = k; P.lean = 8 * k; P.f1 = -14 * k; P.fb1 = -10 * k; P.h1 = 12 * k; P.hb1 = 8 * k; P.head = 20 * k + 3 * Math.sin(t * 9); P.jaw = 17 + 3 * Math.sin(t * 23);      /* (v220-pre20) head low, teeth bared and chattering */ P.y = 0.6 * k; h.tailA += dt * 1900 * k; }
      else h.tailA += (62 + 18 * Math.sin(t * 7) - (h.tailA % 360)) * Math.min(1, dt * 8);
      const p = h.pose, kk = Math.min(1, dt * 14); for (const key in P) p[key] += (P[key] - p[key]) * (key === 'jaw' ? (P.jaw === 0 ? 1 : Math.min(1, dt * 22)) : key === 'head' && (h.buck > 0 || h.shake > 0) ? Math.min(1, dt * (h.shake > 0 ? 70 : 30)) : kk);
      g.root.setAttribute('display', 'inline'); g.root.setAttribute('transform', `translate(${sx.toFixed(1)},${(hFeetY(h.M) - sT).toFixed(1)}) scale(${sc.toFixed(3)})`);
      g.flip.setAttribute('transform', `scale(${h.dir},1)`); g.body.setAttribute('transform', `translate(0,${p.y.toFixed(2)}) rotate(${p.lean.toFixed(1)},0,-8)`);
      g.head.setAttribute('transform', `rotate(${p.head.toFixed(1)},14,-17)`); g.jaw.setAttribute('transform', `rotate(${p.jaw.toFixed(1)},20,-12.4)`); g.earA.setAttribute('transform', `rotate(${(-p.ear).toFixed(1)},16.8,-26.6)`);
      const jr = p.jaw * Math.PI / 180; g.cavity.setAttribute('d', `M20,-12.4 L40,-12.4 L${(20 + 20 * Math.cos(jr) + 0.6 * Math.sin(jr)).toFixed(2)},${(-12.4 + 20 * Math.sin(jr) - 0.6 * Math.cos(jr)).toFixed(2)} Z`);
      for (const [L, ik, a1, a2] of [[g.legF, IK.f, p.f1, p.f2], [g.legFB, IK.fb, p.fb1, p.fb2], [g.legH, IK.h, p.h1, p.h2], [g.legHB, IK.hb, p.hb1, p.hb2]]) { const w = clamp(p.pose, 0, 1), t1 = ik[0] * (1 - w) + a1 * w, t2 = ik[1] * (1 - w) + a2 * w;      // (braced to spray: the set pose takes over from the gait)
        setLimb(L, t1, t2); L.foot.setAttribute('transform', `translate(0,${L.l2}) rotate(${(-(t1 + t2) - p.lean + ik[2] * (1 - w)).toFixed(1)})`); }
      { const tg = h.state === 'spray' ? 1 : h.buck > 0 || h.shake > 0 ? 0.9 : (h.eatT > 0 || ahead) ? 0.45 : 0.1; h.rage = (h.rage || 0) + (tg - (h.rage || 0)) * Math.min(1, dt * 6); const mean = (h.mood || 'mean') === 'mean'; g.scowl.setAttribute('opacity', mean ? '1' : '0'); g.glare.setAttribute('opacity', mean ? clamp(h.rage * 1.25 - 0.1, 0, 1).toFixed(2) : '0'); g.happy.setAttribute('opacity', h.mood === 'happy' ? '1' : '0');
        h.sq = (h.sq || 0) + ((h.state === 'spray' && h.squints ? 1 : 0) - (h.sq || 0)) * Math.min(1, dt * 12); g.squint.setAttribute('opacity', clamp(h.sq * 1.3 - 0.1, 0, 1).toFixed(2)); }
      setLimb(g.tail, h.tailA, 20 * Math.sin(t * 13));
      g.puffs.forEach((el, i) => { const far = i >= 3, q = (t * 1.7 + (i % 3) / 3 + (far ? 0.17 : 0)) % 1; el.setAttribute('cx', ((far ? 37.3 : 42.4) + (far ? 2.6 : 5) * q).toFixed(2)); el.setAttribute('cy', ((far ? -30.2 : -29.6) - (far ? 8 : 7) * q).toFixed(2)); el.setAttribute('r', ((far ? 0.55 : 0.7) + (far ? 2.1 : 2.6) * q).toFixed(2)); el.setAttribute('opacity', ((1 - q) * (far ? 0.42 : 0.55) * Math.min(1, 0.35 + Math.max(run, 1.3 * (h.rage || 0)))).toFixed(2)); });
      g.shadow.setAttribute('opacity', (1 + p.y * 0.2).toFixed(2));
    }
    // (v242-pre22; Chip: "can you make it so that if a looter gets hit with a hippo poop, it sticks to the looter and he
    // runs away?") A blob in the air that meets a looter's trunk or head does not go on to the page: it is stuck on him
    // where it struck (g.poop, the last thing in his body's group, so it leans and bobs and turns over with him), up to
    // five of them. The first one makes him start (a stagger of a third of a second), give up the word he was going
    // for and any more on the way, and run off the side of the page the blob was flying toward - away from the hippo -
    // at nearly twice his pace, with whatever he already carries. One that is in the air (flung) lands and runs as he
    // would anyway, only faster. He comes back clean (wash, where a looter who has gone is sent in again).
    function poopHits(b) { if (!out || !on('looters')) return false;
      for (const f of figs) { if (!f.K.loot || f.state === 'gone' || f.state === 'lost' || (f.poops || 0) >= 5 || f.g.root.getAttribute('display') !== 'inline') continue;
        const fl = f.state === 'flung'; if (!fl && (f.L < 0 || ed.tops[f.L] === undefined)) continue;
        const uf = unit0() * f.K.scale * (f.tall || 1), fy = fl ? f.fy : floorY(f.L) + (f.yOff || 0) + (f.dg || 0);
        if (Math.abs(b.x - f.x) > 5.5 * uf + b.r || b.y > fy - 12 * uf || b.y < fy - (46 + UP) * uf) continue;
        const r = clamp(b.r / uf, 1.1, 2.6), lx = clamp((b.x - f.x) / uf * (f.dir || 1), -3.4, 3.4), ly = clamp((b.y - fy) / uf + UP, -42, -15);
        const el = mk('g', { transform: `translate(${lx.toFixed(1)},${ly.toFixed(1)}) rotate(${rnd(-40, 40).toFixed(0)})` }, f.g.poop);
        mk('ellipse', { rx: (r * 1.35).toFixed(2), ry: (r * 0.85).toFixed(2), fill: '#6a4a26', stroke: '#3f2a12', 'stroke-width': 0.3 }, el); mk('circle', { cx: (r * 1.2).toFixed(2), cy: (r * 0.9).toFixed(2), r: (r * 0.38).toFixed(2), fill: '#6a4a26' }, el); mk('circle', { cx: (-r * 0.45).toFixed(2), cy: (-r * 0.25).toFixed(2), r: (r * 0.3).toFixed(2), fill: '#7a5830' }, el);
        f.poops = (f.poops || 0) + 1; api.stuck++; const first = !f.pooped; f.pooped = true; if (fl || !first) return true;
        if (f.target) { if (f.target.t.claim === f) f.target.t.claim = null; f.target = null; } f.next = null; f.then = null; f.reach = 0; f.stumble = 0.3;
        const sx = ed.padLeft - ed.scroller.scrollLeft + f.x, W = svg._w || 800; f.dir = b.vx >= 0 ? 1 : -1; f.state = 'flee'; f.t = 0; f.skip = true; f.gx = f.x; f.yBase = f.yOff || 0; f.slope = 0;
        f.tx = f.x + (f.dir < 0 ? -(sx + 60 * uf) : (W - sx + 60 * uf)); return true; }
      return false; }
    function wash(f) { if (!f.pooped && !f.poops) return; f.pooped = false; f.poops = 0; const g = f.g.poop; while (g.firstChild) g.removeChild(g.firstChild); }
    // what a hippo sprays: in the air it is a dot; where it comes down on the page it stays, flattened, with a couple of spatters
    function drawSplats(dt) { const sT = ed.scroller.scrollTop, sL = ed.scroller.scrollLeft, H = ed.scroller.clientHeight, W = svg._w || 800; let n = 0;
      for (let i = blobs.length - 1; i >= 0; i--) { const b = blobs[i]; b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 1500 * dt; b.t += dt;
        if (poopHits(b)) { blobs.splice(i, 1); continue; }
        if (b.t >= b.T) { blobs.splice(i, 1); const sx = ed.padLeft - sL + b.x, sy = b.y - sT; if (sx > 0 && sx < W && sy > 0 && sy < H && splats.length < 400) splats.push({ x: b.x, y: b.y, r: b.r, a: Math.atan2(b.vy, b.vx) * 180 / Math.PI, k: rnd(1.5, 2.3), d1: [rnd(-2.6, 2.6), rnd(-2.2, 2.2), rnd(0.25, 0.5)], d2: [rnd(-3, 3), rnd(-2.4, 2.4), rnd(0.18, 0.4)] }); } }
      const put = (o, flat) => { let el = splatPool[n]; if (!el) { el = splatPool[n] = mk('g', {}, splatLayer); el._e = mk('ellipse', { fill: '#6a4a26', stroke: '#3f2a12', 'stroke-width': 0.4 }, el); el._a = mk('circle', { fill: '#6a4a26' }, el); el._b = mk('circle', { fill: '#7a5830' }, el); } n++;
        el.setAttribute('display', 'inline'); el.setAttribute('transform', `translate(${(ed.padLeft - sL + o.x).toFixed(1)},${(o.y - sT).toFixed(1)}) rotate(${flat ? o.a.toFixed(0) : 0})`);
        el._e.setAttribute('rx', (o.r * (flat ? o.k : 1)).toFixed(1)); el._e.setAttribute('ry', (o.r * (flat ? 0.8 : 1)).toFixed(1));
        for (const [c, d] of [[el._a, o.d1], [el._b, o.d2]]) { c.setAttribute('display', flat ? 'inline' : 'none'); if (flat) { c.setAttribute('cx', (d[0] * o.r).toFixed(1)); c.setAttribute('cy', (d[1] * o.r).toFixed(1)); c.setAttribute('r', (d[2] * o.r).toFixed(1)); } } };
      for (const o of splats) { const sy = o.y - sT; if (sy > -20 && sy < H + 20) put(o, true); } for (const b of blobs) put(b, false);
      for (; n < splatPool.length; n++) splatPool[n].setAttribute('display', 'none'); }

    function choose(f) { f.state = 'gone'; f.L = -1; f.enterAt = 0; }      // done with this run: off, and in again when lootStart says

    // (v221-pre14; Chip: "Can you make the looters make some limited effort to avoid getting into the path of a hippo?")
    // A looter who is in the band a charging hippo will sweep (from well ahead of its nose to just past its tail) may
    // notice - six times in ten, after a moment - and sidles up or down out of the way, whichever is nearer, at a
    // walking pace and no further than 55 units; when the hippo has gone by he drifts back to his line. It is not
    // always enough: a fast hippo, a late look or a looter in the middle of the band still ends in the air. f.dg is the
    // sidestep, added to his height on the page wherever that is used.
    function dodge(f, dt) { const u = unit0(); let want = 0;
      if (out && on('hippos') && f.K.loot && f.L >= 0 && f.state !== 'gone' && f.state !== 'flung' && ed.tops[f.L] !== undefined) { const sc = hSc(), fy0 = floorY(f.L) + (f.yOff || 0), nowT = performance.now();
        for (const h of hippos) { if (h.state !== 'charge') continue; const d = (f.x - (h.x + h.dir * (50 + HLONG) * sc)) * h.dir; if (d < -70 * sc || d > 110 * sc) continue;
          const hy = hFeetY(h.M), top = hy - 38 * sc, bot = hy + 2 * sc; if (fy0 < top || fy0 - (44 + UP) * u * (f.tall || 1) > bot) continue;
          const saw = f.saw || (f.saw = new Map()); let k = saw.get(h); if (!k || k.id !== h.fate) { k = { id: h.fate, heed: Math.random() < 0.6, at: nowT + rnd(100, 500) }; saw.set(h, k); if (k.heed) api.dodges++; }
          if (!k.heed || nowT < k.at) continue;
          const up = top - 3 * u - fy0, dn = bot + (47 + UP) * u * (f.tall || 1) - fy0, w = -up < dn ? up : dn; if (Math.abs(w) > Math.abs(want)) want = w; } }
      // (v221-pre15; Chip: "Good, but the direction change can't be so sudden. Needs to be more fluid." He went from his line to
      // full sideways speed in one frame and stopped as abruptly. Now the sidestep is sprung: it gathers speed, eases
      // into where it is going, and comes back the same way - no corner in his path at either end.)
      const LIM = 55 * u, W0 = 4.2, h2 = Math.min(dt, 1 / 30), g0 = f.dg || 0, tg = clamp(want, -LIM, LIM); let v = f.dgv || 0;
      v += (W0 * W0 * (tg - g0) - 2 * W0 * v) * h2; v = clamp(v, -120 * u, 120 * u); f.dgv = v; f.dg = g0 + v * h2; if (!tg && Math.abs(f.dg) < 0.05 && Math.abs(v) < 0.5) { f.dg = 0; f.dgv = 0; } }
    function step(f, dt, now) {
      unit = () => unit0() * f.K.scale * (f.tall || 1);      /* (v223) a looter's own size: everything he does - his stride, his reach, how far he runs in a second - is in his own units, so the feet still do not slip */
      const u = unit(), K = f.K, P = { ...K.rest }, t = now / 1000 + f.seed, m = { s: 0, c: 1, k: 0 };
      if (K.loot && f.state === 'lost' && !lootStart(f, now)) { f.g.root.setAttribute('display', 'none'); return; }
      let X = f.x, Y = 0, air = false;
      f.t += dt;
      // out of sight for a while, or its line is gone: come back in at a line that can be seen
      const sT = ed.scroller.scrollTop;
      if (f.state === 'walk') {
        const v = 26 * u * 2.6 * f.spd, d = f.tx - f.x; f.reach = f.then === 'grab' ? clamp(1 - Math.abs(d) / (15 * u), 0, 1) : 0; if (K.loot) f.yOff = (f.yBase || 0) + (f.slopeIn || 0) * Math.max(0, Math.abs(d) - 20 * u); f.dir = d >= 0 ? 1 : -1;
        const mv = Math.min(Math.abs(d), v * dt); f.x += f.dir * mv; f.ph += mv / u / K.stride; X = f.x;
        m.s = Math.sin(f.ph); m.c = Math.cos(f.ph);
        if (Math.abs(d) <= mv + 0.01) { if (f.then === 'grab') { const tg = f.target; f.target = null; f.reach = 0;                 // scooped without breaking stride
            lootTake(f, tg, u);
            const sx = ed.padLeft - ed.scroller.scrollLeft + f.x, W = svg._w || 800; f.state = 'flee'; f.t = 0; f.skip = true; f.then = null; f.tx = f.x + (f.dir < 0 ? -(sx + 60 * u) : (W - sx + 60 * u)); f.gx = f.x; f.slopeOut = Math.random() < 0.65 ? rnd(-0.55, 0.55) : 0; f.next = tg && tg.scrap ? null : lootNext(f, u); f.slope = f.next ? 0 : f.slopeOut; }      /* (slope: out on a slant, up or down through the lines - once he has been through the other words he wants on this one) */
          else choose(f); }
      } else if (f.state === 'flee') {                                                  // someone is typing: off the side of the page, fast
        const hv = f.carry ? f.carry.heavy : 0, v = (K.loot && out ? 26 * 2.6 * f.spd * (1 - 0.45 * hv) * (1 - 0.6 * hv * (f.carry ? 1 - f.carry.k : 0)) * (f.stumble > 0 ? 0.35 : 1) * (f.pooped ? 1.9 : 1) : 300) * u, d = f.tx - f.x; f.dir = d >= 0 ? 1 : -1; if (f.carry) { const c = f.carry; c.k = Math.min(1, c.k + dt / (0.32 + 0.9 * hv)); if (c.hvT > c.heavy) c.heavy = Math.min(c.hvT, c.heavy + dt * 1.2); for (const it of c.more) it.k = Math.min(1, it.k + dt / 0.34); } if (K.loot && out) { f.yOff = (f.yBase || 0) + (f.slope || 0) * Math.max(0, Math.abs(f.x - f.gx) - 12 * u); if (f.kick > 0) f.kick -= dt; if (f.swat > 0) f.swat -= dt; if (f.stumble > 0) f.stumble -= dt; { const nx = f.next && !f.scram ? f.next : null; f.rn = nx ? clamp(1 - (nx.x - f.x) * f.dir / (16 * u), 0, 1) : 0; if (nx) f.rh = nx.h; }      /* (v223) rn: his hand going out for the next word as he comes up to it; rh: how high it is */
          // (a carried word stays whole all the way out: no letters work loose from it - Chip, 25 Nov. Kicks and collisions still burst a word.)
          }
        if (f.threw > 0) f.threw -= dt; if (f.carry && f.carry.scrap && f.t > f.carry.throwAt) { throwScrap(f, f.carry, u); f.carry = null; f.threw = 0.5; }     /* a scrap: a few strides, then away it goes */      /* a big word comes up slowly and slows him down */ const mv = Math.min(Math.abs(d), v * dt); f.x += f.dir * mv; f.ph += mv / u / K.stride; X = f.x; m.s = Math.sin(f.ph); m.c = Math.cos(f.ph);
        if (f.next && K.loot && out && !f.scram && (f.next.x - f.x) * f.dir <= 0) { const nx = f.next; f.next = null; f.more--; lootTake(f, nx, u); f.next = lootNext(f, u); if (!f.next) { f.gx = f.x; f.yBase = f.yOff; f.slope = f.slopeOut || 0; } }
        if (Math.abs(d) <= mv + 0.01) { f.state = 'gone'; f.L = -1; f.next = null; f.g.root.setAttribute('display', 'none'); if (f.carry || (K.loot && out)) { f.carry = null; f.enterAt = now + rnd(300, 1300); } return; }
      } else if (f.state === 'flung') {                                                 // (v220) sent flying by a hippo: up and over, turning; down, one bounce, and up on his feet again
        f.fvy += 1500 * dt; f.x += f.fvx * dt; f.fy += f.fvy * dt; f.fspin += f.fvr * dt; X = f.x; Y = f.fy; air = true; P.spin = f.fspin; f.dir = f.fvx >= 0 ? 1 : -1; m.s = Math.sin(t * 19); m.c = Math.cos(t * 19);
        const sx = ed.padLeft - ed.scroller.scrollLeft + f.x, W = svg._w || 800;
        if (sx < -50 * u || sx > W + 50 * u) { f.state = 'gone'; f.L = -1; f.stumble = 0; f.g.root.setAttribute('display', 'none'); f.enterAt = now + rnd(1500, 4000); return; }      /* clean off the page */
        if (f.fy >= f.fy0 && f.fvy > 0) { f.fy = f.fy0; Y = f.fy;
          if (!f.bounced) { f.bounced = true; f.fvy *= -0.42; f.fvx *= 0.6; f.fvr *= 0.5; }
          else { air = false; P.spin = 0; f.state = 'flee'; f.t = 0; f.skip = true; f.stumble = rnd(0.9, 1.5); f.gx = f.x; f.tx = f.x + (f.dir < 0 ? -(sx + 60 * u) : (W - sx + 60 * u)); } }
      }
      K.pose(f, P, t, m); finish();
      function finish() {
      if (!air) { if (f.L < 0 || ed.tops[f.L] === undefined) { f.g.root.setAttribute('display', 'none'); return; } Y = floorY(f.L) + (K.loot ? (f.yOff || 0) + (f.dg || 0) : 0); }
      // ease every joint toward its pose, so one movement runs into the next
      const p = f.pose, kk = Math.min(1, dt * 13); if (K.loot) { if (f.state === 'flung') { if (!(p.spin === +p.spin)) p.spin = 0; } else if (p.spin) p.spin = 0; }      /* (v220: only a looter in the air is turned over) */ for (const key in P) p[key] += (P[key] - p[key]) * (key === 'turn' || key === 'spin' ? 1 : kk);
      if (K.loot && (f.state === 'walk' || f.state === 'flee') && !(f.stumble > 0) && !(f.kick > 0)) runLegs(f, p, K.stride);
      if (K.loot && f.g.wob) { const run = f.state === 'walk' || f.state === 'flee', bt = f.state === 'flung' ? Math.sin(t * 15 + f.seed) : f.stumble > 0 ? 0.8 * Math.sin(t * 21 + f.seed + 1) : run ? Math.cos(4 * Math.PI * ((f.ph || 0) / (2 * Math.PI) - 0.25 - RUN_ST / 2) - 1.1) : 0; f.g.bb += (bt - f.g.bb) * Math.min(1, dt * 22); }      /* (v223) the belly comes down a moment after he does - about a sixth of a step behind the body's own bob - and wobbles when he is knocked about */      /* (v222-pre3) feet that do not slip */
      const g = f.g, sx = ed.padLeft - ed.scroller.scrollLeft + X, sy = Y - sT, turn = p.turn === undefined ? 1 : p.turn;
      g.root.setAttribute('display', sy < -4 || sy - (44 + UP) * u > ed.scroller.clientHeight ? 'none' : 'inline');
      g.root.setAttribute('transform', `translate(${sx.toFixed(1)},${sy.toFixed(1)}) scale(${u.toFixed(3)})`);
      g.shadow.setAttribute('opacity', air ? 0 : 1);
      g.flip.setAttribute('transform', `scale(${(f.dir * (Math.abs(turn) < 0.08 ? 0.08 * (turn < 0 ? -1 : 1) : turn)).toFixed(3)},1)` + (p.spin ? ` rotate(${(p.spin % 360).toFixed(1)},0,${f.state === 'flung' ? -22 - UP / 2 : -9})` : ''));
      K.draw(g, p, t);
      if (g.carry) { const c = f.carry, all = c ? [c].concat(c.more || []) : [], fs = ed.fontSize / u;      // (v222-pre7) up to three words, one on top of another
        for (let i = 0; i < g.carries.length; i++) { const el = g.carries[i], w = all[i]; el.setAttribute('display', w ? 'inline' : 'none'); if (!w) continue;
          if (el._t !== w.text + w.fill) { el._t = w.text + w.fill; el.textContent = w.text; el.setAttribute('fill', w.fill); el.setAttribute('font-weight', w.weight); el.setAttribute('font-family', ed.fontFamily); el.setAttribute('font-size', fs.toFixed(2)); el.setAttribute('text-anchor', 'start'); }
          const e = w.k * w.k * (3 - 2 * w.k), x0 = (w.x0 - X) / u, y0 = w.y0 / u, hv = c.heavy, wob = hv * Math.sin(t * 8.5 + f.seed), x1 = c.scrap ? -f.dir * 4.5 : f.dir * (7 - 2 * hv), y1 = (c.scrap ? -42.5 : -33.5) - UP + p.y - Math.abs(m.c) * 1.2 + hv * (5 + 2.5 * wob), e0 = c.k * c.k * (3 - 2 * c.k);       // from where it lay (flat) to his hands (leading end up, about 45 degrees)
          el.setAttribute('x', (-(w.gi + 0.5) * ed.adv * fs).toFixed(2)); el.setAttribute('y', (-i * fs * 0.92 * e).toFixed(2));      /* (held by the letter he first took hold of) */ el.setAttribute('transform', `translate(${(x0 + (x1 - x0) * e).toFixed(2)},${(y0 + (y1 - y0) * e - 5 * Math.sin(e * Math.PI)).toFixed(2)}) rotate(${(-(c.ang + 7 * wob) * f.dir * (i ? e0 : e)).toFixed(1)})`); } }
      }
    }

    function frame(now) {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
      const show = mode !== 'off' && !ed.plain && ed.lex && ed.lex.length > 0;
      svg.style.display = show ? '' : 'none'; if (!show) return unhide();
      svg.style.left = ed.gutterW + 'px';      // (the layer starts at the gutter's right edge, so nobody walks over the line numbers)
      const gw = ed.gutterW, w = Math.max(0, host.clientWidth - gw); if (svg._w !== w) { svg._w = w; svg.setAttribute('width', w); } if (svg._h !== host.clientHeight) { svg._h = host.clientHeight; svg.setAttribute('height', svg._h); }
      if (!focused()) { lastEdit = now; summon = false; } else if (!out && !summon && !appFront()) lastEdit = now;      /* (v222-pre19; Chip: "The interlopers need to come only when the editor has the focus. As soon as something is typed or the focus goes elsewhere, any interlopers need to scram." Without the focus nobody is out and the wait does not run: it starts again from nothing when the focus comes back.) */
      const was = out; out = focused() && (summon || (now - lastEdit >= idleMs && (out || appFront())));
      if (out && !was) { figs.forEach((f, i) => { f.enterAt = now + (f.K.loot ? rnd(0, 4000) : (i % 3) * 900 + rnd(0, 700)); }); snakes.forEach((sn, i) => { sn.enterAt = now + (i < 2 ? rnd(0, 2500) : rnd(1500, 50000)); });      /* one here, one there, over most of a minute - not a wave */ }
      if (!out || (!on('looters') && !on('hippos'))) flying.length = 0;
      if (!out || !on('hippos')) { splats.length = 0; blobs.length = 0; }
      if (out && !was) hippos.forEach((h, i) => { h.enterAt = now + (mode === 'all' ? HEAD : 0) + i * 1400 + rnd(0, 900); });      /* (v220) with everybody out, the looters get ten seconds to themselves first - Chip */
      if (!out || mode === 'off') { if (stolen.size) stolen.clear(); for (const f of figs) if (f.carry && !out) f.carry = null; }
      const svgW = svg._w || 800;
      for (const f of figs) { const inn = on(f.cast);
        if (inn && !out) {                                                              // typing: scram
          if (f.state === 'gone' || f.L < 0) { f.state = 'gone'; f.L = -1; f.g.root.setAttribute('display', 'none'); continue; }
          if (f.state !== 'flee' || !f.scram) { f.scram = true; f.carry = null; f.next = null; f.stumble = 0;      /* (a looter already running out with a word drops it and makes for the NEARER side) */
            const u1 = unit0() * f.K.scale, sx = ed.padLeft - ed.scroller.scrollLeft + f.x, left = sx < svgW / 2;
            f.state = 'flee'; f.t = 0; f.skip = true; f.then = null; f.tx = f.x + (left ? -(sx + 30 * u1) : (svgW - sx + 30 * u1)); }
        } else if (inn && f.state === 'gone') { if (now < (f.enterAt || 0)) continue; wash(f); f.state = 'lost'; }
        if (!inn) { if (f.L !== -1 || f.g.root.getAttribute('display') !== 'none') { f.g.root.setAttribute('display', 'none'); f.L = -1; f.state = f.K.loot ? 'gone' : 'lost'; f.away = 9; } continue; }
        try { dodge(f, dt); step(f, dt, now); } catch (e) { f.L = -1; f.state = 'lost'; } }
      unit = unit0;
      for (const sn of snakes) { if (!on('snakes') || (mode === 'all' && snakes.indexOf(sn) >= 12)) {      /* (a dozen snakes, not thirty, when everybody is out at once) */
         if (sn.state !== 'gone' || !sn.enterAt) { sn.state = 'gone'; sn.enterAt = now + rnd(0, 50000) * (Math.random() < 0.1 ? 0.05 : 1); sn.g.root.setAttribute('display', 'none'); } continue; }
        if (!out && sn.state !== 'gone' && sn.leaving !== 'flee') sLeave(sn, 'flee');
        if (!out && sn.state === 'gone') sn.enterAt = Infinity;
        try { sStep(sn, dt, now); } catch (e) { api.lastError = String(e && e.stack || e).slice(0, 400); sn.state = 'gone'; sn.enterAt = now + 1000; } }
      if (on('looters') && out) { const R = figs.filter(f => f.K.loot && f.state === 'flee' && !(f.stumble > 0) && now > (f.hitCD || 0)), u = unit0();
        for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { const a = R[i], b = R[j]; if (a.dir === b.dir || !(a.carry || b.carry) || Math.abs(a.x - b.x) > 14 * u) continue;
          const ya = floorY(a.L) + (a.yOff || 0), yb = floorY(b.L) + (b.yOff || 0); if (Math.abs(ya - yb) > 38 * u || (a.x - b.x) * a.dir > 0) continue;
          for (const f of [a, b]) { const c = f.carry, y = floorY(f.L) + (f.yOff || 0) - 30 * u; f.stumble = rnd(0.6, 1); f.hitCD = now + 2500;
            } } }      /* (they reel, but whoever is carrying a word keeps hold of it, whole - Chip: "They are still losing letters as they are carried out") */
      for (const h of hippos) { if (!on('hippos')) { if (h.state !== 'gone' || !h.enterAt) { h.state = 'gone'; h.enterAt = now + rnd(0, 2500); h.g.root.setAttribute('display', 'none'); } continue; }
        if (!out) { if (h.state === 'gone') h.enterAt = Infinity; else if (h.state !== 'flee') { const sx = ed.padLeft - ed.scroller.scrollLeft + h.x; h.dir = sx < svgW / 2 ? -1 : 1; h.state = 'flee'; } }          /* typing: about turn and out by the nearer side */
        try { hStep(h, dt, now); } catch (e) { api.lastError = String(e && e.stack || e).slice(0, 400); h.state = 'gone'; h.enterAt = now + 1500; } }
      // (v220-pre21; Chip: "The hippos need to be drawn from top-down, so the Z order is correct.") Whoever is lower on the page is nearer, and is drawn over whoever is higher up: the hippos' drawings are put in order of their lines whenever that order changes.
      { const ord = hippos.filter(h => h.state !== 'gone').sort((a, b) => a.M - b.M || hippos.indexOf(a) - hippos.indexOf(b)), key = ord.map(h => hippos.indexOf(h)).join(''); if (key !== api._hz) { api._hz = key; for (const h of ord) hippoLayer.appendChild(h.g.root); } }
      drawCovers(); drawSplats(dt); drawScraps(dt);
    }
    // (v221-pre12; Chip: "The general Z orders should be poop, snakes, looters, hippos.") From the page up: the patches a
    // snake leaves mid-word, the poop, loose letters, the snakes, the looters, the hippos. (It had been looters under
    // snakes.) The looters' drawings, which were loose in the layer, get a group of their own so the order can be set.
    { const looterLayer = mk('g', {}, null); for (const f of figs) looterLayer.appendChild(f.g.root); for (const g of [covers, splatLayer, scrapLayer, snakeLayer, looterLayer, hippoLayer]) svg.appendChild(g); api0.layers = () => [...svg.children].filter(n => n.tagName === 'g').map(n => n === covers ? 'covers' : n === splatLayer ? 'poop' : n === scrapLayer ? 'scraps' : n === snakeLayer ? 'snakes' : n === looterLayer ? 'looters' : n === hippoLayer ? 'hippos' : '?'); }
    const api = {
      get mode() { return mode; }, get out() { return out; },
      get idleMs() { return idleMs; }, set idleMs(v) { idleMs = Math.max(0, +v || 0); },
      come() { toEditor(); summon = true; }, get focused() { return focused(); }, typed() { typed(); },
      set(v, quiet) { const old = mode; mode = MODES.includes(v) ? v : 'off'; if (mode === 'all' && old !== 'all') { const t0 = performance.now(); hippos.forEach((h, i) => { h.state = 'gone'; h.g.root.setAttribute('display', 'none'); h.enterAt = t0 + HEAD + i * 1400 + rnd(0, 900); }); }      /* (v220: the ten seconds count from when All three is chosen, too) */ if (!quiet) { summon = mode !== 'off'; if (summon) toEditor(); } { const t0 = performance.now(); for (const f of figs) if (f.K.loot) f.enterAt = t0 + rnd(0, 4500); }      /* (the looters do not all arrive at once) */ try { localStorage.setItem('spin2.figures', mode); } catch (e) { /* no storage */ }
        if (api._sel) api._sel.value = mode; },
      figs, snakes, hippos, splats, blobs, stolen, hidden, flying, floor, seen, segs, flung: 0, smashed: 0, bucks: 0, bites: 0, passes: 0, spared: 0, dodges: 0, taken: 0, kicked: 0, trips: 0, reached: 0, swatted: 0, missed: 0, stuck: 0, splat: f => { const uf = unit0() * f.K.scale * (f.tall || 1), fy = f.state === 'flung' ? f.fy : floorY(f.L) + (f.yOff || 0) + (f.dg || 0), d = -(f.dir || 1); blobs.push({ x: f.x - d * 3 * uf, y: fy - 32 * uf, vx: d * 240, vy: 0, r: 3 * uf, T: 1, t: 0 }); return d; }, layers: () => api0.layers(), mouth: h => hMouthPt(h), bite: (h, sn) => hBite(h, sn), HEAD,
    };
    let saved = null, savedIdle = null; try { saved = localStorage.getItem('spin2.figures'); savedIdle = localStorage.getItem('spin2.figures.idle'); } catch (e) { /* no storage */ }
    if (savedIdle !== null && +savedIdle >= 0) idleMs = +savedIdle * 1000;
    api.set(MODES.includes(saved) ? saved : 'off', true);      /* None unless it has been chosen (Chip: "none and two minutes should be the default") */
    // the controls: at the bottom of the Styles window (Chip: "It could be added to the bottom of the Style window, with some timing control")
    const panel = document.getElementById('stylepanel'), foot = panel && panel.querySelector('.sp-foot');
    if (foot) {
      const STEPS = [5, 10, 20, 30, 60, 120, 180, 300, 600], fmt = v => v < 60 ? v + ' seconds' : v === 60 ? '1 minute' : (v / 60) + ' minutes';
      const h = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
      const box = h('div', 'sp-figures'), sel = h('select'), rng = h('input'), val = h('span', 'sp-val'), now = h('button', 'sp-small', 'Come out now');
      for (const [v, t] of [['off', 'None'], ['snakes', 'Snakes'], ['looters', 'Looters'], ['hippos', 'Hippos'], ['all', 'All three']]) { const o = h('option', '', t); o.value = v; sel.append(o); }
      sel.value = mode; sel.title = 'Interlopers: snakes, looters and hippos that come out over the code while you are not typing, and are gone the moment you do. They never change the text.';
      rng.type = 'range'; rng.min = 0; rng.max = STEPS.length - 1; rng.step = 1; let k = STEPS.findIndex(v => v * 1000 >= idleMs); if (k < 0) k = STEPS.length - 1; rng.value = k; val.textContent = fmt(STEPS[k]);
      rng.title = 'How long after your last keystroke they come out. They run off as soon as you type.';
      const show = () => { rng.parentNode.style.display = now.style.display = mode === 'off' ? 'none' : ''; aft.style.display = now.style.display; };
      sel.addEventListener('change', () => { api.set(sel.value, true); show(); });
      rng.addEventListener('input', () => { const v = STEPS[+rng.value]; idleMs = v * 1000; val.textContent = fmt(v); try { localStorage.setItem('spin2.figures.idle', String(v)); } catch (e) { /* no storage */ } });
      now.addEventListener('click', () => api.come());
      const aft = h('span', 'sp-dim', 'after');   // (v260-pre22: hidden with its slider - with None chosen the word was left hanging)
      const sl = h('span', 'sp-slider'); sl.append(rng, val);
      // (v221-pre11; Chip: "Instead of 'Figures', let's call these 'Interlopers'." The name on the screen and in the guides; the file, the api (spin2figures), the storage keys and the CSS classes keep the old word.)
      const row = h('div', 'sp-bandmode'); row.append(h('label', '', 'Interlopers'), sel, aft, sl, now);
      box.append(row); foot.parentNode.insertBefore(box, foot); show(); api._sel = sel;
    }
    raf = requestAnimationFrame(frame);
    window.spin2figures = api;
  }
  const wait = () => { if (window.editor && window.editor.lex) start(window.editor); else setTimeout(wait, 200); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wait); else wait();
})();
