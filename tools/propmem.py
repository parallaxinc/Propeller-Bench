#!/usr/bin/env python3
"""propmem.py - read and write a real Propeller board's memories from the host (Propeller Bench, v183).

A small helper is loaded into the chip's RAM (nothing is installed on the chip), then this talks to it. So far:
the P1's EEPROM (helper p1mem.binary, source bench/mem/p1mem.spin in the Propeller Bench source). The app does the
same over Web Serial (src/memtool.js is this file's twin).

Needs Python 3, pyserial, and beside this file: p1run.py and p1mem.binary (the P1), p2run.py and p2mem.binary (the P2).
The P2: its boot flash on P58..P61, at 2 Mbaud (--baud 3000000 and up: changed in place after the load).

  python propmem.py p1 read  eeprom out.bin  --port COM6 [--addr 0] [--len 32768]
  python propmem.py p1 write eeprom in.bin   --port COM6 [--addr 0]        (then read back and compared)
  python propmem.py p1 verify eeprom in.bin  --port COM6 [--addr 0]
  python propmem.py p1 baudtest             --port COM6                    which baud rates the board and adapter hold
  python propmem.py p2 id                    --port COM5                    the boot flash's ID and size
  python propmem.py p2 read  flash out.bin   --port COM5 [--addr 0] [--len N]   (no --len: the whole chip)
  python propmem.py p2 write flash in.bin    --port COM5 [--addr 0]        (sectors erased as needed, then read back and compared)
  python propmem.py p2 verify flash in.bin   --port COM5 [--addr 0]
  python propmem.py p2 id sd                 --port COM5                    the SD card: its kind, size and partitions
  python propmem.py p2 read  sd out.img      --port COM5 --addr SECTOR --len SECTORS
  python propmem.py p2 write sd in.img       --port COM5 --addr SECTOR    (whole 512-byte sectors, then read back and compared)
  python propmem.py p2 verify sd in.img      --port COM5 --addr SECTOR
  python propmem.py --watch memjobs --port COM6     run every memjobs/NAME.job.json that has no NAME.result.txt:
        {"chip": "p1" | "p2", "mem": "flash" | "sd", "port": "COM5", "op": "read" | "write" | "verify" | "baudtest" | "id", "file": "x.bin", "addr": 0, "len": 32768, "baud": "auto"}
        (file is in the jobs folder; a read writes it there)
--baud: "auto" (the fastest rate that proves itself, tried from 3 Mbaud down), or a number, or 115200 to stay.
Overwriting the boot EEPROM is not asked about: that is what this is for.
"""
import argparse, glob, json, os, sys, time, traceback

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import p1run  # the P1 ROM booter's loader

BAUDS = [3000000, 2000000, 1500000, 1000000, 921600, 460800, 230400]


class MemError(RuntimeError):
    pass


def le(v):
    return bytes((v & 255, v >> 8 & 255, v >> 16 & 255, v >> 24 & 255))


def u32(b, o=0):
    return b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24


def read_n(ser, n, secs):
    end, buf = time.time() + secs, b''
    while len(buf) < n and time.time() < end:
        buf += ser.read(n - len(buf))
    return buf


def hello(ser, secs=0.5, tries=1):
    r = b''
    for _ in range(tries):
        ser.write(b'V'); ser.flush()
        r = read_n(ser, 8, secs)
        if len(r) == 8 and r[:2] == b'PM':
            break
        if r:
            read_n(ser, 4096, 0.05)
    if len(r) < 8 or r[:2] != b'PM':
        raise MemError('The helper did not answer' + (' (got %s)' % r.hex(' ') if r else ''))
    return dict(chip='P1' if r[2:3] == b'1' else 'P2', version=r[3], clkfreq=u32(r, 4))


def set_baud(ser, baud, clkfreq):
    ticks = round(clkfreq / baud)
    ser.write(b'B' + le(ticks)); ser.flush()
    if read_n(ser, 1, 0.5) != b'b':
        raise MemError('No answer to the baud rate change')
    time.sleep(0.02)
    ser.baudrate = baud
    time.sleep(0.02)
    ser.reset_input_buffer()
    h = hello(ser, 0.3, 2)
    if h['clkfreq'] != clkfreq:
        raise MemError('The helper answered wrongly at %d baud' % baud)
    return baud


