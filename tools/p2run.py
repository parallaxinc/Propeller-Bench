#!/usr/bin/env python3
"""p2run.py - load a compiled P2 program into RAM over a USB serial adapter and capture what it prints.

Needs Python 3 and pyserial (pip install pyserial). The protocol is the P2 ROM loader's, as the Spin2 editor does it:
pulse DTR (reset), "> Prop_Chk 0 0 0 0 ", "> Prop_Txt 0 0 0 0 " + the image in base64 lines, "?" (RAM), then the
P2's DEBUG output at 2 Mbaud is captured until a line matches --until (default "BENCH DONE") or --timeout passes.

  python3 p2run.py prog.binary                      run one program, print its output
  python3 p2run.py prog.binary -o prog.txt          ... and save it
  python3 p2run.py --watch jobs/                    run every jobs/*.binary that has no .txt yet, writing NAME.txt;
                                                    keeps watching (so jobs can be dropped in from elsewhere)
  python3 p2run.py --watch jobs/ --git              the same, with jobs/ a git checkout: pull before looking,
                                                    commit and push each result
Options: --port (default: the first WCH CH343 / Parallax adapter found), --baud (DEBUG baud, 2000000),
         --until REGEX, --timeout SECONDS (60), --reset dtr|rts.
"""
import argparse, base64, glob, os, re, subprocess, sys, time

try:
    import serial, serial.tools.list_ports
except ImportError:
    sys.exit('p2run.py needs pyserial: pip install pyserial')

LOAD_BAUD = 2_000_000
CHECK_SUM = 0x706F7250  # "Prop"


def find_port():
    ports = list(serial.tools.list_ports.comports())
    for p in ports:  # WCH CH343 (P2 Edge on-board / Prop Plug clones) or FTDI (Prop Plug)
        if (p.vid, p.pid) in ((0x1A86, 0x55D3), (0x1A86, 0x7523), (0x0403, 0x6015), (0x0403, 0x6001)):
            return p.device
    if len(ports) == 1:
        return ports[0].device
    sys.exit('No P2 serial port found; give one with --port. Ports: ' + ', '.join(p.device for p in ports))


def ram_image(binary):
    n = (len(binary) + 3) & ~3
    out = bytearray(binary) + bytes(n - len(binary))
    s = sum(int.from_bytes(out[i:i + 4], 'little') for i in range(0, n, 4)) & 0xFFFFFFFF
    return bytes(out) + ((CHECK_SUM - s) & 0xFFFFFFFF).to_bytes(4, 'little')


def pulse(ser, line):
    setl = (lambda v: setattr(ser, 'dtr', v)) if line == 'dtr' else (lambda v: setattr(ser, 'rts', v))
    setl(False); time.sleep(0.002); setl(True); time.sleep(0.002); setl(False)


def read_for(ser, secs):
    end, buf = time.time() + secs, b''
    while time.time() < end:
        buf += ser.read(ser.in_waiting or 1)
    return buf


def load(ser, binary, reset='dtr'):
    ver = None
    for _ in range(3):
        ser.reset_input_buffer()
        pulse(ser, reset)
        time.sleep(0.05)
        ser.reset_input_buffer()
        ser.write(b'> Prop_Chk 0 0 0 0 ')
        m = re.search(rb'Prop_Ver (\w)', read_for(ser, 0.15))
        if m:
            ver = m.group(1).decode()
            break
    if not ver:
        raise RuntimeError('No Propeller 2 answered on this port')
    time.sleep(0.015)
    ser.reset_input_buffer()
    text = base64.b64encode(ram_image(binary))
    ser.write(b'> Prop_Txt 0 0 0 0 ')
    for i in range(0, len(text), 1024):
        ser.write(b'>' + text[i:i + 1024])
    ser.write(b'?')
    end, rx = time.time() + 2, b''
    while time.time() < end:
        rx += ser.read(ser.in_waiting or 1)
        m = re.search(rb'[.!]', rx)
        if m:
            if m.group(0) == b'!':
                raise RuntimeError('The P2 reported a checksum error')
            return ver, rx[m.end():]
    raise RuntimeError('The P2 did not confirm the download')


def run(path, port, baud, until, timeout, reset):
    binary = open(path, 'rb').read()
    with serial.Serial(port, LOAD_BAUD, timeout=0.01) as ser:
        ser.dtr = False; ser.rts = False
        ver, after = load(ser, binary, reset)
        if baud != LOAD_BAUD:
            ser.baudrate = baud
        out, pat, end = after, re.compile(until.encode()), time.time() + timeout
        while time.time() < end:
            out += ser.read(ser.in_waiting or 1)
            if pat.search(out):
                out += read_for(ser, 0.05)
                break
        else:
            out += b'\n[p2run: timed out after %d s]\n' % timeout
    return out.decode('latin-1').replace('\r\n', '\n').replace('\r', '\n')


def git(d, *args):
    return subprocess.run(['git', '-C', d] + list(args), capture_output=True, text=True)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('binary', nargs='?')
    a.add_argument('-o', '--out')
    a.add_argument('--watch')
    a.add_argument('--git', action='store_true')
    a.add_argument('--port')
    a.add_argument('--baud', type=int, default=2_000_000)
    a.add_argument('--until', default='BENCH DONE')
    a.add_argument('--timeout', type=float, default=60)
    a.add_argument('--reset', default='dtr', choices=['dtr', 'rts'])
    o = a.parse_args()
    port = o.port or find_port()
    if o.binary:
        text = run(o.binary, port, o.baud, o.until, o.timeout, o.reset)
        if o.out:
            open(o.out, 'w').write(text)
        print(text, end='')
        return
    if not o.watch:
        a.error('give a .binary file or --watch DIR')
    print(f'p2run: watching {o.watch} on {port} (Ctrl-C to stop)')
    while True:
        if o.git:
            git(o.watch, 'pull', '-q', '--rebase')
        for b in sorted(glob.glob(os.path.join(o.watch, '*.binary'))):
            res = b[:-len('.binary')] + '.txt'
            if os.path.exists(res):
                continue
            print(f'p2run: {os.path.basename(b)} ...', flush=True)
            try:
                text = run(b, port, o.baud, o.until, o.timeout, o.reset)
            except Exception as e:
                text = f'[p2run: error: {e}]\n'
            stamp = time.strftime('%Y-%m-%d %H:%M:%S')
            open(res, 'w').write(f'[p2run {stamp} port {port}]\n' + text)
            print(f'p2run: wrote {os.path.basename(res)}', flush=True)
            if o.git:
                git(o.watch, 'add', res)
                git(o.watch, 'commit', '-q', '-m', 'result ' + os.path.basename(res))
                git(o.watch, 'push', '-q')
        time.sleep(2)


if __name__ == '__main__':
    main()
