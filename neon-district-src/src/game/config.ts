export const INPUT_CONFIG = {
  MOUSE_SENS_X: 0.0024,
  MOUSE_SENS_Y: 0.0020,
  INVERT_X: false,
  INVERT_Y: false,
} as const;

export const GAME_CONFIG = {
  CITY_HALF: 112,
  ROAD_WIDTH: 10,
  BLOCK: 32,
  PLAYER_SPEED: 6.2,
  SPRINT_SPEED: 9.0,
  PLAYER_RADIUS: 0.42,
  MAX_HEALTH: 100,
  MAX_CIVILIANS: 12,
  MAX_OFFICERS: 5,
  MAX_TRACERS: 36,
  MAX_PARTICLES: 120,
  FIXED_HUD_RATE: 0.08,
} as const;

export const QUALITY = {
  MAX_DPR: 1.6,
  MOBILE_DPR: 1.25,
  PARTICLES_HIGH: 120,
  PARTICLES_LOW: 55,
  DEGRADE_FPS: 42,
} as const;

export type WeaponId = "pistol" | "smg" | "shotgun";
export interface WeaponSpec {
  id: WeaponId;
  name: string;
  short: string;
  damage: number;
  rate: number;
  mag: number;
  reserve: number;
  reload: number;
  spread: number;
  pellets: number;
  range: number;
  color: number;
}
export const WEAPONS: readonly WeaponSpec[] = [
  { id: "pistol", name: "Пистолет P9", short: "P9", damage: 34, rate: 0.30, mag: 12, reserve: 72, reload: 1.05, spread: 0.008, pellets: 1, range: 70, color: 0xffd27a },
  { id: "smg", name: "ПП Вектор", short: "SMG", damage: 16, rate: 0.095, mag: 30, reserve: 150, reload: 1.45, spread: 0.026, pellets: 1, range: 58, color: 0x62f5d2 },
  { id: "shotgun", name: "Дробовик R12", short: "R12", damage: 17, rate: 0.78, mag: 6, reserve: 36, reload: 1.75, spread: 0.085, pellets: 7, range: 34, color: 0xff8a5b },
] as const;

export const APPEARANCES = [
  { name: "Курьер", jacket: 0xe86d3c, shirt: 0x202c3c, pants: 0x18202c, skin: 0xd9a077, hair: 0x241b19 },
  { name: "Неон", jacket: 0x1b9c9c, shirt: 0xe5e0d2, pants: 0x252438, skin: 0xb97858, hair: 0x10151d },
  { name: "Кримсон", jacket: 0x8f3046, shirt: 0x191b24, pants: 0x11151c, skin: 0xe1b18d, hair: 0x3a2118 },
  { name: "Сафари", jacket: 0xb59a67, shirt: 0x38433b, pants: 0x3b352e, skin: 0x8e5b42, hair: 0x161311 },
] as const;

export const PALETTE = {
  sky: 0x172333,
  fog: 0x1a2937,
  ground: 0x1d2930,
  road: 0x242b32,
  sidewalk: 0x5a6062,
  lane: 0xd8bd7a,
  cyan: 0x57f0d0,
  orange: 0xff784c,
  red: 0xff4f5f,
} as const;
