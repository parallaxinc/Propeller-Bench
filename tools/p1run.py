#!/usr/bin/env python3
"""p1run.py - load a compiled P1 program (.binary) over a USB serial adapter and capture what it prints.

Needs Python 3 and pyserial (pip install pyserial). The protocol is the P1 ROM booter's (booter.src in
github.com/parallaxinc/Propeller_1_Design), at 115200 baud, every bit a low pulse: short = 1, long = 0.
  reset (DTR and RTS pulsed), wait 90 ms
  $F9                      two calibration pulses (1 and 2 bit times): the booter's threshold is their mean
  250 x $FE / $FF          the LFSR's bits ("P", taps $B2) - the booter checks them
  258 x $F9                the booter answers one $FE / $FF to each: its next 250 LFSR bits, then 8 version bits
  command long, count long, the image's longs    3 bits a byte ($92 with the data in bits 0, 3, 6; the last byte
                           of a long $F2 with 2); command 1 = RAM and run, 2 = EEPROM and stop, 3 = EEPROM and run
  $F9 every 20 ms          until the booter answers $FE (RAM checksum good) or $FF (bad); for the EEPROM two more
                           answers the same way: programmed, verified
Then the port listens at --baud until a line matches --until (default "BENCH DONE") or --timeout passes.

  python p1run.py prog.binary --port COM6             run one program, print its output
  python p1run.py prog.binary --port COM6 --eeprom    ... programming the EEPROM (command 3)
  python p1run.py --watch p1jobs --port COM6          run every p1jobs/*.binary that has no .txt yet, writing NAME.txt;
                                                      keeps watching. NAME.json beside a binary may set
                                                      {"baud": 115200, "until": "BENCH DONE", "timeout": 60, "eeprom": false}
  python p1run.py --selftest                          the loader against a model of the booter (no port, no pyserial)
Options: --port, --baud (the program's serial rate, 115200), --until REGEX, --timeout SECONDS (60), --reset dtr|rts|both.
"""
import argparse, glob, json, os, re, sys, time

LOAD_BAUD = 115200


def lfsr_bits(n, state=ord('P')):
    """the booter's LFSR: bit 0 out, then shift left with the parity of taps $B2 coming in"""
    out = []
    for _ in range(n):
        out.append(state & 1)
        state = ((state << 1) | (bin(state & 0xB2).count('1') & 1)) & 0xFF
    return out, state


def encode_long(v):
    """32 bits, LSB first, as 11 bytes: three pulses a byte (ten times), then two"""
    b = bytearray()
    for _ in range(10):
        b.append(0x92 | (v & 1) | ((v & 2) << 2) | ((v & 4) << 4))
        v >>= 3
    b.append(0xF2 | (v & 1) | ((v & 2) << 2))
    return bytes(b)


def image_longs(binary):
    n = (len(binary) + 3) & ~3
    data = bytes(binary) + bytes(n - len(binary))
    return [int.from_bytes(data[i:i + 4], 'little') for i in range(0, n, 4)]


def read_exact(ser, n, secs):
    end, buf = time.time() + secs, b''
    while len(buf) < n and time.time() < end:
        buf += ser.read(n - len(buf))
    return buf


def pulse_reset(ser, line='both'):
    def setl(v):
        if line in ('dtr', 'both'):
            ser.dtr = v
        if line in ('rts', 'both'):
            ser.rts = v
    setl(False); time.sleep(0.005); setl(True); time.sleep(0.025); setl(False)


def ack(ser, secs, what):
    """send $F9 every 20 ms until the booter answers: $FE good, $FF bad"""
    end = time.time() + secs
    while time.time() < end:
        ser.write(b'\xF9')
        r = read_exact(ser, 1, 0.02)
        if r:
            if r[0] == 0xFE:
                return
            raise RuntimeError('The P1 reported an error: ' + what)
    raise RuntimeError('The P1 did not answer: ' + what)