def p1_read(ser, address, count, baud=115200, progress=None):
    out = bytearray()
    while len(out) < count:
        a = address + len(out)
        n = min(4096, count - len(out), 0x10000 - (a & 0xFFFF))
        ok = False
        for _ in range(3):
            ser.write(b'R' + le(a) + le(n)); ser.flush()
            r = read_n(ser, n + 4, 1.5 + (n + 4) * 11.0 / baud + n * 0.00005)
            ok = len(r) == n + 4 and ((sum(r[:n]) + a + n) & 0xFFFFFFFF) == u32(r, n)
            if ok:
                out += r[:n]
                break
            read_n(ser, 65536, 0.3)
        if not ok:
            raise MemError('Reading the EEPROM at $%X failed three times' % a)
        if progress:
            progress(len(out), count)
    return bytes(out)


def p1_write(ser, address, data, baud=115200, progress=None):
    a0, a1 = address & ~63, (address + len(data) + 63) & ~63
    img = bytearray(b'\xFF' * (a1 - a0))
    if a0 < address:
        img[0:64] = p1_read(ser, a0, 64, baud)
    if a1 > address + len(data):
        img[a1 - 64 - a0:a1 - a0] = p1_read(ser, a1 - 64, 64, baud)
    img[address - a0:address - a0 + len(data)] = data
    for o in range(0, len(img), 64):
        page, ans = bytes(img[o:o + 64]), b''
        for _ in range(3):
            ser.write(b'W' + le(a0 + o) + page + bytes(((sum(page) + sum(le(a0 + o))) & 255,))); ser.flush()
            ans = read_n(ser, 1, 1.5)
            if ans == b'N':
                raise MemError('The EEPROM did not answer at $%X (no chip there, or write-protected)' % (a0 + o))
            if ans == b'K':
                break
        if ans != b'K':
            raise MemError('Writing the EEPROM at $%X failed three times' % (a0 + o))
        if progress:
            progress(min(len(data), o + 64), len(data))


