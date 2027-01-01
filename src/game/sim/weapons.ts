export type WeaponId =
  | "warden" | "halberd" | "viper" | "hornet" | "longbow"
  | "sentinel" | "breaker" | "bulwark" | "talon" | "marshal";

export type Category = "Assault Rifle" | "Submachine Gun" | "Sniper Rifle" | "Marksman Rifle" | "Shotgun" | "Light Machine Gun" | "Pistol";
export type Action = "auto" | "semi" | "bolt" | "pump";

export type Stats = {
  damage: number; head: number; rpm: number; mag: number; reserve: number;
  reload: number; ads: number; range: number; maxRange: number; minDamage: number;
  hipSpread: number; adsSpread: number; recoilV: number; recoilH: number;
  move: number; pellets: number; swap: number; zoom: number; silent: boolean; pierce: number;
};

export type Weapon = {
  id: WeaponId; name: string; category: Category; slot: "primary" | "secondary";
  action: Action; blurb: string; stats: Stats; slots: Slot[];
};

export const SLOTS = ["optic", "barrel", "muzzle", "underbarrel", "grip", "stock", "magazine", "ammo", "laser"] as const;
export type Slot = (typeof SLOTS)[number];
export const SLOT_LABEL: Record<Slot, string> = {
  optic: "Optic", barrel: "Barrel", muzzle: "Muzzle", underbarrel: "Underbarrel", grip: "Rear Grip",
  stock: "Stock", magazine: "Magazine", ammo: "Ammunition", laser: "Laser",
};

const base: Stats = {
  damage: 30, head: 1.5, rpm: 700, mag: 30, reserve: 150, reload: 2.2, ads: 0.24, range: 25, maxRange: 55,
  minDamage: 20, hipSpread: 0.045, adsSpread: 0.004, recoilV: 0.012, recoilH: 0.005, move: 1, pellets: 1,
  swap: 0.55, zoom: 1.35, silent: false, pierce: 0,
};
const w = (s: Partial<Stats>): Stats => ({ ...base, ...s });
const ALL: Slot[] = [...SLOTS];

