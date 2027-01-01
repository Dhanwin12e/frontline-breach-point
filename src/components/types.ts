import type { Session } from "@/game/client/session";
import type { Settings } from "@/game/client/settings";
import type { Loadout } from "@/game/sim/loadout";

export type Profile = { id: string; name: string; loadouts: Loadout[]; selected: number; settings: Settings };
export type Career = { matches: number; wins: number; kills: number; deaths: number };
export type ScreenId = "main" | "play" | "online" | "loadouts" | "operators" | "settings";
export type Launch = { session: Session; key: number };
export type Update = (fn: (p: Profile) => Profile) => void;
