import * as THREE from 'three';
import { fetchJson } from '../net.js';
import { CUT } from '../materials.js';
import { TOWER_HULLS } from '../data/walk_data.js';
import { TowerInterior } from './tower.js';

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
      if (id === this.cutId) continue;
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
      for (const id of TOWER_IDS) this.dist[id] = hullDistance(TOWER_HULLS[id].pts, pos.x, pos.z);
      for (const id of TOWER_IDS) if (this.dist[id] < LOAD_DIST) this.ensure(id);
      for (const [id, r] of this.towers) if (r.ti && this.dist[id] > DROP_DIST && id !== this.cutId) {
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
    const n = this.nearest();
    const id = n && n.d < CUT_DIST ? n.ti.id : null;
    if (id === this.cutId) return false;
    this.cutId = id;
    CUT.uCutN.value = id ? n.ti.cutMatrices(CUT.uCutM.value, CUT.MAX) : 0;
    return true;
  }

  setVisible(on) {
    this.root.visible = on;
    if (!on) { CUT.uCutN.value = 0; this.cutId = null; }
    this.host.requestRender();
  }
}
