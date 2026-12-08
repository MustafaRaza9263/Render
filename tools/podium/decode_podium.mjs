// Rebuilds public/models/seven/interior/podium.bin from tools/podium/podium.bin.gz.b64 (base64 of the gzipped file),
// so the binary can travel as text. Run from the repo root:  node tools/podium/decode_podium.mjs
// Verifies the size and SHA-256 before writing; exits 1 on any mismatch.
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';

const SIZE = 5318528;
const SHA256 = '7bfa2139140907f487120be29f7f044508889bb65b91ed8dbf4ec06fe81f6f71';
const root = new URL('../../', import.meta.url);
const b64 = readFileSync(new URL('tools/podium/podium.bin.gz.b64', root), 'utf8').replace(/\s+/g, '');
const buf = gunzipSync(Buffer.from(b64, 'base64'));
const sha = createHash('sha256').update(buf).digest('hex');
if (buf.length !== SIZE || sha !== SHA256) {
  console.error(`podium.bin mismatch: ${buf.length} bytes, sha256 ${sha} (expected ${SIZE}, ${SHA256})`);
  process.exit(1);
}
writeFileSync(new URL('public/models/seven/interior/podium.bin', root), buf);
console.log(`podium.bin written: ${buf.length} bytes, sha256 ${sha}`);
