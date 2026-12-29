#!/usr/bin/env python3
# (10 Dec 2026) THE PARALLAX FONT'S DIAGRAM CHARACTERS IN THE EDITOR'S FONT. Chip: "Could we augment the JetBrains Mono
# to include all the special characters from the Parallax font?" - "It's just these diagraming characters that need
# to be special" - and they must take the weight axis as other characters do ("We can modulate the thickness of the
# special chrs, I hope").
#   python3 tools/parallax-glyphs.py [in.woff2] [out.woff2]
# reads fonts/src/Parallax.ttf (Parallax, Inc. 2004-2006, Chip Gracey & Jeff Martin; the copy of the PropellerIDE
# repository) and fonts/JetBrainsMono-Variable.woff2, and writes fonts/JetBrainsMono-Variable-parallax.woff2:
#   - the 57 characters of the Propeller Tool's chart that live in the private-use area (U+F000..: bevels, power,
#     ground, FETs, transistors, the timing set, nodes, diodes, capacitors, inductors, resistors, -1, the oscillator)
#     are ADDED; the 15 building parts of accented letters (the short capitals, the lone accents) are not characters
#     and stay out;
#   - the 23 drawing characters JetBrains Mono has of its own (arrows, box drawing - five of them Parallax draws as
#     junctions with a dot - and the two triangles) are REPLACED by Parallax's, so a diagram is in one hand;
#   - letters, digits, accented Latin, Greek, math and the bullets stay JetBrains Mono's.
# Each glyph is fitted to JetBrains Mono's cell as its own box characters are (600 wide, -400..1120 high: the editor's
# lines are 1.5 em), which stretches Parallax's 1 x 2 cell upward. Its lines are then given ONE thickness in both
# directions and a weight axis: every point is moved along its corner's normal, less for 100 and more for 800, and a
# point on the cell's edge stays on it (a wire still meets the next cell).
import sys, math
from array import array as array_
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib.tables.TupleVariation import TupleVariation
from fontTools.ttLib.tables._g_l_y_f import GlyphCoordinates

PARTS = {0xF041, 0xF045, 0xF049, 0xF04E, 0xF04F, 0xF055, 0xF059, 0xF060, 0xF069}
REPLACE = [0x2190, 0x2191, 0x2192, 0x2193, 0x2500, 0x2502, 0x250C, 0x2510, 0x2514, 0x2518, 0x251C, 0x2523, 0x2524, 0x252B,
           0x252C, 0x2533, 0x2534, 0x253B, 0x253C, 0x254B, 0x25B6, 0x25C0,
           0x2023]     # (16 Dec 2026) the rounded block of the Propeller Tool's chart: JetBrains Mono has none, so it is ADDED
W, YB, YT = 600, -400, 1120                    # JetBrains Mono's cell, as its own box characters fill it
CELL, TIGHT, SQ = (YB, YT), (-240, 960), 'YSQZ'  # the two cells the shapes are made for, and the axis between them
THICK = {100: 40, 400: 76, 800: 136}           # a line's thickness at each weight
OVER = 5                                       # how far a line runs past its cell's edge
# (16 Dec 2026; Chip: "can you increase the size of the connection points by about 50-100%, depending on what you
# think looks right, in the five wire characters that have connection points") The dot of the five joined characters
# is a circle of radius 175 about (512, 704) in Parallax's units, one outline with the wires. Its points are moved
# out from that centre; a point where a wire's edge (43 from the centre line) meets the dot keeps the wire's edge and
# goes to where the bigger circle cuts it.
DOTS = {0x2523, 0x252B, 0x2533, 0x253B, 0x254B}
DOT = 1.75                                     # of 1.5, 1.75 and 2: at 2 two dots side by side run together
def bigger_dot(pts, flags, sx, sy, y0):
    out = []
    for (x, y), f in zip(pts, flags):
        u, v = x / sx - 512, (y - y0) / sy - 704; d = math.hypot(u, v)
        if d < 260:
            R = 175 * DOT
            if (f & 1) and abs(abs(u) - 43) < 2 and abs(v) > 100: v = math.copysign(math.sqrt(R * R - u * u), v)
            elif (f & 1) and abs(abs(v) - 43) < 2 and abs(u) > 100: u = math.copysign(math.sqrt(R * R - v * v), u)
            else: u, v = u * DOT, v * DOT
        out.append(((u + 512) * sx, (v + 704) * sy + y0))
    return out

