import type { WeaponId } from "./config";

export type SfxId = "hit" | "pickup" | "ui" | "explosion" | "win" | "lose" | "reload" | "crash" | "empty";
const MUTE_KEY = "neon-district.muted";
function readMuted(): boolean { try { return localStorage.getItem(MUTE_KEY) === "1"; } catch { return false; } }

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bass: OscillatorNode | null = null;
  private bassGain: GainNode | null = null;
  private engine: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private siren: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private disposed = false;
  private sirenPhase = 0;
  muted = readMuted();
  private readonly unlock = () => { this.ensureCtx(); this.detachUnlock(); };
  constructor() {
    window.addEventListener("pointerdown", this.unlock);
    window.addEventListener("keydown", this.unlock);
  }
  private detachUnlock(): void {
    window.removeEventListener("pointerdown", this.unlock);
    window.removeEventListener("keydown", this.unlock);
  }
  private ensureCtx(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.42;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }
  toggleMute(): boolean {
    this.muted = !this.muted;
    try { localStorage.setItem(MUTE_KEY, this.muted ? "1" : "0"); } catch { /* browser-local only */ }
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.42;
    return this.muted;
  }
  startMusic(): void {
    if (this.disposed || this.bass) return;
    const ctx = this.ensureCtx();
    if (!this.master) return;
    this.bass = ctx.createOscillator(); this.bassGain = ctx.createGain();
    this.bass.type = "triangle"; this.bass.frequency.value = 55; this.bassGain.gain.value = 0.035;
    this.bass.connect(this.bassGain).connect(this.master); this.bass.start();
    this.engine = ctx.createOscillator(); this.engineGain = ctx.createGain();
    this.engine.type = "sawtooth"; this.engine.frequency.value = 48; this.engineGain.gain.value = 0;
    this.engine.connect(this.engineGain).connect(this.master); this.engine.start();
    this.siren = ctx.createOscillator(); this.sirenGain = ctx.createGain();
    this.siren.type = "square"; this.siren.frequency.value = 650; this.sirenGain.gain.value = 0;
    this.siren.connect(this.sirenGain).connect(this.master); this.siren.start();
  }
  update(dt: number, speed: number, driving: boolean, wanted: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engine?.frequency.setTargetAtTime(48 + Math.abs(speed) * 4.2, t, 0.04);
    this.engineGain?.gain.setTargetAtTime(driving ? 0.032 : 0, t, 0.08);
    this.sirenPhase += dt * 5.5;
    if (this.siren) this.siren.frequency.setTargetAtTime(660 + Math.sin(this.sirenPhase) * 180, t, 0.02);
    this.sirenGain?.gain.setTargetAtTime(wanted >= 1.8 ? 0.012 : 0, t, 0.12);
    this.bassGain?.gain.setTargetAtTime(wanted > 0.2 ? 0.065 : 0.035, t, 0.25);
    this.bass?.frequency.setTargetAtTime(wanted > 2.5 ? 65.4 : 55, t, 0.25);
  }
  shot(id: WeaponId): void {
    if (id === "shotgun") this.tone("sawtooth", 105, 34, 0.22, 0.28);
    else if (id === "smg") this.tone("square", 190, 68, 0.075, 0.13);
    else this.tone("square", 240, 72, 0.105, 0.17);
  }
  sfx(id: SfxId): void {
    const spec: Record<SfxId, [OscillatorType, number, number, number, number]> = {
      hit: ["square", 150, 62, 0.10, 0.18], pickup: ["sine", 610, 1040, 0.18, 0.20],
      ui: ["sine", 420, 560, 0.06, 0.12], explosion: ["sawtooth", 120, 26, 0.48, 0.34],
      win: ["sine", 523, 1046, 0.60, 0.25], lose: ["sawtooth", 220, 48, 0.65, 0.24],
      reload: ["triangle", 310, 210, 0.09, 0.09], crash: ["square", 90, 42, 0.16, 0.22],
      empty: ["square", 180, 170, 0.035, 0.06],
    };
    this.tone(...spec[id]);
  }
  private tone(type: OscillatorType, f0: number, f1: number, dur: number, gain: number): void {
    if (this.disposed || this.muted) return;
    const ctx = this.ensureCtx(); if (!this.master) return;
    const t = ctx.currentTime, osc = ctx.createOscillator(), env = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    env.gain.setValueAtTime(gain, t); env.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(env).connect(this.master); osc.start(t); osc.stop(t + dur);
  }
  dispose(): void {
    if (this.disposed) return; this.disposed = true; this.detachUnlock();
    for (const osc of [this.bass, this.engine, this.siren]) { try { osc?.stop(); } catch { /* already stopped */ } }
    this.bass = this.engine = this.siren = null;
    this.master?.disconnect(); this.master = null;
    const ctx = this.ctx; this.ctx = null;
    if (ctx && ctx.state !== "closed") void ctx.close();
  }
}
