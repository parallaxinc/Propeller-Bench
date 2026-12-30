#!/bin/sh
# Make fonts/Inter-Bench.woff2, the app's interface font (v267-pre3), from Inter's variable font (npm: inter-ui, variable/InterVariable.woff2;
# SIL Open Font License - fonts/OFL-Inter.txt). Needs fonttools with brotli (pip install fonttools brotli).
# The optical size is fixed at 14 (text), the weights 400-800 are kept, and the characters are Latin (with Latin-1 and Extended-A),
# punctuation, currency, letterlike symbols, arrows, math, technical and shapes. A character it has not is the system's.
#   sh tools/subset-ui-font.sh path/to/InterVariable.woff2
set -e
python3 - "$1" <<'PY'
import sys
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
f = TTFont(sys.argv[1]); f.flavor = None
instancer.instantiateVariableFont(f, {'opsz': 14, 'wght': (400, 800)}).save('/tmp/Inter-w.ttf')
PY
pyftsubset /tmp/Inter-w.ttf \
  --unicodes="U+0020-007E,U+00A0-017F,U+2000-206F,U+20A0-20CF,U+2100-214F,U+2190-21FF,U+2200-22FF,U+2300-23FF,U+25A0-25FF" \
  --layout-features="kern,calt,ccmp,locl,mark,mkmk" --flavor=woff2 --output-file=fonts/Inter-Bench.woff2
ls -l fonts/Inter-Bench.woff2
