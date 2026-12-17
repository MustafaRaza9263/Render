import * as THREE from 'three';
import { loadFurniture } from './furniture.js';
import { rasterPlan, cmRect, SHAFT } from './raster.js';
import { rasterCadPlan } from './cadraster.js';
import { cellVal, walkable } from './collide.js';
import { buildPlan } from './build.js';
import { buildCadPlan } from './cadplan.js';
import { interiorMaterials } from './mats.js';
import { buildStairs } from './stairs.js';
import { PlanDoors } from './doors.js';
import { TowerLifts } from './lifts.js';
import { PlanSigns } from './signs.js';

// One tower's interior: built once from public/models/seven/interior/Tn.json, drawn with one
// InstancedMesh per (plan, material). Only the levels around the walker are written into the instances.

const PLANS = ['bas', 'gnd', 'pod', 'typ', 'conn'];
const MAT_KEYS = ['wall', 'col', 'liftDoor', 'frame', 'floor', 'ceil', 'hallFloor', 'lobbyFloor', 'hallCeil', 'trim', 'fixture', 'feature', 'metal', 'glass'];
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _bq = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const Y_AXIS = new THREE.Vector3(0, 1, 0);

export function localToWeb(fr, u, v) {
  const a = THREE.MathUtils.degToRad(fr.a);
  const c = Math.cos(a), s = Math.sin(a);
  return { x: fr.cx + u * c - v * s, z: fr.cz + u * s + v * c };
}

export function webToLocal(fr, x, z) {
  const a = THREE.MathUtils.degToRad(fr.a);
  const c = Math.cos(a), s = Math.sin(a);
  const dx = x - fr.cx, dz = z - fr.cz;
  return { u: dx * c + dz * s, v: -dx * s + dz * c };
}

export class TowerInterior {
  constructor(data, decks = []) {
    this.data = data;
    this.decks = decks;   // bridges.json decks (manager.js), for the PR-6 bridge signs
    this.id = data.id;
    this.name = data.name;
    this.group = new THREE.Group();
    this.group.name = `interior_${data.id}`;
    this.group.position.set(data.frame.cx, 0, data.frame.cz);
    this.group.rotation.y = -THREE.MathUtils.degToRad(data.frame.a);
    this.plans = {};   // kind -> { grid, levels: [level index], meshes: [InstancedMesh] }
    this.stairs = [];  // [{ bases: [pair base y], meshes: [InstancedMesh] }] one per stair riser layout
    this.extra = [];   // stair meshes drawn once (bottom slabs, podium shaft walls, roof head rooms)
    this.doors = {};   // kind -> PlanDoors (PR-4 door leaves)
    this.lifts = null; // TowerLifts (PR-5 cars, landing doors, indicators)
    this.furn = null;  // PR-7 TowerFurniture (furniture.js), T2 only
    this.shown = -2;
    this.ready = false;
  }

