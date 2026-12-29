// esbuild `inject`: gives every PNut-TS module `process` and `Buffer` without Node.
import process from './process.js';
import { Buffer } from './buffer.js';
globalThis.__pnutProcess = process;
export { process, Buffer };
