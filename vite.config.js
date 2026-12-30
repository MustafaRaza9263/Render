import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { existsSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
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

// PR-8: public files that dist ships only gzipped (net.js GZ_ONLY reads them through DecompressionStream)
const GZ_ONLY = new Set(['models/seven/interior/podium.bin']);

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
      // decode base64-committed static binaries (og-seven.jpg and tour ch*.mp3) before hashing public/
      for (const b64Rel of ['og-seven.jpg.b64']) {
        const src = join(publicDir, b64Rel);
        const dst = src.slice(0, -4);
        if (existsSync(src)) writeFileSync(dst, Buffer.from(readFileSync(src, 'utf8').trim(), 'base64'));
      }
      const stillDir = join(publicDir, 'stills');
      if (existsSync(stillDir)) {
        for (const name of readdirSync(stillDir)) {
          if (!/\.webp\.b64$/i.test(name)) continue;
          writeFileSync(join(stillDir, name.slice(0, -4)), Buffer.from(readFileSync(join(stillDir, name), 'utf8').trim(), 'base64'));
        }
      }
      const tourDir = join(publicDir, 'audio', 'tour');
      if (existsSync(tourDir)) {
        for (const name of readdirSync(tourDir)) {
          if (!/^ch\d+\.b64$/i.test(name)) continue;
          const src = join(tourDir, name);
          const dst = join(tourDir, name.replace(/\.b64$/i, '.mp3'));
          writeFileSync(dst, Buffer.from(readFileSync(src, 'utf8').trim(), 'base64'));
        }
      }
      for (const file of walk(publicDir)) {
        const rel = relative(publicDir, file).split(sep).join('/');
        if (!/\.(glb|hdr|json|webp|b64|bin|mp3)$/i.test(rel)) continue;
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
      for (const b64Rel of ['og-seven.jpg.b64']) {
        const f = join(dist, b64Rel);
        if (existsSync(f)) unlinkSync(f);
      }
      const distStillDir = join(dist, 'stills');
      if (existsSync(distStillDir)) {
        for (const name of readdirSync(distStillDir)) {
          if (/\.b64$/i.test(name)) unlinkSync(join(distStillDir, name));
        }
      }
      const distTourDir = join(dist, 'audio', 'tour');
      if (existsSync(distTourDir)) {
        for (const name of readdirSync(distTourDir)) {
          if (/\.b64$/i.test(name)) unlinkSync(join(distTourDir, name));
        }
      }
      for (const rel of hashed.keys()) {
        const gzipIt = /\.(glb|hdr)$/i.test(rel) || rel === 'models/seven/vegetation_instances.json' || rel.startsWith('models/seven/interior/');
        if (!gzipIt) continue;
        const file = join(dist, rel);
        if (!existsSync(file)) continue;
        writeFileSync(file + '.gz', gzipSync(readFileSync(file), { level: 9 }));
        // PR-8: the decoded podium.bin (5.3 MB, from tools/podium/podium.bin.gz.b64) ships only as its .gz (0.1 MB);
        // net.js always reads it gzipped in production
        if (GZ_ONLY.has(rel)) unlinkSync(file);
      }
    },
  };
}

export default defineConfig({
  base: './',
  build: {
    chunkSizeWarningLimit: 2000,
    target: 'es2020',
    rolldownOptions: {
      output: {
        // "-r2" forces fresh URLs for every bundle once, so browsers that cached a mid-deploy 404 recover.
        entryFileNames: 'assets/[name]-[hash]-r2.js',
        chunkFileNames: 'assets/[name]-[hash]-r2.js',
        codeSplitting: {
          groups: [
            { name: 'mapbox', test: /node_modules[\\/]mapbox-gl/, priority: 20 },
            { name: 'three', test: /node_modules[\\/]three/, priority: 10 },
          ],
        },
      },
    },
  },
  plugins: [assetPipeline()],
});
