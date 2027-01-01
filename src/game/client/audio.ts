import type { V3 } from "../sim/math";
import type { WeaponId } from "../sim/weapons";

type Voice = { thump: number; crack: number; body: number; tail: number; bright: number };
const VOICES: Record<WeaponId, Voice> = {
  warden: { thump: 95, crack: 1, body: 1300, tail: 0.55, bright: 3800 },
  halberd: { thump: 130, crack: 0.9, body: 2100, tail: 0.42, bright: 5600 },
  viper: { thump: 190, crack: 0.7, body: 2900, tail: 0.25, bright: 6500 },
  hornet: { thump: 115, crack: 0.65, body: 1500, tail: 0.3, bright: 3600 },
  longbow: { thump: 62, crack: 1.3, body: 1000, tail: 1.4, bright: 4200 },
  sentinel: { thump: 88, crack: 1.1, body: 1600, tail: 0.8, bright: 4800 },
  breaker: { thump: 55, crack: 1, body: 800, tail: 0.75, bright: 2600 },
  bulwark: { thump: 80, crack: 1, body: 1150, tail: 0.5, bright: 3300 },
  talon: { thump: 170, crack: 0.8, body: 2400, tail: 0.3, bright: 5200 },
  marshal: { thump: 75, crack: 1.2, body: 1400, tail: 0.85, bright: 3900 },
};

export class Audio {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private musicGain!: GainNode;
  private noise!: AudioBuffer;
  private cache = new Map<string, AudioBuffer>();
  private ambience: AudioScheduledSourceNode[] = [];
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private birdTimer: ReturnType<typeof setInterval> | null = null;
  private vol = { master: 0.8, sfx: 0.9, music: 0.35 };