def load(ser, binary, eeprom=False, reset='both', log=lambda m: None):
    """-> the P1's version byte. Raises RuntimeError with what went wrong."""
    if len(binary) > 32768:
        raise RuntimeError('The image is over 32,768 bytes')
    tx, state = lfsr_bits(250)
    rx, _ = lfsr_bits(250, state)
    hello = b'\xF9' + bytes(0xFE | b for b in tx) + b'\xF9' * 258
    got = b''
    for attempt in range(3):
        pulse_reset(ser, reset)
        time.sleep(0.09)
        ser.reset_input_buffer()
        ser.write(hello)
        got = read_exact(ser, 258, 1.0)
        if len(got) == 258:
            break
    if len(got) != 258:
        raise RuntimeError('No Propeller 1 answered on this port (%d of 258 bytes came back)' % len(got))
    if any(b not in (0xFE, 0xFF) for b in got) or [b & 1 for b in got[:250]] != rx:
        raise RuntimeError('Something answered, but not as a Propeller 1 does')
    version = sum((b & 1) << i for i, b in enumerate(got[250:]))
    longs = image_longs(binary)
    log('P1 version %d; sending %d longs' % (version, len(longs)))
    ser.write(encode_long(3 if eeprom else 1) + encode_long(len(longs)))
    ser.write(b''.join(encode_long(v) for v in longs))
    ser.flush()
    ack(ser, 3, 'the RAM checksum')
    if eeprom:
        ack(ser, 10, 'programming the EEPROM')
        ack(ser, 5, 'verifying the EEPROM')
    return version


def run(path, port, baud, until, timeout, reset, eeprom=False):
    import serial
    binary = open(path, 'rb').read()
    with serial.Serial(port, LOAD_BAUD, timeout=0.01) as ser:
        ser.dtr = False; ser.rts = False
        notes = []
        version = load(ser, binary, eeprom, reset, notes.append)
        head = '[p1run: P1 version %d, %d bytes loaded into %s, checksum good]\n' % (version, len(binary), 'the EEPROM (programmed and verified) and run' if eeprom else 'RAM')
        if baud != LOAD_BAUD:
            ser.baudrate = baud
        out, pat, end = b'', re.compile(until.encode()), time.time() + timeout
        while time.time() < end:
            out += ser.read(ser.in_waiting or 1)
            if pat.search(out):
                end2 = time.time() + 0.05
                while time.time() < end2:
                    out += ser.read(ser.in_waiting or 1)
                break
        else:
            out += b'\n[p1run: timed out after %d s]\n' % timeout
    return head + out.decode('latin-1').replace('\r\n', '\n').replace('\r', '\n')