  /** Build plan by plan, awaiting `yieldFn()` between plans so the frame loop keeps running. */
  async build(yieldFn) {
    const mats = interiorMaterials();
    const L = this.data.levels;
    // PLANS is only the preferred order. A tower can add a kind (Imperial floor 6) the constant does not list.
    const kinds = [...new Set(L.map((l) => l.plan).filter(Boolean))];
    kinds.sort((a, b) => {
      const ia = PLANS.indexOf(a);
      const ib = PLANS.indexOf(b);
      return (ia < 0 ? PLANS.length : ia) - (ib < 0 ? PLANS.length : ib);
    });
    for (const kind of kinds) {
      if (!this.data.plans[kind]) continue;
      const levels = [];
      L.forEach((l, i) => { if (l.plan === kind) levels.push(i); });
      if (!levels.length) continue;
      const cad = !!this.data.plans[kind].cad;
      const grid = cad ? rasterCadPlan(this.data, kind) : rasterPlan(this.data, kind);
      await yieldFn();
      const geos = cad ? buildCadPlan(this.data, kind, grid) : buildPlan(this.data, kind, grid, this.decks);
      const meshes = [];
      for (const key of MAT_KEYS) {
        const g = geos[key];
        if (!g) continue;
        const mesh = new THREE.InstancedMesh(g, mats[key], levels.length);
        mesh.name = `${this.id}_${kind}_${key}`;
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        if (key === 'glass') mesh.renderOrder = 2;
        this.group.add(mesh);
        meshes.push(mesh);
      }
      // PR-6: downlight positions (real lights near the walker, manager.js) and the per-level sign faces (signs.js)
      this.plans[kind] = { grid, levels, meshes, lamps: geos.lamps || [], signs: new PlanSigns(geos.signs || [], this.group, `${this.id}_${kind}`) };
      // a leaf only where both sides have floor (a DWG balcony slider in front of the GLB facade glazing opens onto nothing)
      const floorAt = (u, v) => { const c = cellVal(grid, u, v); return walkable(c) || c === SHAFT; };
      const side = (dr, s) => {
        for (let d = 0.15; d <= 0.6; d += 0.05) if (!floorAt(dr.mid[0] + dr.n[0] * d * s, dr.mid[1] + dr.n[1] * d * s)) return false;
        return true;
      };
      const keep = (dr) => side(dr, 1) && side(dr, -1);
      this.doors[kind] = new PlanDoors(this.data.plans[kind], geos.drawnDoors, levels, levels.map((li) => L[li].y), this.group, `${this.id}_${kind}`, keep);
      await yieldFn();
    }
    this.lifts = new TowerLifts(this.data, this.group);
    await yieldFn();
    const sb = buildStairs(this.data);
    for (const v of sb.variants) {
      const meshes = [];
      for (const key of ['stair', 'rail']) {
        if (!v[key]) continue;
        const mesh = new THREE.InstancedMesh(v[key], mats[key], v.bases.length);
        mesh.name = `${this.id}_stairs_${key}`;
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        this.group.add(mesh);
        meshes.push(mesh);
      }
      this.stairs.push({ bases: v.bases, meshes });
    }
    for (const key of ['stair', 'rail']) {
      if (!sb.extra[key]) continue;
      const mesh = new THREE.Mesh(sb.extra[key], mats[key]);
      mesh.name = `${this.id}_stairs_extra_${key}`;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.extra.push(mesh);
    }
    this.ready = true;
    // PR-7: furniture trial (T2 floors 9-11), loaded after the shell so it never delays the walk-in
    loadFurniture(this).then((f) => { if (!f) return; if (this.disposed) { f.dispose(); return; } this.furn = f; this.shown = -2; });
  }

  /** Index of the level the walker stands on (last level whose floor is at or below h + 0.6). */
  levelIndexAt(h) {
    const L = this.data.levels;
    let k = 0;
    for (let i = 0; i < L.length; i++) if (L[i].y <= h + 0.6) k = i;
    return k;
  }

  /** Show the walker's level and the ones directly above and below. Returns true when instances changed. */
  showAround(h) {
    if (!this.ready) return false;
    const k = this.levelIndexAt(h);
    const doors = this.writeDoors(k);
    const lifts = this.lifts ? this.lifts.write(k, h) : false;
    const furn = this.furn ? this.furn.show(k) : false;
    if (k === this.shown) return doors || lifts || furn;
    this.shown = k;
    const L = this.data.levels;
    for (const p of Object.values(this.plans)) {
      let n = 0;
      for (const li of p.levels) {
        if (Math.abs(li - k) > 1) continue;
        _m.makeTranslation(0, L[li].y, 0);
        for (const mesh of p.meshes) mesh.setMatrixAt(n, _m);
        n++;
      }
      for (const mesh of p.meshes) { mesh.count = n; mesh.instanceMatrix.needsUpdate = true; }
      p.signs.show(p.levels.filter((li) => Math.abs(li - k) <= 1).map((li) => ({ li, n: L[li].n, y: L[li].y })));
    }
    // stair flight pairs whose base lies between the level below and the level above
    const lo = L[Math.max(0, k - 1)].y - 0.01, hi = L[Math.min(L.length - 1, k + 1)].y + 0.01;
    for (const s of this.stairs) {
      let n = 0;
      for (const b of s.bases) {
        if (b < lo || b > hi) continue;
        _m.makeTranslation(0, b, 0);
        for (const mesh of s.meshes) mesh.setMatrixAt(n, _m);
        n++;
      }
      for (const mesh of s.meshes) { mesh.count = n; mesh.instanceMatrix.needsUpdate = true; }
    }
    return true;
  }

  /** Write the door leaves of the levels around level index k (only when a leaf moved or the shown levels changed). */
  writeDoors(k) {
    let changed = false;
    for (const [kind, pd] of Object.entries(this.doors)) {
      const p = this.plans[kind];
      if (!p || !pd.defs.length) continue;
      const shown = p.levels.filter((li) => Math.abs(li - k) <= 1);
      const before = pd.dirty || shown.join() !== pd.shown.join();
      pd.write(shown);
      changed = changed || before;
    }
    return changed;
  }

