import * as THREE from "three";
import { GAME_CONFIG, PALETTE } from "./config";
import type { Blocker } from "./types";
import { mulberry32 } from "./utils";

export interface CityWorld {
  group: THREE.Group;
  blockers: Blocker[];
  garages: THREE.Vector3[];
  update: (time: number) => void;
}
interface BuildingInfo { x: number; z: number; w: number; d: number; h: number }

export function createWorld(scene: THREE.Scene): CityWorld {
  const group = new THREE.Group(); group.name = "procedural-city"; scene.add(group);
  const rng = mulberry32(0x4e454f4e);
  const blockers: Blocker[] = [], buildings: BuildingInfo[] = [], signMaterials: THREE.MeshBasicMaterial[] = [];
  const matrix = new THREE.Matrix4(), quat = new THREE.Quaternion(), scale = new THREE.Vector3(), pos = new THREE.Vector3();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(280, 280), new THREE.MeshStandardMaterial({ color: PALETTE.ground, roughness: 0.94, metalness: 0.08 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.03; group.add(ground);

  const roads = [-96, -64, -32, 0, 32, 64, 96];
  const centers = [-80, -48, -16, 16, 48, 80];
  const roadMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.055, 1), new THREE.MeshStandardMaterial({ color: PALETTE.road, roughness: 0.64, metalness: 0.22 }), roads.length * 2);
  let ri = 0;
  for (const r of roads) {
    matrix.compose(pos.set(r, 0, 0), quat.identity(), scale.set(GAME_CONFIG.ROAD_WIDTH, 1, 224)); roadMesh.setMatrixAt(ri++, matrix);
    matrix.compose(pos.set(0, 0.005, r), quat.identity(), scale.set(224, 1, GAME_CONFIG.ROAD_WIDTH)); roadMesh.setMatrixAt(ri++, matrix);
  }
  group.add(roadMesh);

  const laneTransforms: THREE.Matrix4[] = [];
  for (const r of roads) for (let p = -104; p <= 104; p += 8) {
    if (roads.some((cross) => Math.abs(p - cross) < 7)) continue;
    laneTransforms.push(new THREE.Matrix4().compose(new THREE.Vector3(r, 0.045, p), quat.identity(), new THREE.Vector3(0.13, 1, 3.4)));
    laneTransforms.push(new THREE.Matrix4().compose(new THREE.Vector3(p, 0.048, r), quat.identity(), new THREE.Vector3(3.4, 1, 0.13)));
  }
  const lanes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.025, 1), new THREE.MeshBasicMaterial({ color: PALETTE.lane, transparent: true, opacity: 0.56 }), laneTransforms.length);
  laneTransforms.forEach((m, i) => lanes.setMatrixAt(i, m)); group.add(lanes);

  const sidewalks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: PALETTE.sidewalk, roughness: 0.88 }), centers.length ** 2);
  let si = 0;
  for (const x of centers) for (const z of centers) {
    matrix.compose(pos.set(x, 0.08, z), quat.identity(), scale.set(22.5, 0.16, 22.5)); sidewalks.setMatrixAt(si++, matrix);
  }
  group.add(sidewalks);

  const buildData: BuildingInfo[] = [];
  for (let ix = 0; ix < centers.length; ix++) for (let iz = 0; iz < centers.length; iz++) {
    if ((ix * 3 + iz) % 8 === 0) continue;
    const x = centers[ix] + (rng() - 0.5) * 1.3, z = centers[iz] + (rng() - 0.5) * 1.3;
    const w = 15 + rng() * 4.8, d = 15 + rng() * 4.8, h = 8 + rng() * 25;
    const b = { x, z, w, d, h }; buildData.push(b); buildings.push(b);
    blockers.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  }
  const buildingMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.73, metalness: 0.18 }), buildData.length);
  const roofMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x303b44, roughness: 0.82, metalness: 0.28 }), buildData.length);
  const buildingColors = [0x344653, 0x4c4853, 0x5b504b, 0x2f4245, 0x4a5358, 0x3d3c49];
  buildData.forEach((b, i) => {
    matrix.compose(pos.set(b.x, b.h / 2 + 0.16, b.z), quat.identity(), scale.set(b.w, b.h, b.d)); buildingMesh.setMatrixAt(i, matrix);
    buildingMesh.setColorAt(i, new THREE.Color(buildingColors[Math.floor(rng() * buildingColors.length)]));
    matrix.compose(pos.set(b.x + b.w * 0.16, b.h + 0.52, b.z - b.d * 0.12), quat.identity(), scale.set(b.w * 0.28, 0.75, b.d * 0.26)); roofMesh.setMatrixAt(i, matrix);
  });
  group.add(buildingMesh, roofMesh);

  const windowMatrices: THREE.Matrix4[] = [], windowColors: THREE.Color[] = [];
  const windowQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
  for (const b of buildData) {
    const floors = Math.min(8, Math.floor(b.h / 3.1));
    for (let floor = 0; floor < floors; floor++) {
      const y = 2.1 + floor * 3.05;
      for (let col = -2; col <= 2; col++) {
        const offset = col * Math.min(2.5, b.w / 5.7);
        for (const side of [-1, 1]) {
          const m = new THREE.Matrix4().compose(new THREE.Vector3(b.x + offset, y, b.z + side * (b.d / 2 + 0.025)), quat.identity(), new THREE.Vector3(1, 1, 1));
          windowMatrices.push(m); windowColors.push(windowColor(rng));
        }
        const m = new THREE.Matrix4().compose(new THREE.Vector3(b.x + b.w / 2 + 0.026, y, b.z + offset), windowQuat, new THREE.Vector3(1, 1, 1));
        windowMatrices.push(m); windowColors.push(windowColor(rng));
      }
    }
  }
  const windows = new THREE.InstancedMesh(new THREE.BoxGeometry(0.92, 0.88, 0.045), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), windowMatrices.length);
  windowMatrices.forEach((m, i) => { windows.setMatrixAt(i, m); windows.setColorAt(i, windowColors[i]); }); group.add(windows);

  const signWords = ["NOVA", "24 / 7", "MOTEL", "ДИНЕР", "NIGHT", "GARAGE"];
  const signColors = ["#57f0d0", "#ff784c", "#ff536c", "#57f0d0", "#efb75e", "#ff784c"];
  for (let i = 0; i < signWords.length; i++) {
    const b = buildings[(i * 5 + 2) % buildings.length];
    const canvas = document.createElement("canvas"); canvas.width = 512; canvas.height = 128;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "rgba(8,15,22,.88)"; ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = signColors[i]; ctx.lineWidth = 5; ctx.strokeRect(7, 7, 498, 114);
    ctx.font = "700 60px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = signColors[i]; ctx.shadowColor = signColors[i]; ctx.shadowBlur = 20; ctx.fillText(signWords[i], 256, 67);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, toneMapped: false });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 1.45), material);
    sign.position.set(b.x, Math.min(b.h - 1, 4.5 + (i % 2) * 3), b.z + b.d / 2 + 0.07); group.add(sign); signMaterials.push(material);
  }

  const polePositions: THREE.Vector3[] = [];
  for (const x of centers) for (const z of centers) {
    polePositions.push(new THREE.Vector3(x - 10.4, 1.9, z - 10.4), new THREE.Vector3(x + 10.4, 1.9, z + 10.4));
  }
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.065, 0.10, 3.8, 6), new THREE.MeshStandardMaterial({ color: 0x26333b, metalness: 0.7, roughness: 0.4 }), polePositions.length);
  const bulbs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.30, 0.15, 0.30), new THREE.MeshBasicMaterial({ color: 0xffc477, toneMapped: false }), polePositions.length);
  polePositions.forEach((p, i) => {
    matrix.compose(p, quat.identity(), scale.set(1, 1, 1)); poles.setMatrixAt(i, matrix);
    matrix.compose(pos.set(p.x, 3.78, p.z), quat.identity(), scale.set(1, 1, 1)); bulbs.setMatrixAt(i, matrix);
  });
  group.add(poles, bulbs);

  const skyline = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x1d2a36, roughness: 0.9 }), 40);
  for (let i = 0; i < 40; i++) {
    const angle = i / 40 * Math.PI * 2, radius = 135 + rng() * 25, h = 18 + rng() * 42;
    matrix.compose(pos.set(Math.cos(angle) * radius, h / 2 - 0.1, Math.sin(angle) * radius), quat.identity(), scale.set(10 + rng() * 12, h, 10 + rng() * 12)); skyline.setMatrixAt(i, matrix);
  }
  group.add(skyline);

  const garages = [new THREE.Vector3(0, 0.08, 64), new THREE.Vector3(-64, 0.08, -32), new THREE.Vector3(64, 0.08, 32)];
  const update = (time: number): void => {
    for (let i = 0; i < signMaterials.length; i++) signMaterials[i].opacity = 0.84 + Math.sin(time * 2.1 + i * 1.7) * 0.12;
  };
  return { group, blockers, garages, update };
}
function windowColor(rng: () => number): THREE.Color {
  const r = rng();
  if (r < 0.40) return new THREE.Color(0x26353e);
  if (r < 0.76) return new THREE.Color(0xb88a56);
  if (r < 0.92) return new THREE.Color(0x5c9b98);
  return new THREE.Color(0xd16c58);
}
