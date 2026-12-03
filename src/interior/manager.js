import * as THREE from 'three';
import { fetchJson } from '../net.js';
import { CUT } from '../materials.js';
import { TOWER_HULLS } from '../data/walk_data.js';
import { TowerInterior, webToLocal } from './tower.js';
import { PASSAGE, APRON } from './raster.js';
import { cellVal, passageInfo, passageS, standAt, stairLevel } from './collide.js';

// Lazy loading, residency and drawing of tower interiors for Walk mode.
// A tower loads when the walker comes within LOAD_DIST of its plan hull, builds on idle time,
// and at most MAX_RESIDENT stay in memory. The JSON stays in net.js's request cache, so a
// tower that was dropped rebuilds without a download.

export const LOAD_DIST = 40;
const DROP_DIST = 60;
const MAX_RESIDENT = 2;
const CUT_DIST = 25;
const CHECK_S = 0.25;
const DATA_V = 1;
// Cove's street arcade is ~65 m long, so it also loads when the walker nears its outer end (web x, z).
const LOAD_POINTS = { T6: [60.91, 24.36] };
export const TOWER_IDS = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

function idle() {
  return new Promise((resolve) => {
    const ric = window.requestIdleCallback;
    if (typeof ric === 'function') ric(() => resolve(), { timeout: 200 });
    else setTimeout(resolve, 16);
  });
}

/** Distance in XZ from (x, z) to a closed polygon [[x, z], ...]; 0 inside. */
export function hullDistance(pts, x, z) {
  let inside = false;
  let best = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, az] = pts[j];
    const [bx, bz] = pts[i];
    if ((bz > z) !== (az > z) && x < ((ax - bx) * (z - bz)) / (az - bz) + bx) inside = !inside;
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - (ax + t * dx), z - (az + t * dz)));
  }
  return inside ? 0 : best;
}

export class InteriorManager {
  constructor(host) {
    this.host = host;
    this.root = new THREE.Group();
    this.root.name = 'Interiors';
    host.scene.add(this.root);
    this.towers = new Map();  // id -> { ti: TowerInterior | null, promise, dist }
    this.dist = Object.fromEntries(TOWER_IDS.map((id) => [id, Infinity]));
    this.since = CHECK_S;
    this.cutId = null;
    this.in = null;   // TowerInterior the walker is inside (ground lobby, street passage or an upper level), or null on the street
    this.stairK = -1; // lower level index of the flight the walker is on, -1 off the stairs
    this.stairs = false;
  }

  /** Start (or join) loading and building one tower. Resolves to its TowerInterior. */
  ensure(id, priority = 2) {
    let rec = this.towers.get(id);
    if (rec) return rec.promise;
    rec = { ti: null, promise: null };
    rec.promise = fetchJson(`models/seven/interior/${id}.json`, { priority })
      .then(async (data) => {
        if (data.v !== DATA_V) throw new Error(`interior ${id}: data v${data.v}, expected v${DATA_V}`);
        const ti = new TowerInterior(data);
        this.root.add(ti.group);
        await ti.build(idle);
        if (this.towers.get(id) !== rec) { ti.dispose(); return null; }
        rec.ti = ti;
        this.evict();
        this.host.requestRender();
        return ti;
      })
      .catch((err) => {
        console.warn('interior', id, err);
        if (this.towers.get(id) === rec) this.towers.delete(id);
        return null;
      });
    this.towers.set(id, rec);
    return rec.promise;
  }

  /** Keep at most MAX_RESIDENT built towers: drop the farthest ones beyond DROP_DIST first, then the farthest. */
  evict() {
    const built = [...this.towers.entries()].filter(([, r]) => r.ti);
    if (built.length <= MAX_RESIDENT) return;
    built.sort((a, b) => this.dist[b[0]] - this.dist[a[0]]);
    for (const [id, rec] of built) {
      if ([...this.towers.values()].filter((r) => r.ti).length <= MAX_RESIDENT) break;
      if (id === this.cutId || rec.ti === this.in) continue;
      rec.ti.dispose();
      this.towers.delete(id);
    }
  }

  tower(id) { const r = this.towers.get(id); return r ? r.ti : null; }

  /** Nearest built tower and its hull distance. */
  nearest() {
    let best = null, d = Infinity;
    for (const [id, r] of this.towers) if (r.ti && this.dist[id] < d) { d = this.dist[id]; best = r.ti; }
    return best ? { ti: best, d } : null;
  }