class P1Session:
    """the helper loaded and answering; .baud is the rate in use"""

    def __init__(self, port, baud='auto', reset='both', log=print):
        import serial
        self.log, self.reset = log, reset
        self.ser = serial.Serial(port, 115200, timeout=0.01)
        self.ser.dtr = False; self.ser.rts = False
        self.helper = open(os.path.join(HERE, 'p1mem.binary'), 'rb').read()
        try:
            self.start()
            if baud == 'auto':
                self.fastest()
            elif int(baud) != 115200:
                self.baud = set_baud(self.ser, int(baud), self.info['clkfreq'])
        except Exception:
            self.ser.close()
            raise

    def start(self):
        self.ser.baudrate = 115200
        for attempt in range(3):               # (a chip just reset by the session before may still be talking: again)
            try:
                version = p1run.load(self.ser, self.helper, False, self.reset)
                break
            except RuntimeError:
                if attempt == 2:
                    raise
                time.sleep(0.3)
        time.sleep(0.05)
        self.ser.reset_input_buffer()
        self.info = hello(self.ser, 0.3, 6)
        self.info['p1'] = version
        self.baud = 115200

    def proves(self, baud):
        """the rate carries a 4 KB read and seventeen pages' worth of bytes to the helper, without a retry.
        self.why says what went wrong when it does not."""
        self.why = ''
        try:
            set_baud(self.ser, baud, self.info['clkfreq'])
            self.baud = baud
            ref = self.ref
            self.ser.write(b'R' + le(0) + le(len(ref))); self.ser.flush()
            r = read_n(self.ser, len(ref) + 4, 1.0 + len(ref) * 11.0 / baud)
            if len(r) != len(ref) + 4:
                self.why = 'the 4 KB read gave %d of %d bytes' % (len(r), len(ref) + 4)
                return False
            if r[:len(ref)] != ref:
                k = next(i for i in range(len(ref)) if r[i] != ref[i])
                self.why = 'the 4 KB read differs at %d ($%02X for $%02X), %d bytes in all' % (k, r[k], ref[k], sum(1 for i in range(len(ref)) if r[i] != ref[i]))
                return False
            # sixteen pages by "W" with the address's bit 31 (nothing written): bytes and addresses of every kind, each "K"; then a wrong sum: "E"
            fills, adrs = [0x00, 0xFF, 0x55, 0xAA], [0, 0x7FC0, 0x5540, 0x2A80]
            for k in range(17):
                page = bytes(fills[k] if k < 4 else (i * 37 + k * 11) & 255 for i in range(64))
                a = le(adrs[k & 3] | 0x80000000)
                self.ser.write(b'W' + a + page + bytes(((sum(page) + sum(a) + (1 if k == 16 else 0)) & 255,))); self.ser.flush()
                ans = read_n(self.ser, 1, 0.5)
                if ans != (b'E' if k == 16 else b'K'):
                    self.why = 'rehearsal page %d was answered %r' % (k, ans)
                    return False
            return hello(self.ser, 0.3)['clkfreq'] == self.info['clkfreq']
        except (MemError, IndexError) as e:
            self.why = str(e)
            return False

    def fastest(self, rates=BAUDS):
        self.ref = p1_read(self.ser, 0, 4096)
        results = []
        for b in rates:
            if self.info['clkfreq'] / b < 34:      # (a P1 cannot receive under about 34 clocks a bit: 3 Mbaud at 80 MHz is 27)
                continue
            ok = self.proves(b)
            results.append((b, ok))
            self.log('  %d baud: %s' % (b, 'good' if ok else 'no - ' + self.why))
            if ok:
                return results
            self.start()                       # (the helper is at an unknown rate: again from the reset)
        return results

    def close(self, leave_running=False):
        try:
            if not leave_running:
                self.ser.write(b'X'); self.ser.flush(); read_n(self.ser, 1, 0.3)
        finally:
            self.ser.close()


# ---- the P2's boot flash (helper p2mem.binary, source bench/mem/p2mem.spin2) ----
def p2_read(ser, address, count, baud=2000000, progress=None):
    out = bytearray()
    while len(out) < count:
        a, n, ok = address + len(out), min(16384, count - len(out)), False
        for _ in range(3):
            ser.write(b'R' + le(a) + le(n)); ser.flush()
            r = read_n(ser, n + 4, 1.5 + (n + 4) * 11.0 / baud)
            ok = len(r) == n + 4 and ((sum(r[:n]) + a + n) & 0xFFFFFFFF) == u32(r, n)
            if ok:
                out += r[:n]
                break
            read_n(ser, 1 << 20, 0.3)
        if not ok:
            raise MemError('Reading the flash at $%X failed three times' % a)
        if progress:
            progress(len(out), count)
    return bytes(out)


def p2_cmd(ser, data, secs, what):
    ans = b''
    for _ in range(3):
        ser.write(data); ser.flush()
        ans = read_n(ser, 1, secs)
        if ans == b'N':
            raise MemError('The flash stayed busy %s (no chip there, or it is write-protected)' % what)
        if ans == b'K':
            return
        if not ans:                              # a command cut short: fill it up with bytes that are no command
            ser.write(b'\xFF' * 262); ser.flush(); read_n(ser, 1 << 16, 0.2)
    raise MemError('The helper did not confirm %s (it said %r)' % (what, ans))


