import { BTN } from "../sim/world";

export type InputFrame = { mx: number; mz: number; lookX: number; lookY: number; buttons: number; inspect: boolean; scoreboard: boolean; pause: boolean };

export class Input {
  private keys = new Set<string>();
  private mouse = new Set<number>();
  private dx = 0;
  private dy = 0;
  private taps = 0;
  private inspect = false;
  private padPrev: boolean[] = [];
  /** Lets automated tests drive the game without pointer lock. */
  force = false;
  virtual = { mx: 0, mz: 0, buttons: 0 };
  usingPad = false;
  /** Set when the browser refuses pointer lock (e.g. a sandboxed iframe): mouse look without capture. */
  fallback = false;
  private lockedOnce = false;
  private lockErrors = 0;
  private escape = false;
  private padSprint = false;
  private handlers: [EventTarget, string, EventListener][] = [];

  constructor(private canvas: HTMLCanvasElement) {
    const on = (t: EventTarget, n: string, f: (e: never) => void) => { t.addEventListener(n, f as EventListener, { passive: false }); this.handlers.push([t, n, f as EventListener]); };
    on(window, "keydown", (e: KeyboardEvent) => {
      if (!this.active) return;
      e.preventDefault();
      if (!e.repeat) {
        if (e.code === "Escape" && this.fallback) this.escape = true;
        if (e.code === "KeyQ" || e.code === "Digit1" || e.code === "Digit2") this.taps |= BTN.SWAP;
        if (e.code === "KeyG") this.taps |= BTN.LETHAL;
        if (e.code === "KeyE") this.taps |= BTN.TACTICAL;
        if (e.code === "KeyF") this.inspect = true;
      }
      this.keys.add(e.code);
    });
    on(window, "keyup", (e: KeyboardEvent) => this.keys.delete(e.code));
    on(window, "mousedown", (e: MouseEvent) => { if (this.active) { this.mouse.add(e.button); this.usingPad = false; } });
    on(window, "mouseup", (e: MouseEvent) => this.mouse.delete(e.button));
    on(window, "mousemove", (e: MouseEvent) => { if (document.pointerLockElement === this.canvas || (this.fallback && e.target === this.canvas)) { this.dx += e.movementX; this.dy += e.movementY; } });
    on(document, "pointerlockchange", () => { if (document.pointerLockElement === this.canvas) { this.lockedOnce = true; this.fallback = false; } });
    on(document, "pointerlockerror", () => this.lockFailed());
    on(window, "wheel", () => { if (this.active) this.taps |= BTN.SWAP; });
    on(window, "contextmenu", (e: Event) => e.preventDefault());
    on(window, "blur", () => { this.keys.clear(); this.mouse.clear(); });
  }

  get active() { return this.force || this.fallback || document.pointerLockElement === this.canvas; }

  private lockFailed() {
    // A single failure can just be the browser's cool-down after pressing Escape.
    if (!this.lockedOnce && ++this.lockErrors >= 2) this.fallback = true;
  }

  lock() {
    try {
      const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      p?.catch?.(() => this.lockFailed());
    } catch { this.lockFailed(); }
  }

  poll(dt: number, sens: number, padSens: number, invert: boolean): InputFrame {
    const k = (c: string) => this.keys.has(c);
    let mx = (k("KeyD") ? 1 : 0) - (k("KeyA") ? 1 : 0) + this.virtual.mx;
    let mz = (k("KeyW") || k("ArrowUp") ? 1 : 0) - (k("KeyS") || k("ArrowDown") ? 1 : 0) + this.virtual.mz;
    let lookX = this.dx * 0.0022 * sens, lookY = this.dy * 0.0022 * sens * (invert ? -1 : 1);
    let b = this.taps | this.virtual.buttons;
    if (this.mouse.has(0)) b |= BTN.FIRE;
    if (this.mouse.has(2) || k("KeyV")) b |= BTN.ADS;
    if (k("Space")) b |= BTN.JUMP;
    if (k("KeyC")) b |= BTN.CROUCH;
    if (k("ShiftLeft") || k("ShiftRight")) b |= BTN.SPRINT;
    if (k("KeyR")) b |= BTN.RELOAD;
    let scoreboard = k("Tab"), pause = this.escape, inspect = this.inspect;
    this.escape = false;

    const pad = navigator.getGamepads?.().find((p) => p && p.connected);
    if (pad) {
      const dz = (v: number) => (Math.abs(v) < 0.14 ? 0 : (v - Math.sign(v) * 0.14) / 0.86);
      const down = pad.buttons.map((x) => x.pressed || x.value > 0.4);
      const edge = (i: number) => down[i] && !this.padPrev[i];
      const lx = dz(pad.axes[0] ?? 0), ly = dz(pad.axes[1] ?? 0), rx = dz(pad.axes[2] ?? 0), ry = dz(pad.axes[3] ?? 0);
      if (lx || ly || rx || ry || down.some(Boolean)) this.usingPad = true;
      mx += lx; mz -= ly;
      lookX += rx * Math.abs(rx) * 3.4 * padSens * dt;
      lookY += ry * Math.abs(ry) * 2.4 * padSens * dt * (invert ? -1 : 1);
      if (down[7]) b |= BTN.FIRE;
      if (down[6]) b |= BTN.ADS;
      if (down[0]) b |= BTN.JUMP;
      if (down[1]) b |= BTN.CROUCH;
      if (down[2]) b |= BTN.RELOAD;
      // left-stick click latches sprint until the stick returns
      if (edge(10)) this.padSprint = true;
      if (ly > -0.4) this.padSprint = false;
      if (this.padSprint) b |= BTN.SPRINT;
      if (edge(3)) b |= BTN.SWAP;
      if (edge(5)) b |= BTN.LETHAL;
      if (edge(4)) b |= BTN.TACTICAL;
      if (edge(11)) inspect = true;
      if (edge(9)) pause = true;
      if (down[8]) scoreboard = true;
      this.padPrev = down;
    }
    this.dx = this.dy = 0;
    this.taps = 0;
    this.inspect = false;
    return { mx: Math.max(-1, Math.min(1, mx)), mz: Math.max(-1, Math.min(1, mz)), lookX, lookY, buttons: b, inspect, scoreboard, pause };
  }

  dispose() { this.handlers.forEach(([t, n, f]) => t.removeEventListener(n, f)); }
}
