export type Quality = "low" | "medium" | "high";
export type Settings = {
  preset: "low" | "medium" | "high" | "ultra" | "custom";
  renderScale: number; textures: Quality; shadows: "off" | Quality | "ultra"; aa: "off" | "smaa" | "msaa";
  viewDistance: "near" | "medium" | "far"; effects: Quality; ao: boolean; bloom: boolean; motionBlur: boolean;
  fpsLimit: number; fov: number; sensitivity: number; adsSensitivity: number; padSensitivity: number; invertY: boolean;
  master: number; sfx: number; music: number; showFps: boolean;
  crosshair: { color: string; size: number; gap: number; thickness: number; dot: boolean; outline: boolean };
};

export const PRESETS: Record<"low" | "medium" | "high" | "ultra", Partial<Settings>> = {
  low: { renderScale: 0.6, textures: "low", shadows: "off", aa: "off", viewDistance: "near", effects: "low", ao: false, bloom: false, motionBlur: false },
  medium: { renderScale: 0.8, textures: "medium", shadows: "medium", aa: "smaa", viewDistance: "medium", effects: "medium", ao: false, bloom: true, motionBlur: false },
  high: { renderScale: 1, textures: "high", shadows: "high", aa: "smaa", viewDistance: "far", effects: "high", ao: true, bloom: true, motionBlur: false },
  ultra: { renderScale: 1.25, textures: "high", shadows: "ultra", aa: "msaa", viewDistance: "far", effects: "high", ao: true, bloom: true, motionBlur: true },
};

export const DEFAULT_SETTINGS: Settings = {
  preset: "high", renderScale: 1, textures: "high", shadows: "high", aa: "smaa", viewDistance: "far", effects: "high", ao: true, bloom: true, motionBlur: false,
  fpsLimit: 0, fov: 78, sensitivity: 1, adsSensitivity: 0.8, padSensitivity: 1, invertY: false, master: 0.8, sfx: 0.9, music: 0.35, showFps: true,
  crosshair: { color: "#e8fff4", size: 7, gap: 4, thickness: 2, dot: false, outline: true },
};

export function mergeSettings(input: unknown): Settings {
  const s = (input && typeof input === "object" ? input : {}) as Partial<Settings>;
  return { ...DEFAULT_SETTINGS, ...s, crosshair: { ...DEFAULT_SETTINGS.crosshair, ...(s.crosshair ?? {}) } };
}