  /** Called every walk frame. Returns true when something visible changed. */
  update(pos, dt) {
    let changed = false;
    this.since += dt;
    if (this.since >= CHECK_S) {
      this.since = 0;
      for (const id of TOWER_IDS) {
        const lp = LOAD_POINTS[id];
        this.dist[id] = Math.min(hullDistance(TOWER_HULLS[id].pts, pos.x, pos.z), lp ? Math.hypot(pos.x - lp[0], pos.z - lp[1]) : Infinity);
      }
      for (const id of TOWER_IDS) if (this.dist[id] < LOAD_DIST) this.ensure(id);
      for (const [id, r] of this.towers) if (r.ti && this.dist[id] > DROP_DIST && id !== this.cutId && r.ti !== this.in) {
        r.ti.dispose();
        this.towers.delete(id);
        changed = true;
      }
      changed = this.updateCut() || changed;
    }
    for (const r of this.towers.values()) if (r.ti && r.ti.showAround(pos.h)) changed = true;
    return changed;
  }

  /** Discard GLB fragments inside the active tower's stair shafts, ground lobby and entrance passage. */
  updateCut() {
    const n = this.in ? { ti: this.in, d: 0 } : this.nearest();
    const id = n && n.d < CUT_DIST ? n.ti.id : null;
    if (id === this.cutId) return false;
    this.cutId = id;
    CUT.uCutN.value = id ? n.ti.cutMatrices(CUT.uCutM.value, CUT.MAX) : 0;
    return true;
  }

  /**
   * Walker collision. Moves pos {x, z, h} by (dx, dz) with wall sliding and returns true when any part was blocked.
   * On the street it defers to `ground`; the only way in or out of a tower is the outer end of its street passage.
   */
  move(pos, dx, dz, ground) {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.1));
    const sx = dx / steps, sz = dz / steps;
    let blocked = false;
    for (let i = 0; i < steps; i++) {
      if (this.step(pos, pos.x + sx, pos.z + sz, ground)) continue;
      blocked = true;
      if (this.step(pos, pos.x + sx, pos.z, ground)) continue;
      if (this.step(pos, pos.x, pos.z + sz, ground)) continue;
      break;
    }
    if (this.in) {
      const q = webToLocal(this.in.data.frame, pos.x, pos.z);
      this.stairK = stairLevel(this.in, q.u, q.v, pos.h);
    } else this.stairK = -1;
    this.stairs = this.stairK >= 0;
    return blocked;
  }

  /** Try one small move to (nx, nz). Mutates pos and returns true when it was accepted. */
  step(pos, nx, nz, ground) {
    const cur = this.in;
    if (cur) {
      const q = webToLocal(cur.data.frame, nx, nz);
      const h = standAt(cur, cur.levelIndexAt(pos.h), q.u, q.v, pos.h);
      if (h === h) { pos.x = nx; pos.z = nz; pos.h = h; return true; }
      // out through the outer end of the street passage onto the street (from the apron, or the last 0.6 m of the passage)
      const info = cur.levelIndexAt(pos.h) === 0 ? passageInfo(cur.data) : null;
      if (info) {
        const p = webToLocal(cur.data.frame, pos.x, pos.z);
        const onApron = cellVal(cur.plans.gnd.grid, p.u, p.v) === APRON;
        if (passageS(info, q.u, q.v) < 0 && (onApron || passageS(info, p.u, p.v) <= 0.6)) {
          const sh = ground.standAt(nx, nz, pos.h, pos.x, pos.z);
          if (sh === sh) { this.in = null; pos.x = nx; pos.z = nz; pos.h = sh; return true; }
        }
      }
      return false;
    }
    for (const r of this.towers.values()) {
      const ti = r.ti;
      const info = ti ? passageInfo(ti.data) : null;
      if (!info) continue;
      const q = webToLocal(ti.data.frame, nx, nz);
      const c = cellVal(ti.plans.gnd.grid, q.u, q.v);
      if (c === PASSAGE) return false;   // never into the passage sideways from the street
      if (c !== APRON) continue;
      const h = standAt(ti, 0, q.u, q.v, pos.h);   // NaN until the body fits inside the apron; the street move below applies until then
      if (h === h) { this.in = ti; pos.x = nx; pos.z = nz; pos.h = h; return true; }
    }
    const h = ground.standAt(nx, nz, pos.h, pos.x, pos.z);
    if (h === h) { pos.x = nx; pos.z = nz; pos.h = h; return true; }
    return false;
  }

  /** HUD text for the walker's level, '' on the street. */
  label(pos) {
    const ti = this.in;
    if (!ti) return '';
    const L = ti.data.levels;
    if (this.stairK >= 0 && this.stairK + 1 < L.length) {
      const nm = (n) => (n === 'R' ? 'Roof' : String(n));
      return `Stairs · ${nm(L[this.stairK].n)}–${nm(L[this.stairK + 1].n)} · ${ti.name}`;
    }
    const n = L[ti.levelIndexAt(pos.h)].n;
    const f = n === 'G' ? 'Ground' : n === 'R' ? 'Roof' : n === 20 ? 'Floor 20 · Connect' : `Floor ${n}`;
    return `${f} · ${ti.name}`;
  }

  setVisible(on) {
    this.root.visible = on;
    if (!on) { CUT.uCutN.value = 0; this.cutId = null; this.in = null; this.stairK = -1; this.stairs = false; }
    this.host.requestRender();
  }
}
