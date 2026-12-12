import { INPUT_CONFIG } from "./config";

const KEYMAP: Record<string, [axis: "moveX" | "moveZ", dir: 1 | -1]> = {
  KeyW: ["moveZ", 1], ArrowUp: ["moveZ", 1],
  KeyS: ["moveZ", -1], ArrowDown: ["moveZ", -1],
  KeyA: ["moveX", -1], ArrowLeft: ["moveX", -1],
  KeyD: ["moveX", 1], ArrowRight: ["moveX", 1],
};
const BLOCKED = new Set([...Object.keys(KEYMAP), "Space", "KeyE", "KeyQ", "KeyR", "KeyC", "KeyF", "Digit1", "Digit2", "Digit3"]);
type ControlEvent = CustomEvent<{ control: string; down: boolean }>;

export class Input {
  moveX = 0;
  moveZ = 0;
  fireHeld = false;
  private virtualFire = false;
  private mouseFire = false;
  private yawDelta = 0;
  private pitchDelta = 0;
  private readonly look = { yaw: 0, pitch: 0 };
  readonly actions = new Set<string>();
  private held = new Set<string>();
  private touchMoveId: number | null = null;
  private touchAimId: number | null = null;
  private touchMoveOrigin = { x: 0, y: 0 };
  private touchAimOrigin = { x: 0, y: 0 };
  private unsubscribe: Array<() => void> = [];

  constructor(private target: HTMLElement = document.body) {
    const on = <T extends Event>(el: Window | Document | HTMLElement, type: string, fn: (e: T) => void, opts?: AddEventListenerOptions) => {
      const handler = fn as EventListener;
      el.addEventListener(type, handler, opts);
      this.unsubscribe.push(() => el.removeEventListener(type, handler, opts));
    };
    on<KeyboardEvent>(window, "keydown", (e) => {
      if (BLOCKED.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      if (KEYMAP[e.code] || e.code === "KeyF" || e.code === "Space" || e.code === "ShiftLeft" || e.code === "ShiftRight") this.held.add(e.code);
      if (e.code === "KeyF") this.syncFire();
      this.actions.add(e.code);
      this.recomputeAxes();
    });
    on<KeyboardEvent>(window, "keyup", (e) => {
      this.held.delete(e.code);
      if (e.code === "KeyF") this.syncFire();
      this.recomputeAxes();
    });
    on(window, "blur", () => this.release());
    on(document, "visibilitychange", () => { if (document.hidden) this.release(); });
    on<MouseEvent>(window, "mousemove", (e) => {
      if (document.pointerLockElement || e.buttons > 0) {
        this.yawDelta -= e.movementX * INPUT_CONFIG.MOUSE_SENS_X * (INPUT_CONFIG.INVERT_X ? -1 : 1);
        this.pitchDelta += -e.movementY * INPUT_CONFIG.MOUSE_SENS_Y * (INPUT_CONFIG.INVERT_Y ? -1 : 1);
      }
    });
    on<MouseEvent>(target, "mousedown", (e) => {
      if (e.button === 0) { this.mouseFire = true; this.syncFire(); }
    });
    on<MouseEvent>(window, "mouseup", (e) => {
      if (e.button === 0) { this.mouseFire = false; this.syncFire(); }
    });
    on<MouseEvent>(target, "contextmenu", (e) => e.preventDefault());
    on<WheelEvent>(target, "wheel", (e) => { e.preventDefault(); this.actions.add("KeyQ"); }, { passive: false });
    on<ControlEvent>(window, "game-control", (e) => {
      const { control, down } = e.detail;
      if (control === "fire") { this.virtualFire = down; this.syncFire(); }
      if (down && control === "interact") this.actions.add("KeyE");
      if (down && control === "weapon") this.actions.add("KeyQ");
      if (down && control === "reload") this.actions.add("KeyR");
      if (down && control === "brake") this.held.add("Space");
      if (!down && control === "brake") this.held.delete("Space");
    });
    on<TouchEvent>(target, "touchstart", (e) => { e.preventDefault(); this.onTouch(e, true); }, { passive: false });
    on<TouchEvent>(target, "touchmove", (e) => { e.preventDefault(); this.onTouch(e, false); }, { passive: false });
    on<TouchEvent>(target, "touchend", (e) => this.onTouchEnd(e), { passive: true });
    on<TouchEvent>(target, "touchcancel", (e) => this.onTouchEnd(e), { passive: true });
  }

  private syncFire(): void { this.fireHeld = this.virtualFire || this.mouseFire || this.held.has("KeyF"); }
  isDown(code: string): boolean {
    if (code === "KeyF") this.syncFire();
    return this.held.has(code);
  }
  release(): void {
    this.held.clear();
    this.actions.clear();
    this.mouseFire = false;
    this.virtualFire = false;
    this.fireHeld = false;
    this.touchMoveId = null;
    this.touchAimId = null;
    this.yawDelta = 0;
    this.pitchDelta = 0;
    this.recomputeAxes();
  }
  dispose(): void {
    for (const off of this.unsubscribe) off();
    this.unsubscribe = [];
    this.actions.clear();
    this.release();
  }
  private onTouch(e: TouchEvent, start: boolean): void {
    const w = window.innerWidth;
    for (const t of Array.from(e.changedTouches)) {
      if (start) {
        if (t.clientX < w * 0.48 && this.touchMoveId === null) {
          this.touchMoveId = t.identifier;
          this.touchMoveOrigin.x = t.clientX; this.touchMoveOrigin.y = t.clientY;
        } else if (t.clientX >= w * 0.40 && this.touchAimId === null) {
          this.touchAimId = t.identifier;
          this.touchAimOrigin.x = t.clientX; this.touchAimOrigin.y = t.clientY;
        }
      } else if (t.identifier === this.touchMoveId) {
        this.moveX = clamp((t.clientX - this.touchMoveOrigin.x) / 52, -1, 1);
        this.moveZ = clamp(-(t.clientY - this.touchMoveOrigin.y) / 52, -1, 1);
      } else if (t.identifier === this.touchAimId) {
        this.yawDelta -= (t.clientX - this.touchAimOrigin.x) * INPUT_CONFIG.MOUSE_SENS_X * 0.65;
        this.pitchDelta += -(t.clientY - this.touchAimOrigin.y) * INPUT_CONFIG.MOUSE_SENS_Y * 0.65;
        this.touchAimOrigin.x = t.clientX; this.touchAimOrigin.y = t.clientY;
      }
    }
  }
  private onTouchEnd(e: TouchEvent): void {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.touchMoveId) { this.touchMoveId = null; this.recomputeAxes(); }
      else if (t.identifier === this.touchAimId) this.touchAimId = null;
    }
  }
  private recomputeAxes(): void {
    let x = 0, z = 0;
    for (const code of this.held) {
      const m = KEYMAP[code];
      if (m) { if (m[0] === "moveX") x += m[1]; else z += m[1]; }
    }
    this.moveX = clamp(x, -1, 1);
    this.moveZ = clamp(z, -1, 1);
  }
  consumeLook(): { yaw: number; pitch: number } {
    this.look.yaw = this.yawDelta; this.look.pitch = this.pitchDelta;
    this.yawDelta = 0; this.pitchDelta = 0;
    return this.look;
  }
  consumeAction(code: string): boolean {
    const has = this.actions.has(code);
    if (has) this.actions.delete(code);
    return has;
  }
}
function clamp(v: number, lo: number, hi: number): number { return v < lo ? lo : v > hi ? hi : v; }
