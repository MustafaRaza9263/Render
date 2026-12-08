import * as THREE from 'three';

// Plain interior finishes. Shared by every tower interior; created once, never disposed.
let MATS = null;

export function interiorMaterials() {
  if (MATS) return MATS;
  // Generated finishes sit 2-5 cm off the exterior GLB faces (build.js); the small polygon offset settles any face that
  // still meets a GLB face in the same plane (a DWG line strip on a facade panel), so the GLB face wins and nothing flickers.
  const std = (p) => new THREE.MeshStandardMaterial({ polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2, ...p });
  MATS = {
    wall: std({ name: 'in_wall', color: '#ebe6dd', roughness: 0.9, metalness: 0 }),
    floor: tiled(std({ name: 'in_floor', color: '#d6d0c6', roughness: 0.42, metalness: 0 }), 0.6),
    ceil: std({ name: 'in_ceiling', color: '#f3f0ea', roughness: 0.95, metalness: 0, emissive: '#fff4e2', emissiveIntensity: 0.12 }),
    col: std({ name: 'in_column', color: '#d9d4cb', roughness: 0.85, metalness: 0 }),
    frame: std({ name: 'in_door_frame', color: '#8a7360', roughness: 0.6, metalness: 0 }),
    liftDoor: std({ name: 'in_lift_door', color: '#a9adb1', roughness: 0.32, metalness: 0.85 }),
    // stairs: stone treads and landings (tile grid on faces pointing up only), plaster soffits, stone risers/stringers
    stair: tiled(std({ polygonOffset: false, name: 'in_stair', color: '#cdc7bc', roughness: 0.8, metalness: 0 }), 0.3, '#ebe6dd'),
    rail: std({ polygonOffset: false, name: 'in_rail', color: '#8d9399', roughness: 0.38, metalness: 0.75 }),
    // PR-6 hall finishes (hall.js): porcelain corridor tiles / lobby stone with a border band (vertex colours), polished
    // stone slabs in the ground lobby, a gypsum dropped ceiling, painted / veneer trims (vertex colours), emissive light
    // fixtures, stone cladding on the lift landing walls, brushed steel (sign plates, downlight rims, sprinklers, rods)
    hallFloor: tiled(std({ name: 'in_hall_floor', color: '#ffffff', vertexColors: true, roughness: 0.3, metalness: 0 }), 0.8),
    lobbyFloor: tiled(std({ name: 'in_lobby_floor', color: '#ffffff', vertexColors: true, roughness: 0.18, metalness: 0 }), 1.2),
    hallCeil: std({ name: 'in_hall_ceiling', color: '#f6f4ef', roughness: 0.92, metalness: 0, emissive: '#fff4e2', emissiveIntensity: 0.1 }),
    trim: std({ polygonOffset: false, name: 'in_trim', color: '#ffffff', vertexColors: true, roughness: 0.55, metalness: 0 }),
    fixture: new THREE.MeshStandardMaterial({ name: 'in_fixture', color: '#fffaf0', roughness: 0.4, metalness: 0, emissive: '#ffe9c8', emissiveIntensity: 2.2 }),
    feature: paneled(std({ polygonOffset: false, name: 'in_feature', color: '#ffffff', vertexColors: true, roughness: 0.35, metalness: 0 }), 1.2, 0.6),
    metal: new THREE.MeshStandardMaterial({ name: 'in_metal', color: '#c4c7c9', roughness: 0.3, metalness: 0.85 }),
  };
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
      .replace('#include <common>', '#include <common>\nvarying vec3 vTileW;\nvarying float vTileUp;\nuniform float uTile;\nuniform vec3 uUnder;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      if (vTileUp > 0.9) {
        vec2 tq = vTileW.xz / uTile;
        vec2 tf = abs(fract(tq) - 0.5);
        float grout = smoothstep(0.485, 0.497, max(tf.x, tf.y));
        vec2 id = floor(tq);
        float shade = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
        diffuseColor.rgb *= (0.95 + 0.07 * shade) * (1.0 - 0.28 * grout);
      }${under ? `
      else if (vTileUp < -0.3) diffuseColor.rgb = uUnder;` : ''}`);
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
