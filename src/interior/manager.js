import * as THREE from 'three';
import { fetchJson } from '../net.js';
import { nightLevel } from './surface.js';
import { CUT } from '../materials.js';
import { TOWER_HULLS } from '../data/walk_data.js';
import { TowerInterior, webToLocal } from './tower.js';
import { PASSAGE, APRON, CELL, entryLegs, apronRect, cmRect, gIndex, lobbyRects, blankLike, fillPoly } from './raster.js';
import { cellVal, passageInfo, passageS, standAt, stairLevel, walkable, inExit, RADIUS_IN } from './collide.js';
import { SHAFT } from './raster.js';
import { doorCutMatrices } from '../walk/podium.js';
import { stairAt, stairRamp, treadAt } from './stairs.js';
import { liftLocal, inCar } from './liftspec.js';

// Lazy loading, residency and drawing of tower interiors for Walk mode.
// A tower loads when the walker comes within LOAD_DIST of its plan hull, builds on idle time,
// and at most MAX_RESIDENT stay in memory. The JSON stays in net.js's request cache, so a
// tower that was dropped rebuilds without a download.

export const LOAD_DIST = 40;
const MAX_RESIDENT = 2;   // evict() cap (a bridge holds two)
const HYST = 3;          // PR-8: m, the resident outdoor interior keeps its slot until another tower is this much nearer
const CUT_DIST = 25;
const CHECK_S = 0.25;
const DATA_V = 1;
const RAIL = 0.35;      // bridge deck: keep this far from the glass rails along both long sides (m)
const DECK_IN = 1.3;    // bridge deck rect reaches this far into the towers' Connect slabs (hand-over overlap)
const PASS_PROBE = 0.2; // street walkers keep their centre this far out of an entrance passage
const AXIS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const LAMP_N = 6;          // PR-6 real lights near the walker (PR-D: 6, shared by the hall downlights, the parking ceiling
                           // lights and, at night, the street lamp posts / podium bollards; a constant count, no shader rebuilds)
const LAMP_RANGE = 7;      // m
const LAMP_I = 6;          // candela (day; PR-D night: x1.5, warmer)
// PR-D outdoor light kinds (walk.js setOutdoorLamps): [range m, day candela, night candela, height above the walker band]
const OUT_KIND = [[10, 9, 13], [18, 0, 60], [6, 0, 5]];   // 0 parking ceiling panel, 1 lamp post, 2 bollard
const LAMP_DAY = new THREE.Color('#fff0dc'), LAMP_NIGHT = new THREE.Color('#ffd7a3'), LAMP_PARK = new THREE.Color('#f3f6fa');
export const TOWER_IDS = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const CAD_TOWERS = new Set(['T3']);
const CAD_KINDS = new Set(['typ', 'f6', 'conn', 'gnd']);

/** Overlay a CAD v2 plan file onto a v1 tower record. Internal ids stay T3; the display name is already on the record. */
function applyCad(data, cad) {
  for (const kind of Object.keys(cad.plans || {})) {
    if (!CAD_KINDS.has(kind)) continue;
    data.plans[kind] = cad.plans[kind];
    data.plans[kind].cad = true;
  }
  for (const [n, kind] of cad.levelPlan || []) {
    if (!CAD_KINDS.has(kind)) continue;
    for (const level of data.levels) {
      if (String(level.n) === String(n)) level.plan = kind;
    }
  }
  // the ground entrance passage as the CAD lobby wall allows it (build_cad_plan.py ground_entry)
  if (cad.entry && data.entry) data.entry = { ...data.entry, ...cad.entry };
  delete data._pass;
  data.cadV = 2;
}

function withCad(id, data, priority) {
  if (!CAD_TOWERS.has(id)) return Promise.resolve(data);
  return fetchJson(`models/seven/interior/cad/${id}.json`, { priority }).then((cad) => {
    applyCad(data, cad);
    return data;
  });
}

// Street walkers keep this far from the drawn solids of a CAD ground plan (the lobby wall and the podium columns).
const STREET_R = 0.25;

