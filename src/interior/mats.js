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
  };
  return MATS;
}

/**
 * Floor tiles without a texture: grout lines every `size` metres in world XZ (so tiles line up across merged boxes
 * and instanced levels), with a slight per-tile shade so the floor reads as stone tiles. Faces pointing up only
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
      vTileW = (modelMatrix * _tw).xyz;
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