# ---- a model of the booter, for --selftest: it sees the host's bytes as low pulses, as its rx_bit does ----
class FakeP1:
    def __init__(self, eeprom_ok=True, corrupt=False):
        self.dtr = self.rts = False
        self.rxq = bytearray()            # what the host will read
        self.reset_state()
        self.resets = 0
        self.ram = None
        self.command = None
        self.eeprom = None
        self.eeprom_ok, self.corrupt = eeprom_ok, corrupt

    def reset_state(self):
        self.pulses = []
        self.stage, self.lfsr, self.count, self.bits, self.longs = 'cal', ord('P'), 0, [], []
        self.acks = []                    # answers waiting for a $F9 pair (after one long pulse to align)
        self.aligned = False

    def __setattr__(self, k, v):
        if k in ('dtr', 'rts') and v and not getattr(self, k, False):
            object.__setattr__(self, k, v)
            if hasattr(self, 'stage'):
                self.reset_state(); self.resets += k == 'dtr'
            return
        object.__setattr__(self, k, v)

    def reset_input_buffer(self):
        self.rxq.clear()

    def flush(self):
        pass

    @property
    def in_waiting(self):
        return len(self.rxq)

    def read(self, n=1):
        out = bytes(self.rxq[:n]); del self.rxq[:n]
        return out

    def write(self, data):
        for byte in data:
            wire = [0] + [(byte >> i) & 1 for i in range(8)] + [1]      # start, 8 data bits LSB first, stop
            run_ = 0
            for b in wire:
                if b == 0:
                    run_ += 1
                elif run_:
                    self.pulse(run_ < 1.5); run_ = 0                    # short (one bit time) = 1

    def step(self):
        b = self.lfsr & 1
        self.lfsr = ((self.lfsr << 1) | (bin(self.lfsr & 0xB2).count('1') & 1)) & 0xFF
        return b

    def tx(self, bit):                    # one $FE / $FF, clocked out by a $F9's two pulses
        self.rxq.append(0xFE | bit)

    def pulse(self, short):
        s = self.stage
        if s == 'dead':
            return
        if s == 'cal':                    # two calibration pulses
            self.count += 1
            if self.count == 2:
                self.stage, self.count = 'lfsr_in', 0
        elif s == 'lfsr_in':
            if int(short) != self.step():
                self.stage = 'dead'; return
            self.count += 1
            if self.count == 250:
                self.stage, self.count = 'lfsr_out', 0
        elif s == 'lfsr_out':             # each answer takes a $F9: two pulses
            self.count += 1
            if self.count % 2 == 0:
                k = self.count // 2
                self.tx(self.step() if k <= 250 else (1 >> (k - 251)) & 1)   # the version byte: 1, LSB first
                if k == 258:
                    self.stage, self.bits = 'longs', []
        elif s == 'longs':
            self.bits.append(int(short))
            if len(self.bits) == 32:
                v = sum(b << i for i, b in enumerate(self.bits)); self.bits = []
                self.longs.append(v)
                if len(self.longs) == 1 and not 1 <= v <= 3:
                    self.stage = 'dead'; return
                if len(self.longs) >= 2 and len(self.longs) == 2 + self.longs[1]:
                    self.command = self.longs[0]
                    ram = bytearray(b''.join(v.to_bytes(4, 'little') for v in self.longs[2:])).ljust(32768, b'\0')
                    if self.corrupt:
                        ram[20] ^= 1
                    dbase = int.from_bytes(ram[10:12], 'little')
                    if 8 <= dbase <= 32768:
                        ram[dbase - 8:dbase] = bytes.fromhex('FFFFF9FF') * 2
                    ok = sum(ram) & 0xFF == 0
                    self.ram = bytes(ram)
                    self.acks = [0 if ok else 1]
                    if ok and self.command >= 2:
                        self.acks += [0, 0] if self.eeprom_ok else [1]
                        if self.eeprom_ok:
                            self.eeprom = self.ram
                    self.stage, self.aligned, self.count = 'ack', False, 0
        elif s == 'ack':                  # tx_bit_align: skip to a long pulse, then answer on the next $F9
            if not self.aligned:
                if not short:
                    self.aligned, self.count = True, 0
                return
            self.count += 1
            if self.count == 2:
                bit = self.acks.pop(0)
                self.tx(bit)
                self.aligned = False
                if bit or not self.acks:
                    self.stage = 'ran' if not bit else 'dead'