export const WEAPONS: Record<WeaponId, Weapon> = {
  warden: { id: "warden", name: "KV-27 Warden", category: "Assault Rifle", slot: "primary", action: "auto",
    blurb: "Walnut furniture and stamped steel. Hits hard, kicks harder.",
    stats: w({ damage: 34, rpm: 620, reload: 2.5, ads: 0.27, range: 28, maxRange: 60, minDamage: 25, recoilV: 0.017, recoilH: 0.008, move: 0.96 }), slots: ALL },
  halberd: { id: "halberd", name: "M-9 Halberd", category: "Assault Rifle", slot: "primary", action: "auto",
    blurb: "Flat-shooting modern carbine. The dependable all-rounder.",
    stats: w({ damage: 28, rpm: 760, reload: 2.1, recoilV: 0.011, recoilH: 0.004 }), slots: ALL },
  viper: { id: "viper", name: "Viper 9", category: "Submachine Gun", slot: "primary", action: "auto",
    blurb: "Light, snappy and fast-cycling. Built for doorways.",
    stats: w({ damage: 24, rpm: 900, mag: 32, reserve: 192, reload: 1.8, ads: 0.18, range: 14, maxRange: 32, minDamage: 14, hipSpread: 0.03, adsSpread: 0.008, recoilV: 0.01, move: 1.08, swap: 0.4 }), slots: ALL },
  hornet: { id: "hornet", name: "Hornet .45", category: "Submachine Gun", slot: "primary", action: "auto",
    blurb: "Heavy slugs from a compact bullpup frame.",
    stats: w({ damage: 31, rpm: 680, mag: 25, reload: 2.0, ads: 0.2, range: 16, maxRange: 34, minDamage: 18, hipSpread: 0.034, adsSpread: 0.007, recoilV: 0.013, move: 1.05, swap: 0.45 }), slots: ALL.filter((s) => s !== "stock") },
  longbow: { id: "longbow", name: "Longbow .338", category: "Sniper Rifle", slot: "primary", action: "bolt",
    blurb: "One round, one target. Bolt action with glass to match.",
    stats: w({ damage: 98, head: 2, rpm: 44, mag: 5, reserve: 35, reload: 3.2, ads: 0.42, range: 120, maxRange: 200, minDamage: 90, hipSpread: 0.11, adsSpread: 0.0004, recoilV: 0.06, recoilH: 0.012, move: 0.9, zoom: 4.5, pierce: 1 }), slots: ALL.filter((s) => s !== "underbarrel") },
  sentinel: { id: "sentinel", name: "Sentinel DMR", category: "Marksman Rifle", slot: "primary", action: "semi",
    blurb: "Semi-automatic precision. Two to the chest ends it.",
    stats: w({ damage: 52, head: 1.9, rpm: 300, mag: 15, reserve: 90, reload: 2.4, ads: 0.32, range: 60, maxRange: 110, minDamage: 40, hipSpread: 0.07, adsSpread: 0.001, recoilV: 0.028, move: 0.94, zoom: 1.6 }), slots: ALL },
  breaker: { id: "breaker", name: "Breaker 12", category: "Shotgun", slot: "primary", action: "pump",
    blurb: "Pump-action room clearer. Eight pellets of persuasion.",
    stats: w({ damage: 19, head: 1.25, rpm: 72, mag: 6, reserve: 36, reload: 0.55, ads: 0.24, range: 8, maxRange: 20, minDamage: 5, hipSpread: 0.075, adsSpread: 0.055, recoilV: 0.05, recoilH: 0.015, pellets: 8, move: 0.99 }), slots: ["optic", "barrel", "muzzle", "underbarrel", "grip", "stock", "magazine", "ammo", "laser"] },
  bulwark: { id: "bulwark", name: "Bulwark LMG", category: "Light Machine Gun", slot: "primary", action: "auto",
    blurb: "Belt-fed suppression. Slow to move, slow to stop.",
    stats: w({ damage: 32, rpm: 650, mag: 75, reserve: 225, reload: 4.6, ads: 0.4, range: 35, maxRange: 75, minDamage: 24, hipSpread: 0.09, adsSpread: 0.006, recoilV: 0.014, recoilH: 0.007, move: 0.86, swap: 0.8, pierce: 1 }), slots: ALL },
  talon: { id: "talon", name: "P9 Talon", category: "Pistol", slot: "secondary", action: "semi",
    blurb: "Polymer-framed 9mm sidearm. Quick to draw.",
    stats: w({ damage: 30, rpm: 420, mag: 15, reserve: 75, reload: 1.5, ads: 0.14, range: 12, maxRange: 35, minDamage: 18, hipSpread: 0.03, adsSpread: 0.006, recoilV: 0.018, move: 1.1, swap: 0.28, zoom: 1.2 }), slots: ["optic", "barrel", "muzzle", "grip", "magazine", "ammo", "laser"] },
  marshal: { id: "marshal", name: "Marshal .44", category: "Pistol", slot: "secondary", action: "semi",
    blurb: "Six-shot magnum revolver with real authority.",
    stats: w({ damage: 62, head: 1.8, rpm: 150, mag: 6, reserve: 36, reload: 2.4, ads: 0.18, range: 18, maxRange: 45, minDamage: 35, hipSpread: 0.035, adsSpread: 0.003, recoilV: 0.05, recoilH: 0.01, move: 1.06, swap: 0.38, zoom: 1.2 }), slots: ["optic", "barrel", "grip", "ammo", "laser"] },
};

export type Mods = Partial<{ recoil: number; ads: number; range: number; hip: number; accuracy: number; move: number; reload: number; mag: number; damage: number; head: number; zoom: number; silent: boolean; pierce: number }>;
export type Attachment = { id: string; slot: Slot; name: string; desc: string; mods: Mods };

const a = (id: string, slot: Slot, name: string, desc: string, mods: Mods): Attachment => ({ id, slot, name, desc, mods });

