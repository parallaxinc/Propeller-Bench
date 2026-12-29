// Browser entry for PNut-TS: PNutTS.compile(sources, top, options) and PNutTS.extFile(name).
// It does what src/pnut-ts.ts does for one compile, without the command line. Bundled by tools/build-pnut.js,
// which copies this file into the PNut-TS source tree as src/web-entry.ts.
import fs from 'fs';
import path from 'path';
import { Context } from './utils/context';
import { SpinDocument, PreprocessorError } from './classes/spinDocument';
import { Compiler } from './classes/compiler';
import { outputFilespecs } from './utils/outputFilespecs';

declare const __EXT_FILES__: { [name: string]: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const G: any = globalThis;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const vfs: any = fs;
const proc = G.__pnutProcess;
let extLoaded = false;

/** One of the compiler's own support files (Spin2 interpreter, debugger, flash loader, clock setter). */
export function extFile(name: string): Uint8Array | undefined {
  const b = __EXT_FILES__[name];
  return b === undefined ? undefined : Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
}

/**
 * sources: { 'name.spin2': text or bytes, ... }; top: the file to compile.
 * options: { debug, flash, listing (false to skip), defines: [..], version }.
 */
export async function compile(sources: { [name: string]: string | Uint8Array }, top: string, options: any = {}) {
  for (const f of [...vfs._files.keys()]) if (f.startsWith('/work/')) vfs._files.delete(f);
  if (!extLoaded) {
    for (const [name, b] of Object.entries(__EXT_FILES__)) vfs._put('/ext/' + name, Uint8Array.from(atob(b), (c) => c.charCodeAt(0)));
    extLoaded = true;
  }
  for (const [name, data] of Object.entries(sources)) vfs._put('/work/' + name, data);
  G.__pnutDatSyms = {};
  G.__pnutConSyms = {};
  proc._out.text = '';

  const ctx = new Context();
  ctx.compilerVersion = options.version || 'web';
  ctx.extensionFolder = '/ext';
  ctx.libraryFolder = '/lib';
  ctx.currentFolder = '/work';
  ctx.compileOptions.compile = true;
  ctx.compileOptions.writeBin = true;
  ctx.compileOptions.writeListing = options.listing !== false;
  ctx.compileOptions.v44FormatListing = true;
  ctx.compileOptions.enableDebug = !!options.debug;
  ctx.compileOptions.writeFlashImageFile = !!options.flash;
  for (const d of options.defines || []) ctx.preProcessorOptions.defSymbols.push(d.toUpperCase());
  const file = '/work/' + top;
  ctx.compileOptions.listFilename = file.replace('.spin2', '.lst');

  let ok = true;
  try {
    const doc = new SpinDocument(ctx, file);
    if (!doc.validFile) throw new Error(`File [${top}] does not exist or is not a .spin2 file!`);
    ctx.sourceFiles.addTopFile(doc);
    ctx.currentFolder = doc.dirName;
    const o = outputFilespecs(ctx);
    ctx.compileOptions.flashFilename = o.flash;
    ctx.compileOptions.mapFilename = o.map;
    await new Compiler(ctx).Compile();
  } catch (e) {
    ok = false;
    // a PreprocessorError and the compiler's own errors are already in the output
    if (!(e instanceof PreprocessorError) && e instanceof Error && !/process\.exit/.test(e.message)) ctx.logger.errorMsg(e.message);
  }

  const out = outputFilespecs(ctx);
  // the source-line map the hooks collected (tools/pnut-web/patches.js): image offset -> file, line
  let lineMap;
  const snap = G.__pnutLineSnap;
  G.__pnutLineSnap = undefined;
  G.__pnutLine = undefined;
  if (ok && snap) {
    const files: string[] = [];
    const index = new Map<number, number>();
    const sites: number[] = [];
    // (v259-pre4) the pieces of the expressions, nine numbers each: offset, bytes, file, first line, first column, last
    // line, the last element's column, the operator's column (-1: none), what it is (patches.js __expr); inner ones first
    const exprs: number[] = [];
    for (const s of snap.sites) {
      if (!index.has(s.file)) {
        const d = ctx.sourceFiles.getFileHavingID(s.file);
        index.set(s.file, files.length);
        files.push(d ? path.basename(d.fileName) : '?');
      }
      if (s.kind === 'expr') {
        exprs.push(s.offset, s.x[0], index.get(s.file) as number, s.line, s.x[1], s.x[2], s.x[3], s.x[4], s.x[5]);
        continue;
      }
      sites.push(s.offset, index.get(s.file) as number, s.line);
    }
    lineMap = { files, base: snap.base, sites, exprs, datSymbols: G.__pnutDatSyms || {}, conSymbols: G.__pnutConSyms || {} };
  }
  // every file the compile wrote beside the sources
  const written: { [name: string]: Uint8Array } = {};
  for (const [f, data] of vfs._files) if (f.startsWith('/work/') && !(path.basename(f) in sources)) written[path.basename(f)] = data;
  if (ok && !fs.existsSync(out.binary)) ok = false;
  return {
    ok,
    output: proc._out.text,
    binary: ok ? new Uint8Array(fs.readFileSync(out.binary)) : undefined,
    listing: fs.existsSync(out.listing) ? fs.readFileSync(out.listing, 'latin1') : undefined,
    files: written,
    flashLoader: ok ? extFile('flash_loader.obj') : undefined,
    lineMap
  };
}
