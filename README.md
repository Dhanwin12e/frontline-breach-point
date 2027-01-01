# FRONTLINE: Breach Point

A multiplayer first-person shooter that runs in the browser (Next.js, Three.js, PostgreSQL).

**This is not an Unreal Engine 5 project.** The build environment was a headless web sandbox with no
Unreal, Unity, Blender or GPU, so a UE5 project could not have been compiled or tested there.

## Run it

```bash
npm install
# .env: DATABASE_URL=postgresql://user:pass@host:5432/db
npx drizzle-kit push        # creates the profiles and match_results tables
npm run build && npm start
```

Use a recent desktop Chrome, Edge or Firefox with hardware acceleration. Assets are committed under
`public/assets`; `python3 scripts/fetch-assets.py && node scripts/optimize-textures.js` re-downloads them.

## Controls

| Action | Keyboard / mouse | Controller |
|---|---|---|
| Move / look | WASD / mouse | sticks |
| Fire / aim | LMB / RMB (or V) | RT / LT |
| Sprint / crouch, slide / jump | Shift / C / Space | L3 / B / A |
| Reload / swap | R / Q, 1, 2, wheel | X / Y |
| Lethal / tactical | G / E | RB / LB |
| Inspect / scoreboard / pause | F / Tab / Esc | R3 / Back / Start |

Menus need a mouse or touch. The controller works in matches only.

## Layout

| Path | Contents |
|---|---|
| `src/game/sim` | Pure TypeScript simulation: maps, movement, weapons, damage, grenades, modes, bots, navigation. Shared by browser and server. |
| `src/game/client` | Rendering, baked light probes, procedural models, characters, view model, effects, audio, input, sessions |
| `src/server/rooms.ts` | Authoritative online rooms |
| `src/app/api` | Profile, match history and room endpoints |
| `src/components` | Menus, Gunsmith, HUD, settings |
| `scripts` | Asset download, `sim-test.ts`, `net-test.mjs` |

## Feature report

### Implemented and tested
Tested with headless bot matches, an online API test, and headless Chromium using software WebGL.

| Feature | How it was checked |
|---|---|
| Two maps: Maple Court (two enterable two-floor houses with garages) and Ironyard (containers) | Screenshots; spawns and flags checked for reachability |
| TDM, FFA, Domination, Kill Confirmed | Every mode on both maps played to a win by bots (`npm exec --yes tsx scripts/sim-test.ts`) |
| Bots: navigation incl. stairs, line of sight, aim, cover, grenades, objectives | Same test (movement, kills, captures, tags) |
| Shooting, reload, swap, ADS, sniper scope, crouch, mouse look | Browser run with real keyboard and mouse events |
| Death, respawn, kill feed, pause, results, saved match history | Browser run and database query |
| Online lobby, teams, host start, server-side movement and shooting, movement time budget | `node scripts/net-test.mjs <url>` and a two-browser match |
| Main menu, map/mode select, Gunsmith, loadouts, operators, settings | Screenshots |

### Implemented, only partly or not tested
- **Performance on real hardware is unmeasured.** Software rendering ran at about 1 FPS, which says nothing about a GPU. Start on Medium if High stutters.
- **Audio has never been listened to.** All sounds are synthesised in code; the code runs, but their quality is unverified.
- Controller support was not tried with a physical controller.
- The pointer-lock fallback for sandboxed iframes was not exercised.
- Not every attachment on every weapon, and not every perk or grenade, was checked individually.
- Online play was tested on localhost only, never with real latency or many players.

### Not done, or well short of the brief
- Not UE5, and not AAA production quality. There is no ray tracing, screen-space reflection or real global illumination; indirect light is a sky-visibility volume baked at load.
- Weapons, vehicles, containers and buildings are modelled in code. They are less detailed than artist-made or scanned assets.
- One character base mesh with uniform and gear variants. Only idle, walk and run are authored clips; crouch, slide, aim, reload and death are procedural. No ragdoll.
- No occlusion culling and no model LOD chain (frustum culling, geometry merging and instancing only).
- V-Sync cannot be turned off in a browser.
- Online rooms live in one server process's memory: no matchmaking, accounts, persistence across restarts or multi-server scaling. Aim direction comes from the client, so aimbots are not prevented. A background tab stops sending input and is dropped after 20 s.
- Profiles are tied to a random ID in browser storage; clearing it loses them. Offline results are self-reported.

## Asset licences

| Asset | Source | Licence |
|---|---|---|
| PBR texture sets | [ambientCG](https://ambientcg.com) | CC0 |
| HDR skies and scanned props | [Poly Haven](https://polyhaven.com) | CC0 |
| `soldier.glb` (Mixamo "Vanguard") | three.js examples | Adobe Mixamo terms: usable within a project, not redistributable on its own. **Confirm before any commercial release.** |
| Barlow fonts | Fontsource | SIL OFL 1.1 |
| three.js | threejs.org | MIT |
| Weapons, vehicles, buildings, containers, sounds, maps | this project | original |
