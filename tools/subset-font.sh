#!/bin/sh
# Make fonts/JetBrainsMono-Variable-subset.woff2 for the built page (needs fonttools with brotli, and shapely: pip install brotli shapely).
# Keeps Latin (+ Latin-1/Extended A-B), Greek, Cyrillic, punctuation, currency, letterlike symbols,
# arrows, math, technical, box drawing, blocks, shapes, symbols and dingbats; drops ligature tables
# (the editor draws one character at a time). The weight axis (100-800) is kept.
# (10 Dec 2026) the Parallax font's diagram characters go in first (tools/parallax-glyphs.py), and their private-use
# range U+F000-F0FF is kept.
python3 tools/parallax-glyphs.py fonts/JetBrainsMono-Variable.woff2 fonts/JetBrainsMono-Variable-parallax.woff2
pyftsubset fonts/JetBrainsMono-Variable-parallax.woff2 \
  --unicodes="U+0020-007E,U+00A0-024F,U+0370-03FF,U+0400-04FF,U+2000-206F,U+20A0-20CF,U+2100-214F,U+2190-21FF,U+2200-22FF,U+2300-23FF,U+2500-25FF,U+2600-26FF,U+2700-27BF,U+F000-F0FF" \
  --layout-features="" --flavor=woff2 --output-file=fonts/JetBrainsMono-Variable-subset.woff2
