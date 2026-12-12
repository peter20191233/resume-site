import * as THREE from "three";
import { APPEARANCES, type WeaponId } from "./config";
import type { CharacterRig } from "./types";

const geometryCache = new Map<string, THREE.BufferGeometry>();
function boxGeo(w: number, h: number, d: number): THREE.BoxGeometry {
  const key = `b${w},${h},${d}`;
  if (!geometryCache.has(key)) geometryCache.set(key, new THREE.BoxGeometry(w, h, d));
  return geometryCache.get(key) as THREE.BoxGeometry;
}
function mat(color: number, roughness = 0.78, metalness = 0.05): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}
function box(w: number, h: number, d: number, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(boxGeo(w, h, d), material);
  mesh.position.set(x, y, z);
  return mesh;
}

function weaponShape(id: WeaponId): THREE.Group {
  const g = new THREE.Group();
  const dark = mat(0x1b2228, 0.35, 0.7), accent = mat(id === "shotgun" ? 0x8c5a38 : 0x39454d, 0.5, 0.35);
  if (id === "pistol") {
    g.add(box(0.13, 0.15, 0.46, dark, 0, 0, -0.17), box(0.11, 0.28, 0.15, accent, 0, -0.17, 0.01));
  } else if (id === "smg") {
    g.add(box(0.17, 0.22, 0.72, dark, 0, 0, -0.27), box(0.12, 0.38, 0.17, accent, 0, -0.24, -0.10));
    g.add(box(0.07, 0.07, 0.42, dark, 0, 0.02, -0.82), box(0.10, 0.20, 0.32, accent, 0, 0.02, 0.25));
  } else {
    g.add(box(0.15, 0.17, 1.12, dark, 0, 0, -0.40), box(0.14, 0.18, 0.62, accent, 0, -0.04, 0.37));
    g.add(box(0.11, 0.11, 0.50, accent, 0, -0.13, -0.52));
  }
  return g;
}

