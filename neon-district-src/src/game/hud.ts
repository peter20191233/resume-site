import { APPEARANCES, GAME_CONFIG, WEAPONS, type WeaponSpec } from "./config";
import type { GameState } from "./state";
import type { Blocker, Pedestrian, Vehicle } from "./types";
import type * as THREE from "three";

export interface HudData {
  health: number; vehicleHealth: number; speed: number; driving: boolean;
  weapon: WeaponSpec; mag: number; reserve: number; appearance: number;
  money: number; wanted: number; contracts: number; missionStage: number;
}
export class Hud {
  private root = document.getElementById("game-root")!;
  private minimap = document.getElementById("minimap") as HTMLCanvasElement;
  private ctx = this.minimap.getContext("2d")!;
  private staticMap = document.createElement("canvas");
  private notificationTimer = 0;
  private damage = 0;
  private lastText = new Map<string, string>();
  constructor(blockers: readonly Blocker[]) {
    this.staticMap.width = this.staticMap.height = 180;
    const c = this.staticMap.getContext("2d")!;
    c.fillStyle = "#0a151d"; c.fillRect(0, 0, 180, 180);
    const s = 0.68, o = 90;
    c.fillStyle = "#25333a";
    for (const r of [-96, -64, -32, 0, 32, 64, 96]) {
      c.fillRect(o + (r - 5) * s, 0, 10 * s, 180); c.fillRect(0, o + (r - 5) * s, 180, 10 * s);
    }
    c.fillStyle = "#445054";
    for (const b of blockers) c.fillRect(o + b.minX * s, o + b.minZ * s, (b.maxX - b.minX) * s, (b.maxZ - b.minZ) * s);
    c.strokeStyle = "rgba(87,240,208,.18)"; c.strokeRect(.5, .5, 179, 179);
  }
  private text(id: string, value: string): void {
    if (this.lastText.get(id) === value) return;
    const el = document.getElementById(id); if (el) el.textContent = value;
    this.lastText.set(id, value);
  }
  setState(state: GameState): void { this.root.dataset.state = state; }
  update(data: HudData, dt: number): void {
    this.root.dataset.driving = String(data.driving);
    this.text("contract-label", `КОНТРАКТ 0${Math.min(data.contracts + 1, 3)} / 03`);
    const objectives = data.missionStage === 0
      ? ["Нужны колёса", "Подойдите к отмеченному авто и нажмите E"]
      : data.missionStage === 1
        ? ["Горячая доставка", "Доставьте машину в оранжевую зону и остановитесь"]
        : ["Оторвитесь от хвоста", "Скройтесь от полиции, пока розыск не спадёт"];
    this.text("objective-title", objectives[0]); this.text("objective-detail", objectives[1]);
    this.text("health-value", String(Math.ceil(data.health)));
    (document.getElementById("health-bar") as HTMLElement).style.width = `${Math.max(0, data.health)}%`;
    this.text("vehicle-value", String(Math.ceil(data.vehicleHealth)));
    (document.getElementById("vehicle-bar") as HTMLElement).style.width = `${Math.max(0, data.vehicleHealth)}%`;
    this.text("speed-value", String(Math.round(Math.abs(data.speed) * 3.6)));
    this.text("weapon-name", data.weapon.name.toUpperCase());
    this.text("ammo-mag", String(data.mag).padStart(2, "0")); this.text("ammo-reserve", String(data.reserve));
    this.text("appearance-name", `C · ${APPEARANCES[data.appearance].name.toUpperCase()}`);
    this.text("title-appearance-name", APPEARANCES[data.appearance].name.toUpperCase());
    for (let i = 0; i < WEAPONS.length; i++) document.getElementById(`slot-${i}`)?.classList.toggle("active", WEAPONS[i].id === data.weapon.id);
    this.text("money", `$ ${String(data.money).padStart(4, "0")}`);
    const level = Math.min(5, Math.max(0, Math.ceil(data.wanted - 0.08)));
    this.text("wanted", "★".repeat(level) + "☆".repeat(5 - level));
    if (this.notificationTimer > 0) {
      this.notificationTimer -= dt;
      (document.getElementById("notification") as HTMLElement).style.opacity = String(Math.min(1, this.notificationTimer * 2));
    }
    if (this.damage > 0) {
      this.damage = Math.max(0, this.damage - dt * 2.5);
      (document.getElementById("damage-flash") as HTMLElement).style.opacity = String(this.damage);
    }
  }
  prompt(value: string): void {
    const el = document.getElementById("interaction-prompt") as HTMLElement;
    this.text("interaction-prompt", value); el.style.opacity = value ? "1" : "0";
  }
  notify(value: string, seconds = 2.5): void {
    this.text("notification", value); this.notificationTimer = seconds;
    (document.getElementById("notification") as HTMLElement).style.opacity = "1";
  }
  reloading(active: boolean): void { (document.getElementById("reload-indicator") as HTMLElement).style.opacity = active ? "1" : "0"; }
  hit(): void { this.damage = 0.72; (document.getElementById("damage-flash") as HTMLElement).style.opacity = "0.72"; }
  setEnd(victory: boolean, contracts: number, money: number, accuracy: number): void {
    this.text("end-tag", victory ? "ALL CONTRACTS CLOSED" : "RUN TERMINATED");
    this.text("end-title", victory ? "ГОРОД ТВОЙ" : "ТЕБЯ ДОСТАЛИ");
    this.text("end-copy", victory ? "Три контракта закрыты. Утром город проснётся с новой легендой." : "Контракты остаются в городе. Следующий заезд — новая история.");
    this.text("end-contracts", `${contracts} / 3`); this.text("end-money", `$ ${money}`); this.text("end-accuracy", `${accuracy}%`);
  }
  drawMinimap(player: THREE.Vector3, yaw: number, vehicles: readonly Vehicle[], pedestrians: readonly Pedestrian[], objective: THREE.Vector3 | null): void {
    const c = this.ctx, s = 0.68, o = 90;
    c.clearRect(0, 0, 180, 180); c.drawImage(this.staticMap, 0, 0);
    if (objective) {
      c.strokeStyle = "#ff784c"; c.lineWidth = 2; c.beginPath(); c.arc(o + objective.x * s, o + objective.z * s, 5, 0, Math.PI * 2); c.stroke();
    }
    for (const v of vehicles) if (v.active) {
      c.fillStyle = v.behavior === "police" ? "#ff536c" : "#8ba6a5";
      c.fillRect(o + v.position.x * s - 1.5, o + v.position.z * s - 2.5, 3, 5);
    }
    for (const p of pedestrians) if (p.active && p.police) {
      c.fillStyle = "#ff5d6c"; c.beginPath(); c.arc(o + p.position.x * s, o + p.position.z * s, 2, 0, Math.PI * 2); c.fill();
    }
    c.save(); c.translate(o + player.x * s, o + player.z * s); c.rotate(-yaw);
    c.fillStyle = "#57f0d0"; c.beginPath(); c.moveTo(0, -7); c.lineTo(4.8, 5); c.lineTo(0, 3); c.lineTo(-4.8, 5); c.closePath(); c.fill(); c.restore();
    c.strokeStyle = "rgba(87,240,208,.25)"; c.strokeRect(o - GAME_CONFIG.CITY_HALF * s, o - GAME_CONFIG.CITY_HALF * s, GAME_CONFIG.CITY_HALF * 2 * s, GAME_CONFIG.CITY_HALF * 2 * s);
  }
}