def p2_write(ser, address, data, baud=2000000, progress=None):
    """sector by sector: one that holds the bytes already is left; one that needs a 0 turned to 1 is erased first;
    then the pages that differ are programmed. What lies beside the bytes in a sector is kept."""
    a0, a1, res = address & ~4095, (address + len(data) + 4095) & ~4095, dict(erased=0, programmed=0, same=0)
    for s in range(a0, a1, 4096):
        old = p2_read(ser, s, 4096, baud)
        want = bytearray(old)
        lo, hi = max(s, address), min(s + 4096, address + len(data))
        want[lo - s:hi - s] = data[lo - address:hi - address]
        cur = old
        if bytes(want) == old:
            res['same'] += 1
        else:
            if any((o & w) != w for o, w in zip(old, want)):
                cmd = le(s) + b'\x20'
                p2_cmd(ser, b'E' + cmd + bytes((sum(cmd) & 255,)), 5, 'erasing the sector at $%X' % s)
                cur = b'\xFF' * 4096; res['erased'] += 1
            for o in range(0, 4096, 256):
                page = bytes(want[o:o + 256])
                if page == cur[o:o + 256]:
                    continue
                p2_cmd(ser, b'W' + le(s + o) + page + bytes(((sum(page) + sum(le(s + o))) & 255,)), 5, 'programming the page at $%X' % (s + o))
                res['programmed'] += 1
        if progress:
            progress(min(len(data), s + 4096 - address), len(data))
    return res


class P2Session:
    """the P2 helper loaded and answering at .baud (the ROM takes the load at up to 2 Mbaud; above that the rate is changed in place)"""

    def __init__(self, port, baud='auto', reset='dtr', log=print):
        import serial, p2run
        want = 2000000 if baud == 'auto' else int(baud)
        first = min(want, 2000000)
        raw = bytearray(open(os.path.join(HERE, 'p2mem.binary'), 'rb').read())
        at = [i for i in range(0, len(raw) - 3, 4) if u32(raw, i) == 2000000]
        if len(at) != 1:
            raise MemError('p2mem.binary: the rate\'s long was not found')
        raw[at[0]:at[0] + 4] = le(first)
        self.ser = serial.Serial(port, first, timeout=0.01)
        self.ser.dtr = False; self.ser.rts = False
        try:
            for attempt in range(3):
                try:
                    self.version = p2run.load(self.ser, bytes(raw), reset)[0]
                    break
                except RuntimeError:
                    if attempt == 2:
                        raise
                    time.sleep(0.3)
            time.sleep(0.05)
            self.ser.reset_input_buffer()
            self.info = hello(self.ser, 0.3, 6)
            self.baud = first
            if want != first:
                self.ser.write(b'B' + le(want)); self.ser.flush()
                if read_n(self.ser, 1, 0.5) != b'b':
                    raise MemError('No answer to the baud rate change')
                time.sleep(0.02); self.ser.baudrate = want; time.sleep(0.02); self.ser.reset_input_buffer()
                if hello(self.ser, 0.3, 2)['clkfreq'] != self.info['clkfreq']:
                    raise MemError('The helper answered wrongly at %d baud' % want)
                self.baud = want
            self.ser.write(b'I'); self.ser.flush()
            r = read_n(self.ser, 4, 0.5)
            if len(r) < 4:
                raise MemError('The helper did not give the flash\'s ID')
            self.jedec, self.sr1 = r[:3], r[3]
            self.size = 2 ** r[2] if r[0] not in (0, 0xFF) and 0x10 <= r[2] <= 0x1C else 0
        except Exception:
            self.ser.close()
            raise

    def close(self):
        try:
            self.ser.write(b'X'); self.ser.flush(); read_n(self.ser, 1, 0.3)
        finally:
            self.ser.close()


SD_STEP = ['', 'it did not answer CMD0 (no card in the socket?)', 'CMD8 failed', 'it never became ready (ACMD41)', 'CMD58 failed', 'its CSD register could not be read']


def sd_init(ser):
    """-> (kind, sectors, csd)"""
    ser.write(b'S'); ser.flush()
    r = read_n(ser, 1, 6)
    if r == b'N':
        e = read_n(ser, 2, 0.3)
        raise MemError('The SD card: %s (its answer: $%02X)' % (SD_STEP[e[0]] if e and e[0] < len(SD_STEP) else 'a step failed', e[1] if len(e) > 1 else 0xFF))
    if r != b'K':
        raise MemError('The helper did not answer about the SD card')
    d = read_n(ser, 17, 0.5)
    if len(d) < 17:
        raise MemError("The SD card's answer was cut short")
    c, sectors = d[1:], 0
    if c[0] >> 6 == 1:
        sectors = ((((c[7] & 0x3F) << 16) | (c[8] << 8) | c[9]) + 1) * 1024
    elif c[0] >> 6 == 0:
        sectors = ((((c[6] & 3) << 10) | (c[7] << 2) | (c[8] >> 6)) + 1) << ((((c[9] & 3) << 1) | (c[10] >> 7)) + 2 + (c[5] & 15) - 9)
    return d[0], sectors, bytes(c)


