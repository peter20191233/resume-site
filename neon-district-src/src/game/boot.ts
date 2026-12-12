import { NeonGame } from "./game";
import type { Snapshot } from "./types";

declare global {
  interface Window {
    __gameProbe?: () => { x: number; y: number; z: number };
    __GAME_READY__?: boolean;
    __gameDebug?: {
      snapshot: () => Snapshot;
      teleport: (x: number, z: number) => void;
      teleportToVehicle: (index?: number) => void;
      setWanted: (value: number) => void;
      prepareTarget: () => void;
      deliver: () => void;
      damage: (value: number) => void;
      win: () => void;
    };
  }
}
let session: NeonGame | null = null;

export function startGame(canvas: HTMLCanvasElement): void {
  stopGame();
  const game = new NeonGame(canvas); session = game;
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    void navigator.serviceWorker.register(new URL(`${import.meta.env.BASE_URL}sw.js`, window.location.href)).catch(() => undefined);
  }
  window.__gameProbe = () => { const s = game.snapshot(); return { x: s.x, y: s.y, z: s.z }; };
  window.__gameDebug = {
    snapshot: () => game.snapshot(),
    teleport: (x, z) => game.debugTeleport(x, z),
    teleportToVehicle: (index) => game.debugTeleportToVehicle(index),
    setWanted: (value) => game.debugSetWanted(value),
    prepareTarget: () => game.debugPrepareTarget(),
    deliver: () => game.debugDeliver(),
    damage: (value) => game.debugDamage(value),
    win: () => game.debugWin(),
  };
}
export function stopGame(): void {
  session?.dispose(); session = null;
  delete window.__gameProbe; delete window.__gameDebug; window.__GAME_READY__ = false;
}
