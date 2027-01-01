import * as THREE from "three";
import { rng } from "../sim/math";
import type { World } from "../sim/world";

/**
 * Baked ambient light volume: sky visibility ray-traced at load time against the
 * collision world, sampled by every static and character material.
 */
const blank = new THREE.Data3DTexture(new Uint8Array([255]), 1, 1, 1);
blank.format = THREE.RedFormat;
blank.needsUpdate = true;
export const probeUniforms = {
  uProbes: { value: blank as THREE.Data3DTexture },
  uProbeMin: { value: new THREE.Vector3() },
  uProbeInv: { value: new THREE.Vector3(1, 1, 1) },
};

const patched = new WeakSet<THREE.Material>();
export function patchProbes(m: THREE.Material) {
  if (patched.has(m)) return;
  patched.add(m);
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, probeUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vProbePos;")
      .replace("#include <project_vertex>", `#include <project_vertex>
        vec4 pw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          pw = instanceMatrix * pw;
        #endif
        vProbePos = (modelMatrix * pw).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 vProbePos;
        uniform highp sampler3D uProbes; uniform vec3 uProbeMin; uniform vec3 uProbeInv;`)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
        vec3 wn = inverseTransformDirection(normal, viewMatrix);
        float pv = texture(uProbes, (vProbePos + wn * 0.4 - uProbeMin) * uProbeInv).r;
        pv = mix(0.16, 1.08, pv);
        reflectedLight.indirectDiffuse *= pv;
        reflectedLight.indirectSpecular *= pv;`);
  };
  m.customProgramCacheKey = () => "probe";
}

export type ProbeVolume = { sample: (x: number, y: number, z: number) => number };

export async function bakeProbes(world: World, progress: (f: number) => void): Promise<ProbeVolume> {
  const b = world.map.bounds, cell = 0.6, pad = 1.2;
  const min = new THREE.Vector3(b.x0 - pad, 0, b.z0 - pad);
  const nx = Math.ceil((b.x1 - b.x0 + pad * 2) / cell), nz = Math.ceil((b.z1 - b.z0 + pad * 2) / cell), ny = Math.ceil(7.8 / cell);
  const data = new Uint8Array(nx * ny * nz);
  const valid = new Uint8Array(nx * ny * nz);
  const r = rng(3);
  const dirs = Array.from({ length: 22 }, (_, i) => {
    const y = 1 - ((i + 0.5) / 22) * 1.35; // mostly the upper hemisphere
    const a = i * 2.39996 + r() * 0.3, s = Math.sqrt(1 - y * y);
    return { x: Math.cos(a) * s, y, z: Math.sin(a) * s, w: y > 0 ? 0.6 + y : 0.45 };
  });
  const total = dirs.reduce((s, d) => s + d.w, 0);
  let last = performance.now();
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const p = { x: min.x + (i + 0.5) * cell, y: (j + 0.5) * cell, z: min.z + (k + 0.5) * cell };
        if (world.overlaps(p.x, p.y - 0.02, p.z, 0.02, 0.04)) continue;
        let v = 0;
        for (const d of dirs) {
          const hit = world.raycast(p, d, 9);
          v += d.w * (hit ? (hit.t / 9) * 0.55 : 1);
        }
        const idx = i + nx * (j + ny * k);
        data[idx] = Math.min(255, Math.pow(v / total, 0.85) * 265);
        valid[idx] = 1;
      }
    if (performance.now() - last > 60) {
      progress(k / nz);
      await new Promise((res) => setTimeout(res));
      last = performance.now();
    }
  }
  // Dilate into probes buried inside walls so filtering never bleeds black.
  for (let pass = 0; pass < 2; pass++) {
    const copy = data.slice(), cv = valid.slice();
    for (let k = 0; k < nz; k++)
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const idx = i + nx * (j + ny * k);
          if (cv[idx]) continue;
          let s = 0, n = 0;
          for (const [di, dj, dk] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
            const a = i + di, c = j + dj, e = k + dk;
            if (a < 0 || c < 0 || e < 0 || a >= nx || c >= ny || e >= nz) continue;
            const o = a + nx * (c + ny * e);
            if (cv[o]) { s += copy[o]; n++; }
          }
          if (n) { data[idx] = s / n; valid[idx] = 1; }
        }
  }
  const tex = new THREE.Data3DTexture(data, nx, ny, nz);
  tex.format = THREE.RedFormat;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  probeUniforms.uProbes.value = tex;
  probeUniforms.uProbeMin.value.copy(min);
  probeUniforms.uProbeInv.value.set(1 / (nx * cell), 1 / (ny * cell), 1 / (nz * cell));
  return {
    sample(x, y, z) {
      const i = Math.floor((x - min.x) / cell), j = Math.floor(y / cell), k = Math.floor((z - min.z) / cell);
      if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return 1;
      return data[i + nx * (j + ny * k)] / 255;
    },
  };
}
