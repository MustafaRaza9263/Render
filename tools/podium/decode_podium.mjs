// public/models/seven/interior/podium.bin is generated, not committed: the committed copy is its text twin
// tools/podium/podium.bin.gz.b64 (base64 of the gzipped file, written by build_podium.mjs), so the binary can travel
// through text-only tooling. vite.config.js calls ensurePodiumBin() before it hashes public/, so `npm run dev` and
// `npm run build` always serve the decoded file. Run by hand from the repo root:  node tools/podium/decode_podium.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const MAGIC = 0x314c4450; // 'PDL1'

/** Decodes the .b64 twin into public/ when the file is missing or differs. Returns 'written' | 'current'. */
export function ensurePodiumBin(rootDir) {
  const src = new URL('tools/podium/podium.bin.gz.b64', rootDir);
  const dst = new URL('public/models/seven/interior/podium.bin', rootDir);
  const buf = gunzipSync(Buffer.from(readFileSync(src, 'utf8').replace(/\s+/g, ''), 'base64')); // gzip CRC32 checks it
  if (buf.readUInt32LE(0) !== MAGIC) throw new Error('podium.bin.gz.b64: not a PDL1 file');
  if (existsSync(dst) && readFileSync(dst).equals(buf)) return 'current';
  writeFileSync(dst, buf);
  return 'written';
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = new URL('../../', import.meta.url);
  console.log('podium.bin', ensurePodiumBin(root));
}
