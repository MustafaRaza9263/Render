import * as THREE from 'three';
import { detailMaps, detail, useEnv, onNight } from './surface.js';

// Plain interior finishes. Shared by every tower interior; created once, never disposed.
let MATS = null;

export function interiorMaterials() {
  if (MATS) return MATS;
  // Generated finishes sit 2-5 cm off the exterior GLB faces (build.js); the small polygon offset settles any face that
  // still meets a GLB face in the same plane (a DWG line strip on a facade panel), so the GLB face wins and nothing flickers.
  const std = (p) => new THREE.MeshStandardMaterial({ polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2, ...p });
  // PR-D: PBR finishes with procedural detail (surface.js): fine-peel paint and gypsum, speckled porcelain, limestone
  // corridors, terrazzo lobby, walnut veneer, brushed steel, concrete stair soffits; all pick up the indoor environment probe.
  const D = detailMaps();
  const v2 = (k) => new THREE.Vector2(k, k);
  const paint = (p, env = 0.85) => useEnv(detail(std({ roughness: 1, metalness: 0, normalMap: D.paintN, normalScale: v2(0.2), roughnessMap: D.paintR, ...p }), { nor: 0.5, rough: 2.3 }), env);
  const steel = (p, env = 1) => useEnv(detail(std({ metalness: 0.85, roughness: 0.42, normalMap: D.brushN, normalScale: v2(0.02), roughnessMap: D.brushR, ...p }), { nor: 0.12, rough: 0.12 }), env);
  MATS = {
    wall: paint({ name: 'in_wall', color: '#e6e4df' }),
    floor: useEnv(detail(tiled(std({ name: 'in_floor', color: '#dcd9d3', roughness: 0.34, metalness: 0, map: D.speckle, roughnessMap: D.polishR }), 0.6), { map: 0.6, rough: 1.7 }), 1),
    ceil: paint({ name: 'in_ceiling', color: '#f0efeb', normalScale: v2(0.08), emissive: '#fffaf2', emissiveIntensity: 0.04 }, 0.95),
    col: paint({ name: 'in_column', color: '#e2e0db' }),
    frame: useEnv(detail(std({ name: 'in_door_frame', color: '#8e6c52', roughness: 0.48, metalness: 0, map: D.wood, normalMap: D.woodN, normalScale: v2(0.2) }), { map: 0.9, nor: 0.9 }), 0.8),
    liftDoor: steel({ name: 'in_lift_door', color: '#b3b7bb' }),
    // stairs: stone treads and landings (tile grid on faces pointing up only), exposed concrete soffits, stone risers/stringers
    stair: useEnv(detail(tiled(std({ polygonOffset: false, name: 'in_stair', color: '#d8d4cc', roughness: 0.72, metalness: 0, map: D.concrete, normalMap: D.concreteN, normalScale: v2(0.08) }), 0.3, '#cbc9c4'), { map: 1.8, nor: 1.4 }), 0.8),
    rail: steel({ polygonOffset: false, name: 'in_rail', color: '#a2a8ad', roughness: 0.34, metalness: 0.8 }),
    // PR-6 hall finishes (hall.js): porcelain corridor tiles / lobby stone with a border band (vertex colours), polished
    // stone slabs in the ground lobby, a gypsum dropped ceiling, painted / veneer trims (vertex colours), emissive light
    // fixtures, stone cladding on the lift landing walls, brushed steel (sign plates, downlight rims, sprinklers, rods)
    hallFloor: useEnv(detail(tiled(std({ name: 'in_hall_floor', color: '#ffffff', vertexColors: true, roughness: 0.3, metalness: 0, map: D.stone, roughnessMap: D.polishR }), 0.8), { map: 1.6, rough: 2.1 }), 1),
    lobbyFloor: useEnv(detail(tiled(std({ name: 'in_lobby_floor', color: '#ffffff', vertexColors: true, roughness: 0.17, metalness: 0, map: D.terrazzo, roughnessMap: D.polishR }), 1.2), { map: 1.1, rough: 3 }), 1.1),
    hallCeil: paint({ name: 'in_hall_ceiling', color: '#f4f3ef', normalScale: v2(0.08), emissive: '#fffaf2', emissiveIntensity: 0.04 }, 0.95),
    trim: paint({ polygonOffset: false, name: 'in_trim', color: '#ffffff', vertexColors: true, roughness: 0.6, normalScale: v2(0.1) }, 0.8),
    fixture: new THREE.MeshStandardMaterial({ name: 'in_fixture', color: '#fffaf0', roughness: 0.4, metalness: 0, emissive: '#fff1de', emissiveIntensity: 2.2 }),
    feature: useEnv(detail(paneled(std({ polygonOffset: false, name: 'in_feature', color: '#ffffff', vertexColors: true, roughness: 0.3, metalness: 0, map: D.stone, roughnessMap: D.polishR }), 1.2, 0.6), { map: 1.3, rough: 2 }), 1),
    metal: steel({ name: 'in_metal', color: '#c4c7c9', roughness: 0.3 }),
    glass: new THREE.MeshStandardMaterial({
      name: 'in_glass', color: 0x9fb8c8, transparent: true, opacity: 0.25,
      roughness: 0.05, metalness: 0, depthWrite: false, side: THREE.DoubleSide,
    }),
  };
  // CAD wall and column faces sit on the GLB facade. The offset lets the facade win where they are coplanar.
  for (const key of ['wall', 'col']) {
    MATS[key].polygonOffset = true;
    MATS[key].polygonOffsetFactor = 1;
    MATS[key].polygonOffsetUnits = 1;
  }
  // fixtures: always on (common areas), brighter and warmer at night; gypsum ceilings catch a little more spill
  const day = new THREE.Color('#fff4e6'), night = new THREE.Color('#ffe2bd');
  onNight((n) => {
    MATS.fixture.emissive.copy(day).lerp(night, n);
    MATS.fixture.emissiveIntensity = 2.2 + 1.8 * n;
    MATS.ceil.emissiveIntensity = MATS.hallCeil.emissiveIntensity = 0.04 + 0.03 * n;
  });
  return MATS;
}

