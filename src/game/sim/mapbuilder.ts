import type { V3 } from "./math";

export type Surface = "concrete" | "wood" | "metal" | "grass" | "asphalt" | "carpet" | "dirt";
export type Solid = {
  x0: number; y0: number; z0: number; x1: number; y1: number; z1: number;
  s: Surface;
  /** Material key. Solids without one are collision-only (their visuals come from an object). */
  m?: string; tint?: number;
  /** Thin cover that bullets can punch through. */
  thin?: boolean;
};
export type Obj = { t: string; x: number; y: number; z: number; ry: number; w?: number; h?: number; d?: number; color?: number; v?: number };
export type Spawn = { x: number; y: number; z: number; yaw: number };
export type MapId = "maple" | "ironyard";
export type MapDef = {
  id: MapId; name: string; tagline: string;
  bounds: { x0: number; x1: number; z0: number; z1: number };
  solids: Solid[]; objects: Obj[];
  spawns: [Spawn[], Spawn[]];
  flags: (V3 & { name: string })[];
  lights: { x: number; y: number; z: number; color: number; intensity: number; range: number }[];
  sky: string; sun: { x: number; y: number; z: number; color: number; intensity: number };
  fog: { color: number; density: number }; exposure: number; envIntensity: number;
};

export type Opening = { a: number; b: number; bot: number; top: number; kind?: "window" | "door" | "open" | "garage" };

type Opt = { m?: string; tint?: number; thin?: boolean; s?: Surface };

/** Builds one half of a map; `side = -1` rotates everything 180° for symmetry. */
export class Builder {
  side = 1;
  constructor(public map: MapDef) {}

  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, o: Opt = {}) {
    const s = this.side;
    this.map.solids.push({
      x0: Math.min(x0 * s, x1 * s), x1: Math.max(x0 * s, x1 * s), y0, y1,
      z0: Math.min(z0 * s, z1 * s), z1: Math.max(z0 * s, z1 * s),
      s: o.s ?? "concrete", m: o.m, tint: o.tint, thin: o.thin,
    });
  }

  /** Box given by centre (x,z), base height and size. */
  block(x: number, y: number, z: number, w: number, h: number, d: number, o: Opt = {}) {
    this.box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, o);
  }

  obj(t: string, x: number, y: number, z: number, ry = 0, extra: Partial<Obj> = {}) {
    const s = this.side;
    this.map.objects.push({ t, x: x * s, y, z: z * s, ry: ry + (s < 0 ? Math.PI : 0), ...extra });
  }

  /** A wall running along `axis` at coordinate `at`, with rectangular openings. */
  wall(axis: "x" | "z", at: number, thick: number, from: number, to: number, y0: number, y1: number, openings: Opening[], o: Opt) {
    const seg = (a: number, b: number, lo: number, hi: number) => {
      if (b - a < 0.001 || hi - lo < 0.001) return;
      if (axis === "z") this.box(at - thick / 2, lo, a, at + thick / 2, hi, b, o);
      else this.box(a, lo, at - thick / 2, b, hi, at + thick / 2, o);
    };
    let cur = from;
    for (const op of [...openings].sort((p, q) => p.a - q.a)) {
      seg(cur, op.a, y0, y1);
      seg(op.a, op.b, y0, y0 + op.bot);
      seg(op.a, op.b, y0 + op.top, y1);
      cur = op.b;
    }
    seg(cur, to, y0, y1);
  }

  /** Window / door trim for an opening in a wall. */
  trim(axis: "x" | "z", at: number, y0: number, openings: Opening[], depth = 0.28) {
    for (const op of openings) {
      const mid = (op.a + op.b) / 2;
      this.obj(op.kind === "garage" ? "shutter" : "frame", axis === "z" ? at : mid, y0 + op.bot, axis === "z" ? mid : at,
        axis === "z" ? Math.PI / 2 : 0, { w: op.b - op.a, h: op.top - op.bot, d: depth, v: op.kind === "window" ? 1 : 0 });
    }
  }
}

export function emptyMap(partial: Omit<MapDef, "solids" | "objects" | "spawns" | "flags" | "lights">): MapDef {
  return { ...partial, solids: [], objects: [], spawns: [[], []], flags: [], lights: [] };
}
