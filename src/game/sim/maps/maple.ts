import { Builder, emptyMap, type MapDef, type Opening } from "../mapbuilder";

/** "Maple Court": an original mirrored cul-de-sac. Team houses face each other across the road. */
export function maple(): MapDef {
  const map = emptyMap({
    id: "maple", name: "Maple Court", tagline: "Suburban cul-de-sac. Two homes, one street.",
    bounds: { x0: -27, x1: 27, z0: -18, z1: 18 },
    sky: "/assets/sky/day.hdr",
    sun: { x: -18, y: 30, z: 22, color: 0xfff0d6, intensity: 3.6 },
    fog: { color: 0xaec0d2, density: 0.006 }, exposure: 0.92, envIntensity: 0.75,
  });
  const b = new Builder(map);

  // Ground layers (tops at ~0 so they never obstruct movement)
  b.box(-6, -0.4, -30, 6, 0, 30, { m: "asphalt", s: "asphalt" });
  for (const side of [1, -1]) {
    b.side = side;
    const siding = side === 1 ? 0x8fb0c9 : 0xd9b978;
    const trimTint = side === 1 ? 0xeef2f4 : 0xf4ead8;
    const W = { m: "siding", tint: siding, s: "wood" as const };
    const P = { m: "plaster", tint: side === 1 ? 0xe9e4da : 0xdfe6dc, s: "concrete" as const };
    const T = { m: "paint", tint: trimTint, s: "wood" as const };

    b.box(-7.6, -0.4, -30, -6, 0.04, 30, { m: "paving", s: "concrete" });
    b.box(-6.15, -0.4, -30, -6, 0.09, 30, { m: "concrete", s: "concrete" });
    b.box(-34, -0.5, -30, -7.6, 0, 30, { m: "grass", s: "grass" });
    b.box(-11.8, -0.4, 5.4, -7.6, 0.012, 10.6, { m: "concrete", s: "concrete" }); // driveway
    b.box(-11, -0.4, -2, -7.6, 0.015, 0, { m: "paving", s: "concrete" }); // front path
    b.box(-24.5, -0.4, -1, -20, 0.012, 4.5, { m: "paving", s: "concrete" }); // patio

    // ───── House shell ─────
    b.box(-19.9, -0.3, -6.9, -11.1, 0.025, 4.9, { m: "woodfloor", s: "wood" });
    const frontG: Opening[] = [
      { a: -5.6, b: -3.4, bot: 0.85, top: 2.3, kind: "window" },
      { a: -1.7, b: -0.3, bot: 0, top: 2.35, kind: "door" },
      { a: 1.6, b: 3.8, bot: 0.85, top: 2.3, kind: "window" },
    ];
    const frontU: Opening[] = [
      { a: -5.6, b: -3.4, bot: 0.9, top: 2.25, kind: "window" },
      { a: -2.1, b: 0.1, bot: 0.9, top: 2.25, kind: "window" },
      { a: 1.6, b: 3.8, bot: 0.9, top: 2.25, kind: "window" },
    ];
    const backG: Opening[] = [
      { a: -4.2, b: -2.2, bot: 0.95, top: 2.3, kind: "window" },
      { a: 1.5, b: 2.9, bot: 0, top: 2.35, kind: "door" },
    ];
    const backU: Opening[] = [{ a: -3.4, b: -1.6, bot: 0.9, top: 2.2, kind: "window" }, { a: 1.6, b: 3.4, bot: 0.9, top: 2.2, kind: "window" }];
    const northG: Opening[] = [{ a: -13.2, b: -11.9, bot: 0, top: 2.35, kind: "door" }];
    const northU: Opening[] = [{ a: -13.8, b: -12.2, bot: 0.9, top: 2.2, kind: "window" }];
    const southG: Opening[] = [{ a: -14.6, b: -13.2, bot: 0, top: 2.35, kind: "door" }];
    const southU: Opening[] = [{ a: -17.4, b: -15.6, bot: 0.9, top: 2.2, kind: "window" }];
    const levels = [
      { y0: 0, y1: 3, f: frontG, bk: backG, n: northG, s: southG },
      { y0: 3, y1: 5.8, f: frontU, bk: backU, n: northU, s: southU },
    ];
    for (const L of levels) {
      b.wall("z", -11.05, 0.1, -7.1, 5.1, L.y0, L.y1, L.f, W);
      b.wall("z", -11.15, 0.1, -6.9, 4.9, L.y0, L.y1, L.f, P);
      b.wall("z", -19.95, 0.1, -7.1, 5.1, L.y0, L.y1, L.bk, W);
      b.wall("z", -19.85, 0.1, -6.9, 4.9, L.y0, L.y1, L.bk, P);
      b.wall("x", -7.05, 0.1, -19.9, -11.1, L.y0, L.y1, L.n, W);
      b.wall("x", -6.95, 0.1, -19.8, -11.2, L.y0, L.y1, L.n, P);
      b.wall("x", 5.05, 0.1, -19.9, -11.1, L.y0, L.y1, L.s, W);
      b.wall("x", 4.95, 0.1, -19.8, -11.2, L.y0, L.y1, L.s, P);
      b.trim("z", -11.1, L.y0, L.f);
      b.trim("z", -19.9, L.y0, L.bk);
      b.trim("x", -7, L.y0, L.n);
      b.trim("x", 5, L.y0, L.s);
    }
    // corner boards and floor band
    for (const [x, z] of [[-11, -7.1], [-11, 5.1], [-20, -7.1], [-20, 5.1]]) b.block(x, 0, z, 0.18, 5.9, 0.18, T);
    b.box(-11.06, 2.86, -7.1, -10.96, 3.1, 5.1, T);
    b.box(-20.04, 2.86, -7.1, -19.94, 3.1, 5.1, T);

    // upper floor with stairwell opening (x -18.1..-14.2, z -6.9..-5.45)
    const F = { m: "woodfloor", s: "wood" as const };
    b.box(-19.8, 2.8, -5.45, -11.2, 3, 4.9, F);
    b.box(-19.8, 2.8, -6.9, -18.1, 3, -5.45, F);
    b.box(-14.2, 2.8, -6.9, -11.2, 3, -5.45, F);
    const C = { m: "paint", tint: 0xe4e1da, s: "wood" as const };
    b.box(-19.8, 2.77, -5.45, -11.2, 2.8, 4.9, C);
    b.box(-19.8, 2.77, -6.9, -18.1, 2.8, -5.45, C);
    b.box(-14.2, 2.77, -6.9, -11.2, 2.8, -5.45, C);
    for (let i = 0; i < 15; i++) {
      const x1 = -13.6 - i * 0.3;
      b.box(x1 - 0.3, 0, -6.9, x1, ((i + 1) * 3) / 15, -5.5, { m: "wood", tint: 0x9a7552, s: "wood" });
    }
    b.box(-18.1, 3.95, -5.48, -14.2, 4.03, -5.4, { m: "wood", tint: 0x6f4e33, s: "wood" });
    for (let i = 0; i <= 13; i++) b.block(-18.06 + i * 0.295, 3, -5.44, 0.05, 0.95, 0.05, T);
    b.box(-18.1, 3, -5.47, -14.2, 3.95, -5.41, { thin: true, s: "wood" });
    b.box(-14.22, 3, -6.9, -14.14, 4.0, -5.45, { m: "wood", tint: 0x6f4e33, s: "wood" });
    b.box(-20.05, 5.8, -7.15, -10.95, 6, 5.15, { m: "paint", tint: trimTint, s: "wood" });
    b.obj("roof", -15.5, 6, -1, 0, { w: 10.2, d: 13.4, h: 2.3, color: side === 1 ? 0x5b6470 : 0x7a4b3a });
    b.obj("chimney", -17.6, 6, -3.5);
    // porch canopy
    b.box(-11, 2.55, -2.6, -9.5, 2.72, 0.6, { m: "roof", tint: 0x6a6e76, s: "wood" });
    for (const z of [-2.45, 0.45]) b.block(-9.65, 0, z, 0.14, 2.56, 0.14, T);

    // interior walls
    b.wall("x", 0.9, 0.14, -19.8, -15.2, 0, 2.8, [{ a: -18.4, b: -17, bot: 0, top: 2.3 }], P);
    b.wall("x", 0.9, 0.14, -19.8, -11.2, 3, 5.8, [{ a: -14.2, b: -12.7, bot: 0, top: 2.3 }], P);
    b.trim("x", 0.9, 0, [{ a: -18.4, b: -17, bot: 0, top: 2.3 }], 0.18);
    b.trim("x", 0.9, 3, [{ a: -14.2, b: -12.7, bot: 0, top: 2.3 }], 0.18);

    // living room
    b.obj("rug", -14.6, 0.03, -2.4, 0, { w: 3.6, d: 2.8, color: side === 1 ? 0x7c2f2a : 0x2f4a63 });
    b.obj("Sofa_01", -16.3, 0.025, -2.4, Math.PI / 2, { h: 0.9 });
    b.box(-16.75, 0, -3.3, -15.85, 0.9, -1.5, { s: "carpet", thin: true });
    b.obj("CoffeeTable_01", -14.7, 0.025, -2.4, Math.PI / 2, { h: 0.45 });
    b.box(-15.05, 0, -3.1, -14.35, 0.45, -1.7, { s: "wood", thin: true });
    b.obj("painted_wooden_cabinet", -11.55, 0.025, -2.65, -Math.PI / 2, { h: 0.75 });
    b.obj("Television_01", -11.55, 0.775, -2.65, -Math.PI / 2, { h: 0.55 });
    b.box(-11.85, 0, -3.15, -11.25, 0.75, -2.15, { s: "wood", thin: true });
    b.obj("steel_frame_shelves_01", -19.45, 0.025, -1.2, Math.PI / 2, { h: 2 });
    b.box(-19.75, 0, -1.75, -19.2, 2, -0.65, { s: "metal", thin: true });
    b.obj("picture", -15.6, 1.8, 0.81, Math.PI, { w: 1, h: 0.7, v: 1 });
    // kitchen
    b.obj("counter", -15.5, 0.025, 4.5, Math.PI, { w: 2.6 });
    b.box(-16.8, 0, 4.15, -14.2, 0.92, 4.85, { s: "wood" });
    b.obj("fridge", -19.4, 0.025, 4.35, Math.PI / 2);
    b.box(-19.8, 0, 3.95, -19, 1.9, 4.75, { s: "metal" });
    b.obj("table", -13.2, 0.025, 2.5);
    b.box(-13.85, 0, 2, -12.55, 0.78, 3, { s: "wood", thin: true });
    // upstairs
    b.obj("bed", -18.4, 3, -2.6, Math.PI / 2, { color: side === 1 ? 0x2d4763 : 0x66713f });
    b.box(-19.8, 3, -3.5, -17.2, 3.55, -1.7, { s: "carpet", thin: true });
    b.obj("painted_wooden_cabinet", -15.6, 3, 0.45, Math.PI, { h: 1.15 });
    b.box(-16.2, 3, 0.15, -15, 4.15, 0.8, { s: "wood" });
    b.obj("wooden_crate_02", -12.2, 3, -4.6, 0.3, { h: 0.8 });
    b.block(-12.2, 3, -4.6, 1.1, 0.8, 0.7, { s: "wood", thin: true });
    b.obj("bed", -18.4, 3, 3.2, Math.PI / 2, { color: 0x7a2e35 });
    b.box(-19.8, 3, 2.3, -17.2, 3.55, 4.1, { s: "carpet", thin: true });
    b.obj("cardboard_box_01", -12, 3, 4.3, 0.5, { h: 0.5 });
    map.lights.push({ x: -15.5 * side, y: 2.3, z: -1.5 * side, color: 0xffd9a6, intensity: 6, range: 9 });
    map.lights.push({ x: -15 * side, y: 5.2, z: -1 * side, color: 0xffd9a6, intensity: 7, range: 9 });

    // ───── Garage ─────
    b.box(-19, -0.3, 5.1, -11.8, 0.02, 11, { m: "concrete", s: "concrete" });
    const gDoor: Opening[] = [{ a: 6, b: 10.2, bot: 0, top: 2.5, kind: "garage" }];
    const gBack: Opening[] = [{ a: 7, b: 8.4, bot: 0, top: 2.3, kind: "door" }];
    const gSide: Opening[] = [{ a: -16.4, b: -14.4, bot: 1, top: 2.1, kind: "window" }];
    b.wall("z", -11.85, 0.18, 5.1, 11.1, 0, 3, gDoor, W);
    b.wall("z", -18.95, 0.18, 5.1, 11.1, 0, 3, gBack, W);
    b.wall("x", 11.05, 0.18, -19, -11.8, 0, 3, gSide, W);
    b.trim("z", -11.85, 0, gDoor, 0.3);
    b.trim("z", -18.95, 0, gBack, 0.26);
    b.trim("x", 11.05, 0, gSide, 0.26);
    b.box(-19.2, 3, 5.1, -11.6, 3.2, 11.25, { m: "roof", tint: 0x777a80, s: "wood" });
    b.obj("steel_frame_shelves_01", -17.6, 0.02, 10.65, Math.PI, { h: 2.1 });
    b.box(-18.15, 0, 10.35, -17.05, 2.1, 10.95, { s: "metal", thin: true });
    b.obj("metal_tool_chest", -16, 0.02, 10.6, Math.PI, { h: 0.9 });
    b.block(-16, 0, 10.6, 0.95, 0.9, 0.55, { s: "metal" });
    b.obj("old_tyre", -12.6, 0.02, 10.5, 0, { h: 0.65 });
    b.obj("portable_generator", -18.3, 0.02, 5.7, Math.PI / 2, { h: 0.7 });
    b.block(-18.3, 0, 5.7, 0.7, 0.7, 0.9, { s: "metal" });

    // ───── Street & yards ─────
    b.obj("boxtruck", -2.3, 0, -4.6, 0, { v: side === 1 ? 0 : 1 });
    b.box(-3.6, 0.45, -6.4, -1, 3.2, -2, { s: "metal" });
    b.box(-3.55, 0, -8.5, -1.05, 2.25, -6.4, { s: "metal" });
    b.box(-3.5, 0, -6.4, -1.1, 0.45, -5.5, { s: "metal" }); // rear wheels
    b.box(-3.5, 0, -3.2, -1.1, 0.45, -2.2, { s: "metal" });
    b.obj("sedan", -9.2, 0, 8, Math.PI / 2, { color: side === 1 ? 0x8e1f1f : 0x1d4d6e });
    b.box(-11.4, 0.25, 7.1, -7, 0.95, 8.9, { s: "metal" });
    b.box(-10.4, 0.95, 7.2, -8.1, 1.48, 8.8, { s: "metal", thin: true });
    b.obj("covered_car", -3.4, 0, 12.5, side === 1 ? 0.0 : 0.0, { h: 1.4 });
    b.block(-3.4, 0, 12.5, 1.75, 1.15, 4.2, { s: "metal" });
    for (const x of [-4.5, -2.9, -1.3]) {
      b.obj("concrete_road_barrier", x, 0, 17.2, 0, { h: 0.85 });
      b.block(x, 0, 17.2, 1.55, 0.85, 0.5);
    }
    b.obj("concrete_road_barrier", -4.4, 0, 2.2, Math.PI / 2 + 0.0, { h: 0.9 });
    b.block(-4.4, 0, 2.2, 0.6, 0.9, 1.6);
    b.obj("street_lamp_01", -6.9, 0, -11, Math.PI / 2, { h: 5 });
    b.block(-6.9, 0, -11, 0.22, 4, 0.22, { s: "metal" });
    b.obj("fire_hydrant", -6.9, 0.04, 3.6, Math.PI / 2, { h: 0.8 });
    b.block(-6.9, 0, 3.6, 0.4, 0.75, 0.4, { s: "metal" });
    b.obj("mailbox", -8, 0, -2.6, -Math.PI / 2, { color: side === 1 ? 0x27415f : 0x6b2a1f });
    b.block(-8, 0, -2.6, 0.25, 1.15, 0.25, { s: "metal" });
    // picket fence along the front yard
    for (const [a, c] of [[-6.8, -2.8], [1.2, 4.6]]) {
      b.obj("picket", -8.2, 0, (a + c) / 2, Math.PI / 2, { w: c - a });
      b.box(-8.28, 0, a, -8.12, 0.95, c, { thin: true, s: "wood" });
    }
    for (const z of [-5.9, -4.4, -3.1, 2.1, 3.4, 4.4]) b.obj("shrub_04", -10.65, 0, z, z * 2, { h: 0.55 });
    // north garden
    b.box(-17.5, 0, -11.2, -12.5, 1.25, -10.4, { s: "grass", thin: true });
    b.obj("hedge", -15, 0, -10.8, 0, { w: 5, h: 1.3, d: 0.8 });
    b.box(-10.2, 0, -14.6, -9.4, 1.25, -11, { s: "grass", thin: true });
    b.obj("hedge", -9.8, 0, -12.8, Math.PI / 2, { w: 3.6, h: 1.3, d: 0.8 });
    b.obj("tree", -13.4, 0, -14.2, 0, { h: 6.5, v: 3 });
    b.block(-13.4, 0, -14.2, 0.5, 3, 0.5, { s: "wood" });
    b.obj("shed", -22.6, 0, -11.5, Math.PI / 2, { color: 0x8a6a4c });
    b.box(-24.2, 0, -13, -21, 2.4, -10, { s: "wood" });
    b.obj("wooden_picnic_table", -23, 0, 1.6, Math.PI / 2, { h: 0.75 });
    b.block(-23, 0, 1.6, 1.4, 0.75, 2, { s: "wood", thin: true });
    b.obj("wooden_crate_02", -18.4, 0, -9, 0.2, { h: 1 });
    b.block(-18.4, 0, -9, 1.4, 1, 0.85, { s: "wood" });
    b.obj("metal_trash_can", -20.6, 0, 8.6, Math.PI / 2, { h: 1 });
    b.block(-20.6, 0, 8.6, 0.7, 1, 1.9, { s: "metal" });
    b.obj("exterior_aircon_unit", -20.3, 0.02, -5.5, -Math.PI / 2, { h: 0.8 });
    b.block(-20.35, 0, -5.5, 0.5, 0.8, 1.5, { s: "metal" });
    b.obj("utility_box_01", -11.6, 0, 13.2, Math.PI / 2, { h: 1.2 });
    b.block(-11.6, 0, 13.2, 0.5, 1.2, 0.6, { s: "metal" });
    b.obj("swing", -16, 0, 14.2);
    b.block(-16, 0, 14.2, 2.6, 0.5, 0.5, { s: "metal", thin: true });
    b.obj("barrel_03", -22, 0, 13.5, 0, { h: 0.95 });
    b.block(-22, 0, 13.5, 0.62, 0.95, 0.62, { s: "metal" });
    b.obj("tree", -24.5, 0, 7, 1, { h: 5.5, v: 5 });
    b.block(-24.5, 0, 7, 0.45, 3, 0.45, { s: "wood" });

    // perimeter fence, backdrop houses and trees outside the play space
    b.obj("fence", -27.1, 0, 0, Math.PI / 2, { w: 36.4, h: 2.4 });
    b.box(-27.4, 0, -18.2, -27, 6, 18.2, { s: "wood" });
    b.obj("fence", -16.4, 0, -18.1, 0, { w: 21.4, h: 2.4 });
    b.obj("fence", -16.4, 0, 18.1, 0, { w: 21.4, h: 2.4 });
    b.box(-27.4, 0, -18.4, -5.7, 6, -18, { s: "wood" });
    b.box(-27.4, 0, 18, -5.7, 6, 18.4, { s: "wood" });
    b.box(-6, 0, 18, 6, 6, 18.4, { s: "concrete" });
    b.obj("backdrop", -33, 0, -9, Math.PI / 2, { v: side === 1 ? 0 : 2 });
    b.obj("backdrop", -34, 0, 10, Math.PI / 2, { v: 1 });
    b.obj("backdrop", -15, 0, 27, Math.PI, { v: side === 1 ? 2 : 0 });
    for (const [x, z, h] of [[-30, -21, 9], [-22, -23, 7], [-10, -22, 8], [-31, 2, 8], [-29, 21, 7], [-8, 23, 9], [-24, 25, 8]])
      b.obj("tree", x, 0, z, x, { h, v: (x * x) % 7 });

    // spawns (behind each house)
    const yaw = side === 1 ? -Math.PI / 2 : Math.PI / 2;
    for (const [x, z] of [[-25.5, -15], [-25.5, -7], [-25, -3], [-21.5, -2.5], [-25.5, 4], [-25, 11], [-22, 16], [-19, -15]])
      map.spawns[side === 1 ? 0 : 1].push({ x: x * side, y: 0.05, z: z * side, yaw });
  }
  map.flags = [
    { name: "A", x: -23, y: 0, z: -5 },
    { name: "B", x: 0.6, y: 0, z: 0 },
    { name: "C", x: 23, y: 0, z: 5 },
  ];
  return map;
}