/**
 * Floor tiles without a texture: grout lines every `size` metres in tower-local XZ (so tiles line up across merged boxes
 * and instanced levels, and run square to the tower's walls; PR-6, was world XZ), with a slight per-tile shade so the floor
 * reads as stone tiles. Faces pointing up only
 * (normal.y > 0.9); with `under` set, faces pointing down (soffits, slab undersides) take that plain plaster colour.
 * Instances and towers only translate / turn about Y, so the object-space normal.y is the world one.
 */
function tiled(mat, size, under = null) {
  const uc = new THREE.Color(under || '#ffffff');
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTile = { value: size };
    sh.uniforms.uUnder = { value: uc };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTileW;\nvarying float vTileUp;')
      .replace('#include <project_vertex>', `#include <project_vertex>
      vec4 _tw = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        _tw = instanceMatrix * _tw;
      #endif
      vTileW = _tw.xyz;
      vTileUp = normal.y;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTileW;\nvarying float vTileUp;\nuniform float uTile;\nuniform vec3 uUnder;\nfloat gGrout;')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, 0.85, gGrout);`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      gGrout = 0.0;
      if (vTileUp > 0.9) {
        vec2 tq = vTileW.xz / uTile;
        vec2 tf = abs(fract(tq) - 0.5);
        float grout = smoothstep(0.485, 0.497, max(tf.x, tf.y));
        vec2 id = floor(tq);
        float shade = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
        gGrout = grout;
        diffuseColor.rgb *= (0.95 + 0.07 * shade) * (1.0 - 0.32 * grout);
      }${under ? `
      else if (vTileUp < -0.3) diffuseColor.rgb *= uUnder / max(diffuse, vec3(0.01));` : ''}`);
  };
  mat.customProgramCacheKey = () => `tile${size}|${under || ''}`;
  return mat;
}

/**
 * PR-6 wall cladding without a texture: stone panels w x h on vertical faces (running along the face, from the tower-local
 * position and normal), thin joints and a per-panel shade with a soft vein. Instances only translate.
 */
function paneled(mat, w, h) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uPanel = { value: new THREE.Vector2(w, h) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPanW;\nvarying vec3 vPanN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
      vec4 _pw = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        _pw = instanceMatrix * _pw;
      #endif
      vPanW = _pw.xyz;
      vPanN = normal;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPanW;\nvarying vec3 vPanN;\nuniform vec2 uPanel;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      if (abs(vPanN.y) < 0.5) {
        vec2 tn = normalize(vec2(-vPanN.z, vPanN.x));
        vec2 q = vec2(dot(vPanW.xz, tn), vPanW.y) / uPanel;
        vec2 f = abs(fract(q) - 0.5);
        float joint = smoothstep(0.488, 0.497, max(f.x * 1.0, f.y));
        vec2 id = floor(q);
        float shade = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
        float vein = 0.5 + 0.5 * sin(q.x * 9.0 + q.y * 3.0 + sin(q.y * 7.0 + shade * 6.0) * 1.6);
        diffuseColor.rgb *= (0.93 + 0.1 * shade - 0.05 * vein * vein) * (1.0 - 0.35 * joint);
      }`);
  };
  mat.customProgramCacheKey = () => `panel${w}x${h}`;
  return mat;
}