def selftest():
    import hashlib
    ok = True
    def check(name, cond):
        nonlocal ok
        print(('  ok   ' if cond else '  FAIL ') + name)
        ok = ok and cond
    bits, _ = lfsr_bits(16)
    check('the LFSR from "P" ($50, taps $B2): 0,1,0,1,1,1,...', bits[:6] == [0, 1, 0, 1, 1, 1])
    check('a long is 11 bytes', len(encode_long(0x12345678)) == 11 and encode_long(0xFFFFFFFF) == b'\xDB' * 10 + b'\xFB')
    # a small valid image: clkfreq, clkmode, checksum, pbase $0010, ... (the checksum byte makes RAM sum to 0 with the stack marks)
    img = bytearray(64)
    img[0:4] = (12000000).to_bytes(4, 'little'); img[6:8] = (0x10).to_bytes(2, 'little')
    img[8:10] = (0x30).to_bytes(2, 'little'); img[10:12] = (0x38).to_bytes(2, 'little'); img[12:14] = (0x18).to_bytes(2, 'little'); img[14:16] = (0x3C).to_bytes(2, 'little')
    img[5] = (0x14 - sum(img)) & 0xFF
    p = FakeP1()
    v = load(p, bytes(img))
    check('RAM load: version 1, the image arrives whole, command 1, one reset', v == 1 and p.ram[:64] == bytes(img[:0x30]) + p.ram[0x30:0x38] + bytes(img[0x38:]) and p.command == 1 and p.resets == 1 and p.stage == 'ran')
    p = FakeP1()
    load(p, bytes(img)[:61])
    check('an image that is not whole longs is padded', p.stage == 'ran' and len(p.longs) == 2 + 16)
    p = FakeP1()
    load(p, bytes(img), eeprom=True)
    check('EEPROM load: command 3, three answers, the EEPROM holds the RAM', p.command == 3 and p.eeprom == p.ram and p.stage == 'ran')
    for name, kw, eeprom, want in (('a corrupted image is reported (RAM checksum)', dict(corrupt=True), False, 'RAM checksum'), ('an EEPROM that fails is reported', dict(eeprom_ok=False), True, 'programming')):
        p = FakeP1(**kw)
        try:
            load(p, bytes(img), eeprom=eeprom); check(name, False)
        except RuntimeError as e:
            check(name, want in str(e))
    class Silent(FakeP1):
        def write(self, data):
            pass
    try:
        load(Silent(), bytes(img)); check('no P1: said so after three tries', False)
    except RuntimeError as e:
        check('no P1: said so after three tries', 'No Propeller 1 answered' in str(e))
    print('p1run selftest: ' + ('all good' if ok else 'FAILED'))
    return 0 if ok else 1


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('binary', nargs='?')
    a.add_argument('-o', '--out')
    a.add_argument('--watch')
    a.add_argument('--port')
    a.add_argument('--baud', type=int, default=115200)
    a.add_argument('--until', default='BENCH DONE')
    a.add_argument('--timeout', type=float, default=60)
    a.add_argument('--reset', default='both', choices=['dtr', 'rts', 'both'])
    a.add_argument('--eeprom', action='store_true')
    a.add_argument('--selftest', action='store_true')
    o = a.parse_args()
    if o.selftest:
        sys.exit(selftest())
    try:
        import serial  # noqa: F401
    except ImportError:
        sys.exit('p1run.py needs pyserial: pip install pyserial')
    if not o.port:
        a.error('give the P1\'s port: --port COM6')
    if o.binary:
        text = run(o.binary, o.port, o.baud, o.until, o.timeout, o.reset, o.eeprom)
        if o.out:
            open(o.out, 'w').write(text)
        print(text, end='')
        return
    if not o.watch:
        a.error('give a .binary file or --watch DIR')
    os.makedirs(o.watch, exist_ok=True)
    print(f'p1run: watching {o.watch} on {o.port} (Ctrl-C to stop)')
    while True:
        for b in sorted(glob.glob(os.path.join(o.watch, '*.binary'))):
            res = b[:-len('.binary')] + '.txt'
            if os.path.exists(res):
                continue
            opts = dict(baud=o.baud, until=o.until, timeout=o.timeout, eeprom=o.eeprom)
            try:
                side = b[:-len('.binary')] + '.json'
                if os.path.exists(side):
                    opts.update({k: v for k, v in json.load(open(side)).items() if k in opts})
            except Exception as e:
                print(f'p1run: {os.path.basename(side)} not read: {e}')
            print(f'p1run: {os.path.basename(b)} ...', flush=True)
            try:
                text = run(b, o.port, opts['baud'], opts['until'], opts['timeout'], o.reset, opts['eeprom'])
            except Exception as e:
                text = f'[p1run: error: {e}]\n'
            stamp = time.strftime('%Y-%m-%d %H:%M:%S')
            open(res, 'w').write(f'[p1run {stamp} port {o.port}]\n' + text)
            print(f'p1run: wrote {os.path.basename(res)}', flush=True)
        time.sleep(2)


if __name__ == '__main__':
    main()
