# Talking to a microSD card on its own bus (SD mode, 4 data lines) from a Propeller 2

This is the card's native interface: a clock, a command line and one or four data lines. Every card powers up
speaking it; SPI is the alternative a card switches to when it sees CMD0 with its CS pin low. With four data
lines a card moves a nibble per clock, and it checks every block with a CRC on each line.

Everything here comes from the SD Association's *Physical Layer Simplified Specification*, which is free to
download from the association (https://www.sdcard.org/downloads/pls/). Section names below refer to it. This
write-up is a guide in my own words, ordered the way a driver needs it; the specification is the authority.

A working reference driver goes with it: `SD_Native.spin2`, with `SD_Native_Demo.spin2`. It was developed
against Propeller Bench's Virtual P2, whose SD card speaks this bus and reports a host's mistakes. It has not
yet been run against a real card: see "What still needs a bench" at the end.

---

## 1. The lines

| Card pin | SD mode | SPI mode | Direction |
|---|---|---|---|
| CLK | clock | SCK | host to card |
| CMD | command and response | DI (MOSI) | both ways |
| DAT0 | data, busy | DO (MISO) | both ways |
| DAT1 | data | not used | both ways |
| DAT2 | data | not used | both ways |
| DAT3 | data (and card detect) | CS | both ways |

- CMD and DAT0..DAT3 need pull-ups to 3.3 V, 10k to 100k. Most breakouts have them. The card has its own
  weak pull-up on DAT3.
- The P2 Edge's microSD socket brings out CLK (P61), CMD (P59), DAT0 (P58) and DAT3 (P60) only. That is
  enough for SD mode on **one** data line, not four. Four lines need a breakout with all six signals.
- Signalling is 3.3 V. The faster UHS-I modes need 1.8 V signalling (CMD11) and are not covered here.

### Timing

- The **card samples** CMD and DAT on CLK's **rising** edge. So the host changes them on the falling edge.
- The **card changes** its outputs on CLK's **falling** edge (valid within 14 ns). The host therefore samples
  just before, or at, the next rising edge.
- After the switch to high speed (section 8) the card changes its outputs on the **rising** edge instead,
  with a short hold time. Sampling just before each rising edge is right in both modes.
- Clock limits: 400 kHz or less while the card is being identified (up to CMD3), then up to 25 MHz, and up
  to 50 MHz in high-speed mode.

---

## 2. Commands and responses

A command is 48 bits on CMD, most significant bit first:

```
 0   1   iiiiii   aaaaaaaa aaaaaaaa aaaaaaaa aaaaaaaa   ccccccc   1
start dir  index            32-bit argument               CRC7   end
```

- `dir` is 1 from the host and 0 from the card.
- CRC7 covers the first 40 bits. Polynomial x^7 + x^3 + 1, start value 0. In SD mode it is **required on
  every command**; a card ignores a command with a wrong one (no response).
- After the end bit the host must **let go of CMD** (float it). The response comes on the same line.

The response starts within 64 clocks (Ncr; typically 2 to 8) and is one of:

| Name | Bits | Contents | Sent after |
|---|---|---|---|
| R1 | 48 | index echoed, 32-bit card status, CRC7 | most commands |
| R1b | 48 | as R1, then DAT0 low while busy | CMD7, CMD12, CMD38 |
| R2 | 136 | `00111111`, then the 128-bit CID or CSD (its last byte is its own CRC7 and the end bit) | CMD2, CMD9, CMD10 |
| R3 | 48 | `00111111`, OCR, `1111111` (no CRC) | ACMD41 |
| R6 | 48 | index 3, new address (RCA) in the top 16 bits, some status bits, CRC7 | CMD3 |
| R7 | 48 | index 8, voltage and the check pattern echoed, CRC7 | CMD8 |

Give the card 8 clocks after a response before the next command.

**Card status** (R1), the bits a driver looks at:

- 12:9 the state the card was in when it took the command: 0 idle, 1 ready, 2 ident, 3 stby, 4 tran,
  5 data, 6 rcv, 7 prg.
- 8 READY_FOR_DATA.
- 5 APP_CMD: the card expects, or has just taken, an application command.
- 22 ILLEGAL_COMMAND and 23 COM_CRC_ERROR refer to the **previous** command (a card gives no response to
  the bad one itself).
- 31 OUT_OF_RANGE, 30 ADDRESS_ERROR, 29 BLOCK_LEN_ERROR, 26 WP_VIOLATION, 19 ERROR, and others.

**Application commands** (ACMDn) are a normal command n sent right after CMD55. CMD55's argument is the
card's address in the top 16 bits (0 before CMD3).

---

## 3. Bringing a card up

At 400 kHz or below, with DAT3 high:

| Step | Command | Argument | Response | Notes |
|---|---|---|---|---|
| 1 | 74+ clocks | | | CMD high |
| 2 | CMD0 | 0 | none | go idle. DAT3 must be high here, or the card goes to SPI |
| 3 | CMD8 | `$1AA` | R7 `$1AA` | 2.7-3.6 V and a check pattern. No response: a v1 card |
| 4 | CMD55, ACMD41 | 0; `$40FF8000` | R1; R3 = OCR | repeat until OCR bit 31 is set (up to a second). `$40000000` is HCS: "I handle high capacity" |
| 5 | CMD2 | 0 | R2 = CID | |
| 6 | CMD3 | 0 | R6 | the card publishes its address (RCA) |

OCR bit 30 (CCS) says how the card is addressed from now on: set means block numbers (SDHC, SDXC), clear
means byte addresses (cards of 2 GB and under, where a block's address is its number times 512).

The card is now in stand-by and the 400 kHz limit is over. Then:

| Step | Command | Argument | Response | Notes |
|---|---|---|---|---|
| 7 | CMD9 | RCA << 16 | R2 = CSD | optional: the card's size |
| 8 | CMD7 | RCA << 16 | R1b | select the card: transfer state |
| 9 | CMD55, ACMD6 | RCA << 16; 2 | R1; R1 | **four data lines** (0 = back to one) |
| 10 | CMD16 | 512 | R1 | block length; needed on small cards, harmless on others |

For a CSD of version 2 (its top two bits are `01`), the card has (C_SIZE + 1) * 1024 blocks, C_SIZE being
the 22 bits at CSD bits 69:48.

---

## 4. A data block

One line:

```
DAT0:  0  d d d d ... (4096 bits, each byte's top bit first)  c c ... (16 bits)  1
```

Four lines: every clock carries a nibble. A byte's high nibble goes first; DAT3 is the nibble's top bit.

```
DAT3:  0  b7 b3  b7 b3 ...  crc of DAT3's bits (16)  1
DAT2:  0  b6 b2  b6 b2 ...  crc of DAT2's bits (16)  1
DAT1:  0  b5 b1  b5 b1 ...  crc of DAT1's bits (16)  1
DAT0:  0  b4 b0  b4 b0 ...  crc of DAT0's bits (16)  1
```

That is a start nibble of 0, 1024 data nibbles for 512 bytes, 16 clocks of CRC and an end nibble of all
ones. **Each line has its own CRC16** over the 1024 bits that went down that line. Polynomial
x^16 + x^12 + x^5 + 1 (the CCITT one), start value 0, top bit first.

### The four CRCs at once

Keep the four CRC16s as one 64-bit number in which each nibble is one bit position and bit k of the nibble
belongs to line k. Taking a data nibble `d` in is then:

```
fb    = (top nibble of state) XOR d
state = state << 4
state = state XOR fb XOR (fb << 20) XOR (fb << 48)
```

The three terms are the polynomial's x^0, x^5 and x^12, each shifted by four for the nibble spacing. On the
P2 that is nine instructions with the state in two longs (`hi`, `lo`):

```
        getnib  fb, hi, #7
        rolnib  hi, lo, #7
        shl     lo, #4
        xor     fb, d
        xor     lo, fb          ' x^0
        shl     fb, #16
        xor     hi, fb          ' x^12  (bit 48 of the 64)
        shl     fb, #4
        xor     lo, fb          ' x^5   (bit 20)
```

After the last data nibble the state is exactly the 16 nibbles to send, top nibble first. On a read, shift
the card's 16 CRC nibbles into a second pair of longs and compare. The same code serves one data line: mask
the symbol to bit 0, and the other three CRCs stay zero.

---

## 5. Reading

| | Command | Argument |
|---|---|---|
| one block | CMD17 | block address |
| many blocks | CMD18 | first block address, then CMD12 to stop |

After the R1 response, clock and watch DAT0. The card sends the block when it has it (the access time, up
to 100 ms by the specification, usually far less): a start bit, the data, the CRCs, an end bit. With CMD18
the blocks follow one another, each with its own start bit and CRCs, until CMD12. CMD12 gets an R1b
response; wait for DAT0 to go high afterwards.

A card that supports it also takes CMD23 (block count) before CMD18 or CMD25, and then stops by itself.

---

## 6. Writing

| | Command | Argument |
|---|---|---|
| one block | CMD24 | block address |
| many blocks | CMD25 | first block address, then CMD12 to stop |

1. After the R1 response, wait at least 2 clocks.
2. Drive the data lines: a start bit of 0 on each, the data, the CRCs, an end bit of 1 on each.
3. **Let go of the data lines.**
4. Two clocks later the card answers on DAT0 with the **CRC status**: `0`, three bits, `1`. `010` means the
   block was taken, `101` that a CRC was wrong, `110` a write error.
5. The card then holds **DAT0 low while it programs** (busy). Keep the clock running and wait for DAT0 to go
   high. The specification allows up to 250 ms per block (500 ms for SDXC).
6. With CMD25, send the next block the same way, and CMD12 after the last. The card is busy once more after
   CMD12.

ACMD23 (block count) before CMD25 lets the card pre-erase and write faster.

---

## 7. Other commands worth having

| Command | Argument | Use |
|---|---|---|
| CMD13 | RCA << 16 | read the card status (R1) at any time |
| ACMD51 | 0 | SCR: 8 bytes on the data lines; says which bus widths and spec version the card has |
| ACMD13 | 0 | SD status: 64 bytes on the data lines |
| CMD32, CMD33, CMD38 | first block, last block, 0 | erase a range (R1b) |
| CMD7 | 0 | deselect the card (no response) |

Small data answers (SCR, the SD status, CMD6's) come as a data block in the format of section 4, at the bus
width then in force, with their own CRC16s.

---

## 8. High speed (50 MHz)

CMD6 with argument `$80FFFFF1` switches access mode (function group 1) to function 1, high speed. The card
answers R1 and then sends 64 bytes of status as a data block; the low nibble of byte 16 is the function it
switched to, and 1 means it did. Within 8 clocks after that block the new timing applies:

- the clock may go up to 50 MHz;
- the card now changes its outputs on CLK's **rising** edge (hold 2.5 ns or more, valid within 14 ns);
- the card still samples on the rising edge, with tighter setup and hold (6 ns and 2 ns).

CMD6 with `$00FFFFF1` only asks whether the card could (bytes 13 and 12 are the bitmap of supported
functions in group 1).

---

## 9. Doing it on a P2

**By hand** (what `SD_Native.spin2` does): toggle CLK with DRVL and DRVH, change CMD or the data pins after
the falling edge, read them just before the rising edge. Simple and easy to follow, and about 3 to 5 MHz of
clock at a 200 MHz system clock, so a megabyte or two a second on four lines.

**With the streamer**, for 25 or 50 MHz. The parts:

- **CLK** from a smart pin in transition-output mode (`P_TRANSITION`): X is the half-period in system
  clocks, and writing Y the number of transitions starts a burst of exactly that many edges. At a 200 MHz
  system clock, X = 2 gives 50 MHz.
- **Data in**: `WRFAST` to the buffer, then `XINIT` with one of the streamer's 4-pin "pins to WRFAST" modes
  (the `X_4P_..._WFBYTE` symbols), its NCO set to one sample per CLK period. In the 4-pin modes the streamer
  writes a byte each time 8 bits of pin data have come in, so two nibbles make a byte. Which nibble lands in
  the byte's high half is set by the mode's alternate-order bit (`X_ALT_ON`): the card sends the high nibble
  first, so pick the setting that puts the first sample there. Check it on one known block.
- **Data out**: `RDFAST` from the buffer and the matching 4-pin "RDFAST to pins" mode (the
  `X_RFBYTE_4P_...` symbols) at the same rate, with the same choice of nibble order.
- **Alignment** is the work. The first capture has to land on the nibble after the start bit, and each
  sample must sit inside the card's data-valid window. Start the clock burst and the streamer a known
  number of system clocks apart, and tune that offset (and the sample phase within the period) on a real
  card. Watching DAT0 for the start bit first, then starting the capture on the following clock, is the
  usual shape.
- **CRCs** are not something the streamer does. Run the nine-instruction step of section 4 over the buffer
  after a read, or before a write and append the eight CRC bytes so the streamer sends them with the data.
  At 18 clocks a nibble that is about 90 microseconds a block at 200 MHz.
- **CMD** is low volume: bit-bang it, or use a synchronous-serial smart pin pair.

Pull-ups: the P2's own 15k pull-up (`P_HIGH_15K`) acts only while the pin is driven high in that mode, so
it does not help a floated pin. Use the breakout's resistors.

---

## 10. Mistakes a card will not tell you about

- **No response at all**: wrong CRC7; the command is not allowed in the card's present state; CMD55 or
  CMD7 with the wrong address; or DAT3 was low at CMD0 and the card is now an SPI card.
- **The response reads as all ones**: the host is still driving CMD. Float it after the end bit.
- **ACMD41 never finishes**: HCS (bit 30) was not set for a high-capacity card, or the voltage window bits
  were zero (that form only asks for the OCR).
- **A written block gets `101`**: the CRCs were computed over bytes instead of per line, or the nibble
  order is low-first.
- **Reads work at 25 MHz and fail after CMD6**: the sample point did not move with the card's output edge.
- **Byte addresses on an SDHC card**, or block numbers on a 2 GB card: check CCS.
- **The clock stopped while the card was busy**: keep clocking until DAT0 rises.

Propeller Bench's SD card window names most of these as they happen.

---

## 11. Trying it in Propeller Bench

1. Open `SD_Native_Demo.spin2` (with `SD_Native.spin2` beside it).
2. **VIRTUAL > Board > Chips…**: SD card "32 GB SDHC", and in the box next to it "breakout on P8..P13".
3. Run. LED P56 lights when four blocks written with CMD25 and one with CMD24 have been read back by CMD18
   and CMD17, and again after CMD6.
4. **SD card…** shows the bus ("SD, 4 data lines"), the card's state and address, and every command with
   its argument and response.

With the card "in the socket" the same driver works on one data line: `sd.startPins(58, 59, 61, 1)`.

---

## What still needs a bench

- The driver has run only against the simulated card. Its logic (the frames, the CRCs, the order of
  things) is checked there; its **timing margins against a real card are not**.
- The streamer notes in section 9 are a design, not tested code.
- Cards differ in how soon they answer and how long they stay busy; the timeouts in the driver are
  generous guesses.
- Cards of 2 GB and under (byte addresses, CSD version 1) are handled in the driver's code but the
  simulated card is always SDHC, so that path has not run.
