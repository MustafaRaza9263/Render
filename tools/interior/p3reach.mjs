// Phase 3 checks: node p3reach.mjs <port> <out.json>  (T2: reach per level, main stair continuity, perf at a corridor spot)
import { boot } from './boot.mjs';
import fs from 'fs';
const PORT = process.argv[2], OUTF = process.argv[3], TOWER = process.env.TOWER || 'T2';
const prE = fs.readFileSync(new URL('./prE.mjs', import.meta.url), 'utf8');
const { browser, page, ev, errors } = await boot('http://127.0.0.1:' + PORT + '/');
await page.evaluate(fs.readFileSync(new URL('./pr5lib.js', import.meta.url), 'utf8'));
await page.evaluate((t) => { window.__TW = t; }, TOWER);
if (process.env.LEVELS) await page.evaluate((l) => { window.__LEVELS = l.split(',').map((x) => (isNaN(+x) ? x : +x)); }, process.env.LEVELS);
// reuse the PR-E helpers (E.ti, E.lobby, E.SP, E.down) verbatim
const helpers = prE.slice(prE.indexOf('await ev(() => {'), prE.indexOf('const R = {'));
await (new Function('ev', 'H', 'return (async () => {' + helpers + '})()'))(ev);
await ev(() => {
  E.reachR = (ti, k, u0, v0, Lr) => { const d = ti.data, y = d.levels[k].y, S = 0.25; const pd = ti.doorsAt(k); if (pd && !pd._ob) { pd._ob = pd.blocks; pd.blocks = () => false; }  // doors open: plan reachability
    const ok = (u, v) => { const w = H.l2w(d.frame, u, v); return __walk.interior.valid({ x: w.x, z: w.z, h: y }, __walk.ground); };
    let best = null; for (let u = Lr[0] + 0.1; u < Lr[2]; u += S) for (let v = Lr[1] + 0.1; v < Lr[3]; v += S) if (ok(u, v)) { const dd = Math.hypot(u - u0, v - v0); if (!best || dd < best[2]) best = [u, v, dd]; }
    if (!best) return { reach: 0, standable: 0, share: 0 };
    const inR = (u, v) => u > Lr[0] && u < Lr[2] && v > Lr[1] && v < Lr[3];
    const seen = new Set(['0,0']), q = [[0, 0]]; let nIn = 0;
    while (q.length) { const [i, j] = q.pop(); if (inR(best[0] + i * S, best[1] + j * S)) nIn++; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const kk = (i + di) + ',' + (j + dj); if (seen.has(kk)) continue; const u = best[0] + (i + di) * S, v = best[1] + (j + dj) * S; if (!inR(u, v) || !ok(u, v)) continue; seen.add(kk); q.push([i + di, j + dj]); } }
    let all = 0; for (let u = Lr[0] + 0.1; u < Lr[2]; u += S) for (let v = Lr[1] + 0.1; v < Lr[3]; v += S) if (ok(u, v)) all++;
    return { reach: +(nIn * S * S).toFixed(1), standable: +(all * S * S).toFixed(1), share: +(nIn / Math.max(1, all)).toFixed(3) }; };
});
if (process.env.REACH_ONLY) await ev(() => { window.__REACH_ONLY = 1; });
const R = await ev(async () => { const ti = await E.ti(__TW), d = ti.data, out = { reach: {}, stairs: [] };
  const sl = d.slab.map((x) => x / 100); let a = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < sl.length; i += 2) { a[0] = Math.min(a[0], sl[i]); a[1] = Math.min(a[1], sl[i + 1]); a[2] = Math.max(a[2], sl[i]); a[3] = Math.max(a[3], sl[i + 1]); }
  for (const n of (window.__LEVELS || d.levels.filter((l) => l.plan && l.plan !== 'gnd').map((l) => l.n))) {
    const k = d.levels.findIndex((l) => String(l.n) === String(n)); if (k < 0) continue;
    const plan = d.levels[k].plan; const Lr = ['gnd', 'pod', 'bas'].includes(plan) ? d.lobby.map((x) => x / 100) : a;
    const [u, v] = E.lobby(d); const w = H.l2w(d.frame, u, v); H.place(w.x, w.z, d.levels[k].y, __TW);
    const q = H.w2l(d.frame, __walk.pos.x, __walk.pos.z); out.reach[n] = { plan, ...E.reachR(ti, k, q.u, q.v, Lr) }; }
  const top = window.__REACH_ONLY ? -1 : d.levels.findIndex((l) => l.n === 12);
  for (let k = top; k >= 1; k--) { const r = await E.down(ti, k); out.stairs.push(r.from + '->' + r.to + ':' + (r.ok ? 'ok' : 'FAIL')); }
  return out; });
// perf at a T2 floor-7 corridor spot
const perf = await ev(async () => { for (let i = 0; i < 100 && !(__three.scene.getObjectByName(__TW + '_lod0') || {userData: {}}).userData.stripped; i++) await new Promise((r) => setTimeout(r, 100)); const ti = await E.ti(__TW), d = ti.data, k = d.levels.findIndex((l) => l.n === 7); const [u, v] = E.lobby(d); const w = H.l2w(d.frame, u, v); H.place(w.x, w.z, d.levels[k].y, __TW); H.look(0.3, 0);
  for (let i = 0; i < 30; i++) H.upd(1 / 60);
  const r = __three.renderer; r.info.autoReset = false; r.info.reset(); __three.renderer.render(__three.scene, __three.camera);
  const plain = { calls: r.info.render.calls, tris: r.info.render.triangles }; r.info.autoReset = true;
  let wallTris = 0, wallMeshes = 0; ti.group.traverse((o) => { if (o.isMesh && o.geometry && /wall/i.test(o.name || '')) { wallMeshes++; const g = o.geometry; wallTris += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
  const lod0 = __three.scene.getObjectByName(__TW + '_lod0'); return { plain, wallMeshes, wallTris, stripped: lod0 ? lod0.userData.stripped || 0 : null, zfight: lod0 ? lod0.userData.zfight || 0 : null }; });
R.perf = perf; R.errors = errors.slice(0, 5);
fs.writeFileSync(OUTF, JSON.stringify(R, null, 1));
console.log(JSON.stringify(R));
await browser.close();
