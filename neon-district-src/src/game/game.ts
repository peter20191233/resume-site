import * as THREE from "three";
import { AudioSystem } from "./audio";
import { loadDetailedCar, type DetailedCarAsset } from "./assets";
import { APPEARANCES, GAME_CONFIG, PALETTE, QUALITY, WEAPONS, type WeaponSpec } from "./config";
import { Effects, ObjectiveMarker } from "./effects";
import { GameLoop } from "./engine";
import { Hud } from "./hud";
import { Input } from "./input";
import { createCharacter, createSimpleCar } from "./models";
import { GameStateMachine } from "./state";
import { storage } from "./storage";
import type { Pedestrian, Snapshot, Vehicle } from "./types";
import { clamp, distanceXZ, lerpAngle, mulberry32, rayBlockers, resolveCircle } from "./utils";
import { createWorld, type CityWorld } from "./world";

interface AmmoState { mag: number; reserve: number }

export class NeonGame {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(66, 1, 0.08, 260);
  readonly input: Input;
  readonly audio = new AudioSystem();
  readonly machine = new GameStateMachine();
  readonly world: CityWorld;
  readonly hud: Hud;
  readonly effects: Effects;
  readonly marker: ObjectiveMarker;
  readonly loop: GameLoop;
  private rng = mulberry32(0xc177);
  private player = createCharacter(0, false, true);
  private playerPosition = new THREE.Vector3(0, 0, 12);
  private playerVelocity = new THREE.Vector3();
  private playerYaw = 0;
  private health: number = GAME_CONFIG.MAX_HEALTH;
  private appearance = clamp(storage.get("appearance", 0), 0, APPEARANCES.length - 1);
  private vehicles: Vehicle[] = [];
  private pedestrians: Pedestrian[] = [];
  private activeVehicle: Vehicle | null = null;
  private missionVehicle: Vehicle | null = null;
  private cameraYaw = 0;
  private cameraPitch = -0.18;
  private elapsed = 0;
  private money = 0;
  private wanted = 0;
  private lastCrime = -100;
  private contracts = 0;
  private missionStage = 0;
  private weaponIndex = 0;
  private ammo: AmmoState[] = WEAPONS.map((w) => ({ mag: w.mag, reserve: w.reserve }));
  private fireCooldown = 0;
  private reloadTimer = 0;
  private shots = 0;
  private hits = 0;
  private shake = 0;
  private copSpawnTimer = 0;
  private lodTimer = 0;
  private mapTimer = 0;
  private detailed: Partial<Record<"civilian" | "police", DetailedCarAsset>> = {};
  private disposed = false;
  private ready = false;
  private disposers: Array<() => void> = [];
  private frameCounter = 0;
  private fpsTimer = performance.now();
  private fps = 60;
  private lowFpsTime = 0;
  private forceSimpleCars = false;
  private touchMode = matchMedia("(pointer: coarse)").matches;
  private nearestVehicleCache: Vehicle | null = null;
  private v0 = new THREE.Vector3(); private v1 = new THREE.Vector3(); private v2 = new THREE.Vector3();
  private v3 = new THREE.Vector3(); private v4 = new THREE.Vector3(); private v5 = new THREE.Vector3();
  private cameraTarget = new THREE.Vector3(); private cameraDesired = new THREE.Vector3(); private cameraForward = new THREE.Vector3();

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, matchMedia("(pointer: coarse)").matches ? QUALITY.MOBILE_DPR : QUALITY.MAX_DPR));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.scene.background = new THREE.Color(PALETTE.sky);
    this.scene.fog = new THREE.Fog(PALETTE.fog, 58, 190);
    const hemi = new THREE.HemisphereLight(0x9ab9d0, 0x243028, 1.65); this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffc89d, 2.1); sun.position.set(-45, 70, 28); this.scene.add(sun);
    const rim = new THREE.DirectionalLight(0x4c9ba5, 0.72); rim.position.set(55, 22, -45); this.scene.add(rim);
    this.world = createWorld(this.scene);
    this.effects = new Effects(this.scene); this.marker = new ObjectiveMarker(this.scene);
    this.hud = new Hud(this.world.blockers);
    this.input = new Input(canvas);
    this.player.setAppearance(this.appearance); this.scene.add(this.player.root);
    this.createVehicles(); this.createPedestrians();
    this.loop = new GameLoop({ update: (dt) => this.update(dt), render: () => this.render() });
    this.bindUI(); this.resize();
    const onResize = () => this.resize(); window.addEventListener("resize", onResize); this.disposers.push(() => window.removeEventListener("resize", onResize));
    this.resetRun(); this.updateCamera(1);
    const start = document.getElementById("start-button") as HTMLButtonElement; start.disabled = false; start.textContent = "НАЧАТЬ КОНТРАКТ ";
    const key = document.createElement("kbd"); key.textContent = "SPACE"; start.appendChild(key);
    this.loop.start();
    void this.loadDetails("civilian"); void this.loadDetails("police");
  }

  private bindUI(): void {
    const bind = (id: string, fn: () => void) => {
      const el = document.getElementById(id); if (!el) return;
      el.addEventListener("click", fn); this.disposers.push(() => el.removeEventListener("click", fn));
    };
    bind("start-button", () => this.start()); bind("resume-button", () => this.resume());
    bind("restart-button", () => this.restart()); bind("end-restart", () => this.restart());
    bind("menu-button", () => this.toMenu()); bind("end-menu", () => this.toMenu());
    bind("pause-button", () => this.pause());
    bind("title-appearance", () => this.cycleAppearance()); bind("pause-appearance", () => this.cycleAppearance());
    bind("sound-button", () => { const muted = this.audio.toggleMute(); this.updateSoundButton(muted); });
    this.updateSoundButton(this.audio.muted);
    const lock = (event: MouseEvent) => {
      if (event.button === 0 && this.machine.is("playing") && matchMedia("(pointer: fine)").matches && !document.pointerLockElement) {
        void this.canvas.requestPointerLock()?.catch(() => undefined);
      }
    };
    this.canvas.addEventListener("mousedown", lock); this.disposers.push(() => this.canvas.removeEventListener("mousedown", lock));
  }
  private updateSoundButton(muted: boolean): void {
    const button = document.getElementById("sound-button"); if (button) { button.textContent = muted ? "ЗВУК ВЫКЛ" : "ЗВУК ВКЛ"; button.setAttribute("aria-label", muted ? "Включить звук" : "Выключить звук"); }
  }
  private async loadDetails(kind: "civilian" | "police"): Promise<void> {
    try {
      const asset = await loadDetailedCar(kind);
      if (this.disposed) { asset.dispose(); return; }
      this.detailed[kind] = asset;
      for (const vehicle of this.vehicles) if (vehicle.detailKind === kind) {
        const detail = asset.create(); detail.visible = false; vehicle.detail = detail; vehicle.root.add(detail);
      }
    } catch { /* Procedural cars remain a complete local fallback. */ }
  }
  private createVehicles(): void {
    const specs: Array<[number, number, number, Vehicle["behavior"], boolean, number]> = [
      [2.8, 6.3, 0, "parked", false, 0x29aeb2], [-32, 42, 0, "traffic", false, 0xd76a48],
      [-70, 0, -Math.PI / 2, "traffic", false, 0xd3b45c], [32, -11, Math.PI, "parked", false, 0x7187b8],
      [64, -60, Math.PI, "traffic", false, 0x45906c], [-64, 10, 0, "parked", false, 0xb55065],
      [60, 64, Math.PI / 2, "traffic", false, 0xb3b8b3], [-6, -64, Math.PI / 2, "parked", false, 0xdb7b3c],
      [-32, -90, 0, "police", true, 0xffffff], [96, 80, Math.PI, "police", true, 0xffffff],
    ];
    specs.forEach((s, id) => {
      const root = new THREE.Group(), simple = createSimpleCar(s[5], s[4]); root.add(simple); this.scene.add(root);
      const position = new THREE.Vector3(s[0], 0, s[1]);
      const vehicle: Vehicle = { id, root, simple, detail: null, detailKind: s[4] ? "police" : "civilian", position, yaw: s[2], speed: 0, health: 100, active: !s[4], behavior: s[3], color: s[5], hitCooldown: 0 };
      root.visible = vehicle.active; root.userData.initial = { x: s[0], z: s[1], yaw: s[2], behavior: s[3] };
      this.vehicles.push(vehicle);
    });
  }
  private createPedestrians(): void {
    for (let i = 0; i < GAME_CONFIG.MAX_CIVILIANS + GAME_CONFIG.MAX_OFFICERS; i++) {
      const police = i >= GAME_CONFIG.MAX_CIVILIANS;
      const rig = createCharacter(i % APPEARANCES.length, police, police);
      const pedestrian: Pedestrian = { id: i, rig, position: new THREE.Vector3(), yaw: 0, speed: 1.2, health: police ? 90 : 70, active: !police, police, state: police ? "chase" : "walk", timer: 2 + this.rng() * 5, shootCooldown: 0, respawn: 0, axis: i % 4 };
      if (!police) this.placeCivilian(pedestrian, i); else { rig.root.visible = false; rig.root.position.set(0, -20, 0); }
      this.scene.add(rig.root); this.pedestrians.push(pedestrian);
    }
  }
  private placeCivilian(p: Pedestrian, index: number): void {
    const centers = [-80, -48, -16, 16, 48, 80];
    const a = centers[index % centers.length], b = centers[(index * 3 + 1) % centers.length];
    p.position.set(a + (index % 2 ? 10 : -10), 0, b + ((index * 7) % 15) - 7);
    p.yaw = (index % 4) * Math.PI / 2; p.health = 70; p.active = true; p.state = "walk"; p.timer = 3 + this.rng() * 5; p.respawn = 0;
    p.rig.root.visible = true; p.rig.root.position.copy(p.position); p.rig.root.rotation.y = p.yaw;
  }
  private resetRun(): void {
    this.playerPosition.set(0, 0, 12); this.playerVelocity.set(0, 0, 0); this.playerYaw = 0; this.health = 100;
    this.cameraYaw = 0; this.cameraPitch = -0.18; this.activeVehicle = null; this.player.root.visible = true;
    this.money = 0; this.wanted = 0; this.lastCrime = -100; this.contracts = 0; this.missionStage = 0;
    this.weaponIndex = 0; this.ammo = WEAPONS.map((w) => ({ mag: w.mag, reserve: w.reserve }));
    this.fireCooldown = 0; this.reloadTimer = 0; this.shots = 0; this.hits = 0; this.shake = 0; this.copSpawnTimer = 0;
    this.player.setAppearance(this.appearance); this.player.setWeapon("pistol");
    for (const v of this.vehicles) {
      const initial = v.root.userData.initial as { x: number; z: number; yaw: number; behavior: Vehicle["behavior"] };
      v.position.set(initial.x, 0, initial.z); v.yaw = initial.yaw; v.speed = 0; v.health = 100;
      v.behavior = initial.behavior; v.active = v.detailKind === "civilian"; v.root.visible = v.active; v.hitCooldown = 0;
      v.simple.visible = true; if (v.detail) v.detail.visible = false; this.syncVehicle(v);
    }
    for (const p of this.pedestrians) {
      if (p.police) { p.active = false; p.rig.root.visible = false; p.health = 90; }
      else this.placeCivilian(p, p.id);
    }
    this.missionVehicle = this.vehicles[0]; this.effects.reset(); this.marker.update(0, this.missionVehicle.position);
    this.hud.prompt(""); this.hud.reloading(false); this.updateHud(0); this.updateCamera(1);
  }
  start(): void {
    if (!this.machine.is("title")) return;
    this.audio.startMusic(); this.machine.transition("playing"); this.hud.setState("playing"); this.input.release();
    this.hud.notify("КОНТРАКТ ОТКРЫТ · НАЙДИТЕ ОТМЕЧЕННОЕ АВТО", 3.2);
  }
  pause(): void {
    if (!this.machine.is("playing")) return;
    this.machine.transition("paused"); this.hud.setState("paused"); this.input.release();
    if (document.pointerLockElement) document.exitPointerLock();
  }
  resume(): void {
    if (!this.machine.is("paused")) return;
    this.machine.transition("playing"); this.hud.setState("playing"); this.input.release();
  }
  restart(): void {
    if (!this.machine.is("paused", "gameover", "victory")) return;
    this.resetRun(); this.machine.transition("playing"); this.hud.setState("playing"); this.audio.startMusic(); this.input.release();
    this.hud.notify("НОВЫЙ ЗАЕЗД · ТРИ КОНТРАКТА", 2.5);
  }
  toMenu(): void {
    if (this.machine.is("title")) return;
    this.resetRun(); this.machine.transition("title"); this.hud.setState("title"); this.input.release();
    if (document.pointerLockElement) document.exitPointerLock();
  }
  private finish(victory: boolean): void {
    if (!this.machine.is("playing")) return;
    const accuracy = this.shots ? Math.round(this.hits / this.shots * 100) : 0;
    this.hud.setEnd(victory, this.contracts, this.money, accuracy);
    this.machine.transition(victory ? "victory" : "gameover"); this.hud.setState(victory ? "victory" : "gameover");
    this.audio.sfx(victory ? "win" : "lose"); this.input.release();
    const best = Math.max(storage.get("bestMoney", 0), this.money); storage.set("bestMoney", best);
    if (document.pointerLockElement) document.exitPointerLock();
  }
  private cycleAppearance(): void {
    this.appearance = (this.appearance + 1) % APPEARANCES.length;
    this.player.setAppearance(this.appearance); storage.set("appearance", this.appearance);
    this.hud.notify(`НОВЫЙ ОБЛИК · ${APPEARANCES[this.appearance].name.toUpperCase()}`, 1.5); this.audio.sfx("ui"); this.updateHud(0);
  }

  private update(dt: number): void {
    if (this.disposed) return;
    const state = this.machine.state;
    if (state === "paused") {
      if (this.input.consumeAction("Escape") || this.input.consumeAction("KeyP")) this.resume();
      return;
    }
    if (state === "gameover" || state === "victory") {
      if (this.input.consumeAction("Space")) this.restart();
      this.effects.update(dt); return;
    }
    this.elapsed += dt; this.world.update(this.elapsed);
    if (state === "title") {
      this.input.consumeLook();
      if (this.input.consumeAction("Space")) this.start();
      if (this.input.consumeAction("KeyC")) this.cycleAppearance();
      this.updateTraffic(dt); this.updatePedestrians(dt, true); this.effects.update(dt);
      const angle = this.elapsed * 0.055;
      this.camera.position.set(Math.sin(angle) * 48, 18 + Math.sin(angle * 2) * 3, Math.cos(angle) * 48);
      this.camera.lookAt(0, 7, 0); this.updateHud(dt); return;
    }
    if (this.input.consumeAction("Escape") || this.input.consumeAction("KeyP")) { this.pause(); return; }
    if (this.input.consumeAction("KeyC")) this.cycleAppearance();
    if (this.input.consumeAction("KeyQ")) this.selectWeapon((this.weaponIndex + 1) % WEAPONS.length);
    if (this.input.consumeAction("Digit1")) this.selectWeapon(0);
    if (this.input.consumeAction("Digit2")) this.selectWeapon(1);
    if (this.input.consumeAction("Digit3")) this.selectWeapon(2);
    if (this.input.consumeAction("KeyR")) this.startReload();
    if (this.input.consumeAction("KeyE")) this.interact();
    const look = this.input.consumeLook(); this.cameraYaw += look.yaw;
    this.cameraPitch = clamp(this.cameraPitch + look.pitch, -0.56, 0.42);
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) this.completeReload();
    }
    if (this.activeVehicle) this.updatePlayerVehicle(dt); else this.updateOnFoot(dt);
    this.updateTraffic(dt); this.updatePedestrians(dt, false); this.updateWanted(dt);
    this.updateMission(dt); this.updateCamera(dt);
    if (this.input.fireHeld && this.reloadTimer <= 0 && this.fireCooldown <= 0) this.fireWeapon();
    this.effects.update(dt); this.updateMarker();
    this.audio.update(dt, this.activeVehicle?.speed ?? 0, !!this.activeVehicle, this.wanted);
    if (this.health <= 0) this.finish(false);
    this.lodTimer -= dt; if (this.lodTimer <= 0) { this.lodTimer = 0.4; this.updateLOD(); }
    this.updateHud(dt);
    this.mapTimer -= dt;
    if (this.mapTimer <= 0) {
      this.mapTimer = 0.10;
      this.hud.drawMinimap(this.activeVehicle?.position ?? this.playerPosition, this.activeVehicle?.yaw ?? this.playerYaw, this.vehicles, this.pedestrians, this.objectivePosition());
    }
  }
  private updateOnFoot(dt: number): void {
    const x = this.input.moveX, z = this.input.moveZ;
    const length = Math.hypot(x, z), nx = length > 1 ? x / length : x, nz = length > 1 ? z / length : z;
    const sprint = this.input.isDown("ShiftLeft") || this.input.isDown("ShiftRight");
    const speed = sprint ? GAME_CONFIG.SPRINT_SPEED : GAME_CONFIG.PLAYER_SPEED;
    const fx = -Math.sin(this.cameraYaw), fz = -Math.cos(this.cameraYaw), rx = Math.cos(this.cameraYaw), rz = -Math.sin(this.cameraYaw);
    this.v0.set((fx * nz + rx * nx) * speed, 0, (fz * nz + rz * nx) * speed);
    const blend = 1 - Math.exp(-dt * 14); this.playerVelocity.lerp(this.v0, blend);
    this.playerPosition.addScaledVector(this.playerVelocity, dt);
    resolveCircle(this.playerPosition, GAME_CONFIG.PLAYER_RADIUS, this.world.blockers, GAME_CONFIG.CITY_HALF);
    if (this.input.fireHeld) this.playerYaw = this.cameraYaw;
    else if (this.playerVelocity.lengthSq() > 0.2) this.playerYaw = Math.atan2(-this.playerVelocity.x, -this.playerVelocity.z);
    this.player.root.position.copy(this.playerPosition); this.player.root.rotation.y = this.playerYaw;
    this.player.animate(this.elapsed, this.playerVelocity.length(), this.input.fireHeld);
    this.findNearestVehicle();
    this.hud.prompt(this.nearestVehicleCache ? (this.touchMode ? "НАЖМИТЕ «E · АВТО», ЧТОБЫ УГНАТЬ МАШИНУ" : "E · УГНАТЬ АВТОМОБИЛЬ") : this.elapsed < 16 ? (this.touchMode ? "ЛЕВАЯ ЗОНА · ДВИЖЕНИЕ   •   ПРАВАЯ · КАМЕРА" : "WASD · ДВИЖЕНИЕ   •   SHIFT · БЕГ   •   ЛКМ · ОГОНЬ") : "");
  }
  private updatePlayerVehicle(dt: number): void {
    const v = this.activeVehicle!;
    if (Math.abs(v.speed) > 3 && Math.abs(this.input.moveX) < 0.1) this.cameraYaw = lerpAngle(this.cameraYaw, v.yaw, dt * 0.65);
    const throttle = this.input.moveZ;
    if (throttle > 0) v.speed += 15.5 * throttle * dt;
    else if (throttle < 0) v.speed += (v.speed > 1 ? 26 : 10.5) * throttle * dt;
    else v.speed *= Math.exp(-dt * 0.85);
    if (this.input.isDown("Space")) v.speed *= Math.exp(-dt * 5.2);
    v.speed = clamp(v.speed, -10, 27);
    if (Math.abs(v.speed) > 0.12) {
      const steer = this.input.moveX * 1.65 * clamp(Math.abs(v.speed) / 5.5, 0.12, 1) * Math.sign(v.speed);
      v.yaw -= steer * dt;
    }
    const oldSpeed = v.speed;
    v.position.x += -Math.sin(v.yaw) * v.speed * dt; v.position.z += -Math.cos(v.yaw) * v.speed * dt;
    v.hitCooldown = Math.max(0, v.hitCooldown - dt);
    if (resolveCircle(v.position, 1.23, this.world.blockers, GAME_CONFIG.CITY_HALF)) {
      v.speed = -oldSpeed * 0.22;
      if (v.hitCooldown <= 0 && Math.abs(oldSpeed) > 3) { this.damageVehicle(v, Math.abs(oldSpeed) * 0.65); this.crashFeedback(v.position); v.hitCooldown = 0.4; }
    }
    for (const other of this.vehicles) if (other !== v && other.active) {
      const dist = distanceXZ(v.position, other.position);
      if (dist < 2.65 && dist > 0.001) {
        this.v0.subVectors(v.position, other.position); this.v0.y = 0; this.v0.normalize();
        const push = 2.65 - dist; v.position.addScaledVector(this.v0, push * 0.58); other.position.addScaledVector(this.v0, -push * 0.42);
        if (v.hitCooldown <= 0 && Math.abs(oldSpeed - other.speed) > 3) {
          const damage = Math.abs(oldSpeed - other.speed) * 0.7; this.damageVehicle(v, damage * 0.55); this.damageVehicle(other, damage);
          this.crashFeedback(v.position); v.hitCooldown = 0.45; this.addWanted(0.12);
        }
        other.speed += oldSpeed * 0.18; v.speed *= 0.68;
      }
    }
    for (const p of this.pedestrians) if (p.active && p.state !== "dead" && Math.abs(v.speed) > 4 && distanceXZ(v.position, p.position) < 1.5) {
      this.killPedestrian(p, true); v.speed *= 0.91; this.shake = Math.max(this.shake, 0.35);
    }
    if (v.health < 35) {
      const smoke = (v.root.userData.smoke as number | undefined) ?? 0;
      if (this.elapsed > smoke) { v.root.userData.smoke = this.elapsed + 0.22; this.v0.copy(v.position); this.v0.y = 1.2; this.effects.burst(this.v0, 0x596068, 1, 1.2); }
    }
    this.syncVehicle(v); this.playerPosition.copy(v.position);
    this.hud.prompt(this.touchMode ? (Math.abs(v.speed) < 4 ? "«E · АВТО» · ВЫЙТИ   •   «ОГОНЬ» · СТРЕЛЬБА" : "«ОГОНЬ» · СТРЕЛЬБА   •   «ТОРМОЗ» · РУЧНИК") : Math.abs(v.speed) < 4 ? "E · ВЫЙТИ   •   ЛКМ / F · ОГОНЬ ИЗ МАШИНЫ" : "ЛКМ / F · ОГОНЬ ИЗ МАШИНЫ   •   SPACE · РУЧНИК");
  }
  private syncVehicle(v: Vehicle): void { v.root.position.copy(v.position); v.root.rotation.y = v.yaw; }
  private updateTraffic(dt: number): void {
    for (const v of this.vehicles) {
      if (!v.active || v.behavior === "parked" || v.behavior === "player") continue;
      if (v.behavior === "traffic") {
        v.speed += (7 - v.speed) * Math.min(1, dt * 2);
        v.position.x += -Math.sin(v.yaw) * v.speed * dt; v.position.z += -Math.cos(v.yaw) * v.speed * dt;
        if (v.position.x > 116) v.position.x = -116; if (v.position.x < -116) v.position.x = 116;
        if (v.position.z > 116) v.position.z = -116; if (v.position.z < -116) v.position.z = 116;
      } else if (v.behavior === "police") {
        if (this.wanted < 0.1 || this.machine.is("title")) { v.active = false; v.root.visible = false; continue; }
        const target = this.activeVehicle?.position ?? this.playerPosition;
        this.v0.subVectors(target, v.position); this.v0.y = 0;
        const targetYaw = Math.atan2(-this.v0.x, -this.v0.z);
        v.yaw = lerpAngle(v.yaw, targetYaw, Math.min(1, dt * 2.4));
        const targetSpeed = 11 + this.wanted * 2.2; v.speed += (targetSpeed - v.speed) * Math.min(1, dt * 1.5);
        v.position.x += -Math.sin(v.yaw) * v.speed * dt; v.position.z += -Math.cos(v.yaw) * v.speed * dt;
        if (resolveCircle(v.position, 1.2, this.world.blockers, GAME_CONFIG.CITY_HALF)) v.speed *= -0.2;
      }
      v.hitCooldown = Math.max(0, v.hitCooldown - dt); this.syncVehicle(v);
    }
  }
  private updatePedestrians(dt: number, ambient: boolean): void {
    const target = this.activeVehicle?.position ?? this.playerPosition;
    for (const p of this.pedestrians) {
      if (!p.active) {
        if (!p.police && p.respawn > 0) { p.respawn -= dt; if (p.respawn <= 0) this.placeCivilian(p, p.id); }
        continue;
      }
      if (p.state === "dead") {
        p.timer -= dt; p.rig.root.rotation.z += dt * 1.8;
        if (p.timer <= 0) { p.active = false; p.rig.root.visible = false; p.respawn = p.police ? 0 : 8; }
        continue;
      }
      p.rig.root.rotation.z = 0; p.timer -= dt; p.shootCooldown -= dt;
      let moveSpeed = 0;
      if (p.police) {
        if (this.wanted <= 0.05 || ambient) { p.active = false; p.rig.root.visible = false; continue; }
        this.v0.subVectors(target, p.position); this.v0.y = 0; const dist = this.v0.length();
        if (dist > 0.01) this.v0.multiplyScalar(1 / dist);
        p.yaw = Math.atan2(-this.v0.x, -this.v0.z);
        if (dist > 9) { moveSpeed = 3.3 + this.wanted * 0.18; p.position.addScaledVector(this.v0, moveSpeed * dt); }
        else { p.position.x += Math.cos(this.elapsed + p.id) * dt * 0.8; }
        resolveCircle(p.position, 0.36, this.world.blockers, GAME_CONFIG.CITY_HALF);
        if (dist < 27 && p.shootCooldown <= 0) {
          p.shootCooldown = 1.15 + this.rng() * 0.65;
          this.v1.copy(p.position); this.v1.y = 1.35;
          this.v2.copy(target); this.v2.y = this.activeVehicle ? 0.9 : 1.15;
          this.v3.subVectors(this.v2, this.v1).normalize();
          const wall = rayBlockers(this.v1, this.v3, dist, this.world.blockers);
          if (wall >= dist - 0.2) {
            const hit = this.rng() < (dist < 16 ? 0.42 : 0.25);
            if (!hit) { this.v2.x += (this.rng() - 0.5) * 5; this.v2.z += (this.rng() - 0.5) * 5; }
            this.effects.tracer(this.v1, this.v2, 0xff4e61); this.effects.flash(this.v1, 0xff5867); this.audio.shot("pistol");
            if (hit) { if (this.activeVehicle) this.damageVehicle(this.activeVehicle, 5 + this.wanted); else { this.health -= 7; this.hud.hit(); this.shake = Math.max(this.shake, 0.18); } }
          }
        }
      } else {
        const nearDanger = distanceXZ(p.position, target) < 14 && (this.wanted > 0.25 || this.input.fireHeld);
        if (nearDanger) { p.state = "flee"; p.timer = 4; }
        if (p.state === "flee") {
          this.v0.subVectors(p.position, target); this.v0.y = 0;
          if (this.v0.lengthSq() > 0.01) this.v0.normalize(); else this.v0.set(1, 0, 0);
          p.yaw = Math.atan2(-this.v0.x, -this.v0.z); moveSpeed = 4.4;
          p.position.addScaledVector(this.v0, moveSpeed * dt);
          if (p.timer <= 0) { p.state = "walk"; p.timer = 4 + this.rng() * 4; }
        } else {
          if (p.timer <= 0) { p.yaw += (this.rng() > 0.5 ? 1 : -1) * Math.PI / 2; p.timer = 3 + this.rng() * 6; }
          moveSpeed = p.speed; p.position.x += -Math.sin(p.yaw) * moveSpeed * dt; p.position.z += -Math.cos(p.yaw) * moveSpeed * dt;
        }
        if (Math.abs(p.position.x) > 106 || Math.abs(p.position.z) > 106) p.yaw += Math.PI;
        resolveCircle(p.position, 0.32, this.world.blockers, 108);
      }
      p.rig.root.position.copy(p.position); p.rig.root.rotation.y = p.yaw; p.rig.animate(this.elapsed + p.id * 0.43, moveSpeed, p.police && this.wanted > 0);
    }
  }

  private updateWanted(dt: number): void {
    const target = this.activeVehicle?.position ?? this.playerPosition;
    if (this.wanted > 0.08) {
      this.copSpawnTimer -= dt;
      let activeCops = 0;
      for (const p of this.pedestrians) if (p.police && p.active && p.state !== "dead") activeCops++;
      const desired = Math.min(GAME_CONFIG.MAX_OFFICERS, 1 + Math.floor(this.wanted));
      if (this.copSpawnTimer <= 0 && activeCops < desired) { this.spawnCop(target); this.copSpawnTimer = Math.max(1.8, 4.2 - this.wanted * 0.4); }
      let cars = 0; for (const v of this.vehicles) if (v.detailKind === "police" && v.active && v.behavior === "police") cars++;
      const desiredCars = this.wanted >= 1.6 ? Math.min(2, Math.floor(this.wanted)) : 0;
      if (cars < desiredCars) {
        const car = this.vehicles.find((v) => v.detailKind === "police" && !v.active);
        if (car) {
          const angle = this.rng() * Math.PI * 2; car.position.set(target.x + Math.cos(angle) * 34, 0, target.z + Math.sin(angle) * 34);
          resolveCircle(car.position, 1.25, this.world.blockers, 106); car.yaw = angle; car.speed = 8; car.health = 100; car.active = true; car.root.visible = true; car.behavior = "police";
        }
      }
      if (this.elapsed - this.lastCrime > 4) {
        let nearest = 999;
        for (const p of this.pedestrians) if (p.police && p.active && p.state !== "dead") nearest = Math.min(nearest, distanceXZ(p.position, target));
        for (const v of this.vehicles) if (v.detailKind === "police" && v.active && v.behavior === "police") nearest = Math.min(nearest, distanceXZ(v.position, target));
        if (nearest > 16) this.wanted = Math.max(0, this.wanted - dt * (this.missionStage === 2 ? 0.24 : 0.10));
      }
    } else this.wanted = Math.max(0, this.wanted - dt * 0.2);
  }
  private spawnCop(target: THREE.Vector3): void {
    const cop = this.pedestrians.find((p) => p.police && !p.active);
    if (!cop) return;
    const angle = this.rng() * Math.PI * 2, distance = 20 + this.rng() * 7;
    cop.position.set(target.x + Math.cos(angle) * distance, 0, target.z + Math.sin(angle) * distance);
    resolveCircle(cop.position, 0.4, this.world.blockers, 105);
    cop.active = true; cop.health = 90; cop.state = "chase"; cop.timer = 0; cop.shootCooldown = 0.8 + this.rng();
    cop.rig.root.visible = true; cop.rig.root.rotation.z = 0; cop.rig.root.position.copy(cop.position);
  }
  private addWanted(amount: number): void { this.wanted = clamp(this.wanted + amount, 0, 5); this.lastCrime = this.elapsed; }
  private objectivePosition(): THREE.Vector3 | null {
    if (this.missionStage === 0) {
      if (!this.missionVehicle?.active || this.missionVehicle === this.activeVehicle) this.missionVehicle = this.closestAvailableVehicle();
      return this.missionVehicle?.position ?? null;
    }
    if (this.missionStage === 1) return this.world.garages[Math.min(this.contracts, this.world.garages.length - 1)];
    return null;
  }
  private closestAvailableVehicle(): Vehicle | null {
    let best: Vehicle | null = null, bestDistance = Infinity;
    for (const v of this.vehicles) if (v.active && v !== this.activeVehicle && v.behavior !== "police") {
      const d = distanceXZ(v.position, this.playerPosition); if (d < bestDistance) { bestDistance = d; best = v; }
    }
    return best;
  }
  private updateMarker(): void { this.marker.update(this.elapsed, this.objectivePosition() ?? undefined); }
  private updateMission(_dt: number): void {
    if (this.missionStage === 1 && this.activeVehicle) {
      const garage = this.world.garages[Math.min(this.contracts, this.world.garages.length - 1)];
      if (distanceXZ(this.activeVehicle.position, garage) < 4.8 && Math.abs(this.activeVehicle.speed) < 3) {
        this.missionStage = 2; this.wanted = Math.max(this.wanted, 1.25 + this.contracts * 0.65); this.lastCrime = this.elapsed - 4.2;
        this.copSpawnTimer = 0; this.hud.notify("ДОСТАВКА ПРИНЯТА · ОТОРВИТЕСЬ ОТ ПОЛИЦИИ", 3); this.audio.sfx("pickup");
      }
    } else if (this.missionStage === 2 && this.wanted <= 0.02) {
      this.wanted = 0; const reward = 750 + this.contracts * 250; this.money += reward; this.contracts++;
      this.audio.sfx("pickup");
      if (this.contracts >= 3) { this.finish(true); return; }
      this.missionStage = 0; this.missionVehicle = this.closestAvailableVehicle();
      this.hud.notify(`КОНТРАКТ ЗАКРЫТ · +$${reward} · СЛЕДУЮЩАЯ ЦЕЛЬ ОТМЕЧЕНА`, 3.5);
    }
  }
  private findNearestVehicle(): void {
    let nearest: Vehicle | null = null, best = 3.25;
    for (const v of this.vehicles) if (v.active) {
      const d = distanceXZ(v.position, this.playerPosition); if (d < best) { best = d; nearest = v; }
    }
    this.nearestVehicleCache = nearest;
  }
  private interact(): void {
    if (this.activeVehicle) {
      if (Math.abs(this.activeVehicle.speed) > 4) { this.hud.notify("СНАЧАЛА СБАВЬТЕ СКОРОСТЬ", 1.5); return; }
      this.exitVehicle(); return;
    }
    this.findNearestVehicle();
    if (this.nearestVehicleCache) this.enterVehicle(this.nearestVehicleCache);
    else this.hud.notify("ПОДОЙДИТЕ БЛИЖЕ К АВТОМОБИЛЮ", 1.4);
  }
  private enterVehicle(v: Vehicle): void {
    this.activeVehicle = v; v.behavior = "player"; v.speed *= 0.35; this.player.root.visible = false;
    this.playerPosition.copy(v.position); this.addWanted(v.detailKind === "police" ? 1.45 : 0.72);
    if (this.missionStage === 0) { this.missionStage = 1; this.hud.notify("МАШИНА УГНАНА · СЛЕДУЙТЕ В ОРАНЖЕВУЮ ЗОНУ", 3); }
    else this.hud.notify("ВЫ ЗА РУЛЁМ · ЛКМ / F — СТРЕЛЬБА ИЗ МАШИНЫ", 2.2);
    this.audio.sfx("pickup"); this.updateLOD();
  }
  private exitVehicle(): void {
    const v = this.activeVehicle; if (!v) return;
    this.playerPosition.set(v.position.x + Math.cos(v.yaw) * 2.15, 0, v.position.z - Math.sin(v.yaw) * 2.15);
    resolveCircle(this.playerPosition, GAME_CONFIG.PLAYER_RADIUS, this.world.blockers, GAME_CONFIG.CITY_HALF);
    v.behavior = "parked"; v.speed = 0; this.activeVehicle = null; this.player.root.visible = true;
    this.player.root.position.copy(this.playerPosition); this.hud.notify("ВЫ ПОКИНУЛИ МАШИНУ", 1.2);
  }
  private crashFeedback(at: THREE.Vector3): void {
    this.v5.copy(at); this.v5.y = 0.65; this.effects.burst(this.v5, 0xffb266, 12, 5); this.audio.sfx("crash"); this.shake = Math.max(this.shake, 0.45);
  }
  private damageVehicle(v: Vehicle, amount: number): void {
    if (!v.active) return; v.health -= amount;
    if (v.health <= 0) this.explodeVehicle(v);
  }
  private explodeVehicle(v: Vehicle): void {
    if (!v.active) return;
    this.v5.copy(v.position); this.v5.y = 0.9; this.effects.burst(this.v5, 0xff7247, 45, 9); this.effects.burst(this.v5, 0x3c454b, 20, 5);
    this.audio.sfx("explosion"); this.shake = 1.0; v.health = 0; v.active = false; v.root.visible = false;
    if (this.activeVehicle === v) {
      this.activeVehicle = null; this.player.root.visible = true;
      this.playerPosition.set(v.position.x + 2, 0, v.position.z); resolveCircle(this.playerPosition, 0.42, this.world.blockers, GAME_CONFIG.CITY_HALF);
      this.health -= 35; this.hud.hit(); this.addWanted(0.35); this.hud.notify("МАШИНА УНИЧТОЖЕНА", 2);
    }
  }
  private killPedestrian(p: Pedestrian, impact: boolean): void {
    if (p.state === "dead") return;
    p.health = 0; p.state = "dead"; p.timer = 0.72; this.addWanted(p.police ? 0.65 : impact ? 1.1 : 1.0);
    this.v5.copy(p.position); this.v5.y = 0.8; this.effects.burst(this.v5, 0xd74d55, 8, 3.2);
  }
  private updateCamera(dt: number): void {
    const targetPosition = this.activeVehicle?.position ?? this.playerPosition;
    this.cameraTarget.copy(targetPosition); this.cameraTarget.y = this.activeVehicle ? 1.22 : 1.36;
    const portrait = this.camera.aspect < 0.8;
    const distance = this.activeVehicle ? (portrait ? 10.4 : 8.2) : (portrait ? 7.1 : 5.4), cp = Math.cos(this.cameraPitch);
    this.cameraForward.set(-Math.sin(this.cameraYaw) * cp, Math.sin(this.cameraPitch), -Math.cos(this.cameraYaw) * cp).normalize();
    this.cameraDesired.copy(this.cameraTarget).addScaledVector(this.cameraForward, -distance);
    this.v0.subVectors(this.cameraDesired, this.cameraTarget); const length = this.v0.length(); this.v0.normalize();
    const wall = rayBlockers(this.cameraTarget, this.v0, length, this.world.blockers);
    if (wall < length) this.cameraDesired.copy(this.cameraTarget).addScaledVector(this.v0, Math.max(0.35, wall - 0.28));
    this.cameraDesired.y = Math.max(0.55, this.cameraDesired.y);
    const blend = 1 - Math.exp(-dt * (this.activeVehicle ? 7 : 11)); this.camera.position.lerp(this.cameraDesired, blend);
    if (this.shake > 0.005) {
      this.camera.position.x += (this.rng() - 0.5) * this.shake; this.camera.position.y += (this.rng() - 0.5) * this.shake * 0.55;
      this.shake *= Math.exp(-dt * 10);
    }
    this.v1.copy(this.cameraTarget).addScaledVector(this.cameraForward, 5); this.camera.lookAt(this.v1);
  }
  private selectWeapon(index: number): void {
    if (index === this.weaponIndex) return;
    this.weaponIndex = index; this.reloadTimer = 0; this.player.setWeapon(WEAPONS[index].id); this.audio.sfx("ui"); this.hud.reloading(false);
  }
  private startReload(): void {
    const spec = WEAPONS[this.weaponIndex], ammo = this.ammo[this.weaponIndex];
    if (this.reloadTimer > 0 || ammo.mag >= spec.mag || ammo.reserve <= 0) return;
    this.reloadTimer = spec.reload; this.audio.sfx("reload"); this.hud.reloading(true);
  }
  private completeReload(): void {
    const spec = WEAPONS[this.weaponIndex], ammo = this.ammo[this.weaponIndex];
    const needed = Math.min(spec.mag - ammo.mag, ammo.reserve); ammo.mag += needed; ammo.reserve -= needed;
    this.reloadTimer = 0; this.hud.reloading(false); this.audio.sfx("reload");
  }
  private fireWeapon(): void {
    const spec = WEAPONS[this.weaponIndex], ammo = this.ammo[this.weaponIndex];
    if (ammo.mag <= 0) { this.fireCooldown = 0.25; this.audio.sfx("empty"); this.startReload(); return; }
    ammo.mag--; this.fireCooldown = spec.rate; this.shots++; this.audio.shot(spec.id); this.addWanted(spec.id === "smg" ? 0.10 : 0.14);
    this.shake = Math.max(this.shake, spec.id === "shotgun" ? 0.32 : 0.12); this.cameraPitch = clamp(this.cameraPitch + (spec.id === "shotgun" ? 0.026 : 0.009), -0.56, 0.42);
    const origin = this.v0;
    if (this.activeVehicle) {
      const v = this.activeVehicle; origin.copy(v.position); origin.y = 1.08; origin.x += Math.cos(v.yaw) * 0.68; origin.z -= Math.sin(v.yaw) * 0.68;
    } else {
      origin.copy(this.playerPosition); origin.y = 1.36; origin.x += -Math.sin(this.playerYaw) * 0.45; origin.z += -Math.cos(this.playerYaw) * 0.45;
    }
    this.camera.getWorldDirection(this.v1); const aimPoint = this.v2.copy(this.camera.position).addScaledVector(this.v1, 90);
    const baseDirection = this.v3.subVectors(aimPoint, origin).normalize();
    let anyHit = false;
    for (let i = 0; i < spec.pellets; i++) {
      const direction = this.v4.copy(baseDirection);
      direction.x += (this.rng() - 0.5) * spec.spread * 2; direction.y += (this.rng() - 0.5) * spec.spread * 2; direction.z += (this.rng() - 0.5) * spec.spread * 2; direction.normalize();
      if (this.firePellet(origin, direction, spec)) anyHit = true;
    }
    if (anyHit) this.hits++;
    this.effects.flash(origin, spec.color);
  }
  private firePellet(origin: THREE.Vector3, direction: THREE.Vector3, spec: WeaponSpec): boolean {
    let nearest = rayBlockers(origin, direction, spec.range, this.world.blockers);
    let hitPed: Pedestrian | null = null, hitVehicle: Vehicle | null = null;
    for (const p of this.pedestrians) if (p.active && p.state !== "dead") {
      const t = raySphere(origin, direction, p.position.x, 1.08, p.position.z, 0.67);
      if (t > 0 && t < nearest) { nearest = t; hitPed = p; hitVehicle = null; }
    }
    for (const v of this.vehicles) if (v.active && v !== this.activeVehicle) {
      const t = raySphere(origin, direction, v.position.x, 0.83, v.position.z, 1.62);
      if (t > 0 && t < nearest) { nearest = t; hitVehicle = v; hitPed = null; }
    }
    const end = this.v5.copy(origin).addScaledVector(direction, nearest);
    this.effects.tracer(origin, end, spec.color);
    if (hitPed) {
      hitPed.health -= spec.damage; this.effects.burst(end, 0xd74d55, 5, 2.5);
      if (hitPed.health <= 0) this.killPedestrian(hitPed, false); else if (!hitPed.police) { hitPed.state = "flee"; hitPed.timer = 5; }
      return true;
    }
    if (hitVehicle) {
      this.damageVehicle(hitVehicle, spec.damage); this.effects.burst(end, 0xffb266, 5, 3.4); this.addWanted(hitVehicle.detailKind === "police" ? 0.30 : 0.18); return true;
    }
    if (nearest < spec.range) this.effects.burst(end, 0xe2be86, 3, 2);
    return false;
  }
  private updateHud(dt: number): void {
    const spec = WEAPONS[this.weaponIndex], ammo = this.ammo[this.weaponIndex];
    this.hud.update({ health: this.health, vehicleHealth: this.activeVehicle?.health ?? 100, speed: this.activeVehicle?.speed ?? 0, driving: !!this.activeVehicle, weapon: spec, mag: ammo.mag, reserve: ammo.reserve, appearance: this.appearance, money: this.money, wanted: this.wanted, contracts: this.contracts, missionStage: this.missionStage }, dt);
  }
  private updateLOD(): void {
    const target = this.activeVehicle?.position ?? this.playerPosition;
    let nearest: Vehicle | null = this.activeVehicle, best = this.activeVehicle ? 0 : 25;
    if (!nearest) for (const v of this.vehicles) if (v.active && v.detail) { const d = distanceXZ(v.position, target); if (d < best) { best = d; nearest = v; } }
    for (const v of this.vehicles) if (v.detail) {
      const detailed = !this.forceSimpleCars && v.active && v === nearest; v.detail.visible = detailed; v.simple.visible = !detailed;
    }
  }
  private resize(): void {
    const w = window.innerWidth, h = window.innerHeight; this.camera.aspect = w / Math.max(1, h); this.camera.updateProjectionMatrix(); this.renderer.setSize(w, h, false);
  }
  private render(): void {
    if (this.disposed) return;
    this.renderer.render(this.scene, this.camera);
    if (!this.ready) { this.ready = true; window.__GAME_READY__ = true; }
    this.frameCounter++;
    const now = performance.now(), span = now - this.fpsTimer;
    if (span >= 500) {
      this.fps = Math.round(this.frameCounter * 1000 / span); this.frameCounter = 0; this.fpsTimer = now;
      this.lowFpsTime = this.fps < QUALITY.DEGRADE_FPS ? this.lowFpsTime + span / 1000 : 0;
      if (this.lowFpsTime > 2) {
        if (this.renderer.getPixelRatio() > 1) { this.renderer.setPixelRatio(1); this.resize(); }
        else if (!this.forceSimpleCars) { this.forceSimpleCars = true; this.updateLOD(); }
        this.effects.quality = 0.55; this.lowFpsTime = 0;
      }
    }
  }
  snapshot(): Snapshot {
    const p = this.activeVehicle?.position ?? this.playerPosition;
    let entities = 0; for (const v of this.vehicles) if (v.active) entities++; for (const p of this.pedestrians) if (p.active) entities++;
    return { state: this.machine.state, x: p.x, y: p.y, z: p.z, inVehicle: !!this.activeVehicle, vehicleSpeed: this.activeVehicle?.speed ?? 0, weapon: WEAPONS[this.weaponIndex].id, appearance: this.appearance, health: this.health, wanted: this.wanted, missionStage: this.missionStage, contracts: this.contracts, money: this.money, shots: this.shots, hits: this.hits, drawCalls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles, fps: this.fps, entities };
  }
  debugTeleport(x: number, z: number): void {
    const p = this.activeVehicle?.position ?? this.playerPosition; p.set(x, 0, z); resolveCircle(p, 0.42, this.world.blockers, GAME_CONFIG.CITY_HALF);
    if (this.activeVehicle) this.syncVehicle(this.activeVehicle); else this.player.root.position.copy(p); this.updateCamera(1);
  }
  debugTeleportToVehicle(index = 0): void { const v = this.vehicles[index]; if (v?.active) this.debugTeleport(v.position.x + 2.2, v.position.z); }
  debugSetWanted(value: number): void { this.wanted = clamp(value, 0, 5); this.lastCrime = this.elapsed; this.copSpawnTimer = 0; }
  debugPrepareTarget(): void {
    const p = this.pedestrians[0]; p.position.set(0, 0, -8); p.active = true; p.state = "walk"; p.health = 70; p.speed = 0; p.timer = 100; p.rig.root.visible = true; p.rig.root.position.copy(p.position);
    this.activeVehicle = null; this.player.root.visible = true; this.playerPosition.set(0, 0, 0); this.player.root.position.copy(this.playerPosition); this.cameraYaw = 0; this.cameraPitch = 0; this.playerYaw = 0; this.updateCamera(1);
  }
  debugDeliver(): void { if (this.activeVehicle && this.missionStage === 1) { const g = this.world.garages[Math.min(this.contracts, 2)]; this.activeVehicle.position.copy(g); this.activeVehicle.speed = 0; this.syncVehicle(this.activeVehicle); } }
  debugDamage(value: number): void { this.health = Math.max(0, this.health - value); }
  debugWin(): void { this.contracts = 3; this.money = Math.max(this.money, 3000); this.finish(true); }
  dispose(): void {
    if (this.disposed) return; this.disposed = true; this.loop.stop(); this.input.dispose(); this.audio.dispose();
    for (const off of this.disposers) off(); this.disposers = [];
    for (const asset of Object.values(this.detailed)) asset?.dispose();
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose(); const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) { for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose(); material.dispose(); }
      }
    });
    this.renderer.dispose(); window.__GAME_READY__ = false;
  }
}

function raySphere(origin: THREE.Vector3, direction: THREE.Vector3, cx: number, cy: number, cz: number, radius: number): number {
  const ox = cx - origin.x, oy = cy - origin.y, oz = cz - origin.z;
  const tca = ox * direction.x + oy * direction.y + oz * direction.z;
  if (tca < 0) return -1;
  const d2 = ox * ox + oy * oy + oz * oz - tca * tca, r2 = radius * radius;
  if (d2 > r2) return -1;
  return Math.max(0, tca - Math.sqrt(r2 - d2));
}
