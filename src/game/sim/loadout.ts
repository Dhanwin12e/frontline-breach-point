import { ATT_BY_ID, allowed, WEAPONS, type Build, type Slot, type WeaponId } from "./weapons";

export const LETHALS = [
  { id: "frag", name: "M4 Frag", desc: "Timed fragmentation grenade. Bounces." },
  { id: "impact", name: "Impact Grenade", desc: "Detonates on contact. Smaller blast." },
] as const;
export const TACTICALS = [
  { id: "flash", name: "Flashbang", desc: "Blinds anyone looking at the burst." },
  { id: "smoke", name: "Smoke Grenade", desc: "Blocks sight lines, including bots." },
] as const;
export const PERKS = [
  { id: "lightweight", name: "Lightweight", desc: "Move and sprint 7% faster." },
  { id: "quickhands", name: "Quick Hands", desc: "Reload and swap 25% faster." },
  { id: "flak", name: "Flak Jacket", desc: "Take 60% less explosive damage." },
  { id: "medic", name: "Field Medic", desc: "Health regenerates much sooner." },
] as const;
export const OPERATORS = [
  { id: "ranger", name: "Sgt. Okafor", unit: "Northern Ranger", tint: 0x7f8660, gear: 0x5a5b3a, accent: 0x2f3226 },
  { id: "nightowl", name: "Vega", unit: "Night Recon", tint: 0x454c5c, gear: 0x24262b, accent: 0x111214 },
  { id: "dune", name: "Haddad", unit: "Desert Pathfinder", tint: 0xb8925f, gear: 0x9a8260, accent: 0x5f5038 },
  { id: "warden", name: "Kowalski", unit: "Urban Breacher", tint: 0x68767e, gear: 0x3d4a52, accent: 0x20272b },
] as const;

export type Loadout = {
  name: string; primary: WeaponId; secondary: WeaponId;
  primaryBuild: Build; secondaryBuild: Build;
  lethal: string; tactical: string; perk: string; operator: string;
};

const L = (name: string, primary: WeaponId, primaryBuild: Build, secondary: WeaponId, extra: Partial<Loadout> = {}): Loadout => ({
  name, primary, primaryBuild, secondary, secondaryBuild: {}, lethal: "frag", tactical: "flash", perk: "quickhands", operator: "ranger", ...extra,
});

export const DEFAULT_LOADOUTS: Loadout[] = [
  L("Assault", "halberd", { optic: "reddot", underbarrel: "vgrip" }, "talon"),
  L("Rusher", "viper", { laser: "redlaser", stock: "lightstock" }, "talon", { perk: "lightweight", operator: "nightowl" }),
  L("Sharpshooter", "longbow", { muzzle: "suppressor" }, "marshal", { tactical: "smoke", perk: "medic", operator: "dune" }),
  L("Breacher", "breaker", { optic: "holo" }, "talon", { lethal: "impact", perk: "flak", operator: "warden" }),
  L("Support", "bulwark", { optic: "holo", underbarrel: "bipod" }, "marshal", { perk: "flak" }),
];

function cleanBuild(weapon: WeaponId, build: unknown): Build {
  const out: Build = {};
  if (!build || typeof build !== "object") return out;
  for (const id of Object.values(build as Record<string, unknown>)) {
    const att = typeof id === "string" ? ATT_BY_ID[id] : undefined;
    if (att && allowed(weapon, att)) out[att.slot as Slot] = att.id;
  }
  return out;
}

/** Validates untrusted loadout data (used by the server for online play and saves). */
export function sanitizeLoadout(input: unknown, fallback = DEFAULT_LOADOUTS[0]): Loadout {
  const l = (input && typeof input === "object" ? input : {}) as Partial<Loadout>;
  const isW = (id: unknown, slot: string): id is WeaponId => typeof id === "string" && Object.hasOwn(WEAPONS, id) && WEAPONS[id as WeaponId].slot === slot;
  const pick = (list: readonly { id: string }[], id: unknown, d: string) => (list.some((x) => x.id === id) ? (id as string) : d);
  const primary = isW(l.primary, "primary") ? l.primary : fallback.primary;
  const secondary = isW(l.secondary, "secondary") ? l.secondary : fallback.secondary;
  return {
    name: typeof l.name === "string" ? l.name.slice(0, 20) : fallback.name,
    primary, secondary,
    primaryBuild: cleanBuild(primary, l.primaryBuild),
    secondaryBuild: cleanBuild(secondary, l.secondaryBuild),
    lethal: pick(LETHALS, l.lethal, fallback.lethal),
    tactical: pick(TACTICALS, l.tactical, fallback.tactical),
    perk: pick(PERKS, l.perk, fallback.perk),
    operator: pick(OPERATORS, l.operator, fallback.operator),
  };
}