def sd_read(ser, sector, count, baud=2000000, progress=None):
    out = bytearray()
    done = 0
    while done < count:
        s, n, ok = sector + done, min(32, count - done), False
        ln = n * 512
        for _ in range(3):
            ser.write(b'D' + le(s) + le(n)); ser.flush()
            r = read_n(ser, ln + 4, 2.5 + n * 0.5 + (ln + 4) * 11.0 / baud)
            ok = len(r) == ln + 4 and ((sum(r[:ln]) + s + n) & 0xFFFFFFFF) == u32(r, ln)
            if ok:
                out += r[:ln]
                break
            read_n(ser, 1 << 20, 0.3)
        if not ok:
            raise MemError('Reading the SD card at sector %d failed three times' % s)
        done += n
        if progress:
            progress(done, count)
    return bytes(out)


def sd_write(ser, sector, data, progress=None):
    if len(data) % 512:
        raise MemError('The SD card is written in whole sectors of 512 bytes')
    for o in range(0, len(data), 512):
        s, blk, ans = sector + o // 512, data[o:o + 512], b''
        for _ in range(3):
            ser.write(b'U' + le(s) + blk + bytes(((sum(blk) + sum(le(s))) & 255,))); ser.flush()
            ans = read_n(ser, 1, 3)
            if ans == b'N':
                raise MemError('The SD card refused the write at sector %d (write-protected, or past its end)' % s)
            if ans == b'K':
                break
            if not ans:
                ser.write(b'\xFF' * 520); ser.flush(); read_n(ser, 1 << 16, 0.2)
        if ans != b'K':
            raise MemError('The helper did not confirm the write at sector %d' % s)
        if progress:
            progress(o + 512, len(data))


