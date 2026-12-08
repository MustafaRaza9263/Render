import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ensurePodiumBin } from './tools/podium/decode_podium.mjs';

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, acc);
    else acc.push(p);
  }
  return acc;
}

/** Content-hash public binaries and gzip the ones Cloudflare will not compress. */
function assetPipeline() {
  let root = '';
  let outDir = 'dist';
  const hashed = new Map();
  return {
    name: 'seven-asset-pipeline',
    configResolved(config) {
      root = config.root;
      outDir = config.build.outDir;
      const publicDir = config.publicDir;
      if (!publicDir || !existsSync(publicDir)) return;
      // generated binary (committed as text, tools/podium/podium.bin.gz.b64): decode before hashing public/
      ensurePodiumBin(pathToFileURL(root.endsWith(sep) ? root : root + sep));
      for (const file of walk(publicDir)) {
        const rel = relative(publicDir, file).split(sep).join('/');
        if (!/\.(glb|hdr|json|webp|bin)$/i.test(rel)) continue;
        const buf = readFileSync(file);
        hashed.set(rel, createHash('sha256').update(buf).digest('hex').slice(0, 12));
      }
    },
    resolveId(id) {
      if (id === 'virtual:asset-hashes') return '\0virtual:asset-hashes';
    },
    load(id) {
      if (id !== '\0virtual:asset-hashes') return null;
      return `export default ${JSON.stringify(Object.fromEntries(hashed))};`;
    },
    closeBundle() {
      const dist = join(root, outDir);
      for (const rel of hashed.keys()) {
        const gzipIt = /\.(glb|hdr)$/i.test(rel) || rel === 'models/seven/vegetation_instances.json' || rel.startsWith('models/seven/interior/');
        if (!gzipIt) continue;
        const file = join(dist, rel);
        if (!existsSync(file)) continue;
        writeFileSync(file + '.gz', gzipSync(readFileSync(file), { level: 9 }));
      }
    },
  };
}

export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 2000, target: 'es2020' },
  plugins: [assetPipeline()],
});