export const ATTACHMENTS: Attachment[] = [
  a("reddot", "optic", "RD-1 Red Dot", "Clean single-dot reflex sight.", { ads: 1.02, zoom: 1.4 }),
  a("holo", "optic", "Arc Holographic", "Wide window with a ring reticle.", { ads: 1.04, zoom: 1.5 }),
  a("acog", "optic", "Ridgeline 3x", "Fixed magnification for mid-range.", { ads: 1.14, zoom: 2.8 }),
  a("scope8", "optic", "Apex 8x Scope", "Long-range glass. Slow to shoulder.", { ads: 1.28, zoom: 6.5 }),
  a("longbarrel", "barrel", "Extended Barrel", "Longer reach and steadier shots.", { range: 1.3, accuracy: 1.2, ads: 1.08, move: 0.97 }),
  a("shortbarrel", "barrel", "CQB Barrel", "Faster handling, less range.", { range: 0.75, ads: 0.88, move: 1.04, hip: 0.9 }),
  a("heavybarrel", "barrel", "Heavy Barrel", "Tames muzzle climb.", { recoil: 0.82, damage: 1.06, ads: 1.1, move: 0.95 }),
  a("suppressor", "muzzle", "Suppressor", "Hides you from the enemy radar.", { silent: true, range: 1.08, ads: 1.07 }),
  a("compensator", "muzzle", "Compensator", "Redirects gas to cut recoil.", { recoil: 0.84, hip: 1.08 }),
  a("flashhider", "muzzle", "Flash Hider", "Smaller flash, slightly tighter.", { accuracy: 1.12, recoil: 0.95 }),
  a("vgrip", "underbarrel", "Vertical Grip", "Controls recoil in sustained fire.", { recoil: 0.8, ads: 1.04 }),
  a("agrip", "underbarrel", "Angled Grip", "Snappier aim-down-sights.", { ads: 0.88, recoil: 0.94 }),
  a("bipod", "underbarrel", "Folding Bipod", "Extra stability while crouched.", { accuracy: 1.3, recoil: 0.9, move: 0.96 }),
  a("stipple", "grip", "Stippled Wrap", "Surer hold, faster handling.", { ads: 0.93 }),
  a("rubber", "grip", "Rubber Overmould", "Absorbs recoil.", { recoil: 0.92 }),
  a("lightstock", "stock", "Skeleton Stock", "Move and aim faster.", { move: 1.05, ads: 0.9, recoil: 1.08 }),
  a("heavystock", "stock", "Marksman Stock", "Rock-solid shoulder weld.", { recoil: 0.85, accuracy: 1.15, move: 0.96, ads: 1.07 }),
  a("extmag", "magazine", "Extended Mag", "More rounds, slower reload.", { mag: 1.5, reload: 1.12, ads: 1.04 }),
  a("fastmag", "magazine", "Fast Mag", "Taped pair for rapid swaps.", { reload: 0.7 }),
  a("drum", "magazine", "Drum Mag", "Double capacity at a cost.", { mag: 2, reload: 1.3, ads: 1.1, move: 0.95 }),
  a("hollow", "ammo", "Hollow Point", "More damage, shorter effective range.", { damage: 1.12, range: 0.8 }),
  a("ap", "ammo", "Armor Piercing", "Punches through thin cover.", { pierce: 2, damage: 0.96, range: 1.1 }),
  a("match", "ammo", "Match Grade", "Consistent, long-reaching loads.", { range: 1.2, accuracy: 1.15 }),
  a("redlaser", "laser", "Red Laser", "Tighter hip fire, visible beam.", { hip: 0.65 }),
  a("greenlaser", "laser", "Green Laser", "Faster aim, slightly tighter hip.", { hip: 0.82, ads: 0.93 }),
];

export const ATT_BY_ID: Record<string, Attachment> = Object.fromEntries(ATTACHMENTS.map((x) => [x.id, x]));

export type Build = Partial<Record<Slot, string>>;

export function allowed(weapon: WeaponId, att: Attachment): boolean {
  const wp = WEAPONS[weapon];
  if (!wp.slots.includes(att.slot)) return false;
  if (att.id === "drum" && !["warden", "halberd", "viper", "bulwark"].includes(weapon)) return false;
  if (att.id === "fastmag" && (weapon === "breaker" || weapon === "bulwark")) return false;
  if (att.id === "scope8" && wp.slot === "secondary") return false;
  if (att.id === "acog" && wp.slot === "secondary") return false;
  return true;
}

export function computeStats(weapon: WeaponId, build: Build): Stats {
  const s = { ...WEAPONS[weapon].stats };
  for (const id of Object.values(build)) {
    const att = id ? ATT_BY_ID[id] : undefined;
    if (!att || !allowed(weapon, att)) continue;
    const m = att.mods;
    s.recoilV *= m.recoil ?? 1; s.recoilH *= m.recoil ?? 1;
    s.ads *= m.ads ?? 1; s.range *= m.range ?? 1; s.maxRange *= m.range ?? 1;
    s.hipSpread *= m.hip ?? 1; s.adsSpread /= m.accuracy ?? 1; s.hipSpread /= Math.sqrt(m.accuracy ?? 1);
    s.move *= m.move ?? 1; s.reload *= m.reload ?? 1; s.mag = Math.round(s.mag * (m.mag ?? 1));
    s.damage *= m.damage ?? 1; s.minDamage *= m.damage ?? 1;
    if (m.zoom) s.zoom = weapon === "longbow" && att.id !== "scope8" ? m.zoom : Math.max(m.zoom, att.id === "reddot" || att.id === "holo" ? s.zoom : 0);
    if (m.silent) s.silent = true;
    if (m.pierce) s.pierce += m.pierce;
  }
  return s;
}
