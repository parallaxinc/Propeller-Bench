// Writes src/p1rom.js - the P1's ROM ($8000..$FFFF, 32 KB) as base64 for the Virtual P1 (src/p1sim-worker.js) - from
// tests/p1rtl/p1rom.bin: the font, log, antilog, sine, booter and interpreter of github.com/parallaxinc/
// Propeller_1_Design's hub_rom_low.hex / hub_rom_high.hex (tools/p1rom.js reads them; released here by Parallax, Inc. under MIT), with $F000..$FFFF as
// Chip's P1 holds them (bench/p1/results/p1bench2.txt: 930 bytes the repository has as zeros).
const fs = require('fs'), path = require('path');
const rom = fs.readFileSync(path.join(__dirname, '..', 'tests', 'p1rtl', 'p1rom.bin'));
if (rom.length !== 32768) throw new Error('p1rom.bin is not 32 KB');
fs.writeFileSync(path.join(__dirname, '..', 'src', 'p1rom.js'),
  `// The P1's ROM, $8000..$FFFF (32 KB, base64), written by tools/gen-p1rom.js: Parallax's Propeller 1 Design ROM\n` +
  `// (github.com/parallaxinc/Propeller_1_Design), with $F000..$FFFF as read from a P8X32A.\n` +
  `// Parallax, Inc. holds the copyright of the Propeller 1 Design (published under GPL v3) and releases this file under the MIT licence: see LICENSE.\n` +
  `var P1_ROM_B64 = ${JSON.stringify(rom.toString('base64'))};\n`);
console.log('wrote src/p1rom.js');