def do_sd(s, op, file, sector, count, log):
    t0 = time.time()
    kind, sectors, csd = sd_init(s.ser)
    log('SD card: %s, %d sectors (%.2f GB), CSD %s; started in %.2f s' % ('SDHC / SDXC' if kind == 2 else 'byte-addressed (SDSC)', sectors, sectors * 512 / 1e9, csd.hex(), time.time() - t0))
    if op == 'id':
        s.ser.write(b'I'); s.ser.flush()
        r = read_n(s.ser, 4, 0.5)
        log('the flash after the card was started: ID %s (before: %s)' % (r[:3].hex(' ').upper(), s.jedec.hex(' ').upper()))
        mbr = sd_read(s.ser, 0, 1, s.baud)
        log('sector 0 ends %02X %02X; partitions: %s' % (mbr[510], mbr[511], ', '.join('type $%02X at %d, %d sectors' % (mbr[446 + i * 16 + 4], u32(mbr, 446 + i * 16 + 8), u32(mbr, 446 + i * 16 + 12)) for i in range(4) if mbr[446 + i * 16 + 4]) or 'none'))
        return
    if op == 'read':
        t = time.time()
        data = sd_read(s.ser, sector, count or 1, s.baud)
        open(file, 'wb').write(data)
        log('read %d sectors from sector %d into %s in %.2f s (sum $%08X)' % (len(data) // 512, sector, os.path.basename(file), time.time() - t, sum(data) & 0xFFFFFFFF))
    elif op in ('write', 'verify'):
        data = open(file, 'rb').read()
        if count:
            data = data[:count * 512]
        data += b'\x00' * (-len(data) % 512)
        if sectors and sector + len(data) // 512 > sectors:
            raise MemError('%d sectors at sector %d run past the card\'s end' % (len(data) // 512, sector))
        if op == 'write':
            t = time.time()
            sd_write(s.ser, sector, data)
            log('wrote %d sectors at sector %d in %.2f s' % (len(data) // 512, sector, time.time() - t))
        back = sd_read(s.ser, sector, len(data) // 512, s.baud)
        if back == data:
            log('verified: the card holds the file\'s %d sectors at sector %d (%.2f s in all)' % (len(data) // 512, sector, time.time() - t0))
        else:
            i = next(k for k in range(len(data)) if back[k] != data[k])
            raise MemError('The card differs from the file first at sector %d, byte %d: it has $%02X, the file $%02X' % (sector + i // 512, i % 512, back[i], data[i]))
    else:
        raise MemError('What is "%s"? id, read, write or verify' % op)


def do_p2(op, port, file, addr, length, baud, log, mem='flash'):
    t0 = time.time()
    s = P2Session(port, baud, log=log)
    try:
        if mem == 'sd':
            log('P2 version %s, helper %d, %d baud' % (s.version, s.info['version'], s.baud))
            return do_sd(s, op, file, addr, length, log)
        log('P2 version %s, helper %d, clock %d Hz, %d baud; flash ID %s = %s, status $%02X' % (s.version, s.info['version'], s.info['clkfreq'], s.baud, s.jedec.hex(' ').upper(),
            ('%d MB' % (s.size >> 20)) if s.size else 'NO FLASH ANSWERING', s.sr1))
        if op == 'id':
            return
        if not s.size:
            raise MemError('No flash chip answered on P58..P61')
        if op == 'read':
            t = time.time()
            data = p2_read(s.ser, addr, length or s.size, s.baud)
            open(file, 'wb').write(data)
            log('read %d bytes from $%X into %s in %.2f s (sum $%08X)' % (len(data), addr, os.path.basename(file), time.time() - t, sum(data) & 0xFFFFFFFF))
        elif op in ('write', 'verify'):
            data = open(file, 'rb').read()
            if length:
                data = data[:length]
            if addr + len(data) > s.size:
                raise MemError('%d bytes at $%X do not fit the %d MB flash' % (len(data), addr, s.size >> 20))
            if op == 'write':
                t = time.time()
                r = p2_write(s.ser, addr, data, s.baud)
                log('wrote %d bytes at $%X in %.2f s: %d sectors erased, %d pages programmed, %d sectors already the same' % (len(data), addr, time.time() - t, r['erased'], r['programmed'], r['same']))
            back = p2_read(s.ser, addr, len(data), s.baud)
            if back == data:
                log('verified: the flash holds the file\'s %d bytes at $%X (%.2f s in all)' % (len(data), addr, time.time() - t0))
            else:
                i = next(k for k in range(len(data)) if back[k] != data[k])
                raise MemError('The flash differs from the file first at $%X: it has $%02X, the file $%02X (%d bytes differ)' % (addr + i, back[i], data[i], sum(1 for k in range(len(data)) if back[k] != data[k])))
        else:
            raise MemError('What is "%s"? id, read, write or verify' % op)
    finally:
        s.close()


def do(chip, op, port, file=None, addr=0, length=None, baud='auto', log=print, mem=None):
    if chip == 'p2':
        return do_p2(op, port, file, addr, length, baud, log, mem or 'flash')
    if chip != 'p1':
        raise MemError('Which chip is "%s"? p1 or p2' % chip)
    t0 = time.time()
    if op == 'baudtest':
        s = P1Session(port, 115200, log=log)
        try:
            log('P1 version %d, helper %d, clock %d Hz' % (s.info['p1'], s.info['version'], s.info['clkfreq']))
            s.ref = p1_read(s.ser, 0, 4096)
            for b in BAUDS:
                ok = s.proves(b)
                secs = None
                if ok:
                    t = time.time(); p1_read(s.ser, 0, 32768, b); secs = time.time() - t
                log('  %7d baud: %s' % (b, 'good - 32 KB read in %.2f s' % secs if ok else 'NO - ' + s.why))
                if not ok:
                    s.start()
            s.start()
            t = time.time(); p1_read(s.ser, 0, 32768); log('   115200 baud: 32 KB read in %.2f s' % (time.time() - t))
        finally:
            s.close()
        return
    s = P1Session(port, baud, log=log)
    try:
        log('P1 version %d, helper %d, clock %d Hz, %d baud' % (s.info['p1'], s.info['version'], s.info['clkfreq'], s.baud))
        if op == 'read':
            data = p1_read(s.ser, addr, length or 32768, s.baud)
            open(file, 'wb').write(data)
            log('read %d bytes from $%X into %s in %.2f s (sum $%08X)' % (len(data), addr, os.path.basename(file), time.time() - t0, sum(data) & 0xFFFFFFFF))
        elif op in ('write', 'verify'):
            data = open(file, 'rb').read()
            if length:
                data = data[:length]
            if op == 'write':
                p1_write(s.ser, addr, data, s.baud)
                log('wrote %d bytes at $%X' % (len(data), addr))
            back = p1_read(s.ser, addr, len(data), s.baud)
            if back == data:
                log('verified: the EEPROM holds the file\'s %d bytes at $%X (%.2f s in all)' % (len(data), addr, time.time() - t0))
            else:
                i = next(k for k in range(len(data)) if back[k] != data[k])
                raise MemError('The EEPROM differs from the file first at $%X: it has $%02X, the file $%02X (%d bytes differ)' % (addr + i, back[i], data[i], sum(1 for k in range(len(data)) if back[k] != data[k])))
        else:
            raise MemError('What is "%s"? read, write, verify or baudtest' % op)
    finally:
        s.close()


def run_job(j, port):
    """one NAME.job.json -> NAME.result.txt (ending DONE or FAILED)"""
    folder, res, lines = os.path.dirname(j), j[:-len('.job.json')] + '.result.txt', []
    def log(m):
        print(m); lines.append(m)
    try:
        job = json.load(open(j))
        f = os.path.join(folder, job['file']) if job.get('file') else None
        do(job.get('chip', 'p1'), job['op'], job.get('port', port), f, int(job.get('addr', 0)), job.get('len'), job.get('baud', 'auto'), log, job.get('mem'))
        lines.append('DONE')
    except Exception as e:
        lines.append('FAILED: %s' % e)
        lines.append(traceback.format_exc())
        print(lines[-2])
    open(res, 'w').write('\n'.join(lines) + '\n')


def watch(folder, port):
    # each job runs in a fresh Python, so a newer propmem.py or helper put beside this one is used at once
    import subprocess
    print('propmem: watching %s for NAME.job.json (port %s). Ctrl+C stops.' % (folder, port))
    while True:
        for j in sorted(glob.glob(os.path.join(folder, '*.job.json'))):
            res = j[:-len('.job.json')] + '.result.txt'
            if os.path.exists(res):
                continue
            print('--- %s' % os.path.basename(j))
            try:
                subprocess.run([sys.executable, os.path.abspath(__file__), '--job', j, '--port', port], timeout=600)
            except Exception as e:
                print('propmem: %s' % e)
            if not os.path.exists(res):
                open(res, 'w').write('FAILED: the job did not finish\n')
        time.sleep(0.5)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('chip', nargs='?'); a.add_argument('op', nargs='?'); a.add_argument('mem', nargs='?'); a.add_argument('file', nargs='?')
    a.add_argument('--port', default='COM6'); a.add_argument('--addr', type=lambda v: int(v, 0), default=0); a.add_argument('--len', type=lambda v: int(v, 0), default=None)
    a.add_argument('--baud', default='auto'); a.add_argument('--watch'); a.add_argument('--job')
    o = a.parse_args()
    if o.job:
        return run_job(o.job, o.port)
    if o.watch:
        os.makedirs(o.watch, exist_ok=True)
        return watch(o.watch, o.port)
    if not o.chip or not o.op:
        a.print_help(); return 2
    try:
        do(o.chip.lower(), o.op.lower(), o.port, o.file, o.addr, o.len, o.baud, mem=(o.mem or '').lower() or None)
    except (MemError, RuntimeError) as e:
        print('propmem: %s' % e); return 1
    return 0


if __name__ == '__main__':
    sys.exit(main() or 0)