/** Mask (1 = solid) of a built CAD ground plan's walls and columns on its walk grid, cached on the tower; null otherwise. */
function cadSolidMask(ti) {
  if (ti._solidMask !== undefined) return ti._solidMask;
  const P = ti.data.plans.gnd, pl = ti.plans && ti.plans.gnd;
  if (!P || !P.cad || !pl || !pl.grid) return null;
  const m = blankLike(pl.grid);
  for (const s of P.solids) fillPoly(m, s.r.map((x) => x * 0.01), 1);
  return (ti._solidMask = m);
}

/** True when a body of radius r at local (u, v) overlaps a set mask cell (centre and eight rim points). */
function hitsMask(m, u, v, r) {
  for (let k = -1; k < 8; k++) {
    const a = (k * Math.PI) / 4, pu = k < 0 ? u : u + r * Math.cos(a), pv = k < 0 ? v : v + r * Math.sin(a);
    const i = Math.floor((pu - m.u0) / CELL), j = Math.floor((pv - m.v0) / CELL);
    if (i >= 0 && j >= 0 && i < m.nu && j < m.nv && m.a[j * m.nu + i]) return true;
  }
  return false;
}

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
    this.rampH = NaN;  // smooth eye-support height in a stair shaft (stairs.js stairRamp), NaN elsewhere
    this.rampAt = NaN; // pos.h it was computed for (walk.js ignores a stale value after a teleport)
    this.stairT = 0;   // tread going under the walker on a flight (footstep cadence)
    this.bridge = null; // Connect-floor bridge deck the walker is on, or null
    this.decks = [];
    this.doorCuts = doorCutMatrices();
    this.ride = null;     // PR-5: lift car the walker rides (travelling), or null
    this.lampKey = '';    // PR-6: the downlights the light pool sits at (placeLamps)
    this.outLamps = [];   // PR-D: outdoor light positions [x, y, z, kind] in web coords (walk.js setOutdoorLamps)
    this.outAt = null;    // walker spot the outdoor pick was made at
    this.liftCar = null;  // lift car the walker stands in (any state), or null
    this.liftEvents = []; // PR-5 lift events since walk.js last took them (ding, open, close, depart)
    this.groundRef = null; // walk.js ground (createGround), for the door nudge (move() hands street exits to it)
    // PR-6: a fixed pool of real lights (a constant light count, so no shader rebuilds) moved to the downlights nearest the
    // walker on their level; every other fixture is emissive only
    this.lamps = [];
    for (let i = 0; i < LAMP_N; i++) {
      // PR-D: downward spots (69 deg half angle, soft edge) instead of points, so a fitting just under the ceiling does not
      // blow a hot spot onto the ceiling right above the walker; same light count, same candela
      const l = new THREE.SpotLight('#ffe6c7', 0, LAMP_RANGE, 1.2, 0.6, 2);
      l.name = `hall_lamp_${i}`;
      l.castShadow = false;
      this.root.add(l);
      this.root.add(l.target);
      this.lamps.push(l);
    }
    // Entrance passages of every tower, so a street walker cannot walk into one before that tower has been built.
    this.gates = [];
    for (const id of TOWER_IDS) {
      fetchJson(`models/seven/interior/${id}.json`, { priority: 3 })
        .then((d) => withCad(id, d, 3))
        .then((d) => {
          const legs = entryLegs(d);
          if (!legs.length) return;
          const rects = legs.map((l) => cmRect(l.rect)).concat([apronRect(legs[legs.length - 1])]);
          this.gates.push({ id, frame: d.frame, rects: rects.map((r) => [r[0] - PASS_PROBE, r[1] - PASS_PROBE, r[2] + PASS_PROBE, r[3] + PASS_PROBE]) });
        })
        .catch(() => {});
    }
    fetchJson('models/seven/interior/bridges.json', { priority: 2 })
      .then((b) => { this.decks = b.decks.map(prepDeck); })
      .catch((err) => console.warn('bridges', err));
  }

  /** Start (or join) loading and building one tower. Resolves to its TowerInterior. */
  ensure(id, priority = 2) {
    let rec = this.towers.get(id);
    if (rec) return rec.promise;
    rec = { ti: null, promise: null };
    rec.promise = fetchJson(`models/seven/interior/${id}.json`, { priority })
      .then(async (data) => {
        if (data.v !== DATA_V) throw new Error(`interior ${id}: data v${data.v}, expected v${DATA_V}`);
        await withCad(id, data, priority);
        const ti = new TowerInterior(data, this.decks);
        this.root.add(ti.group);
        ti.group.visible = false;   // PR-8: hidden while it builds and its shaders compile (no blocking compile mid-walk)
        await ti.build(idle);
        if (this.towers.get(id) !== rec) { ti.dispose(); return null; }
        if (this.host.compile) {
          ti.group.visible = true;
          const p = this.host.compile(ti.group);   // collects the programs synchronously, then waits for the driver
          ti.group.visible = false;
          try { await Promise.race([p, new Promise((r) => setTimeout(r, 8000))]); } catch (e) { console.warn('interior compile', id, e); }
          if (this.towers.get(id) !== rec) { ti.dispose(); return null; }
        }
        ti.group.visible = true;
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
      if (id === this.cutId || rec.ti === this.in || (this.bridge && this.bridge.link.includes(id))) continue;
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
      // Only the MAX_RESIDENT nearest towers in range: on the podium 4-6 towers are within LOAD_DIST, and ensuring all
      // of them made evict() dispose a freshly built tower and rebuild it every CHECK_S (frame hitches, gate walls).
      // PR-8: only ONE interior is built and drawn: the tower the walker is in, else the nearest within LOAD_DIST (so its
      // entrance is ready; a resident tower keeps the slot until another is HYST m nearer), and both towers of a bridge.
      const near = TOWER_IDS.filter((id) => this.dist[id] < LOAD_DIST).sort((a, b) => this.dist[a] - this.dist[b]);
      const keep = new Set();
      if (this.in) keep.add(this.in.id);
      else if (near.length) {
        const cur = near.find((id) => this.towers.has(id));
        keep.add(cur && this.dist[cur] <= this.dist[near[0]] + HYST ? cur : near[0]);
      }
      if (this.bridge) for (const id of this.bridge.link) keep.add(id);
      for (const id of keep) this.ensure(id, this.bridge && this.bridge.link.includes(id) ? 0 : 2);
      for (const [id, r] of this.towers) if (r.ti && !keep.has(id) && id !== this.cutId && r.ti !== this.in) {
        r.ti.dispose();
        this.towers.delete(id);
        changed = true;
      }
      changed = this.updateCut() || changed;
    }
    if (this.stepDoors(pos, dt)) changed = true;
    if (this.stepLifts(pos, dt)) changed = true;
    for (const r of this.towers.values()) if (r.ti && r.ti.showAround(pos.h)) changed = true;
    if (this.placeLamps(pos)) changed = true;
    return changed;
  }

  /** PR-D: outdoor light candidates [[x, y, z, kind]] (podium ceiling panels, lamp posts, bollards). */
  setOutdoorLamps(list) { this.outLamps = list; this.outAt = null; }

  /**
   * PR-6: move the light pool to the downlights nearest the walker (inside a tower, same level). PR-D: warmer and brighter
   * at night; outside the towers the pool goes to the nearest parking ceiling panels (always on) and, at night, the lamp
   * posts and bollards around the walker; off elsewhere.
   */
  placeLamps(pos) {
    const ti = this.in;
    const n = nightLevel();
    const nk = Math.round(n * 20);
    let pick = [];
    if (ti && ti.ready) {
      const k = ti.levelIndexAt(pos.h), lv = ti.data.levels[k];
      const p = lv && lv.plan ? ti.plans[lv.plan] : null;
      if (p && p.lamps.length) {
        const q = webToLocal(ti.data.frame, pos.x, pos.z);
        pick = p.lamps.map((l) => [l, (l[0] - q.u) ** 2 + (l[1] - q.v) ** 2]).sort((a, b) => a[1] - b[1]).slice(0, LAMP_N).map((x) => x[0]);
        const key = `${ti.id}:${k}:${nk}:${pick.map((l) => l.join()).join('|')}`;
        if (key === this.lampKey) return false;
        this.lampKey = key;
        this.outAt = null;
        const fr = ti.data.frame, a = THREE.MathUtils.degToRad(fr.a), c = Math.cos(a), s = Math.sin(a);
        this.lamps.forEach((L, i) => {
          const l = pick[i];
          if (!l) { L.intensity = 0; return; }
          L.position.set(fr.cx + l[0] * c - l[1] * s, lv.y + l[2], fr.cz + l[0] * s + l[1] * c);
          L.target.position.set(L.position.x, L.position.y - 3, L.position.z);
          L.color.copy(LAMP_DAY).lerp(LAMP_NIGHT, n);
          L.distance = LAMP_RANGE;
          L.intensity = LAMP_I * (1 + 0.5 * n);
        });
        return true;
      }
    }
    if (!ti && this.outLamps.length) {
      // re-pick when the walker moved a metre or the night level changed
      if (this.outAt && Math.hypot(pos.x - this.outAt[0], pos.z - this.outAt[1]) < 1 && Math.abs(pos.h - this.outAt[2]) < 0.5 && this.outAt[3] === nk) return false;
      this.outAt = [pos.x, pos.z, pos.h, nk];
      const best = [];
      for (const l of this.outLamps) {
        const kd = OUT_KIND[l[3]];
        if ((n < 0.05 && !kd[1]) || Math.abs(l[1] - (pos.h + 2)) > (l[3] === 1 ? 7 : 3.5)) continue;
        const d = (l[0] - pos.x) ** 2 + (l[2] - pos.z) ** 2;
        if (d > 900) continue;
        best.push([l, d]);
      }
      pick = best.sort((a, b) => a[1] - b[1]).slice(0, LAMP_N).map((x) => x[0]);
      const key = `out:${nk}:${pick.map((l) => l.join()).join('|')}`;
      if (key === this.lampKey) return false;
      this.lampKey = key;
      this.lamps.forEach((L, i) => {
        const l = pick[i];
        if (!l) { L.intensity = 0; return; }
        const kd = OUT_KIND[l[3]];
        L.position.set(l[0], l[1], l[2]);
        L.target.position.set(L.position.x, L.position.y - 3, L.position.z);
        if (l[3] === 0) L.color.copy(LAMP_PARK); // parking LED battens: neutral-cool, day and night
        else L.color.copy(LAMP_DAY).lerp(LAMP_NIGHT, n);
        L.distance = kd[0];
        L.intensity = kd[1] + (kd[2] - kd[1]) * n;
      });
      return true;
    }
    if (this.lampKey === null) return false;
    this.lampKey = null;
    this.outAt = null;
    for (const L of this.lamps) L.intensity = 0;
    return true;
  }

  /** PR-4: advance the moving door leaves of the built towers (the walker's body stops a leaf). True when one moved. */
  stepDoors(pos, dt) {
    let moved = false;
    for (const r of this.towers.values()) {
      const ti = r.ti;
      if (!ti || !ti.doorsBusy) continue;
      let body = null;
      if (ti === this.in) {
        const q = webToLocal(ti.data.frame, pos.x, pos.z);
        body = { k: ti.levelIndexAt(pos.h), u: q.u, v: q.v, r: RADIUS_IN };
      }
      if (ti.stepDoors(dt, body)) moved = true;
      if (body && ti.push) {
        // a swinging leaf nudges the walker out of its way (collision-checked; where they cannot move the leaf waits)
        const a = THREE.MathUtils.degToRad(ti.data.frame.a), c = Math.cos(a), s = Math.sin(a);
        const [du, dv] = ti.push;
        if (this.groundRef) { this.move(pos, du * c - dv * s, du * s + dv * c, this.groundRef); moved = true; }
      }
    }
    return moved;
  }

  get doorsBusy() {
    for (const r of this.towers.values()) if (r.ti && (r.ti.doorsBusy || (r.ti.lifts && r.ti.lifts.busy))) return true;
    return false;
  }

  /**
   * PR-5: advance the lift cars of the built towers. The walker in a travelling car rides with it (pos.h = car floor); the
   * levels around the walker are re-instanced by showAround as the car passes them. True when anything visible changed.
   */
  stepLifts(pos, dt) {
    let moved = false;
    this.ride = null;
    this.liftCar = null;
    for (const r of this.towers.values()) {
      const ti = r.ti;
      if (!ti || !ti.lifts) continue;
      let body = null;
      if (ti === this.in) {
        const q = webToLocal(ti.data.frame, pos.x, pos.z);
        body = { u: q.u, v: q.v, r: RADIUS_IN, k: ti.levelIndexAt(pos.h), y: pos.h };
      }
      const ev = ti.lifts.step(dt, body);
      for (const e of ev) this.liftEvents.push({ ...e, ti, here: !!body && (e.car.rider || Math.abs(e.car.y - pos.h) < 3) });
      if (ti.lifts.moved) moved = true;
      if (!body) continue;
      const c = ti.lifts.carHolding(body.u, body.v, -0.05);
      if (!c) continue;
      if (c.state === 'moving' && c.rider) { this.ride = c; pos.h = c.y; this.liftCar = c; }
      else if (Math.abs(ti.data.levels[c.k].y - pos.h) < 0.05) this.liftCar = c;
    }
    if (this.liftEvents.length > 16) this.liftEvents.splice(0, this.liftEvents.length - 16);
    return moved;
  }

  /** PR-5: lift call panel or car the walker faces / stands in: { ti, k, car, kind: 'call' | 'car' | 'riding', dist } or null. */
  liftFocus(pos, yaw) {
    const ti = this.in;
    if (!ti || !ti.lifts || this.stairK >= 0) return null;
    const k = ti.levelIndexAt(pos.h);
    const fr = ti.data.frame;
    const q = webToLocal(fr, pos.x, pos.z);
    const a = THREE.MathUtils.degToRad(fr.a), c = Math.cos(a), s = Math.sin(a);
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    if (this.ride) return { ti, k, car: this.ride, kind: 'riding', dist: 0 };
    const hit = ti.lifts.focus(k, q.u, q.v, fx * c + fz * s, -fx * s + fz * c);
    return hit ? { ti, k, ...hit } : null;
  }

  /**
   * PR-4: the door leaf in front of the walker inside a tower (within 1.8 m, in view, nothing but floor in between):
   * { ti, pd, dr, li, d } or null. yaw = walk.js yaw (forward = (-sin yaw, -cos yaw) in web XZ).
   */
  doorFocus(pos, yaw) {
    const ti = this.in;
    if (!ti || this.stairK >= 0) return null;
    const k = ti.levelIndexAt(pos.h);
    const pd = ti.doorsAt(k);
    if (!pd || !pd.defs.length) return null;
    const fr = ti.data.frame;
    const q = webToLocal(fr, pos.x, pos.z);
    const a = THREE.MathUtils.degToRad(fr.a), c = Math.cos(a), s = Math.sin(a);
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const grid = ti.plans[ti.data.levels[k].plan].grid;
    const clear = (u0, v0, u1, v1) => {
      const L = Math.hypot(u1 - u0, v1 - v0);
      for (let d = 0.1; d < L - 0.35; d += 0.1) {
        const cv = cellVal(grid, u0 + ((u1 - u0) * d) / L, v0 + ((v1 - v0) * d) / L);
        if (!walkable(cv) && cv !== SHAFT) return false;
      }
      return true;
    };
    const hit = pd.focus(k, q.u, q.v, fx * c + fz * s, -fx * s + fz * c, clear);
    return hit ? { ti, pd, ...hit } : null;
  }

  /**
   * Discard GLB fragments inside the active tower's stair shafts, ground lobby, entrance passage and bridge doorways,
   * plus the podium street doors (always, while walking).
   */
  updateCut(force = false) {
    const n = this.in ? { ti: this.in, d: 0 } : this.nearest();
    const id = n && n.d < CUT_DIST ? n.ti.id : null;
    if (id === this.cutId && !force) return false;
    this.cutId = id;
    const M = CUT.uCutM.value;
    let k = id ? n.ti.cutMatrices(M, CUT.MAX - this.doorCuts.length, this.decks) : 0;
    for (const m of this.doorCuts) M[k++].copy(m);
    CUT.uCutN.value = k;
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
    this.rampH = NaN;
    if (this.in) {
      const q = webToLocal(this.in.data.frame, pos.x, pos.z);
      this.stairK = stairLevel(this.in, q.u, q.v, pos.h);
      const sp = stairAt(this.in.data, q.u, q.v, pos.h);
      if (sp) { this.rampH = stairRamp(sp, pos.h); this.rampAt = pos.h; this.stairT = treadAt(sp, pos.h); }
    } else this.stairK = -1;
    this.stairs = this.stairK >= 0;
    return blocked;
  }

  /** Try one small move to (nx, nz). Mutates pos and returns true when it was accepted. */
  step(pos, nx, nz, ground) {
    if (this.bridge) return this.stepBridge(pos, nx, nz);
    if (this.ride && this.in) {
      // riding: only the car floor (the walker never leaves a travelling car)
      const q = webToLocal(this.in.data.frame, nx, nz);
      const s = this.ride.s, l = liftLocal(s, q.u, q.v);
      if (!inCar(s, l.d, l.w, RADIUS_IN)) return false;
      pos.x = nx; pos.z = nz; pos.h = this.ride.y;
      return true;
    }
    const cur = this.in;
    if (cur) {
      const q = webToLocal(cur.data.frame, nx, nz);
      const k = cur.levelIndexAt(pos.h);
      const h = standAt(cur, k, q.u, q.v, pos.h);
      if (h === h) { pos.x = nx; pos.z = nz; pos.h = h; return true; }
      // out through the outer end of the street passage onto the street (from the apron, or the last 0.6 m of the passage)
      const info = k === gIndex(cur.data) ? passageInfo(cur.data) : null;
      if (info) {
        const p = webToLocal(cur.data.frame, pos.x, pos.z);
        const onApron = cellVal(cur.plans.gnd.grid, p.u, p.v) === APRON;
        if (passageS(info, q.u, q.v) < 0 && (onApron || passageS(info, p.u, p.v) <= 0.6)) {
          const sh = ground.standAt(nx, nz, pos.h, pos.x, pos.z);
          if (sh === sh) { this.in = null; pos.x = nx; pos.z = nz; pos.h = sh; return true; }
        }
      }
      // PR-E: out of a podium floor's core onto the parking deck through one of its deck exits
      const lv = cur.data.levels[k];
      if (lv.plan === 'pod' && inExit(cur.data, lv.n, q.u, q.v)) {
        const sh = ground.standAt(nx, nz, pos.h, pos.x, pos.z);
        if (sh === sh && Math.abs(sh - lv.y) < 0.3) { this.in = null; pos.x = nx; pos.z = nz; pos.h = sh; return true; }
      }
      // out of the Connect floor onto a bridge deck
      if (cur.data.levels[k].n === 20) {
        for (const dk of this.decks) {
          if (!dk.link.includes(cur.id) || !onDeck(dk, nx, nz)) continue;
          this.bridge = dk; this.in = null;
          pos.x = nx; pos.z = nz; pos.h = dk.y;
          return true;
        }
      }
      return false;
    }
    if (pos.h < 3) {
      for (const gt of this.gates) {
        if (this.tower(gt.id)) continue;
        const q = webToLocal(gt.frame, nx, nz);
        if (gt.rects.some((r) => q.u > r[0] && q.u < r[2] && q.v > r[1] && q.v < r[3])) return false;
      }
    }
    for (const r of this.towers.values()) {
      const ti = r.ti;
      // PR-E: on a parking deck (floors 1-5) the tower core (lobby rect) is the interior's: in only through a deck exit
      if (ti && ti.ready && pos.h > 3 && pos.h < ti.data.consts.lobbyTop + 24) {
        // (the lobby rect and the emergency stair region)
        const q = webToLocal(ti.data.frame, nx, nz), Rs = ti._podRects || (ti._podRects = lobbyRects(ti.data, 'pod')), M = 0.7;
        const inR = (m) => Rs.some((Lr) => q.u > Lr[0] - m && q.u < Lr[2] + m && q.v > Lr[1] - m && q.v < Lr[3] + m);
        if (inR(M)) {
          const k = ti.levelIndexAt(pos.h), lv = ti.data.levels[k];
          if (lv.plan === 'pod' && Math.abs(lv.y - pos.h) < 0.4) {
            if (inExit(ti.data, lv.n, q.u, q.v)) {
              const h = standAt(ti, k, q.u, q.v, lv.y);
              if (h === h) { this.in = ti; pos.x = nx; pos.z = nz; pos.h = h; return true; }
            } else if (inR(0)) return false;
          }
        }
      }
      const info = ti ? passageInfo(ti.data) : null;
      if (!info || pos.h > 3) continue;
      const q = webToLocal(ti.data.frame, nx, nz);
      const g = ti.plans.gnd.grid;
      // a CAD ground plan draws its lobby wall and the podium columns out on the street level too: they block there
      const sm = cadSolidMask(ti);
      if (sm && hitsMask(sm, q.u, q.v, STREET_R)) return false;
      const c = cellVal(g, q.u, q.v);
      if (c === PASSAGE) return false;   // never into the passage sideways from the street
      if (c !== APRON) {
        // keep the body out of the passage walls too
        for (const [du, dv] of AXIS) {
          if (cellVal(g, q.u + du * PASS_PROBE, q.v + dv * PASS_PROBE) === PASSAGE) return false;
        }
        continue;
      }
      const h = standAt(ti, gIndex(ti.data), q.u, q.v, pos.h);   // NaN until the body fits inside the apron; the street move below applies until then
      if (h === h) { this.in = ti; pos.x = nx; pos.z = nz; pos.h = h; return true; }
    }
    const h = ground.standAt(nx, nz, pos.h, pos.x, pos.z);
    if (h === h) { pos.x = nx; pos.z = nz; pos.h = h; return true; }
    return false;
  }

  /** True when the walker's current spot is standable for whichever system holds it. */
  valid(pos, ground) {
    if (this.bridge) return onDeck(this.bridge, pos.x, pos.z);
    const ti = this.in;
    if (ti && this.ride) { const q = webToLocal(ti.data.frame, pos.x, pos.z); const l = liftLocal(this.ride.s, q.u, q.v); return inCar(this.ride.s, l.d, l.w); }
    if (ti) {
      const q = webToLocal(ti.data.frame, pos.x, pos.z);
      const h = standAt(ti, ti.levelIndexAt(pos.h), q.u, q.v, pos.h);
      return h === h;
    }
    const h = ground.standAt(pos.x, pos.z, pos.h, pos.x, pos.z);
    return h === h;
  }

  /** Nearest standable spot within 1.5 m at the walker's height (spiral, 0.1 m steps): { x, z, h } or null. */
  rescue(pos, ground) {
    for (let r = 0.1; r <= 1.5; r += 0.1) {
      const n = Math.max(8, Math.round(r * 40));
      for (let i = 0; i < n; i++) {
        const t = (i / n) * Math.PI * 2;
        const p = { x: pos.x + r * Math.cos(t), z: pos.z + r * Math.sin(t), h: pos.h };
        if (this.valid(p, ground)) {
          if (this.in) {
            const q = webToLocal(this.in.data.frame, p.x, p.z);
            p.h = standAt(this.in, this.in.levelIndexAt(pos.h), q.u, q.v, pos.h);
          } else if (!this.bridge) p.h = ground.standAt(p.x, p.z, pos.h, p.x, p.z);
          return p;
        }
      }
    }
    return null;
  }

  /** One small move on a bridge deck: rails along the long sides, a tower's Connect floor at each end. */
  stepBridge(pos, nx, nz) {
    const dk = this.bridge;
    const { s } = deckCoord(dk, nx, nz);
    for (let end = 0; end < 2; end++) {
      if (end === 0 ? s > DECK_IN : s < dk.L - DECK_IN) continue;
      const ti = this.tower(dk.link[end]);
      if (!ti) continue;
      const k = ti.levelIndexAt(dk.y);
      const q = webToLocal(ti.data.frame, nx, nz);
      const h = standAt(ti, k, q.u, q.v, pos.h);
      if (h === h) { this.bridge = null; this.in = ti; pos.x = nx; pos.z = nz; pos.h = h; return true; }
    }
    if (!onDeck(dk, nx, nz)) return false;
    pos.x = nx; pos.z = nz; pos.h = dk.y;
    return true;
  }

  /** HUD text for the walker's level, '' on the street. */
  label(pos, ground) {
    if (this.bridge) {
      const [a, b] = this.bridge.link;
      return `Sky bridge · ${TOWER_HULLS[a].name} – ${TOWER_HULLS[b].name}`;
    }
    const ti = this.in;
    if (!ti) return ground ? podiumLabel(pos, ground) : '';
    const L = ti.data.levels;
    const lc = this.liftCar;
    if (lc && ti.lifts && ti.lifts.cars.includes(lc)) {
      const tag = lc.tag.split('|');
      const arrow = tag[1] === '1' ? ' ▲' : tag[1] === '-1' ? ' ▼' : '';
      return `${lc.s.name} · ${tag[0] === 'G' ? 'Ground' : tag[0]}${arrow} · ${ti.name}`;
    }
    if (this.stairK >= 0 && this.stairK + 1 < L.length) {
      const nm = (n) => (n === 'R' ? 'Roof' : String(n));
      return `Stairs · ${nm(L[this.stairK].n)}–${nm(L[this.stairK + 1].n)} · ${ti.name}`;
    }
    const n = L[ti.levelIndexAt(pos.h)].n;
    const pl = L[ti.levelIndexAt(pos.h)].plan;
    const f = n === 'G' ? 'Ground' : n === 'R' ? 'Roof' : n === 20 ? 'Floor 20 · Connect' : pl === 'bas' ? `Basement ${String(n)[1]}` : pl === 'pod' ? `Floor ${n} · Parking` : `Floor ${n}`;
    return `${f} · ${ti.name}`;
  }

  setVisible(on) {
    this.root.visible = on;
    if (!on) { CUT.uCutN.value = 0; this.cutId = null; this.in = null; this.bridge = null; this.stairK = -1; this.stairs = false; this.rampH = NaN; }
    else this.updateCut(true);
    this.host.requestRender();
  }
}

