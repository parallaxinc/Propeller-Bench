// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
//  REAL I/O UNDER WAY (v252-pre5). Chip, 14 Dec 2026: "When real serial I/O is occurring, particularly programming and
//  loading EEPROM/Flash, it would be good to graphically demonstrate that real-world interaction is underway ... some
//  animated squiggly green lines emanating from the serial message area ... translucent and animated, spraying out maybe
//  4 character widths in all direction, fading at the tips as they squirm." Not for Terminal traffic.
//  window.spin2ioFx(true / false): src/download.js calls it as a transfer to or from a real board starts and ends.
//  The lines come out of the status line's text (where the transfer's progress shows); with that line out of sight,
//  out of the REAL group's Load RAM button. A canvas over the page that takes no clicks and moves nothing.
//  window.spin2ioFx.draw(t) draws one frame at time t (ms) for tests and films.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
(function () {
  'use strict';
  const N = 34;                 // squiggles at the start (then as many as the message's edge is long)
  const COL = { hue: 120, spread: 30, sat: 95, lightHue: 205 };   // dark themes' lines: hue in degrees, how far each may wander from it, saturation; light themes' rings: lightHue
  const LIFE = [900, 1700];     // each one's life, ms
  let cv = null, ctx = null, on = false, level = 0, raf = 0, last = 0, worms = [], seed = 1;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7FFFFFFF; return seed / 0x7FFFFFFF; };
  const anchor = () => {
    const st = document.getElementById('bp-status');
    if (st && st.offsetParent) {
      if (!st.textContent.trim()) return null;                              // (between messages: stay where we are)
      const r = document.createRange(); r.selectNodeContents(st); const b = r.getBoundingClientRect();
      return b.width > 4 && b.height > 4 ? b : null;
    }
    const lr = document.querySelector('button[data-cmd="loadRam"]');
    return lr ? lr.getBoundingClientRect() : null;
  };
  const charW = () => { const st = document.getElementById('bp-status'); const fs = st ? parseFloat(getComputedStyle(st).fontSize) || 13 : 13; return fs * 0.6; };
  // Each line is pinned to its spot on the message's edge: on the top and bottom edges by its distance from the message's
  // start, in character widths; on the two ends by how far down the end it is. So when the message grows or shrinks the
  // lines already there keep squirming where they are; new ones start in the new stretch (each new line goes where the
  // lines are thinnest), and ones left past a shortened message's end fade away quickly. Lengths are in character widths
  // too, so bigger type means bigger lines. (Chip, 14 Dec: "keep moving where they are and just start new squiggles, or
  // take them away, as needed"; then "seem to jump around abruptly ... can it be smoothed": new lines ease in, staggered over
  // half a second; retired ones draw back in as they fade; lines on the message's end stay where the end was, retiring
  // when it moves away, with new ones growing at the new end.) The box glides to a new size rather than jumping.
  // Chip, 14 Dec: "about 5 times larger" (was 4 character widths). On a light theme it is ripples on a pond instead.
  const REACH = 20;              // how far the effect reaches, in character widths
  function place(u, b) {         // a spot u of the way round box b, as a side and a pin: [side, along]
    const per = 2 * (b.w + b.h), p = u * per;
    if (p < b.w) return [0, p / cw];
    if (p < b.w + b.h) return [1, (p - b.w) / b.h];
    if (p < 2 * b.w + b.h) return [2, (p - b.w - b.h) / cw];
    return [3, (p - 2 * b.w - b.h) / b.h];
  }
  function base(w, b) {          // where line w starts on box b now, and the outward direction there
    switch (w.side) {
      case 0: return [b.l + w.along * cw, b.t, -Math.PI / 2];
      case 1: return [b.l + (w.endAt != null ? w.endAt * cw : b.w), b.t + w.along * b.h, 0];
      case 2: return [b.l + w.along * cw, b.t + b.h, Math.PI / 2];
      default: return [b.l, b.t + w.along * b.h, Math.PI];
    }
  }
  function spawn(w, t, b) {
    // the best of a few random spots: the one farthest from the lines already there (so new lines fill the gaps)
    let best = null, bestD = -1;
    for (let c = 0; c < 5; c++) {
      const [side, along] = place(rnd(), b), probe = { side, along }, [x, y] = base(probe, b);
      let d = 1e9; for (const o of worms) if (o !== w && !o.kill && o.side != null) { const [ox, oy] = base(o, b); d = Math.min(d, (ox - x) ** 2 + (oy - y) ** 2); }
      if (d > bestD) { bestD = d; best = probe; }
    }
    Object.assign(w, best, { endAt: best.side === 1 ? b.w / cw : null, kill: 0, tilt: (rnd() - 0.5) * 1.4, born: t, life: LIFE[0] + rnd() * (LIFE[1] - LIFE[0]), lf: 0.5 + rnd() * 0.5,
      amp: 0.9 + rnd() * 1.6, k: 0.06 + rnd() * 0.07, sp: 0.005 + rnd() * 0.008, ph: rnd() * 6.28, w: 1.6 + rnd() * 1.8, hue: COL.hue + (rnd() - 0.5) * COL.spread });
  }
  const light = () => /\bapp-light/.test(document.documentElement.className);
  let shook = null, shake = [0, 0], rings = [], nextRing = 0;
  function unshake() { if (shook) { shook.style.transform = ''; shook = null; } shake = [0, 0]; }
  function squiggles(t, want, alive) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const steps = 18;
    for (const w of worms) {
      let age = (t - w.born) / w.life;
      if (age < 0) continue;                                                                                      // (not started yet)
      if (age >= 1) { if (!on || w.kill || alive > want) { w.dead = 1; if (!w.kill) alive--; continue; } spawn(w, t, tgt || cur); age = 0; }   // (too many now: let it die)
      const B = tgt || cur;                                                                                       // (judged by the message's real size now)
      if (!w.kill && (((w.side === 0 || w.side === 2) && w.along * cw > B.w + 0.5 * cw)                          // (past a shortened message's end,
          || (w.side === 1 && Math.abs(w.endAt * cw - B.w) > cw))) { w.kill = t; alive--; }                     //  or the end has moved away)
      const gone = w.kill ? Math.min(1, (t - w.kill) / 600) : 0; if (gone >= 1) { w.dead = 1; continue; }
      const ease = x => x * x * (3 - 2 * x), grow = ease(Math.min(1, age / 0.4)) * (1 - ease(gone));          // grows out, and draws back in when retired
      const fade = Math.min(1, age / 0.25) * (age < 0.7 ? 1 : 1 - (age - 0.7) / 0.3) * level * (1 - gone);
      const len = w.lf * REACH * cw * grow; if (len < 1) continue;
      const [x0, y0, out] = base(w, cur), ang = out + w.tilt, ca = Math.cos(ang), sa = Math.sin(ang), amp = w.amp * cw;
      ctx.beginPath(); ctx.moveTo(x0, y0);
      for (let i = 1; i <= steps; i++) {
        const s = len * i / steps, off = Math.sin(s * w.k * 7.8 / cw - t * w.sp + w.ph) * amp * (i / steps);  // squirms more toward the tip
        ctx.lineTo(x0 + ca * s - sa * off, y0 + sa * s + ca * off);
      }
      const g = ctx.createLinearGradient(x0, y0, x0 + ca * len, y0 + sa * len);                          // fading at the tip
      g.addColorStop(0, `hsla(${w.hue},${COL.sat}%,62%,${(0.6 * fade).toFixed(3)})`); g.addColorStop(0.5, `hsla(${w.hue},${COL.sat}%,62%,${(0.3 * fade).toFixed(3)})`); g.addColorStop(1, `hsla(${w.hue},${COL.sat}%,62%,0)`);
      ctx.strokeStyle = g; ctx.globalAlpha = 0.22; ctx.lineWidth = (w.w + 5) * cw / 7.8; ctx.stroke();      // soft glow
      ctx.globalAlpha = 1; ctx.lineWidth = w.w * cw / 7.8; ctx.stroke();                                   // the line
    }
    if (worms.some(w => w.dead)) worms = worms.filter(w => !w.dead);
  }
  // Light themes: ripples on a pond. Every so often a drop sends out a short train of smooth ripples (a bright crest
  // with a soft shadow behind it, as light catches water) that roll outward from the message, spreading and fading.
  // The message bobs gently on the water. When the transfer ends no more drops fall: the ripples already out keep
  // rolling and fading, and the bobbing eases off, so the pond stills over a second or two. (Chip, 14 Dec: "like ripples
  // on a pond, where everything moves in outward, fading ripples, and then gently stills when the download is over.")
  let calm = 0;                                                             // the bobbing, 0..1; eases off slower than level
  function pond(t, dt) {
    calm = Math.max(0, Math.min(1, calm + (on ? dt / 400 : -dt / 1600)));
    const st = document.getElementById('bp-status');
    if (st && st.offsetParent && calm > 0) {
      const A = 1.3 * calm * cw / 7.8, e = calm * calm;
      const dx = A * 0.5 * Math.sin(t * 0.0041 + 0.8), dy = A * (Math.sin(t * 0.0093) * 0.7 + Math.sin(t * 0.0057 + 1.9) * 0.3);
      st.style.transform = `translate(${dx.toFixed(2)}px,${dy.toFixed(2)}px) rotate(${(0.25 * e * Math.sin(t * 0.0049 + 0.3)).toFixed(3)}deg)`; shook = st; shake = [dx, dy];
    } else unshake();
    if (on && t >= nextRing) { rings.push({ born: t, life: 2400 + rnd() * 500, ph: rnd() * 6.28, box: { ...cur } }); nextRing = t + 550 + rnd() * 250; }   // (each ripple keeps the message's size as it was)
    rings = rings.filter(r => t - r.born < r.life);
    const P = 2.6, n = 120, S = cw / 7.8;
    const ringAt = (d, ph, bx) => {                                         // a rounded ring d out from box bx, faintly uneven
      const cx = bx.l + bx.w / 2, cy = bx.t + bx.h / 2, hw = bx.w / 2, hh = bx.h / 2;
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        const th = i / n * 2 * Math.PI, c = Math.cos(th), sn = Math.sin(th);
        const ex = Math.sign(c) * Math.abs(c) ** (2 / P), ey = Math.sign(sn) * Math.abs(sn) ** (2 / P);
        const wob = 0.12 * cw * Math.sin(th * 5 + ph + t * 0.0013);
        const x = cx + ex * (hw + d + wob), y = cy + ey * (hh + d + wob);
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
    };
    for (const r of rings) {
      const age = (t - r.born) / r.life, travel = (1 - (1 - age) ** 1.6) * REACH * cw;
      for (let j = 0; j < 3; j++) {                                         // a train of three, the leader strongest
        const d = travel - j * 1.6 * cw; if (d < 0.4 * cw) continue;
        const a = (1 - age) ** 1.5 * [1, 0.6, 0.32][j] * Math.min(1, d / (2 * cw));
        ringAt(d + 0.9 * S, r.ph, r.box);
        ctx.strokeStyle = `hsla(${COL.lightHue},45%,35%,${(0.16 * a).toFixed(3)})`; ctx.lineWidth = 3.2 * S; ctx.stroke();   // the trough's shadow
        ringAt(d, r.ph, r.box);
        ctx.strokeStyle = `hsla(${COL.lightHue},70%,55%,${(0.28 * a).toFixed(3)})`; ctx.lineWidth = 1.3 * S; ctx.stroke();   // the slope
        ringAt(d - 0.9 * S, r.ph, r.box);
        ctx.strokeStyle = `rgba(255,255,255,${(0.85 * a).toFixed(3)})`; ctx.lineWidth = 1.6 * S; ctx.stroke();                // the crest catching light
      }
    }
  }
  let nF = 0, nF0 = 0, cur = null, tgt = null, cw = 7.8, canv = null;
  function frame(t) {
    nF++; if (!cv) return;
    const dt = last ? Math.min(100, t - last) : 16; last = t;
    level = Math.max(0, Math.min(1, level + (on ? 1 : -1) * dt / 300));     // fades in and out over 0.3 s
    const isLight = light();
    if (!isLight) unshake();
    const a = anchor();
    if (a) {                                                                // glide toward the message's present size (not counting the shake)
      const tg = tgt = { l: a.left - shake[0], t: a.top - shake[1], w: a.width, h: a.height }, f = cur ? 1 - Math.exp(-dt / 110) : 1;
      if (!cur || Math.abs(tg.t - cur.t) > 40) cur = tg;                    // (moved somewhere else entirely: go there)
      else for (const k of ['l', 't', 'w', 'h']) cur[k] += (tg[k] - cur[k]) * f;
      cw += (charW() - cw) * f;
    }
    if (!cur || (level <= 0 && !(isLight && (rings.length || calm > 0)))) { ctx && ctx.clearRect(0, 0, cv.width, cv.height); rings = []; calm = 0; unshake(); return; }
    // the canvas covers only the message and the room the effect reaches into; it is re-sized in steps, not every frame
    const M = Math.ceil((REACH + 2.5) * cw) + 8, dpr = devicePixelRatio || 1, Q = 32;
    let xr = cur.l + cur.w; if (!isLight) for (const w of worms) if (w.side != null) xr = Math.max(xr, base(w, cur)[0]);   // (lines still drawing back in)
    if (isLight) for (const r of rings) xr = Math.max(xr, r.box.l + r.box.w);                                            // (ripples from a longer message)
    const L = Math.floor((cur.l - M) / Q) * Q, T = Math.floor((cur.t - M) / Q) * Q;
    const W = Math.ceil((xr + M - L) / Q) * Q, H = Math.ceil((cur.t + cur.h + M - T) / Q) * Q;
    if (!canv || canv[0] !== L || canv[1] !== T || canv[2] !== W || canv[3] !== H) {
      canv = [L, T, W, H]; Object.assign(cv.style, { left: L + 'px', top: T + 'px', width: W + 'px', height: H + 'px' });
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, -L * dpr, -T * dpr); ctx.clearRect(L, T, W, H); ctx.globalAlpha = 1;
    if (isLight) { worms = []; nF0 = 0; pond(t, dt); return; }
    rings = []; calm = 0;
    // as many lines as the edge is long (the same density for a short message or a long one, small type or big)
    const B = tgt || cur, want = Math.max(10, Math.min(120, Math.round(2 * (B.w + B.h) / (2.2 * cw))));   // (by the message's real size now)
    // new lines are staggered over the next half second, so a longer message fills in naturally rather than all at once
    let alive = worms.filter(w => !w.kill).length;
    for (; alive < want; alive++) { const w = {}; spawn(w, !nF0 ? t - rnd() * LIFE[1] : t + rnd() * 500, tgt || cur); worms.push(w); }
    nF0 = 1;
    squiggles(t, want, alive);
  }
  function loop(t) { frame(t); if (on || level > 0 || rings.length || calm > 0) raf = requestAnimationFrame(loop); else { raf = 0; unshake(); if (cv) cv.style.display = 'none'; } }
  function ensure() {
    if (cv) return;
    cv = document.createElement('canvas'); cv.id = 'io-fx';
    cv.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none;z-index:2147483000;display:none';
    document.body.appendChild(cv); ctx = cv.getContext('2d');
  }
  const fx = function (state) {
    ensure(); on = !!state;
    if (on) { cv.style.display = ''; if (!raf) { last = 0; raf = requestAnimationFrame(loop); } }
  };
  fx.draw = t => { ensure(); cv.style.display = ''; on = true; frame(t); };   // (tests and films: one frame at time t)
  fx.colour = c => Object.assign(COL, c || {});
  fx.state = () => ({ on, level, frames: nF, lines: worms.length, box: cur && { ...cur }, rings: rings.length, calm });
  fx.reset = () => { tgt = null; nF0 = 0; calm = 0; rings = []; nextRing = 0; unshake(); worms = []; level = 0; last = 0; seed = 1; cur = null; canv = null; };
  window.spin2ioFx = fx;
})();