# (v258-pre1; Chip, 20 Dec 2026, of mock-ups he agreed to between 04:13 and 05:14) SEVEN CHARACTERS OF THIS EDITOR'S OWN, DRAWN
# HERE IN THE PARALLAX FONT'S OWN UNITS (a cell 1024 wide, -320..1728 high; the line 86 thick, the wire at mid height y = 704,
# the upright wire at x = 512) and then put through the same fitting as Parallax's characters - so they take the weight axis and
# both line spacings as those do. None is in the Parallax font: their chart positions are empty there (the Propeller Tool shows
# a blank). Needs shapely (pip install shapely): a shape that runs over several cells is cut at the cells' edges.
#   2  3      U+F002 F003  THE TOGGLE SWITCH's middle piece (a wire, then 2 or 3, then 27): a ball at the hinge, inside the cell
#             at its left edge on the wire's line; a ball on each of 27's contacts (its leads' middle lines, y 1556 and -148)
#             against the cell's right edge, both always there; the arm from the hinge to the upper ball (2) or the lower
#             one (3), stopping at the ball. Balls three lines across. 27's leads are squeezed toward the middle for the
#             editor (the FETs, below): these two are squeezed alike, so the balls stay on the leads.
#   156 157 158  U+F09C F09D F09E  THE UPRIGHT DIODE, anode on top - three cells side by side as the upright capacitor
#             (172 173 174): the wire through the middle one. In line heights from the left cell's edge (2048 units), y from
#             the top: the triangle's base at y 0.29 from x 0.315 to 1.185, its point at (0.75, 0.71), the bar at y 0.71 as
#             wide; the wire at x 0.75 above the base and below the bar.
#   156 157 159  U+F09C F09D F09F  THE UPRIGHT LED: the diode's first two, and 159 - the diode's right piece with two rays out
#             of it, down and away: (1.27, 0.50)-(1.43, 0.66) and the same 0.20 lower.
#   164       U+F0A4  THE LDR's light, to the left of the upright resistor 188 (164 188): two slanted strokes falling in,
#             (0.08, 0.24)-(0.30, 0.46) and the same 0.22 lower, in line heights within its cell; no arrowheads.
# (The numbers 144..159 of the Propeller Tool's chart are its arrows and box lines, which a file has as their ordinary codes,
# U+2190.. and U+2500..; their private-use twins U+F090..F09F are empty, as U+F002 is.)
OWN = {}
def own_glyphs(P):
    from shapely.geometry import LineString, Point, Polygon, box as sbox
    from shapely.ops import unary_union
    from shapely.geometry.polygon import orient
    LW, LH = 86, 2048
    Y = lambda y: 1728 - y * LH; X = lambda x: x * LH
    def stroke(*pts): return LineString(pts).buffer(LW / 2, cap_style='flat', join_style='mitre', mitre_limit=6)
    def ring(*pts): return Polygon(pts).exterior.buffer(LW / 2, join_style='mitre', mitre_limit=6)
    def ball(x, y, r=3 * LW / 2): return Point(x, y).buffer(r, quad_segs=6)
    def cut(shape, k):                                                  # the part of a shape in cell k, moved to that cell
        from shapely import affinity
        part = shape.intersection(sbox(1024 * k, -320, 1024 * (k + 1), 1728))
        part = affinity.translate(part, -1024 * k, 0)
        polys = [part] if part.geom_type == 'Polygon' else [g for g in getattr(part, 'geoms', []) if g.geom_type == 'Polygon']
        return [orient(p, sign=-1.0) for p in polys if p.area > 1]
    def glyph(polys):
        pen = TTGlyphPen(None)
        for p in polys:
            for rg in [p.exterior] + list(p.interiors):
                pts = [(round(x), round(y)) for x, y in list(rg.coords)[:-1]]
                q = [pts[0]]
                for t in pts[1:]:
                    if t != q[-1]: q.append(t)
                if len(q) > 1 and q[-1] == q[0]: q.pop()
                if len(q) < 3: continue
                pen.moveTo(q[0])
                for t in q[1:]: pen.lineTo(t)
                pen.closePath()
        return pen.glyph()
    r = 3 * LW / 2
    hinge = (6 + r, 704); up = (1020 - r, 1556); dn = (1020 - r, -148)
    shapes = {
        0xF002: [unary_union([ball(*hinge), ball(*up), ball(*dn), stroke(hinge, up)])],
        0xF003: [unary_union([ball(*hinge), ball(*up), ball(*dn), stroke(hinge, dn)])],
    }
    base, tip, bar = Y(0.29), (X(0.75), Y(0.71)), Y(0.71)
    diode = unary_union([ring((X(0.315), base), (X(1.185), base), tip), stroke((X(0.315), bar), (X(1.185), bar)),
                         stroke((X(0.75), 1728 + 10), (X(0.75), base)), stroke((X(0.75), bar), (X(0.75), -320 - 10))])
    rays = unary_union([stroke((X(1.27), Y(0.50)), (X(1.43), Y(0.66))), stroke((X(1.27), Y(0.70)), (X(1.43), Y(0.86)))])
    shapes[0xF09C] = cut(diode, 0); shapes[0xF09D] = cut(diode, 1); shapes[0xF09E] = cut(diode, 2)
    shapes[0xF09F] = cut(unary_union([diode, rays]), 2)
    shapes[0xF0A4] = [unary_union([stroke((X(0.08), Y(0.24)), (X(0.30), Y(0.46))), stroke((X(0.08), Y(0.46)), (X(0.30), Y(0.68)))])]
    order = P.getGlyphOrder()
    for cp, polys in shapes.items():
        polys = [orient(p, sign=-1.0) for g in polys for p in ([g] if g.geom_type == 'Polygon' else list(g.geoms))]
        name = 'own%04X' % cp; P['glyf'][name] = glyph(polys); P['hmtx'][name] = (1024, 0); order.append(name)
        for t in P['cmap'].tables:
            if t.isUnicode(): t.cmap[cp] = name
        OWN[cp] = name
    P.setGlyphOrder(order); P['glyf'].glyphOrder = order; P['maxp'].numGlyphs = len(order)

