import * as THREE from "three";
import { GAME_CONFIG, PALETTE } from "./config";
import type { Particle, Tracer } from "./types";
import { mulberry32 } from "./utils";

export class Effects {
  private tracers: Tracer[] = [];
  private particles: Particle[] = [];
  private tracerCursor = 0;
  private particleCursor = 0;
  private rng = mulberry32(0xf17e);
  private muzzle: THREE.PointLight;
  private muzzleLife = 0;
  private delta = new THREE.Vector3();
  quality = 1;
  constructor(private scene: THREE.Scene) {
    const tracerGeo = new THREE.BoxGeometry(0.022, 0.022, 1);
    for (let i = 0; i < GAME_CONFIG.MAX_TRACERS; i++) {
      const material = new THREE.MeshBasicMaterial({ color: PALETTE.orange, transparent: true, opacity: 0.9, toneMapped: false });
      const mesh = new THREE.Mesh(tracerGeo, material); mesh.visible = false; scene.add(mesh);
      this.tracers.push({ mesh, life: 0 });
    }
    const particleGeo = new THREE.BoxGeometry(0.075, 0.075, 0.075);
    for (let i = 0; i < GAME_CONFIG.MAX_PARTICLES; i++) {
      const material = new THREE.MeshBasicMaterial({ color: PALETTE.orange, transparent: true, opacity: 1, toneMapped: false });
      const mesh = new THREE.Mesh(particleGeo, material); mesh.visible = false; scene.add(mesh);
      this.particles.push({ mesh, velocity: new THREE.Vector3(), life: 0, maxLife: 1 });
    }
    this.muzzle = new THREE.PointLight(0xffa65c, 0, 7, 2); scene.add(this.muzzle);
  }
  tracer(from: THREE.Vector3, to: THREE.Vector3, color: number): void {
    const t = this.tracers[this.tracerCursor++ % this.tracers.length];
    this.delta.subVectors(to, from); const length = this.delta.length();
    if (length < 0.01) return;
    t.mesh.position.copy(from).addScaledVector(this.delta, 0.5);
    t.mesh.scale.set(1, 1, length); t.mesh.lookAt(to); t.mesh.visible = true;
    (t.mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
    (t.mesh.material as THREE.MeshBasicMaterial).opacity = 0.92; t.life = 0.085;
  }
  burst(at: THREE.Vector3, color: number, count = 8, speed = 4): void {
    const actual = Math.min(count, Math.floor(count * this.quality));
    for (let i = 0; i < actual; i++) {
      const p = this.particles[this.particleCursor++ % this.particles.length];
      p.mesh.position.copy(at); p.mesh.visible = true;
      (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 1;
      const angle = this.rng() * Math.PI * 2, radial = speed * (0.35 + this.rng() * 0.65);
      p.velocity.set(Math.cos(angle) * radial, speed * (0.15 + this.rng() * 0.65), Math.sin(angle) * radial);
      p.maxLife = p.life = 0.28 + this.rng() * 0.38;
      const s = 0.65 + this.rng() * 1.6; p.mesh.scale.setScalar(s);
    }
  }
  flash(at: THREE.Vector3, color: number): void { this.muzzle.position.copy(at); this.muzzle.color.setHex(color); this.muzzle.intensity = 5; this.muzzleLife = 0.055; }
  update(dt: number): void {
    for (const t of this.tracers) if (t.life > 0) {
      t.life -= dt; t.mesh.visible = t.life > 0;
      (t.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, t.life / 0.085);
    }
    for (const p of this.particles) if (p.life > 0) {
      p.life -= dt; p.mesh.visible = p.life > 0;
      p.velocity.y -= 10 * dt; p.mesh.position.addScaledVector(p.velocity, dt);
      p.mesh.rotation.x += dt * 7; p.mesh.rotation.y += dt * 5;
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, p.life / p.maxLife);
    }
    if (this.muzzleLife > 0) { this.muzzleLife -= dt; this.muzzle.intensity = Math.max(0, this.muzzleLife / 0.055 * 5); }
    else this.muzzle.intensity = 0;
  }
  reset(): void {
    for (const t of this.tracers) { t.life = 0; t.mesh.visible = false; }
    for (const p of this.particles) { p.life = 0; p.mesh.visible = false; }
    this.muzzleLife = 0; this.muzzle.intensity = 0;
  }
}

export class ObjectiveMarker {
  readonly group = new THREE.Group();
  private ring: THREE.Mesh;
  private arrow: THREE.Mesh;
  constructor(scene: THREE.Scene) {
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(2.7, 0.10, 8, 48), new THREE.MeshBasicMaterial({ color: PALETTE.orange, transparent: true, opacity: 0.92, toneMapped: false }));
    this.ring.rotation.x = Math.PI / 2; this.ring.position.y = 0.14;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.6, 5, 32, 1, true), new THREE.MeshBasicMaterial({ color: PALETTE.orange, transparent: true, opacity: 0.065, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
    beam.position.y = 2.5;
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.40, 0.72, 6), new THREE.MeshBasicMaterial({ color: PALETTE.orange, toneMapped: false }));
    this.arrow.rotation.z = Math.PI; this.arrow.position.y = 3.5;
    this.group.add(this.ring, beam, this.arrow); this.group.visible = false; scene.add(this.group);
  }
  update(time: number, position?: THREE.Vector3): void {
    if (!position) { this.group.visible = false; return; }
    this.group.visible = true; this.group.position.set(position.x, 0.06, position.z);
    this.ring.rotation.z = time * 0.55; this.arrow.position.y = 3.4 + Math.sin(time * 3) * 0.20;
  }
}
