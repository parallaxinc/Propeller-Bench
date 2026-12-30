#!/bin/sh
# The app's interface font, "Bench UI" (v267-pre3), is five small files in fonts/, one family by unicode-range in src/style.css:
#   Inter-Bench.woff2            Inter (npm: inter-ui, variable/InterVariable.woff2; SIL OFL - fonts/OFL-Inter.txt): the words. Optical size fixed
#                                at 14, weights 400-800; Latin (Latin-1, Extended-A), Greek, punctuation, currency, arrows, math, shapes.
#   BenchSym-DejaVu.woff2        DejaVu Sans (Bitstream Vera licence - fonts/LICENSE-DejaVu.txt; renamed, as it asks of a changed font):
#                                the symbols Inter has not - box drawing, the small triangles, the x of a close button, paired arrows.
#   BenchSym-Noto.woff2 ...      Noto Sans Math, Noto Sans Symbols, Noto Sans Symbols 2 (npm: @fontsource/noto-sans-math, -symbols,
#                                -symbols-2; SIL OFL - fonts/OFL-Noto.txt): five more (detach, pause, power, paste, grow).
# WHY THE SYMBOLS TOO: a character the page's font has not is taken from whatever the machine has, and that differs (on GitHub's
# machines the x of a close button came from a wide font and the top bar took a second row). With these, every character the
# interface uses comes from the file. A NEW SYMBOL IN THE INTERFACE: add it to a range here and in src/style.css - the check
# "the interface font is the app's own" names any character of the interface that no face has.
# Needs fonttools with brotli (pip install fonttools brotli).
#   sh tools/subset-ui-font.sh InterVariable.woff2 DejaVuSans.ttf noto-math.woff2 noto-symbols.woff2 noto-symbols-2.woff2
set -e
python3 - "$@" <<'PY'
import sys
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset
inter, dv, nmath, nsym, nsym2 = sys.argv[1:6]
f = TTFont(inter); f.flavor = None
g = instancer.instantiateVariableFont(f, {'opsz': 14, 'wght': (400, 800)})
# EVERY DIGIT AS WIDE AS EVERY OTHER, BY ITSELF (v267-pre6): Inter's digits have their own widths unless the tnum feature is asked for, and a page
# cannot ask for it once and for all - every `font:` shorthand in a stylesheet puts font-variant-numeric back to normal. So the tabular digits
# are made the font's OWN: what tnum would put in a character's place is put there in the character map.
T = {}
for fr in g['GSUB'].table.FeatureList.FeatureRecord:
    if fr.FeatureTag == 'tnum':
        for li in fr.Feature.LookupListIndex:
            for st in g['GSUB'].table.LookupList.Lookup[li].SubTable:
                st = getattr(st, 'ExtSubTable', st)
                if hasattr(st, 'mapping'): T.update(st.mapping)
n = 0
for c in g['cmap'].tables:
    for u, name in list(c.cmap.items()):
        if 0x30 <= u <= 0x39 and name in T: c.cmap[u] = T[name]; n += 1      # (the ten digits only: the feature also widens commas, points and signs, which belong to the words)
print('tabular: %d substitutions, %d characters remapped' % (len(T), n))
g.save('/tmp/Inter-w.ttf')
def sub(src, out, unis, feats='', name=None):
    o = subset.Options(); o.flavor = 'woff2'; o.layout_features = feats.split(',') if feats else []; o.notdef_outline = True
    font = TTFont(src); s = subset.Subsetter(o); s.populate(unicodes=unis); s.subset(font)
    if name:
        for r in font['name'].names:
            if r.nameID in (1, 3, 4, 6, 16): r.string = name if r.nameID != 6 else name.replace(' ', '')
    font.flavor = 'woff2'; font.save(out)
R = lambda a, b: list(range(a, b + 1))
sub('/tmp/Inter-w.ttf', 'fonts/Inter-Bench.woff2', R(0x20, 0x7E) + R(0xA0, 0x17F) + R(0x370, 0x3FF) + R(0x2000, 0x206F) + R(0x20A0, 0x20CF) + R(0x2100, 0x214F) + R(0x2190, 0x21FF) + R(0x2200, 0x22FF) + R(0x2300, 0x23FF) + R(0x25A0, 0x25FF) + R(0x2600, 0x27BF), 'kern,calt,ccmp,locl,mark,mkmk')
DV = [0x21C4, 0x21C5] + R(0x2500, 0x257F) + [0x25B8, 0x25BE, 0x25C2, 0x25B4, 0x2715]
sub(dv, 'fonts/BenchSym-DejaVu.woff2', DV, name='Bench Symbols')
sub(nmath, 'fonts/BenchSym-NotoMath.woff2', [0x2922, 0x29C9])
sub(nsym, 'fonts/BenchSym-NotoSymbols.woff2', [0x2398])
sub(nsym2, 'fonts/BenchSym-NotoSymbols2.woff2', [0x23F8, 0x23FB])
PY
ls -l fonts/Inter-Bench.woff2 fonts/BenchSym-*.woff2
