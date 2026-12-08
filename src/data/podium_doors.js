// Openings into and inside the podium for Walk mode (web metres). Hand-maintained, shared by the runtime
// (src/walk/podium.js: permanent CUT boxes that discard the GLB door leaves / wall there) and the podium walk-data
// generator (tools/podium/build_podium.mjs: clears the occupancy and, where `floor` is set, lays a walkable threshold).
// Each opening is an oriented box: centre (x, z), width w along the local x axis, depth d along local z, rotated by
// `a` radians about +Y (three.js convention: local x maps to (cos a, -sin a) in web x/z), from y0 to y1.
// PR-4 `leaf` (src/walk/podium-doors.js): the door hung in the opening, as a door-leaf record (tools/interior/FORMAT.md
// `leaves`) on the line from local x = -w/2 to +w/2: hinge (0 / 1 / 2 = a pair), side (+1 = local +z), type, open (deg);
// `auto` opens it when the walker comes near. The louvre openings have no leaf.
export const PODIUM_DOORS = [
  // 'Ambiance Events' glass doors, south street
  // a pair of automatic sliding glass leaves on the hall side (-z), parting from the middle
  { x: -19.6, z: 58.95, w: 3.6, d: 0.7, a: 0, y0: 1.15, y1: 3.7, leaf: { hinge: 2, side: -1, type: 'glass', auto: true } },
  // louvre screen: Ambiance hall -> main podium hall (two openings)
  { x: -25.9, z: 45.55, w: 2.6, d: 1.1, a: 0, y0: 1.15, y1: 3.7 },
  { x: -1.9, z: 45.55, w: 2.6, d: 1.1, a: 0, y0: 1.15, y1: 3.7 },
  // pedestrian door from the ground hall (1.22 m) onto the east car ramp (about 1.0 m here), through the 0.16 m
  // diagonal ramp wall (inner face (19.96, -7.95)-(31.63, -27.16)), clear of the louvre pillar at s 28.1-29.4.
  // The ramp climbs to every parking deck (P1 8.1 m ... P5 28 m) and the roof garden.
  // a steel service door, hinged at the -x jamb, swinging into the hall (-z)
  { x: 26.78, z: -19.02, w: 1.2, d: 0.45, a: 1.025, y0: 1.25, y1: 3.4, floor: 1.22, leaf: { hinge: 0, side: -1, type: 'service', open: 90 } },
];
