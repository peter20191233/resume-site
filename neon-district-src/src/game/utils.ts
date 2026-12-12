import * as THREE from "three";
import type { Blocker } from "./types";

export function mulberry32(seed: number): () => number {
  return () => {
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
export function clamp(v: number, lo: number, hi: number): number { return v < lo ? lo : v > hi ? hi : v; }
export function lerpAngle(a: number, b: number, t: number): number {
  let d = (b - a + Math.PI) % (Math.PI * 2) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
export function distanceXZ(a: THREE.Vector3, b: THREE.Vector3): number { return Math.hypot(a.x - b.x, a.z - b.z); }
export function resolveCircle(position: THREE.Vector3, radius: number, blockers: readonly Blocker[], half: number): boolean {
  let hit = false;
  const oldX = position.x, oldZ = position.z;
  position.x = clamp(position.x, -half, half); position.z = clamp(position.z, -half, half);
  if (oldX !== position.x || oldZ !== position.z) hit = true;
  for (const b of blockers) {
    const nx = clamp(position.x, b.minX, b.maxX), nz = clamp(position.z, b.minZ, b.maxZ);
    const dx = position.x - nx, dz = position.z - nz, d2 = dx * dx + dz * dz;
    if (d2 < radius * radius) {
      hit = true;
      if (d2 > 0.000001) {
        const d = Math.sqrt(d2), push = radius - d;
        position.x += dx / d * push; position.z += dz / d * push;
      } else {
        const left = Math.abs(position.x - b.minX), right = Math.abs(b.maxX - position.x);
        const top = Math.abs(position.z - b.minZ), bottom = Math.abs(b.maxZ - position.z);
        const m = Math.min(left, right, top, bottom);
        if (m === left) position.x = b.minX - radius;
        else if (m === right) position.x = b.maxX + radius;
        else if (m === top) position.z = b.minZ - radius;
        else position.z = b.maxZ + radius;
      }
    }
  }
  return hit;
}
export function rayBlockers(origin: THREE.Vector3, direction: THREE.Vector3, maxDistance: number, blockers: readonly Blocker[]): number {
  let nearest = maxDistance;
  for (const b of blockers) {
    let tmin = 0, tmax = nearest;
    if (Math.abs(direction.x) < 1e-7) { if (origin.x < b.minX || origin.x > b.maxX) continue; }
    else {
      let t1 = (b.minX - origin.x) / direction.x, t2 = (b.maxX - origin.x) / direction.x;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmin > tmax) continue;
    }
    if (Math.abs(direction.z) < 1e-7) { if (origin.z < b.minZ || origin.z > b.maxZ) continue; }
    else {
      let t1 = (b.minZ - origin.z) / direction.z, t2 = (b.maxZ - origin.z) / direction.z;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmin > tmax) continue;
    }
    if (tmin >= 0 && tmin < nearest) nearest = tmin;
  }
  return nearest;
}