  /** PR-5: floor height of a lift spot (car floor or open doorway) on level index k at local (u, v); NaN otherwise. */
  liftFloor(k, u, v) {
    return this.lifts ? this.lifts.floorAt(k, u, v, this.data.levels[k].y) : NaN;
  }

  /** PlanDoors of level index k, or null. */
  doorsAt(k) {
    const L = this.data.levels[k];
    return L && L.plan ? this.doors[L.plan] || null : null;
  }

  /** True when a door leaf that is not fully open on level index k overlaps a body of radius r at local (u, v). */
  doorBlocks(k, u, v, r) {
    const pd = this.doorsAt(k);
    return !!pd && pd.defs.length > 0 && pd.blocks(k, u, v, r);
  }

  /** Advance this tower's moving doors; body = { k, u, v, r } for the walker inside, or null. True when a leaf moved. */
  stepDoors(dt, body) {
    let moved = false;
    this.push = null;   // local [du, dv] nudge for the walker (PlanDoors.push)
    for (const pd of Object.values(this.doors)) {
      if (pd.step(dt, body ? { li: body.k, u: body.u, v: body.v, r: body.r } : null)) moved = true;
      if (pd.push) this.push = pd.push;
    }
    return moved;
  }

  get doorsBusy() { return Object.values(this.doors).some((pd) => pd.busy); }

  /** Test / debug: open (1) or close (0) every door leaf on level index k at once (k < 0: every level of every plan). */
  setAllDoors(f, k = -1) {
    for (const pd of Object.values(this.doors)) {
      for (const li of pd.levels) {
        if (k >= 0 && li !== k) continue;
        for (const dr of pd.defs) pd.set(li, dr, f, true);
      }
    }
  }

  /**
   * Fill `out` (array of Matrix4) with world -> unit-cube matrices for the GLB cut boxes: the data `cuts`, then one
   * doorway box at each Connect-floor bridge deck end that touches this tower. Returns the count.
   */
  cutMatrices(out, max, decks = []) {
    const fr = this.data.frame;
    _q.setFromAxisAngle(Y_AXIS, -THREE.MathUtils.degToRad(fr.a));
    let n = 0;
    for (const c of this.data.cuts) {
      if (n >= max) break;
      const r = cmRect(c.rect);
      const w = localToWeb(fr, (r[0] + r[2]) / 2, (r[1] + r[3]) / 2);
      _p.set(w.x, (c.y0 + c.y1) / 2, w.z);
      _s.set((r[2] - r[0]) / 2, (c.y1 - c.y0) / 2, (r[3] - r[1]) / 2);
      out[n].compose(_p, _q, _s).invert();
      n++;
    }
    for (const [di, dk] of decks.entries()) {
      const end = dk.link.indexOf(this.id);
      if (end < 0 || n >= max) continue;
      if (this.data.cuts.some((c) => c.id === `deck${di}`)) continue;   // the data already has this doorway (PR-3, square deck ends)
      // 1.6 m deep doorway box centred on the deck end, deck width less the rails, floor + 0.05 .. 2.6 m
      const [x, z] = end === 0 ? dk.a : dk.b;
      _p.set(x, dk.y + 1.325, z);
      _bq.setFromAxisAngle(Y_AXIS, -Math.atan2(dk.tz, dk.tx));
      _s.set(0.8, 1.275, dk.w / 2 - 0.4);
      out[n].compose(_p, _bq, _s).invert();
      n++;
    }
    return n;
  }

  dispose() {
    for (const p of Object.values(this.plans)) { for (const mesh of p.meshes) { mesh.geometry.dispose(); mesh.dispose(); } p.signs.dispose(); }
    this.plans = {};
    for (const s of this.stairs) for (const mesh of s.meshes) { mesh.geometry.dispose(); mesh.dispose(); }
    for (const mesh of this.extra) mesh.geometry.dispose();
    for (const pd of Object.values(this.doors)) pd.dispose();
    if (this.lifts) { this.lifts.dispose(); this.lifts = null; }
    if (this.furn) { this.furn.dispose(); this.furn = null; }   // PR-8: the furniture leaked on dispose
    this.disposed = true;
    this.doors = {};
    this.stairs = [];
    this.extra = [];
    this.group.removeFromParent();
    this.ready = false;
  }
}