def main():
    src = sys.argv[1] if len(sys.argv) > 1 else 'fonts/JetBrainsMono-Variable.woff2'
    out = sys.argv[2] if len(sys.argv) > 2 else 'fonts/JetBrainsMono-Variable-parallax.woff2'
    P = TTFont('fonts/src/Parallax.ttf'); J = TTFont(src)
    own_glyphs(P)
    pcm = P.getBestCmap(); pgs = P.getGlyphSet(); ph = P['hhea']
    padv, pyb, pyt = 1024, ph.descent, ph.ascent                      # Parallax's cell: 1024 x (-320..1728)
    sx, sy = W / padv, (YT - YB) / (pyt - pyb)
    line = 86                                                         # Parallax's line, in its own units
    t0x, t0y = line * sx, line * sy                                   # what the fit makes of it, across and up
    cps = sorted(c for c in pcm if 0xF000 <= c <= 0xF0FF and c not in PARTS) + [c for c in REPLACE if c in pcm]
    glyf, hmtx, gvar = J['glyf'], J['hmtx'], J['gvar']
    order = J.getGlyphOrder(); jcm = {}
    for t in J['cmap'].tables:
        if t.isUnicode(): jcm.update(t.cmap)
    added = replaced = 0; kept = {}
    for cp in cps:
        # (16 Dec 2026; Chip: "Let's do #2" - a line-spacing setting.) THE SHAPE IS MADE FOR TWO CELLS: the editor's roomy line
        # (1.5 em: -400..1120) and the Parallax font's own 1 x 2 cell (1.2 em: -240..960, the same middle). The second is a
        # SECOND AXIS of the font, 'YSQZ' 0..1 (see after the loop): every line spacing between the two has its own true
        # shape, with the lines one thickness (a stretch at draw time would thin the level lines).
        def make(YB, YT):
            sy = (YT - YB) / (pyt - pyb); t0y = line * sy
            rec = DecomposingRecordingPen(pgs); pgs[pcm[cp]].draw(rec)
            pen = TTGlyphPen(None); rec.replay(TransformPen(pen, (sx, 0, 0, sy, 0, YB - pyb * sy)))
            base = pen.glyph()
            pts = [(x, y) for x, y in base.coordinates] if base.numberOfContours > 0 else []
            ends = list(base.endPtsOfContours) if base.numberOfContours > 0 else []
            if cp in DOTS: pts = bigger_dot(pts, list(base.flags), sx, sy, YB - pyb * sy)
            def offs(t):                                                  # the points for a line thickness of t
                ax, ay = (t - t0x) / 2, (t - t0y) / 2; res = []; s = 0
                spans = []; s0 = 0
                for e0 in ends: spans.append((s0, e0)); s0 = e0 + 1
                def sarea(q): return sum(q[i][0] * q[(i + 1) % len(q)][1] - q[(i + 1) % len(q)][0] * q[i][1] for i in range(len(q))) / 2
                def inside(p, poly):                                      # is the point in the outline? (its on-curve corners and control points as a polygon)
                    r = False; m_ = len(poly)
                    for i in range(m_):
                        (x1, y1), (x2, y2) = poly[i], poly[(i + 1) % m_]
                        if (y1 > p[1]) != (y2 > p[1]) and p[0] < (x2 - x1) * (p[1] - y1) / (y2 - y1) + x1: r = not r
                    return r
                for e in ends:
                    c = pts[s:e + 1]; n = len(c)
                    # (16 Dec 2026) 2. THE WAY ROUND. "Outward" below is left of the way round, right for a clockwise outline - and
                    # Parallax drew some outlines the other way (the N-FET's and P-FET's channel: it was THINNED, 11 of 76).
                    # An outline that lies in no other one is an outside; one inside another is a hole. turn = -1 puts it right.
                    area = sum(c[i][0] * c[(i + 1) % n][1] - c[(i + 1) % n][0] * c[i][1] for i in range(n)) / 2
                    # (a hole is drawn the other way round than the outline it lies in; two outlines that only overlap - the
                    # resistor's strokes - are both outsides)
                    hole = any((s2, e2) != (s, e) and inside(c[0], pts[s2:e2 + 1]) and (sarea(pts[s2:e2 + 1]) < 0) != (area < 0) for (s2, e2) in spans)
                    turn = 1 if (area < 0) != hole else -1
                    edge = {'l': any(abs(q[0]) < 0.6 for q in c), 'r': any(abs(q[0] - W) < 0.6 for q in c), 'b': any(abs(q[1] - YB) < 0.6 for q in c), 't': any(abs(q[1] - YT) < 0.6 for q in c)}
                    for i, (x, y) in enumerate(c):
                        (px, py), (qx, qy) = c[i - 1], c[(i + 1) % n]
                        def nrm(ax_, ay_, bx_, by_):
                            dx, dy = bx_ - ax_, by_ - ay_; L = math.hypot(dx, dy)
                            return (0, 0) if L < 1e-6 else (-dy / L, dx / L)     # left of the way round = outward (TrueType: clockwise outside)
                        n1, n2 = nrm(px, py, x, y), nrm(x, y, qx, qy)
                        if n1 == (0, 0): n1 = n2
                        if n2 == (0, 0): n2 = n1
                        d = 1 + n1[0] * n2[0] + n1[1] * n2[1]
                        if d < 0.35: d = 0.35                                    # a sharp point: the miter is held
                        mx, my = turn * (n1[0] + n2[0]) / d, turn * (n1[1] + n2[1]) / d
                        nx, ny = x + mx * ax, y + my * ay
                        # (16 Dec 2026; Chip, of the N-FET's channel line: "The font line thickness needs to be consistent.") TWO FAULTS.
                        # 1. A LINE THAT LIES ALONG THE CELL'S EDGE (the Stop's bar) has its outer side held on the edge (below),
                        #    so it took only HALF the change. Now every point of it within one line's thickness of that edge is
                        #    moved in proportion, so the line is as thick as the others (its inner side faces away from the edge:
                        #    the hooks of the FET's channel, one thickness from the edge but facing it, are not such a line).
                        # 2. see `turn` above the loop: the contour drawn the other way round.
                        if edge['l'] and 0.6 <= x <= t0x + 1 and mx >= -0.01: nx = x * (t0x + 2 * ax) / t0x
                        elif edge['r'] and 0.6 <= W - x <= t0x + 1 and mx <= 0.01: nx = W - (W - x) * (t0x + 2 * ax) / t0x
                        if edge['b'] and 0.6 <= y - YB <= t0y + 1 and my >= -0.01: ny = YB + (y - YB) * (t0y + 2 * ay) / t0y
                        elif edge['t'] and 0.6 <= YT - y <= t0y + 1 and my <= 0.01: ny = YT - (YT - y) * (t0y + 2 * ay) / t0y
                        # on the cell's edge: stays there at every weight - a little past it (OVER), as JetBrains Mono's own box
                        # characters reach past theirs, so that no hairline shows where two cells meet on a rounded pixel
                        if abs(x) < 0.6: nx = -OVER
                        elif abs(x - W) < 0.6: nx = W + OVER
                        if abs(y - YB) < 0.6: ny = YB - OVER
                        elif abs(y - YT) < 0.6: ny = YT + OVER
                        res.append((round(nx), round(ny)))
                    s = e + 1
                return res
            cap = 84 if cp in (0xF07F, 0xF016) else 999    # the oscillator's hatching and the -1 fill in when heavy: held near regular
            m = {w: offs(min(t, cap)) for w, t in THICK.items()}
            return base, pts, m
        base, pts, m = make(*CELL)
        m1 = make(*TIGHT)[2]
        if cp in (0xF019, 0xF01A, 0xF01B, 0xF002, 0xF003): kept[cp] = (list(base.endPtsOfContours), list(base.flags), m, m1)      # (squeezed, after the loop)
        if pts:
            g = base; g.coordinates = GlyphCoordinates(m[400]); g.recalcBounds(glyf)
        else:
            g = base
        name = jcm.get(cp)
        if name is None:
            name = 'plx%04X' % cp; order.append(name); added += 1
            for t in J['cmap'].tables:
                if t.isUnicode(): t.cmap[cp] = name
        else: replaced += 1
        glyf[name] = g; hmtx[name] = (W, g.xMin if pts else 0)
        tv = []
        if pts:
            sub = lambda A, B: [(a[0] - b[0], a[1] - b[1]) for a, b in zip(A, B)]
            dq = sub(m1[400], m[400]); dw = {}
            for w, (lo, pk, hi) in ((100, (-1.0, -1.0, 0.0)), (800, (0.0, 1.0, 1.0))):
                dw[w] = sub(m[w], m[400])
                tv.append(TupleVariation({'wght': (lo, pk, hi)}, dw[w] + [(0, 0)] * 4))
            tv.append(TupleVariation({SQ: (0.0, 1.0, 1.0)}, dq + [(0, 0)] * 4))
            for w, (lo, pk, hi) in ((100, (-1.0, -1.0, 0.0)), (800, (0.0, 1.0, 1.0))):      # the corners: what the two together miss
                both = sub(m1[w], m[400]); rest = [(b[0] - x[0] - y[0], b[1] - x[1] - y[1]) for b, x, y in zip(both, dw[w], dq)]
                if any(r != (0, 0) for r in rest): tv.append(TupleVariation({'wght': (lo, pk, hi), SQ: (0.0, 1.0, 1.0)}, rest + [(0, 0)] * 4))
        gvar.variations[name] = tv
    # (19 Dec 2026, v256-pre7) THE FETS SQUEEZED, THE ARROWED FET PIECES, THE BLOCKS AND THE THICK BOX. Chip, of pictures shown him:
    # "Let's give the three current FET characters each the same vertical squeeze as we landed on here, and then add these two new
    # PFET and NFET right-side characters. That way, we can keep using the original left-side character codes. The original
    # right-side character code stays the same (but gets the squeeze) and is still useful for a pushbutton. Then, let's add two
    # new characters that are each full-height, half-width solid rectangles, one left-justified and the other right-justified.
    # These can be presented before the old FET right-hand-side character to show both open and closed pushbuttons." - then, for a
    # thick box: "a full-width rectangle that has one-quarter height ... one has this rectangle top-justified and one has it
    # bottom-justified" - "How about we just make 4 proper corner pieces?" - "let's give these 4 new corner pieces some roundness,
    # with the biggest possible radius." - and of the small D and S of pre6: "The letters should go." (the arrow says the source).
    # NONE OF THE NEW ONES IS IN THE PARALLAX FONT: they are at chart positions it leaves empty (the Propeller Tool shows a blank).
    #   25 26 27  U+F019 F01A F01B  the N-FET's and P-FET's gate pieces and the channel's leads: the body SQUEEZED - every point
    #             further than 400 from the cell's middle line (of a half height of 760) and not on the cell's edge moves 120
    #             toward the middle, so the leads above and below are longer and there is room for an arrow.
    #   20        U+F014  27 with an ARROW ON ITS LOWER LEAD pointing out (right, its tip on the middle of the upright lead): the
    #             N-FET's right piece, 25 20 - the arrow is on the SOURCE.
    #   21        U+F015  27 with an arrow on its UPPER lead pointing in (left, its tip on the middle of the channel's line, which
    #             is in the cell before: the glyph reaches 75 into it): the P-FET's right piece, 26 21 - the source again.
    #   18 19     U+F012 F013  the left half and the right half of the cell, solid: 18 27 an open pushbutton, 19 27 a closed one;
    #             and the left and right walls of a thick box.
    #   16 17     U+F010 F011  the top quarter and the bottom quarter of the cell, solid: a thick box's top and bottom.
    #   4 5 6 7   U+F004..F007  a thick box's corners (top left, top right, bottom left, bottom right), ROUNDED: the outer curve a
    #             quarter circle as wide as the cell (610), the inner one such that the wall keeps its thickness on both sides
    #             (half a cell across, a quarter of the cell up and down).
    # The solid pieces are the same at every weight; all of them have the two cells' shapes (YSQZ), as the others have.
    from fontTools.ttLib.tables._g_l_y_f import Glyph as Glyph_
    from fontTools.ttLib.tables import ttProgram
    WS = (100, 400, 800)
    def put(cp, ends, flags, M0, M1):                                  # a simple glyph from its points in the two cells at the three weights
        nonlocal added
        name = jcm.get(cp) or 'plx%04X' % cp
        if name not in order:
            order.append(name); added += 1
            for t in J['cmap'].tables:
                if t.isUnicode(): t.cmap[cp] = name
        g = Glyph_(); g.numberOfContours = len(ends); g.endPtsOfContours = list(ends); g.flags = array_('B', flags)
        g.coordinates = GlyphCoordinates(M0[400]); g.program = ttProgram.Program(); g.program.fromBytecode(b'')
        glyf[name] = g; g.recalcBounds(glyf); hmtx[name] = (W, g.xMin)
        sub = lambda A, B: [(a[0] - b[0], a[1] - b[1]) for a, b in zip(A, B)]
        tv = []; dq = sub(M1[400], M0[400]); dw = {}
        for w, reg in ((100, (-1.0, -1.0, 0.0)), (800, (0.0, 1.0, 1.0))):
            dw[w] = sub(M0[w], M0[400])
            if any(d != (0, 0) for d in dw[w]): tv.append(TupleVariation({'wght': reg}, dw[w] + [(0, 0)] * 4))
        tv.append(TupleVariation({SQ: (0.0, 1.0, 1.0)}, dq + [(0, 0)] * 4))
        for w, reg in ((100, (-1.0, -1.0, 0.0)), (800, (0.0, 1.0, 1.0))):
            rest = [(b2[0] - x[0] - y[0], b2[1] - x[1] - y[1]) for b2, x, y in zip(sub(M1[w], M0[400]), dw[w], dq)]
            if any(r != (0, 0) for r in rest): tv.append(TupleVariation({'wght': reg, SQ: (0.0, 1.0, 1.0)}, rest + [(0, 0)] * 4))
        gvar.variations[name] = tv
    HALF0 = (YT - YB) / 2
    def squeeze(pts, cell):
        yb, yt = cell; mid, half = (yb + yt) / 2, (yt - yb) / 2; amt, thr = round(120 * half / HALF0), 400 * half / HALF0; out_ = []
        for x, y in pts:
            if y >= yt + OVER - 0.6 or y <= yb - OVER + 0.6: pass       # on the cell's edge: the lead still meets the next cell
            elif y - mid > thr: y -= amt
            elif mid - y > thr: y += amt
            out_.append((x, y))
        return out_
    sqd = {}
    for cp in (0xF019, 0xF01A, 0xF01B, 0xF002, 0xF003):      # (v258-pre1: the toggle's middle pieces with 27, so their balls stay on its leads)
        ends_, flags_, m_, m1_ = kept[cp]
        sqd[cp] = (ends_, flags_, {w: squeeze(m_[w], CELL) for w in WS}, {w: squeeze(m1_[w], TIGHT) for w in WS})
        put(cp, *sqd[cp])
    # the arrows: 240 long, 300 high in the roomy cell (as much less in the tight one as the cell is), on the lead's middle line;
    # at weight 800 265 long and 370 high
    ends_, flags_, A0, A1 = sqd[0xF01B]
    def area(q): return sum(q[i][0] * q[(i + 1) % len(q)][1] - q[(i + 1) % len(q)][0] * q[i][1] for i in range(len(q))) / 2
    def lead_y(pts, top, cell):                                         # the middle line of the level lead (its points on the cell's left edge)
        mid = (cell[0] + cell[1]) / 2; ys = [y for x, y in pts if x <= -OVER + 0.6 and ((y > mid) == top)]
        return (min(ys) + max(ys)) / 2
    for cp, top in ((0xF014, False), (0xF015, True)):
        M = []
        for A, cell in ((A0, CELL), (A1, TIGHT)):
            cy = lead_y(A[400], top, cell); tris = {}
            for w, (h0, back) in ((100, (150, 0)), (400, (150, 0)), (800, (185, 25))):      # (heavy: the lines are thick, and the arrow a little bigger)
                hh = h0 * (cell[1] - cell[0]) / (YT - YB)
                t3 = [(165 + back, cy + hh), (165 + back, cy - hh), (-75, cy)] if top else [(60 - back, cy + hh), (300, cy), (60 - back, cy - hh)]
                tris[w] = [(round(x), round(y)) for x, y in t3]
            tri = tris[400]
            s0 = 0; own = None                                           # the outline the arrow lies on: the arrow goes the same way round
            for e in ends_:
                c = A[400][s0:e + 1]
                if any(x <= -OVER + 0.6 and ((y > (cell[0] + cell[1]) / 2) == top) for x, y in c): own = c
                s0 = e + 1
            if (area(tri) < 0) != (area(own) < 0):
                for w in WS: tris[w].reverse()
            M.append({w: A[w] + tris[w] for w in WS})
        n0 = len(A0[400]); put(cp, list(ends_) + [n0 + 2], list(flags_) + [1, 1, 1], M[0], M[1])
    # the solid pieces (clockwise: up the left side first)
    def rect(x0, y0, x1, y1): return [(x0, y0), (x0, y1), (x1, y1), (x1, y0)]
    def solid(cp, fn, flags=None):
        P0, P1 = fn(*CELL), fn(*TIGHT); put(cp, [len(P0) - 1], flags or [1] * len(P0), {w: P0 for w in WS}, {w: P1 for w in WS})
    # A SOLID PIECE RUNS WELL INTO THE NEXT CELL OF ITS OWN KIND (a wall 64 up and down, a bar 32 to each side - not OVER's 5): two
    # edges that each cover part of a pixel leave it paler than the wall (seen as a hairline across a wall at each line), so one of
    # the two has to cover that pixel whole - about a pixel at the smallest sizes.
    HW, OV, OH = W // 2, 64, 32
    solid(0xF012, lambda yb, yt: rect(-OVER, yb - OV, HW, yt + OV))
    solid(0xF013, lambda yb, yt: rect(HW, yb - OV, W + OVER, yt + OV))
    solid(0xF010, lambda yb, yt: rect(-OH, yt - (yt - yb) // 4, W + OH, yt + OVER))
    solid(0xF011, lambda yb, yt: rect(-OH, yb - OVER, W + OH, yb + (yt - yb) // 4))
    def corner(mx, my):
        def fn(yb, yt):
            Ro = W + 2 * OVER; cx, cy = W + OVER, yt + OVER - Ro           # both curves' centre: on the cell's right edge
            ix, iy = cx - HW, (yt - (yt - yb) // 4) - cy                 # the inner curve reaches the wall's and the bar's inner sides
            k = 1 / math.cos(math.pi / 8)
            def arc(rx, ry, a0, a1):                                    # a quarter of an ellipse as two curves: off, on, off (its ends are not given)
                am = (a0 + a1) / 2; pt = lambda a, s=1: (cx + rx * s * math.cos(math.radians(a)), cy + ry * s * math.sin(math.radians(a)))
                return [pt((a0 + am) / 2, k), pt(am), pt((am + a1) / 2, k)]
            pts = [(-OVER, yb - OV), (-OVER, cy)] + arc(Ro, Ro, 180, 90) + [(cx, cy + Ro), (W + OH, cy + Ro), (W + OH, cy + iy), (cx, cy + iy)] + arc(ix, iy, 90, 180) + [(HW, cy), (HW, yb - OV)]
            pts = [(W - x if mx else x, yb + yt - y if my else y) for x, y in pts]
            if mx != my: pts = pts[::-1]                                # (one mirror turns the outline the other way round)
            return [(round(x), round(y)) for x, y in pts]
        fl = [1, 1, 0, 1, 0, 1, 1, 1, 1, 0, 1, 0, 1, 1]
        return fn, (fl[::-1] if mx != my else fl)
    for cp, mx, my in ((0xF004, 0, 0), (0xF005, 1, 0), (0xF006, 0, 1), (0xF007, 1, 1)): solid(cp, *corner(mx, my))
    # (v257-pre13; Chip, 20 Dec 2026: "Let's max-radius the wire/box corner characters. This would be easier to see and match the
    # thick characters in shape.") THE FOUR THIN CORNERS (U+250C 2510 2514 2518) ARE ROUNDED WITH THE BIGGEST RADIUS THE CELL HAS: the
    # wire's middle line is a quarter circle of radius W / 2 (300) from the upright wire's line (x = 300) to the cell's side at the
    # level wire's height (mid) - half the cell's width is all the room there is sideways. Parallax's own are square with a small
    # bevel; these take their place. The line has the wire's thickness at each weight, and the ends meet the next cells as before.
    import os
    WIRE_RY = float(os.environ.get('PLX_WIRE_RY', W / 2))
    def wire_corner(mx, my):
        def fn(w, yb, yt):
            t = THICK[w] / 2; R = W / 2; RY = WIRE_RY; mid = (yb + yt) / 2; cx, cy = W, mid - RY
            k = 1 / math.cos(math.pi / 8)
            def arc(d, a0, a1):                                         # the curve's middle line is a quarter ellipse R wide, RY high; d: to its outer (+) or inner (-) side
                am = (a0 + a1) / 2; pt = lambda a, s=1: (cx + (R + d) * s * math.cos(math.radians(a)), cy + (RY + d) * s * math.sin(math.radians(a)))
                return [pt((a0 + am) / 2, k), pt(am), pt((am + a1) / 2, k)]
            pts = [(W / 2 - t, yb - OVER), (W / 2 - t, cy)] + arc(t, 180, 90) + [(cx, mid + t), (W + OVER, mid + t), (W + OVER, mid - t), (cx, mid - t)] + arc(-t, 90, 180) + [(W / 2 + t, cy), (W / 2 + t, yb - OVER)]
            pts = [(W - x if mx else x, yb + yt - y if my else y) for x, y in pts]
            if mx != my: pts = pts[::-1]
            return [(round(x), round(y)) for x, y in pts]
        fl = [1, 1, 0, 1, 0, 1, 1, 1, 1, 0, 1, 0, 1, 1]
        return fn, (fl[::-1] if mx != my else fl)
    for cp, mx, my in ((0x250C, 0, 0), (0x2510, 1, 0), (0x2514, 0, 1), (0x2518, 1, 1)):
        fn, fl = wire_corner(mx, my); P0 = fn(400, *CELL)
        put(cp, [len(P0) - 1], fl, {w: fn(w, *CELL) for w in WS}, {w: fn(w, *TIGHT) for w in WS})
    # (v256-pre11; Chip, 19 Dec 2026: "a full-height/half-width/right-justified rectangle, like we made for the thick box characters
    # and the pushbutton half, but with a horizontal wire in the left half of the character. That way, an open pushbutton with a
    # wire attached on the left, or this new closed-pushbutton character with a wire on its left half would both make a dynamic
    # analog switch.")  14  U+F00E: 19's block with a wire into it from the cell's left edge, on the wire's line (mid height) and
    # of the wire's thickness at each weight - the block is the same at every weight, as 18 and 19 are.
    def lead(w, yb, yt):
        mid = (yb + yt) / 2; t = THICK[w] / 2
        return [(round(x), round(y)) for x, y in rect(-OVER, mid - t, HW + 30, mid + t) + rect(HW, yb - OV, W + OVER, yt + OV)]
    put(0xF00E, [3, 7], [1] * 8, {w: lead(w, *CELL) for w in WS}, {w: lead(w, *TIGHT) for w in WS})
    # (16 Dec 2026; Chip, of a -1 beside a 1 in a comment: "The '-1' should be the same size, slant and height as the '1'.")
    # THE -1 (U+F016, the Propeller Tool's character 22) IS A LABEL CHARACTER, NOT A DRAWING: it is MADE OF JetBrains
    # Mono's own superscript 1 (moved right) and its hyphen made small in front of it - so its 1 IS the font's
    # superscript 1 at every weight (a composite: the parts carry their own weight axis), and the editor slants it with
    # its text (it is out of DIAGRAM_CH in src/editor.js). Parallax's own drawing of it is not used.
    from fontTools.ttLib.tables._g_l_y_f import Glyph, GlyphComponent
    one, hy = jcm[0xB9], jcm[0x2D]; g1, gh = glyf[one], glyf[hy]
    SX, SY, DX = 0.55, 0.70, 90                                       # the hyphen's size; how far the 1 moves right
    comp = Glyph(); comp.numberOfContours = -1; comp.components = []
    c = GlyphComponent(); c.glyphName = one; c.x, c.y = DX, 0; c.flags = 0x0003; comp.components.append(c)
    c = GlyphComponent(); c.glyphName = hy; c.flags = 0x0003; c.transform = [[SX, 0], [0, SY]]
    c.x = round(30 - gh.xMin * SX); c.y = round((g1.yMin + g1.yMax) / 2 - (gh.yMin + gh.yMax) / 2 * SY); comp.components.append(c)
    comp.recalcBounds(glyf); name = jcm.get(0xF016) or 'plxF016'
    glyf[name] = comp; hmtx[name] = (W, comp.xMin); gvar.variations[name] = []
    # THE SECOND AXIS: 'YSQZ', 0 (the 1.5 em line) .. 1 (the 1.2 em line). Only the diagram characters move along it.
    from fontTools.ttLib.tables._f_v_a_r import Axis
    from fontTools.ttLib.tables._n_a_m_e import NameRecord
    nid = max(n.nameID for n in J['name'].names) + 1; nid = max(nid, 256)
    for pid, eid, lid in {(n.platformID, n.platEncID, n.langID) for n in J['name'].names}: J['name'].setName('Diagram squish', nid, pid, eid, lid)
    ax_ = Axis(); ax_.axisTag = SQ; ax_.minValue, ax_.defaultValue, ax_.maxValue = 0.0, 0.0, 1.0; ax_.axisNameID = nid; ax_.flags = 1      # (hidden)
    J['fvar'].axes.append(ax_)
    for inst in J['fvar'].instances: inst.coordinates[SQ] = 0.0
    if 'avar' in J: J['avar'].segments[SQ] = {-1.0: -1.0, 0.0: 0.0, 1.0: 1.0}
    for tag in ('GDEF', 'MVAR', 'VVAR'):                                # (HVAR goes, below) a store of variations names every axis
        vs = getattr(J[tag].table, 'VarStore', None) if tag in J else None
        if vs is not None:
            from fontTools.ttLib.tables import otTables as ot
            for reg in vs.VarRegionList.Region:
                a2 = ot.VarRegionAxis(); a2.StartCoord = a2.PeakCoord = a2.EndCoord = 0.0; reg.VarRegionAxis.append(a2)
            vs.VarRegionList.RegionAxisCount = len(J['fvar'].axes)
    J.setGlyphOrder(order); glyf.glyphOrder = order
    J['maxp'].numGlyphs = len(order)
    if 'HVAR' in J: del J['HVAR']                 # (every advance is 600 at every weight; gvar's own phantom points say so)
    post = J['post']
    if getattr(post, 'formatType', 3) == 2: post.extraNames = []; post.mapping = {}
    J.flavor = 'woff2'; J.save(out)
    print('%s: %d added, %d replaced, %d glyphs' % (out, added, replaced, len(order)))

main()
