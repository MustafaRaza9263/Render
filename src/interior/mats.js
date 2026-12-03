import * as THREE from 'three';

// Plain interior finishes. Shared by every tower interior; created once, never disposed.
let MATS = null;

export function interiorMaterials() {
  if (MATS) return MATS;
  const std = (p) => new THREE.MeshStandardMaterial(p);
  MATS = {
    wall: std({ name: 'in_wall', color: '#ebe6dd', roughness: 0.9, metalness: 0 }),
    floor: std({ name: 'in_floor', color: '#d6d0c6', roughness: 0.42, metalness: 0 }),
    ceil: std({ name: 'in_ceiling', color: '#f3f0ea', roughness: 0.95, metalness: 0, emissive: '#fff4e2', emissiveIntensity: 0.12 }),
    col: std({ name: 'in_column', color: '#d9d4cb', roughness: 0.85, metalness: 0 }),
    liftDoor: std({ name: 'in_lift_door', color: '#a9adb1', roughness: 0.32, metalness: 0.85 }),
    stair: std({ name: 'in_stair', color: '#cdc7bc', roughness: 0.8, metalness: 0 }),
    rail: std({ name: 'in_rail', color: '#3b3f44', roughness: 0.35, metalness: 0.7 }),
  };
  return MATS;
}
