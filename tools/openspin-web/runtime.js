// OpenSpin (github.com/parallaxinc/OpenSpin, MIT) for the browser: the command-line compiler built to
// WebAssembly (wasm32-wasi) and run here against files held in memory. This script is the small part of
// WASI the compiler uses (arguments, a flat in-memory file store, stdout) and OpenSpin.compile().
// tools/build-openspin.js puts the compiled module in (the two names in capitals below) and writes vendor/openspin.browser.js.
(function (root) {
  'use strict';
  var wasmB64 = OPENSPIN_WASM_B64, wasmModule = null;
  function wasmBytes() {
    if (typeof Buffer !== 'undefined' && Buffer.from) return new Uint8Array(Buffer.from(wasmB64, 'base64'));
    var s = atob(wasmB64), b = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b;
  }
  var enc = new TextEncoder(), dec = new TextDecoder();
  // a path as the store keys it: no drive, no leading ./ or /, forward slashes, . and .. resolved
  function norm(p) {
    var out = [];
    p.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '').split('/').forEach(function (s) {
      if (!s || s === '.') return;
      if (s === '..') out.pop(); else out.push(s);
    });
    return out.join('/');
  }
  function Exit(code) { this.code = code; }

  // run the compiler once: argv (after the program name), files: Map key -> { name, bytes }.
  // Returns { code, out, written: Map key -> { name, bytes }, read: [names] }
  function run(argv, files, exact) {
    if (!wasmModule) wasmModule = new WebAssembly.Module(wasmBytes());
    var mem, out = [], written = new Map(), read = [];
    var fds = [null, null, null, { dir: true }];
    var args = ['openspin'].concat(argv).map(function (a) { return enc.encode(a + '\0'); });
    var dv = function () { return new DataView(mem.buffer); }, u8 = function () { return new Uint8Array(mem.buffer); };
    var find = function (key) {
      if (files.has(key)) return files.get(key);
      if (exact) return null;                            // (tests/openspin-compare.js: as a case-sensitive disk)
      var lk = key.toLowerCase(), hit = null;            // Windows habits: OBJ names without regard to case
      files.forEach(function (f, k) { if (!hit && k.toLowerCase() === lk) hit = f; });
      if (hit) return hit;
      var base = lk.split('/').pop();                    // and a file found by its name alone, whatever the folder
      files.forEach(function (f, k) { if (!hit && k.toLowerCase().split('/').pop() === base) hit = f; });
      return hit;
    };
    var wasi = {
      args_sizes_get: function (pc, ps) { var n = 0; args.forEach(function (a) { n += a.length; }); dv().setUint32(pc, args.length, true); dv().setUint32(ps, n, true); return 0; },
      args_get: function (pv, pb) { args.forEach(function (a) { dv().setUint32(pv, pb, true); pv += 4; u8().set(a, pb); pb += a.length; }); return 0; },
      fd_prestat_get: function (fd, buf) { if (fd !== 3) return 8; var d = dv(); d.setUint8(buf, 0); d.setUint32(buf + 4, 1, true); return 0; },
      fd_prestat_dir_name: function (fd, p, len) { if (fd !== 3) return 8; u8()[p] = 47; return 0; },
      fd_fdstat_get: function (fd, buf) {
        if (fd > 2 && !fds[fd]) return 8;
        var d = dv(); d.setUint8(buf, fd < 3 ? 2 : fds[fd].dir ? 3 : 4); d.setUint16(buf + 2, 0, true);
        d.setBigUint64(buf + 8, 0xFFFFFFFFFFFFFFFFn, true); d.setBigUint64(buf + 16, 0xFFFFFFFFFFFFFFFFn, true); return 0;
      },
      fd_fdstat_set_flags: function () { return 0; },
      path_readlink: function () { return 28; },
      path_open: function (dirfd, dirflags, pp, plen, oflags, rb, ri, fdflags, pfd) {
        var key = norm(dec.decode(u8().slice(pp, pp + plen))), f;
        if (oflags & 2) return 54;                       // a directory: there are none
        if (oflags & 1) {                                // O_CREAT: an output file
          f = { name: key, bytes: new Uint8Array(0) }; written.set(key, f);
        } else {
          f = written.get(key) || find(key);
          if (!f) return 44;
          if (!written.has(key)) read.push(f.name);
        }
        var fd = fds.length; fds.push({ f: f, pos: 0, w: !!(oflags & 1) }); dv().setUint32(pfd, fd, true); return 0;
      },
      fd_close: function (fd) { if (fd > 3 && fds[fd]) fds[fd] = null; return 0; },
      fd_seek: function (fd, off, whence, pnew) {
        var h = fds[fd]; if (!h || h.dir) return fd < 3 ? 70 : 8;
        var base = whence === 0 ? 0 : whence === 1 ? h.pos : h.f.bytes.length;
        h.pos = Math.max(0, base + Number(off)); dv().setBigUint64(pnew, BigInt(h.pos), true); return 0;
      },
      fd_read: function (fd, iovs, n, pn) {
        var h = fds[fd], got = 0; if (fd === 0) { dv().setUint32(pn, 0, true); return 0; } if (!h || h.dir) return 8;
        for (var i = 0; i < n; i++) {
          var p = dv().getUint32(iovs + i * 8, true), len = dv().getUint32(iovs + i * 8 + 4, true);
          var take = Math.min(len, h.f.bytes.length - h.pos); if (take <= 0) break;
          u8().set(h.f.bytes.subarray(h.pos, h.pos + take), p); h.pos += take; got += take;
          if (take < len) break;
        }
        dv().setUint32(pn, got, true); return 0;
      },
      fd_write: function (fd, iovs, n, pn) {
        var h = fds[fd], put = 0; if (fd !== 1 && fd !== 2 && (!h || h.dir)) return 8;
        for (var i = 0; i < n; i++) {
          var p = dv().getUint32(iovs + i * 8, true), len = dv().getUint32(iovs + i * 8 + 4, true);
          var chunk = u8().slice(p, p + len);
          if (fd < 3) out.push(chunk);
          else {
            if (h.pos + len > h.f.bytes.length) { var nb = new Uint8Array(h.pos + len); nb.set(h.f.bytes); h.f.bytes = nb; }
            h.f.bytes.set(chunk, h.pos); h.pos += len;
          }
          put += len;
        }
        dv().setUint32(pn, put, true); return 0;
      },
      proc_exit: function (code) { throw new Exit(code); }
    };
    var inst = new WebAssembly.Instance(wasmModule, { wasi_snapshot_preview1: wasi }), code = 0;
    mem = inst.exports.memory;
    try { inst.exports._start(); } catch (e) { if (e instanceof Exit) code = e.code; else throw e; }
    var total = 0; out.forEach(function (c) { total += c.length; });
    var all = new Uint8Array(total), at = 0; out.forEach(function (c) { all.set(c, at); at += c.length; });
    return { code: code, out: dec.decode(all), written: written, read: read };
  }

  // sources: { name: Uint8Array | string }; top: the name of the top file; options:
  //   eeprom (a 32 KB .eeprom image instead of a .binary), defines [names], unused (remove unused methods),
  //   noPreprocessor, datOnly, symbols (the top object's PUB / CON symbols in the text), args [more options]
  // -> { ok, binary, text, error: { file, line, column, message } | null, files: [names read] }
  function compile(sources, top, options) {
    options = options || {};
    var files = new Map();
    Object.keys(sources).forEach(function (n) {
      var b = sources[n]; if (typeof b === 'string') b = enc.encode(b);
      files.set(norm(n), { name: n, bytes: b });
    });
    var argv = [options.eeprom ? '-e' : '-b', '-o', '__out__'];
    if (options.unused) argv.push('-u');
    if (options.noPreprocessor) argv.push('-p');
    if (options.datOnly) argv.push('-c');
    if (options.symbols) argv.push('-s');
    (options.defines || []).forEach(function (d) { argv.push('-D', d); });
    (options.args || []).forEach(function (a) { argv.push(a); });
    argv.push(norm(top));
    var r = run(argv, files), o = r.written.get('__out__');
    var res = { ok: r.code === 0 && !!o, binary: o ? o.bytes : null, text: r.out, error: null, files: r.read };
    var sm = r.written.get('__spinmap__'); res.map = res.ok && sm ? parseMap(dec.decode(sm.bytes), res.binary) : null;
    if (!res.ok) {
      // "name.spin(12:5) : error : Expected an expression term" and, before it, the offending line
      var m = /^(.*)\((\d+):(\d+)\) : error : (.*)$/m.exec(r.out), m2 = /^(.*?) : error : (.*)$/m.exec(r.out);
      if (m) res.error = { file: m[1], line: +m[2], column: +m[3], message: m[4].trim() };
      else if (m2) res.error = { file: m2[1], line: 0, column: 0, message: m2[2].trim() };
      else res.error = { file: top, line: 0, column: 0, message: (r.out.trim().split(/\r?\n/).pop() || 'the compiler stopped (' + r.code + ')') };
    }
    return res;
  }
  // The source map (tools/openspin-web/spinmap.patch) laid over the image: the compiler says, per source file, where
  // statements and DAT lines are within that file's object; the image says where each object is (the top object at
  // $0010; an object's header: word size, byte methods + 1, byte objects; its method table; its object table of
  // word offset-from-this-object, word VAR offset - in OBJ order, which the map names). ->
  //   { files: [names], objects: [{ file, base, size }], spin: [[hub address, file, line]...] by address (statement
  //     starts), dat: [[hub address, cog address, file, line, label]...] in source order,
  //     syms: per file { vars: [{ name, size, count, at (from VBASE) }], methods: [{ at (in the object), line, locals: [[name, offset from DBASE]] }] } }
  //   (an object's vbase: the first instance's VAR)
  function parseMap(text, bin) {
    var per = {}, cur = null;
    text.split('\n').forEach(function (l) {
      var t = l.split(' ');
      if (t[0] === 'F') cur = per[l.slice(2).toLowerCase()] = { name: l.slice(2), objs: [], S: [], D: [], V: [], M: [], E: [] };     // (compiled again: the last one counts)
      else if (!cur) return;
      else if (t[0] === 'O') cur.objs[+t[1]] = l.slice(l.indexOf(' ', 2) + 1);
      else if (t[0] === 'S') cur.S.push([+t[1], +t[2]]);
      else if (t[0] === 'D') cur.D.push([+t[1], +t[2], +t[3], t[4] || '']);
      else if (t[0] === 'E') cur.E.push(t.slice(1).map(Number));
      else if (t[0] === 'V') cur.V.push({ name: t[1], size: 1 << +t[2], at: +t[3], count: +t[4] });
      else if (t[0] === 'M') cur.M.push({ at: +t[1], line: +t[2], locals: [] });
      else if (t[0] === 'L' && cur.M.length) cur.M[cur.M.length - 1].locals.push([t[1], +t[2]]);
    });
    var key = function (n) { n = n.toLowerCase(); return per[n] ? n : per[n + '.spin'] ? n + '.spin' : n; };
    var files = [], fileIx = {}, objects = [], spin = [], dat = [], seen = {}, syms = [], exprs = [];
    var w16 = function (a) { return bin[a] | bin[a + 1] << 8; };
    var top = cur ? cur.name.toLowerCase() : null;                                // the top file is compiled last
    (function walk(k, base, vbase, depth) {
      var f = per[k]; if (!f || base + 4 > bin.length || depth > 32) return;
      if (fileIx[k] === undefined) {
        fileIx[k] = files.length; files.push(f.name);
        // VAR as the interpreter lays it out from VBASE: the longs, then the words, then the bytes
        var nl = 0, nw = 0; f.V.forEach(function (v) { if (v.size === 4) nl += v.count * 4; else if (v.size === 2) nw += v.count * 2; });
        syms.push({ vars: f.V.map(function (v) { return { name: v.name, size: v.size, count: v.count, at: v.at + (v.size === 4 ? 0 : v.size === 2 ? nl : nl + nw) }; }),
          methods: f.M.map(function (m) { return { at: m.at, line: m.line, locals: m.locals }; }) });
      }
      if (seen[base]) return; seen[base] = 1;                                     // (the same object used twice: once)
      var fi = fileIx[k], nm = bin[base + 2], no = bin[base + 3];
      objects.push({ file: fi, base: base, size: w16(base), vbase: vbase });
      f.S.forEach(function (s) { spin.push([base + s[0], fi, s[1]]); });
      // (v259-pre4) the pieces of the expressions, as the P2's lineMap.exprs has them: nine numbers each - hub address,
      // bytes, file, first line, first column, last line, last column, the operator's column (-1: none), what it is
      f.E.forEach(function (x) { exprs.push(base + x[0], x[1], fi, x[2], x[3], x[4], x[5], x[6], x[7]); });
      f.D.forEach(function (d) { dat.push([base + d[0], d[1], fi, d[2], d[3]]); });
      for (var i = 0; i < no; i++) { var e = base + (nm + i) * 4; if (f.objs[i] !== undefined) walk(key(f.objs[i]), base + w16(e), vbase + w16(e + 2), depth + 1); }
    })(top, 16, w16(8), 0);
    spin.sort(function (a, b) { return a[0] - b[0]; });
    return { files: files, objects: objects, spin: spin, dat: dat, syms: syms, exprs: exprs };
  }
  // in a page: have the module compiled off the main thread before the first compile() (browsers may refuse to
  // compile a module this size synchronously there). Node and tests can skip it: run() compiles it on first use.
  function init() {
    if (wasmModule) return Promise.resolve();
    return WebAssembly.compile(wasmBytes()).then(function (m) { wasmModule = m; });
  }
  root.OpenSpin = { compile: compile, run: run, init: init, version: OPENSPIN_VERSION };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.OpenSpin;
})(typeof self !== 'undefined' ? self : globalThis);