/** Bridge deck with its axis: s along a -> b (0..L), c across (+-w/2). */
function prepDeck(d) {
  const dx = d.b[0] - d.a[0], dz = d.b[1] - d.a[1];
  const L = Math.hypot(dx, dz);
  return { ...d, L, tx: dx / L, tz: dz / L };
}
function deckCoord(dk, x, z) {
  const px = x - dk.a[0], pz = z - dk.a[1];
  return { s: px * dk.tx + pz * dk.tz, c: -px * dk.tz + pz * dk.tx };
}
function onDeck(dk, x, z) {
  const { s, c } = deckCoord(dk, x, z);
  return s >= -DECK_IN && s <= dk.L + DECK_IN && Math.abs(c) <= dk.w / 2 - RAIL;
}

/** 'Podium · Ground hall', 'Podium · Parking P3', 'Podium · Garden court' or '' on the open street. */
function podiumLabel(pos, ground) {
  const pod = ground.podium;
  if (!pod || ground.podiumCell(pos.x, pos.z) < 0) return '';
  const { covered } = ground.surface(pos.x, pos.z, pos.h);
  if (pos.h < 2.5) return covered ? 'Podium · Ground hall' : '';
  if (pos.h > 29) return 'Podium · Garden court';
  const p = Math.max(1, Math.min(5, Math.round((pos.h - 8) / 4.9) + 1));
  return `Podium · Parking P${p}${covered ? '' : ' (open deck)'}`;
}
