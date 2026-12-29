#!/bin/sh
# the first state digest where the RTL and p1sim.js differ: firstdiff.sh clocks every [rx busy ext]
R=$(dirname "$0")
"$R/obj/Vp1tb" /tmp/p1rom-chip.bin ${EE:-/tmp/p1bench1.eeprom} $1 $2 ${3:-0} ${4:-60000} ${5:-0} | grep '^S' > /tmp/fd-rtl.txt
node "$R/jsrun.js" /tmp/p1rom-chip.bin ${EE:-/tmp/p1bench1.eeprom} $1 $2 ${3:-0} ${4:-60000} ${5:-0} 2>/dev/null | grep '^S' > /tmp/fd-js.txt
paste -d'\n' /tmp/fd-rtl.txt /tmp/fd-js.txt | awk 'NR%2==1{a=$0} NR%2==0{ if (a!=$0) { print "RTL " a; print "JS  " $0; n++; if (n>=1) exit } }' | tr '|' '\n'
