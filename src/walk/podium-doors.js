import * as THREE from 'three';
import { PODIUM_DOORS } from '../data/podium_doors.js';
import { PlanDoors, LEAF_Y1, easeDoor } from '../interior/doors.js';

// PR-4: leaves in the podium openings that have a `leaf` (src/data/podium_doors.js): the 'Ambiance Events' street
// glass doors (a pair of automatic sliders that part when the walker comes near) and the steel door from the ground
// hall onto the east car ramp (E to open). Each door is a one-door PlanDoors in its own group at the opening's centre,
// turned by `a`, local x along the width, z across; the leaves are stretched up to the opening's cut-box top.

const AUTO_NEAR = 2.4;   // automatic doors open when the walker's centre comes this close (m) ...
const AUTO_FAR = 3.0;    // ... and close again beyond this
const H_TOL = 1.4;       // a door acts on walkers within this of its floor height

export class PodiumDoors {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'PodiumDoors';
    this.items = [];
    for (const d of PODIUM_DOORS) {
      if (!d.leaf) continue;
      const floor = d.floor ?? 1.22;
      const g = new THREE.Group();
      g.position.set(d.x, floor, d.z);
      g.rotation.y = d.a;
      g.scale.y = (d.y1 - floor) / LEAF_Y1;
      this.group.add(g);
      const half = Math.round(d.w * 50);
      const plan = { doors: [[-half, 0, half, 0]], leaves: [[d.leaf.hinge, d.leaf.side, d.leaf.type, d.leaf.open || 90]] };
      const pd = new PlanDoors(plan, null, [0], [0], g, `podium_${this.items.length}`);
      pd.write([0]);
      this.items.push({ d, floor, pd, dr: pd.defs[0], auto: !!d.leaf.auto, c: Math.cos(d.a), s: Math.sin(d.a) });
    }
    scene.add(this.group);
  }

  set visible(on) { this.group.visible = on; }

  /** Web (x, z) -> the door's local (x along the width, z across). */
  local(it, x, z) {
    const dx = x - it.d.x, dz = z - it.d.z;
    return { u: dx * it.c - dz * it.s, v: dx * it.s + dz * it.c };
  }

  /** ground.js blocker: true when a leaf that is not fully open overlaps a body of radius r at web (x, z), height h. */
  blocks(x, z, h, r) {
    for (const it of this.items) {
      if (Math.abs(h - it.floor) > H_TOL) continue;
      const q = this.local(it, x, z);
      if (Math.abs(q.u) > it.d.w + 1 || Math.abs(q.v) > it.d.w + 1) continue;
      if (it.pd.blocks(0, q.u, q.v, r)) return true;
    }
    return false;
  }

  /**
   * Automatic doors follow the walker; every moving leaf advances (stopping short of the walker's body). Returns
   * { moved, events: [{ it, opening }] } for the door sounds.
   */
  step(dt, pos, r) {
    let moved = false;
    const events = [];
    this.push = null;   // web [dx, dz] nudge for the walker in the path of a swinging leaf
    for (const it of this.items) {
      const q = this.local(it, pos.x, pos.z);
      const near = Math.abs(pos.h - it.floor) < H_TOL;
      if (it.auto) {
        const d = Math.hypot(q.u, q.v);
        const want = near && d < AUTO_NEAR ? 1 : !near || d > AUTO_FAR ? 0 : -1;
        if (want >= 0) {
          const cur = it.pd.anim.get(`0:${it.dr.i}`);
          const target = cur ? cur.target : it.pd.frac(0, it.dr);
          if (target !== want) { it.pd.set(0, it.dr, want); events.push({ it, opening: want === 1 }); }
        }
      }
      if (it.pd.step(dt, near ? { li: 0, u: q.u, v: q.v, r } : null)) { moved = true; it.pd.write([0]); }
      if (it.pd.push) { const [du, dv] = it.pd.push; this.push = [du * it.c + dv * it.s, -du * it.s + dv * it.c]; }
    }
    return { moved, events };
  }

  get busy() { return this.items.some((it) => it.pd.busy); }

  /** The non-automatic door the walker faces: { it, dr, d } or null. fx, fz = view forward in web XZ. */
  focus(pos, fx, fz) {
    let best = null;
    for (const it of this.items) {
      if (it.auto || Math.abs(pos.h - it.floor) > H_TOL) continue;
      const q = this.local(it, pos.x, pos.z);
      const f = { u: fx * it.c - fz * it.s, v: fx * it.s + fz * it.c };
      const hit = it.pd.focus(0, q.u, q.v, f.u, f.v, null);
      if (hit && (!best || hit.d < best.d)) best = { it, dr: hit.dr, d: hit.d };
    }
    return best;
  }

  /** E on a focused podium door. Returns true when it now opens. */
  toggle(f) { return f.it.pd.toggle(0, f.dr) === 1; }

  /** Displayed open fraction of a door item (tests). */
  openOf(it) { return easeDoor(it.pd.frac(0, it.dr)); }
}