export function createCharacter(appearance = 0, police = false, armed = true): CharacterRig {
  const root = new THREE.Group();
  const jacket = mat(0x333333), shirt = mat(0x222222), pants = mat(0x181c24), skin = mat(0xd9a077), hair = mat(0x201814);
  const torso = box(0.58, 0.68, 0.34, jacket, 0, 1.22, 0);
  const chest = box(0.34, 0.42, 0.355, shirt, 0, 1.19, -0.005);
  const head = box(0.37, 0.40, 0.35, skin, 0, 1.76, 0);
  const hairMesh = box(0.39, 0.12, 0.37, hair, 0, 1.99, 0.01);
  const neck = box(0.17, 0.14, 0.17, skin, 0, 1.51, 0);
  root.add(torso, head, hairMesh);
  if (armed) root.add(chest, neck);
  const makeArm = (x: number): THREE.Group => {
    const pivot = new THREE.Group(); pivot.position.set(x, 1.43, 0);
    pivot.add(box(0.19, 0.57, 0.21, jacket, 0, -0.25, 0));
    if (armed) pivot.add(box(0.16, 0.16, 0.17, skin, 0, -0.57, 0));
    root.add(pivot); return pivot;
  };
  const makeLeg = (x: number): THREE.Group => {
    const pivot = new THREE.Group(); pivot.position.set(x, 0.90, 0);
    pivot.add(box(0.23, 0.82, 0.27, pants, 0, -0.39, 0));
    if (armed) pivot.add(box(0.25, 0.15, 0.42, hair, 0, -0.75, -0.06));
    root.add(pivot); return pivot;
  };
  const leftArm = makeArm(-0.40), rightArm = makeArm(0.40);
  const leftLeg = makeLeg(-0.17), rightLeg = makeLeg(0.17);
  const gun = new THREE.Group(); gun.position.set(0.26, 1.35, -0.36);
  const weapons = [weaponShape("pistol"), weaponShape("smg"), weaponShape("shotgun")];
  for (const w of weapons) { w.visible = false; gun.add(w); }
  gun.visible = armed; root.add(gun);
  if (police) {
    const cap = box(0.43, 0.10, 0.42, mat(0x172b4a), 0, 2.03, -0.02);
    const badge = box(0.09, 0.12, 0.02, mat(0xf4c76a, 0.25, 0.65), 0.17, 1.32, -0.18);
    root.add(cap, badge);
  }
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.48, 16), new THREE.MeshBasicMaterial({ color: 0x05090c, transparent: true, opacity: 0.30, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.018; root.add(shadow);
  let lastAppearance = -1;
  const setAppearance = (index: number): void => {
    const a = APPEARANCES[index % APPEARANCES.length];
    if (police) {
      jacket.color.setHex(0x1c3555); shirt.color.setHex(0x243e5d); pants.color.setHex(0x152238); skin.color.setHex(a.skin); hair.color.setHex(0x17191c);
    } else {
      jacket.color.setHex(a.jacket); shirt.color.setHex(a.shirt); pants.color.setHex(a.pants); skin.color.setHex(a.skin); hair.color.setHex(a.hair);
    }
    lastAppearance = index;
  };
  const setWeapon = (id: WeaponId): void => {
    const index = id === "pistol" ? 0 : id === "smg" ? 1 : 2;
    weapons.forEach((w, i) => { w.visible = i === index; });
  };
  setAppearance(appearance); setWeapon("pistol");
  const animate = (time: number, speed: number, aiming: boolean): void => {
    const amount = Math.min(Math.abs(speed) / 5, 1);
    const swing = Math.sin(time * (7 + amount * 4)) * 0.68 * amount;
    leftLeg.rotation.x = swing; rightLeg.rotation.x = -swing;
    leftArm.rotation.x = aiming ? 0.95 : -swing * 0.72;
    rightArm.rotation.x = aiming ? 1.28 : swing * 0.72;
    rightArm.rotation.z = aiming ? -0.17 : 0;
    const bob = Math.abs(Math.sin(time * 9)) * 0.025 * amount;
    torso.position.y = 1.22 + bob; head.position.y = 1.76 + bob;
    gun.position.y = 1.35 + bob;
  };
  root.userData.appearance = () => lastAppearance;
  return { root, torso, head, leftArm, rightArm, leftLeg, rightLeg, gun, setAppearance, setWeapon, animate };
}

export function createSimpleCar(color: number, police = false): THREE.Group {
  const root = new THREE.Group();
  const paint = mat(police ? 0xe2e5e4 : color, 0.34, 0.48);
  const dark = mat(0x111820, 0.26, 0.62), glass = mat(0x274653, 0.16, 0.58);
  const rubber = mat(0x111315, 0.96, 0), chrome = mat(0x859199, 0.25, 0.8);
  const body = box(1.82, 0.44, 3.85, paint, 0, 0.58, 0);
  const hood = box(1.70, 0.20, 1.10, paint, 0, 0.86, -1.25);
  const cabin = box(1.55, 0.58, 1.82, glass, 0, 1.08, 0.24);
  const roof = box(1.48, 0.10, 1.10, paint, 0, 1.41, 0.27);
  const rearTrim = box(1.55, 0.17, 0.10, paint, 0, 0.91, 1.14);
  const frontTrim = box(1.55, 0.15, 0.10, paint, 0, 0.92, -0.68);
  const bumper = box(1.84, 0.14, 0.16, chrome, 0, 0.43, -1.96);
  root.add(body, hood, cabin, roof, rearTrim, frontTrim, bumper);
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.22, 12);
  for (const x of [-0.93, 0.93]) for (const z of [-1.25, 1.24]) {
    const wheel = new THREE.Mesh(wheelGeo, rubber); wheel.rotation.z = Math.PI / 2; wheel.position.set(x, 0.40, z); root.add(wheel);
  }
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffe6ae, emissive: 0xffc766, emissiveIntensity: 2.2 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xff3b43, emissive: 0xff2038, emissiveIntensity: 1.7 });
  root.add(box(0.50, 0.14, 0.05, headMat, -0.51, 0.68, -1.95), box(0.50, 0.14, 0.05, headMat, 0.51, 0.68, -1.95));
  root.add(box(0.50, 0.13, 0.05, tailMat, -0.51, 0.68, 1.95), box(0.50, 0.13, 0.05, tailMat, 0.51, 0.68, 1.95));
  if (police) {
    root.add(box(1.83, 0.30, 1.10, dark, 0, 0.61, 0.50));
    const red = new THREE.MeshStandardMaterial({ color: 0xff334d, emissive: 0xff1738, emissiveIntensity: 3 });
    const blue = new THREE.MeshStandardMaterial({ color: 0x36a8ff, emissive: 0x167cff, emissiveIntensity: 3 });
    root.add(box(0.54, 0.12, 0.22, red, -0.30, 1.57, 0.18), box(0.54, 0.12, 0.22, blue, 0.30, 1.57, 0.18));
  }
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 4.3), new THREE.MeshBasicMaterial({ color: 0x05080b, transparent: true, opacity: 0.32, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.025; root.add(shadow);
  root.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = false; o.receiveShadow = false; } });
  return root;
}
