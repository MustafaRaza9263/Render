import hashes from 'virtual:asset-hashes';

const LIMIT = 3;
const queue = [];
let active = 0;

function pump() {
  while (active < LIMIT && queue.length) {
    const job = queue.shift();
    active++;
    Promise.resolve()
      .then(job.fn)
      .then(job.resolve, job.reject)
      .finally(() => {
        active--;
        pump();
      });
  }
}

function enqueue(priority, fn) {
  return new Promise((resolve, reject) => {
    queue.push({ priority, fn, resolve, reject });
    queue.sort((a, b) => a.priority - b.priority);
    pump();
  });
}

export function assetUrl(rel, gz = false) {
  const hash = hashes[rel];
  const q = hash ? `?v=${hash}` : '';
  return `${import.meta.env.BASE_URL}${gz ? rel + '.gz' : rel}${q}`;
}

function gzipMagic(buf) {
  if (!buf || buf.byteLength < 2) return false;
  const u = new Uint8Array(buf, 0, 2);
  return u[0] === 0x1f && u[1] === 0x8b;
}

async function gunzip(buf) {
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

const GZIP_REL = /\.(glb|hdr)$/i;
// PR-8: shipped only as .gz in dist (vite.config.js GZ_ONLY): no raw fallback in production
const GZ_ONLY = new Set(['models/seven/interior/podium.bin']);
function wantGzip(rel) {
  return import.meta.env.PROD && typeof DecompressionStream === 'function' && (GZIP_REL.test(rel) || rel.endsWith('vegetation_instances.json') || rel.startsWith('models/seven/interior/'));
}

async function read(rel) {
  if (import.meta.env.PROD && GZ_ONLY.has(rel)) {
    const res = await fetch(assetUrl(rel, true));
    if (!res.ok) throw new Error(`Failed to fetch ${rel}.gz (${res.status})`);
    const raw = await res.arrayBuffer();
    if (gzipMagic(raw) && typeof DecompressionStream !== 'function') throw new Error(`${rel}: this browser cannot gunzip (no DecompressionStream)`);
    const buf = gzipMagic(raw) ? await gunzip(raw) : raw;
    note(rel, raw.byteLength, true);
    return buf;
  }
  if (wantGzip(rel)) {
    try {
      const res = await fetch(assetUrl(rel, true));
      if (res.ok) {
        const raw = await res.arrayBuffer();
        const buf = gzipMagic(raw) ? await gunzip(raw) : raw;
        note(rel, raw.byteLength, true);
        return buf;
      }
    } catch (err) {
      console.warn('gzip fetch', rel, err);
    }
  }
  const res = await fetch(assetUrl(rel));
  if (!res.ok) throw new Error(`Failed to fetch ${rel} (${res.status})`);
  const buf = await res.arrayBuffer();
  note(rel, buf.byteLength, false);
  return buf;
}

function note(rel, bytes, gz) {
  const log = (window.__net = window.__net || []);
  log.push({ rel, bytes, gz, t: performance.now() });
}

const inflight = new Map();

/** Priority 0 runs before 1. At most LIMIT downloads at once. Repeated calls share one request. */
export function fetchArrayBuffer(rel, { priority = 1 } = {}) {
  const hit = inflight.get(rel);
  if (hit) return hit;
  const p = enqueue(priority, () => read(rel));
  inflight.set(rel, p);
  return p;
}

export function fetchJson(rel, opts) {
  return fetchArrayBuffer(rel, opts).then((buf) => JSON.parse(new TextDecoder().decode(buf)));
}

export function preloadVegetation() {
  return fetchJson('models/seven/vegetation_instances.json', { priority: 0 });
}

/** Fast links may prefetch lod0. saveData, 2g/3g/slow-2g, and mobile Safari/Firefox without Network Information API skip it. */
export function fastConnection() {
  const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (c) {
    if (c.saveData) return false;
    const t = c.effectiveType || '';
    return t !== 'slow-2g' && t !== '2g' && t !== '3g';
  }
  const ua = navigator.userAgent || '';
  const ipadOS = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  const coarse = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const mobile = /Android|iPhone|iPod|iPad|Mobile/i.test(ua) || ipadOS || coarse;
  return !mobile;
}
