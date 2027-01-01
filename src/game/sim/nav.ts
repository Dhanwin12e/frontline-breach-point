import { dist, type V3 } from "./math";
import type { World } from "./world";

const STEP = 0.55;
export type Node = V3 & { links: number[]; cover: boolean };

/** Walkable grid sampled from collision geometry; supports multiple floors and stairs. */
export class Nav {
  nodes: Node[] = [];
  private cells = new Map<string, number[]>();

  constructor(world: World) {
    const b = world.map.bounds;
    const nx = Math.floor((b.x1 - b.x0) / STEP), nz = Math.floor((b.z1 - b.z0) / STEP);
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const x = b.x0 + (i + 0.5) * STEP, z = b.z0 + (j + 0.5) * STEP;
        const tops = new Set<number>();
        world.query(x, z, x, z, (s) => {
          if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1 && s.y1 < 3.4) tops.add(Math.round(s.y1 * 1000) / 1000);
        });
        for (const y of [...tops].sort((p, q) => p - q)) {
          if (world.overlaps(x, y + 0.46, z, 0.28, 1.2) || world.overlaps(x, y + 0.25, z, 0.04, 1.45)) continue;
          const id = this.nodes.length;
          this.nodes.push({ x, y, z, links: [], cover: false });
          const k = `${i},${j}`;
          const l = this.cells.get(k);
          if (l) l.push(id); else this.cells.set(k, [id]);
        }
      }
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    for (const [k, ids] of this.cells) {
      const [i, j] = k.split(",").map(Number);
      for (const id of ids) {
        const n = this.nodes[id];
        const near = (di: number, dj: number) => this.cells.get(`${i + di},${j + dj}`)?.find((o) => Math.abs(this.nodes[o].y - n.y) <= 0.5);
        for (const [di, dj] of dirs) {
          const o = near(di, dj);
          if (o === undefined) continue;
          if (di && dj && (near(di, 0) === undefined || near(0, dj) === undefined)) continue;
          n.links.push(o);
        }
        n.cover = n.links.length < 8;
      }
    }
    // Keep only the main connected region (drops roof tops and sealed pockets).
    const seen = new Int32Array(this.nodes.length).fill(-1);
    let bestId = 0, bestSize = 0;
    for (let s = 0; s < this.nodes.length; s++) {
      if (seen[s] >= 0) continue;
      const stack = [s];
      let size = 0;
      seen[s] = s;
      while (stack.length) {
        const c = stack.pop()!;
        size++;
        for (const o of this.nodes[c].links) if (seen[o] < 0) { seen[o] = s; stack.push(o); }
      }
      if (size > bestSize) { bestSize = size; bestId = s; }
    }
    this.main = this.nodes.map((_, i) => i).filter((i) => seen[i] === bestId);
  }
  main: number[] = [];

  nearest(p: V3): number {
    let best = this.main[0], bd = Infinity;
    for (const i of this.main) {
      const n = this.nodes[i];
      const d = (n.x - p.x) ** 2 + (n.z - p.z) ** 2 + (n.y - p.y) ** 2 * 6;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  /** A* path as a list of node positions. */
  path(from: V3, to: V3): V3[] {
    const s = this.nearest(from), g = this.nearest(to);
    const came = new Map<number, number>();
    const cost = new Map<number, number>([[s, 0]]);
    const heap: [number, number][] = [[0, s]];
    const push = (f: number, n: number) => {
      heap.push([f, n]);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          let m = i;
          const l = i * 2 + 1, r = l + 1;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    const closed = new Set<number>();
    while (heap.length) {
      const [, cur] = pop();
      if (cur === g) break;
      if (closed.has(cur)) continue;
      closed.add(cur);
      const a = this.nodes[cur];
      for (const o of a.links) {
        const n = this.nodes[o];
        const c = cost.get(cur)! + dist(a, n) * (n.cover ? 1.25 : 1);
        if (c < (cost.get(o) ?? Infinity)) {
          cost.set(o, c);
          came.set(o, cur);
          push(c + dist(n, this.nodes[g]), o);
        }
      }
    }
    if (!came.has(g) && s !== g) return [];
    const out: V3[] = [];
    for (let c: number | undefined = g; c !== undefined && c !== s; c = came.get(c)) out.push(this.nodes[c]);
    return out.reverse();
  }

  random(r: () => number): Node { return this.nodes[this.main[Math.floor(r() * this.main.length)]]; }
}
