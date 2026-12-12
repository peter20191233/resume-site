import * as THREE from "three";
import type { WeaponId } from "./config";

export interface Vec3 { x: number; y: number; z: number }

export interface CharacterRig {
  root: THREE.Group;
  torso: THREE.Mesh;
  head: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  gun: THREE.Group;
  setAppearance: (index: number) => void;
  setWeapon: (id: WeaponId) => void;
  animate: (time: number, speed: number, aiming: boolean) => void;
}

export interface Vehicle {
  id: number;
  root: THREE.Group;
  simple: THREE.Group;
  detail: THREE.Group | null;
  detailKind: "civilian" | "police";
  position: THREE.Vector3;
  yaw: number;
  speed: number;
  health: number;
  active: boolean;
  behavior: "parked" | "traffic" | "player" | "police";
  color: number;
  hitCooldown: number;
}

export interface Pedestrian {
  id: number;
  rig: CharacterRig;
  position: THREE.Vector3;
  yaw: number;
  speed: number;
  health: number;
  active: boolean;
  police: boolean;
  state: "walk" | "flee" | "chase" | "dead";
  timer: number;
  shootCooldown: number;
  respawn: number;
  axis: number;
}

export interface Tracer {
  mesh: THREE.Mesh;
  life: number;
}
export interface Particle {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
}
export interface Blocker { minX: number; maxX: number; minZ: number; maxZ: number }

export interface Snapshot {
  state: string;
  x: number; y: number; z: number;
  inVehicle: boolean;
  vehicleSpeed: number;
  weapon: WeaponId;
  appearance: number;
  health: number;
  wanted: number;
  missionStage: number;
  contracts: number;
  money: number;
  shots: number;
  hits: number;
  drawCalls: number;
  triangles: number;
  fps: number;
  entities: number;
}