  /** Must be called from a user gesture. */
  unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 6;
      this.master.connect(comp).connect(this.ctx.destination);
      this.sfx = this.ctx.createGain(); this.sfx.connect(this.master);
      this.musicGain = this.ctx.createGain(); this.musicGain.connect(this.master);
      const len = this.ctx.sampleRate * 2;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.setVolumes(this.vol);
    }
    void this.ctx.resume();
  }

  setVolumes(v: { master: number; sfx: number; music: number }) {
    this.vol = { master: v.master, sfx: v.sfx, music: v.music };
    if (!this.ctx) return;
    this.master.gain.value = v.master;
    this.sfx.gain.value = v.sfx;
    this.musicGain.gain.value = v.music * 0.5;
  }

  listener(pos: V3, yaw: number, pitch: number) {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    const fx = -Math.sin(yaw) * Math.cos(pitch), fy = Math.sin(pitch), fz = -Math.cos(yaw) * Math.cos(pitch);
    if (l.positionX) {
      l.positionX.value = pos.x; l.positionY.value = pos.y; l.positionZ.value = pos.z;
      l.forwardX.value = fx; l.forwardY.value = fy; l.forwardZ.value = fz;
      l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } else { l.setPosition(pos.x, pos.y, pos.z); l.setOrientation(fx, fy, fz, 0, 1, 0); }
  }

  private output(at?: V3, gain = 1): AudioNode {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.value = gain;
    if (!at) { g.connect(this.sfx); return g; }
    const p = ctx.createPanner();
    p.panningModel = "HRTF"; p.distanceModel = "inverse"; p.refDistance = 3; p.rolloffFactor = 1.1; p.maxDistance = 90;
    p.positionX.value = at.x; p.positionY.value = at.y; p.positionZ.value = at.z;
    g.connect(p).connect(this.sfx);
    return g;
  }

  /** Render a sample once by writing it directly into a buffer. */
  private buffer(key: string, seconds: number, fn: (data: Float32Array, rate: number) => void) {
    let b = this.cache.get(key);
    if (!b) {
      const rate = this.ctx!.sampleRate;
      b = this.ctx!.createBuffer(1, Math.floor(rate * seconds), rate);
      fn(b.getChannelData(0), rate);
      this.cache.set(key, b);
    }
    return b;
  }

  private play(b: AudioBuffer, at?: V3, gain = 1, rate = 1, delay = 0) {
    const s = this.ctx!.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = rate;
    s.connect(this.output(at, gain));
    s.start(this.ctx!.currentTime + delay);
  }

  shot(w: WeaponId, silent: boolean, at?: V3) {
    if (!this.ctx) return;
    const v = VOICES[w];
    const b = this.buffer(`shot:${w}:${silent}`, silent ? 0.28 : v.tail + 0.15, (d, sr) => {
      let lp = 0, lp2 = 0, echo = 0;
      const k = 1 - Math.exp((-2 * Math.PI * (silent ? 1500 : v.bright)) / sr);
      const k2 = 1 - Math.exp((-2 * Math.PI * v.body * 0.4) / sr);
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, n = Math.random() * 2 - 1;
        lp += k * (n - lp); lp2 += k2 * (n - lp2);
        const crack = t < 0.012 ? n * v.crack * (1 - t / 0.012) : 0;
        const blast = lp * Math.exp(-t * (silent ? 38 : 24));
        const thump = Math.sin(2 * Math.PI * v.thump * t * (1 - t * 1.4)) * Math.exp(-t * 17);
        const tail = lp2 * Math.exp((-t * 5) / v.tail) * 0.55;
        const mech = t > 0.045 && t < 0.06 ? n * 0.18 : 0;
        let s = silent ? blast * 0.55 + thump * 0.25 + mech + tail * 0.12 : crack * 0.8 + blast * 1.4 + thump * 0.9 + tail + mech;
        const back = i - Math.floor(sr * 0.11);
        if (back >= 0 && !silent) { echo += 0.2 * (d[back] - echo); s += echo * 0.22; }
        d[i] = Math.tanh(s * 1.35) * 0.9;
      }
    });
    this.play(b, at, at ? (silent ? 0.7 : 2.4) : silent ? 0.35 : 0.55, 0.96 + Math.random() * 0.08);
  }

  private click(freq: number, len: number, at: V3 | undefined, gain: number, delay: number) {
    const b = this.buffer(`click:${freq}:${len}`, len, (d, sr) => {
      let lp = 0;
      const k = 1 - Math.exp((-2 * Math.PI * freq) / sr);
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        lp += k * (Math.random() * 2 - 1 - lp);
        d[i] = (lp * 1.6 + Math.sin(2 * Math.PI * freq * 0.5 * t) * 0.35) * Math.exp((-t * 6) / len);
      }
    });
    this.play(b, at, gain, 0.95 + Math.random() * 0.1, delay);
  }

  /** Mag out, mag in, bolt: timed to the weapon's reload duration. */
  reload(w: WeaponId, dur: number, at?: V3) {
    if (!this.ctx) return;
    const pitch = VOICES[w].body;
    if (w === "breaker") { this.click(pitch * 2, 0.07, at, 0.5, dur * 0.35); this.click(pitch * 1.2, 0.09, at, 0.45, dur * 0.65); return; }
    this.click(pitch * 1.4, 0.08, at, 0.45, dur * 0.2);
    this.click(pitch * 0.8, 0.12, at, 0.35, dur * 0.26);
    this.click(pitch, 0.1, at, 0.6, dur * 0.55);
    this.click(pitch * 2, 0.05, at, 0.5, dur * 0.61);
    this.click(pitch * 1.6, 0.07, at, 0.55, dur * 0.79);
    this.click(pitch * 2.3, 0.06, at, 0.6, dur * 0.88);
  }
  cycle(w: WeaponId) { if (this.ctx && (w === "breaker" || w === "longbow")) { this.click(VOICES[w].body * 1.5, 0.08, undefined, 0.4, 0.28); this.click(VOICES[w].body * 2.2, 0.07, undefined, 0.45, w === "breaker" ? 0.48 : 0.7); } }
  dry() { if (this.ctx) this.click(3200, 0.03, undefined, 0.35, 0); }
  swap() { if (this.ctx) { this.click(700, 0.12, undefined, 0.25, 0); this.click(2600, 0.05, undefined, 0.25, 0.13); } }

  footstep(surface: string, at: V3 | undefined, loud: number) {
    if (!this.ctx) return;
    const cfg: Record<string, [number, number, number]> = { grass: [900, 0.16, 0], wood: [500, 0.11, 130], metal: [2400, 0.18, 420], concrete: [1500, 0.09, 90], asphalt: [1900, 0.1, 80], carpet: [420, 0.1, 0], dirt: [800, 0.13, 0] };
    const [f, len, ring] = cfg[surface] ?? cfg.concrete;
    const v = Math.floor(Math.random() * 3);
    const b = this.buffer(`step:${surface}:${v}`, len, (d, sr) => {
      let lp = 0;
      const k = 1 - Math.exp((-2 * Math.PI * f) / sr);
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        lp += k * (Math.random() * 2 - 1 - lp);
        const grit = surface === "grass" ? 0.5 + 0.5 * Math.sin(t * 900 + v) : 1;
        d[i] = lp * grit * Math.exp(-t * 35) * 1.7 + (ring ? Math.sin(2 * Math.PI * ring * t) * Math.exp(-t * (surface === "metal" ? 18 : 45)) * 0.4 : 0);
      }
    });
    this.play(b, at, loud * (at ? 1.3 : 0.3), 0.9 + Math.random() * 0.2);
  }

  impact(surface: string, at: V3) {
    if (!this.ctx) return;
    if (surface === "flesh") return this.click(500, 0.09, at, 0.8, 0);
    if (surface === "metal") { const b = this.buffer("ping", 0.35, (d, sr) => { for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = (Math.sin(t * 2 * Math.PI * 2350) + Math.sin(t * 2 * Math.PI * 3710) * 0.6 + (t < 0.008 ? Math.random() * 3 : 0)) * Math.exp(-t * 16) * 0.35; } }); return this.play(b, at, 0.7, 0.7 + Math.random() * 0.6); }
    this.click(surface === "wood" ? 900 : 1800, 0.1, at, 0.7, 0);
  }

  explosion(at: V3, flash = false) {
    if (!this.ctx) return;
    const b = this.buffer(flash ? "bang" : "boom", flash ? 0.9 : 2.2, (d, sr) => {
      let lp = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, n = Math.random() * 2 - 1;
        const k = 1 - Math.exp((-2 * Math.PI * (flash ? 5000 : 180 + 2200 * Math.exp(-t * 7))) / sr);
        lp += k * (n - lp);
        d[i] = Math.tanh((lp * (flash ? 2 : 4) * Math.exp(-t * (flash ? 8 : 2.4)) + Math.sin(2 * Math.PI * 48 * t) * Math.exp(-t * 5) * (flash ? 0.3 : 1.2)) * 1.4);
      }
    });
    this.play(b, at, flash ? 2 : 4);
  }
  hiss(at: V3) {
    if (!this.ctx) return;
    const b = this.buffer("hiss", 2.5, (d, sr) => { for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 0.25 * Math.exp((-i / sr) * 1.2); });
    this.play(b, at, 1.4);
  }

  private tone(freq: number, dur: number, gain: number, type: OscillatorType = "sine", delay = 0, out: AudioNode = this.sfx) {
    const ctx = this.ctx!, o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + delay;
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.02, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + dur + 0.05);
  }
  hitmarker(head: boolean, kill: boolean) {
    if (!this.ctx) return;
    this.tone(head ? 1900 : 1250, 0.05, 0.14, "square");
    if (kill) { this.tone(880, 0.12, 0.14, "triangle", 0.03); this.tone(1320, 0.2, 0.14, "triangle", 0.09); }
  }
  hurt() { if (this.ctx) { this.tone(110, 0.18, 0.35, "sawtooth"); this.click(350, 0.14, undefined, 0.7, 0); } }
  hover() { if (this.ctx) this.tone(1500, 0.035, 0.03, "sine"); }
  select() { if (this.ctx) { this.tone(620, 0.07, 0.09, "triangle"); this.tone(930, 0.1, 0.08, "triangle", 0.05); } }
  announce(good: boolean) { if (this.ctx) [0, 0.12, 0.24].forEach((d, i) => this.tone((good ? [440, 554, 659] : [440, 370, 294])[i], 0.25, 0.12, "sawtooth", d)); }
  beep(high: boolean) { if (this.ctx) this.tone(high ? 1200 : 700, 0.14, 0.15, "sine"); }

  stopAmbience() {
    this.ambience.forEach((s) => s.stop());
    this.ambience = [];
    if (this.birdTimer) clearInterval(this.birdTimer);
    this.birdTimer = null;
  }

  startAmbience(map: "maple" | "ironyard") {
    if (!this.ctx) return;
    this.stopAmbience();
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = map === "maple" ? 420 : 240;
    const g = ctx.createGain(); g.gain.value = 0.09;
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = 0.09; lg.gain.value = 0.04; lfo.connect(lg).connect(g.gain);
    src.connect(f).connect(g).connect(this.sfx);
    src.start(); lfo.start();
    this.ambience.push(src, lfo);
    if (map === "ironyard") for (const hz of [50, 100.4]) {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.frequency.value = hz; og.gain.value = 0.025; o.connect(og).connect(this.sfx); o.start(); this.ambience.push(o);
    }
    this.birdTimer = setInterval(() => {
      if (Math.random() > 0.35) return;
      if (map === "maple") { const base = 2600 + Math.random() * 1800; for (let i = 0; i < 2 + Math.random() * 3; i++) this.tone(base + Math.random() * 500, 0.08, 0.018, "sine", i * 0.11); }
      else { this.tone(180 + Math.random() * 60, 1.6, 0.04, "triangle"); }
    }, 1400);
  }

  music(on: boolean) {
    if (!this.ctx || on === (this.musicTimer !== null)) return;
    if (!on) { clearInterval(this.musicTimer!); this.musicTimer = null; return; }
    let bar = 0;
    const chords = [[55, 110, 164.8, 220], [43.65, 87.3, 130.8, 174.6], [49, 98, 146.8, 196], [41.2, 82.4, 123.5, 164.8]];
    const tick = () => {
      const c = chords[bar % 4];
      c.forEach((hz, i) => this.tone(hz, 3.8, i ? 0.09 : 0.25, i > 1 ? "triangle" : "sine", 0, this.musicGain));
      for (let i = 0; i < 8; i++) this.tone(c[1] / 2, 0.16, i % 4 === 0 ? 0.3 : 0.12, "sine", i * 0.47, this.musicGain);
      if (bar % 2) [0, 0.94, 1.88].forEach((d, i) => this.tone(c[3] * [2, 2.4, 3][i], 0.9, 0.05, "triangle", d, this.musicGain));
      bar++;
    };
    tick();
    this.musicTimer = setInterval(tick, 3760);
  }
}

export const audio = new Audio();
