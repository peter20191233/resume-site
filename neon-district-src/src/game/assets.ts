import * as THREE from "three";

export interface DetailedCarAsset {
  kind: "civilian" | "police";
  template: THREE.Group;
  create: () => THREE.Group;
  dispose: () => void;
}

// The GitHub Pages build is intentionally self-contained and uses procedural cars.
export async function loadDetailedCar(kind: "civilian" | "police"): Promise<DetailedCarAsset> {
  throw new Error(`Detailed ${kind} car assets are not included in the lightweight Pages build`);
}
