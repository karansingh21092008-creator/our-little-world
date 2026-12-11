// Shared by the server and the browser: terrain, world layout, missions, story and the world clock.
// Keep this file free of any browser or Node specific code.

export const WORLD_HALF = 240;
export const WATER_Y = 0;
export const DAY_LEN = 600; // real seconds for one in-game day

// ---------------------------------------------------------------- players
export const WHOS = ['karan', 'ishu', 'hariom', 'jaylakshmi'];
export const NAMES = { karan: 'Karan', ishu: 'Ishu', hariom: 'Hari Om', jaylakshmi: 'Jay Lakshmi' };
export const GIRLS = ['ishu', 'jaylakshmi'];
export const BOYS = ['karan', 'hariom'];
export const isGirl = (w) => GIRLS.includes(w);
export const ANIMS = ['idle', 'walk', 'run', 'swim', 'jump', 'sit', 'bike'];
export const EMOTES = ['❤️', '😊', '👋', '😂', '😘', '⭐', '🌸', '🥰', '😨', '💪'];
export const COLLECT_RADIUS = 2.8;

// ---------------------------------------------------------------- places
export const LAKE = { x: 70, z: -50, r: 34 };
export const ISLAND = { x: 70, z: -50, r: 8 };
export const HOME = { x: 22, z: 34 };
export const CAFE = { x: 54, z: 62 };
export const PICNIC = { x: 70, z: -13 };
export const GARDEN = { x: -62, z: 48, r: 32 };
export const CHERRY = { x: -85, z: -70, r: 30 };
export const LAVENDER = { x: -15, z: -115, w: 46, d: 24 };
export const PINK_VALLEY = { x: 115, z: 75, r: 28 };

// The villains' island is a separate piece of the world, very far away from the main land.
export const DEN = { x: 900, z: 900, r: 52 };
export const CELL = { x: DEN.x, z: DEN.z + 30, half: 5.5 }; // the yard where the girls are kept
// Where the kidnapping happens (in the flower garden).
export const KIDNAP_SPOT = { x: GARDEN.x + 14, z: GARDEN.z + 2 };
export const KIDNAP_MS = 26000; // length of the kidnapping cutscene

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const smooth = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- terrain of the main land
function baseH(x, z) {
  let h = 5
    + 2.0 * Math.sin(x * 0.021) * Math.cos(z * 0.026)
    + 1.5 * Math.sin(x * 0.05 + 1.3) * Math.sin(z * 0.045)
    + 0.5 * Math.sin(x * 0.13) * Math.cos(z * 0.11);
  const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
  const br = LAKE.r + 16;
  if (dl < br) {
    const s = smooth(1 - dl / br);
    h = h * (1 - s) + 3 * s - s * 11;
  }
  const di = Math.hypot(x - ISLAND.x, z - ISLAND.z);
  if (di < 16) h += 13 * Math.exp(-(di * di) / (ISLAND.r * ISLAND.r));
  return h;
}

// ---------------------------------------------------------------- level 2: the town (houses, mansion, bike track)
export const TRACK = { x: 40, z: 172, a: 40, b: 26, w: 7 };        // oval bike track
export const HOUSE_A = { x: 118, z: 136, hw: 6, hd: 4.5, name: 'Karan & Ishu' };
export const HOUSE_B = { x: 118, z: 196, hw: 6, hd: 4.5, name: 'Hari Om & Jay Lakshmi' };
export const MANSION = { x: 172, z: 166, hw: 16, hd: 12, fh: 4.4, name: 'The Big House' };
export const TOWN_FLATS = [
  { x: TRACK.x, z: TRACK.z, r1: 48, r2: 60 },
  { x: HOUSE_A.x, z: HOUSE_A.z, r1: 10, r2: 17 },
  { x: HOUSE_B.x, z: HOUSE_B.z, r1: 10, r2: 17 },
  { x: MANSION.x, z: MANSION.z, r1: 26, r2: 38 },
];
export const inTown = (x, z, pad = 0) => TOWN_FLATS.some((f) => Math.hypot(x - f.x, z - f.z) < f.r2 + pad);

const FLATS = [
  { x: HOME.x, z: HOME.z, r1: 13, r2: 24 },
  { x: CAFE.x, z: CAFE.z, r1: 13, r2: 22 },
  { x: PICNIC.x, z: PICNIC.z, r1: 2.5, r2: 6 },
  ...TOWN_FLATS,
].map((f) => ({ ...f, h: baseH(f.x, f.z) }));

export function heightAt(x, z) {
  let h = baseH(x, z), wmax = 0;
  for (const f of FLATS) {
    const d = Math.hypot(x - f.x, z - f.z);
    if (d < f.r2) {
      const w = 1 - smooth((d - f.r1) / (f.r2 - f.r1));
      h = h * (1 - w) + f.h * w;
      if (w > wmax) wmax = w;
    }
  }
  const edge = Math.max(Math.abs(x), Math.abs(z));
  if (edge > 150) {
    const t = clamp01((edge - 150) / 90);
    h += (smooth(t) * 68 + t * 6 * Math.sin(x * 0.07) * Math.cos(z * 0.09)) * (1 - wmax);
  }
  return h;
}

// Positive when the ground is below the water surface (only the lake has water).
export function waterDepth(x, z) {
  if (Math.hypot(x - LAKE.x, z - LAKE.z) > LAKE.r + 20) return 0;
  return WATER_Y - heightAt(x, z);
}

// ---------------------------------------------------------------- terrain of the villains' island
export const DEN_MOUNTAIN = { x: DEN.x, z: DEN.z - 26, h: 36, s: 18 };

export function denHeight(x, z) {
  const d = Math.hypot(x - DEN.x, z - DEN.z);
  let h = d < DEN.r ? 3 : 3 - smooth((d - DEN.r) / 22) * 14;
  if (d < DEN.r && Math.hypot(x - CELL.x, z - CELL.z) > 14) h += 0.12 * Math.sin(x * 0.2) * Math.cos(z * 0.17);
  const mx = x - DEN_MOUNTAIN.x, mz = z - DEN_MOUNTAIN.z;
  h += DEN_MOUNTAIN.h * Math.exp(-(mx * mx + mz * mz) / (DEN_MOUNTAIN.s * DEN_MOUNTAIN.s));
  return h;
}

export const inDen = (x, z) => Math.hypot(x - DEN.x, z - DEN.z) < 400;

// ---------------------------------------------------------------- the wild lands (chapter 2)
// A long valley: road -> mountain -> jungle -> lake. u runs along the journey (x), v is sideways (z).
export const WILD = { x: -1300, z: -1000, len: 640, half: 52 };
export const wildU = (x) => x - WILD.x;
export const wildV = (z) => z - WILD.z;
export const inWild = (x, z) => x < -500 && z < -500;
export const WILD_PTS = {
  start: { x: WILD.x + 12, z: WILD.z },
  car: { x: WILD.x + 20, z: WILD.z + 4 },
  base: { x: WILD.x + 232, z: WILD.z },
  summit: { x: WILD.x + 300, z: WILD.z },
  camp: { x: WILD.x + 440, z: WILD.z + 2 },
  raft: { x: WILD.x + 524, z: WILD.z },
  far: { x: WILD.x + 612, z: WILD.z },
};
export const ARRIVE = { x: DEN.x - 40, z: DEN.z + 4 }; // where the boys land on the villains' island
export const FERRY_MS = 20000;
// Where the raft is: waiting on the shore, crossing the lake, or on the far side.
export function raftAt(story, nowMs) {
  const a = WILD_PTS.raft, b = WILD_PTS.far;
  const st = story ? story.stage : 'flowers';
  if (st === 'ferry') {
    const t = Math.min(1, Math.max(0, (nowMs - story.at) / FERRY_MS)), k = t * t * (3 - 2 * t);
    return { x: a.x + (b.x - a.x) * k, z: a.z, moving: t < 1 };
  }
  if (stageIndex(st) > stageIndex('ferry')) return { x: b.x, z: b.z, moving: false };
  return { x: a.x, z: a.z, moving: false };
}
export const LAKE_U = { a: 520, b: 608 };

export function wildHeight(x, z) {
  const u = wildU(x), v = wildV(z), av = Math.abs(v);
  let h = 3 + 0.35 * Math.sin(u * 0.05) * Math.cos(v * 0.07) + 0.2 * Math.sin(u * 0.17 + v * 0.11);
  if (av > 38) h += smooth((av - 38) / 22) * 30;
  const t = (u - 300) / 42;
  h += 40 * Math.exp(-t * t);
  // the lake: deep in the middle, soft shores
  const lc = (LAKE_U.a + LAKE_U.b) / 2, lh = (LAKE_U.b - LAKE_U.a) / 2;
  const lu = Math.abs(u - lc) / lh;
  if (lu < 1.15) h -= 8.5 * smooth(1 - lu / 1.15) * (1 - smooth((av - 36) / 12));
  return h;
}
export const wildWaterDepth = (x, z) => WATER_Y - wildHeight(x, z);

export const groundAt = (x, z) => (inWild(x, z) ? wildHeight(x, z) : inDen(x, z) ? denHeight(x, z) : heightAt(x, z));
export const waterDepthAt = (x, z) => (inWild(x, z) ? wildWaterDepth(x, z) : inDen(x, z) ? WATER_Y - denHeight(x, z) : waterDepth(x, z));


// ---------------------------------------------------------------- multi floor buildings
// Walkable surfaces above the terrain: floors of the big house, stairs (ramps) and the pool bottom.
// A player stands on the highest surface that is not much higher than their feet.
export const MG = groundAt(MANSION.x, MANSION.z);                    // ground level of the big house
export const MFLOOR = (k) => MG + k * MANSION.fh;                    // k = 0 ground, 1, 2 floors, 3 roof
export const FLIGHTS = [
  { x: MANSION.x - 15, w: 3, za: MANSION.z + 10, zb: MANSION.z + 2, ya: MFLOOR(0), yb: MFLOOR(1) },
  { x: MANSION.x + 12, w: 3, za: MANSION.z - 10, zb: MANSION.z - 2, ya: MFLOOR(1), yb: MFLOOR(2) },
  { x: MANSION.x - 15, w: 3, za: MANSION.z + 10, zb: MANSION.z + 2, ya: MFLOOR(2), yb: MFLOOR(3) },
];
const flightRect = (f) => ({ x0: f.x, x1: f.x + f.w, z0: Math.min(f.za, f.zb), z1: Math.max(f.za, f.zb) });
export const POOL = { x0: MANSION.x + 3, x1: MANSION.x + 13, z0: MANSION.z - 9, z1: MANSION.z - 2, bottom: MFLOOR(3) - 1.4, waterY: MFLOOR(3) - 0.2 };
const plateRect = { x0: MANSION.x - MANSION.hw, x1: MANSION.x + MANSION.hw, z0: MANSION.z - MANSION.hd, z1: MANSION.z + MANSION.hd };
export const PLATES = [
  { ...plateRect, y: MFLOOR(1), holes: [flightRect(FLIGHTS[0])] },
  { ...plateRect, y: MFLOOR(2), holes: [flightRect(FLIGHTS[1])] },
  { ...plateRect, y: MFLOOR(3), holes: [flightRect(FLIGHTS[2]), POOL] },
];
const inRect = (r, x, z) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
const INSIDE_BOX = { x0: plateRect.x0 - 1, x1: plateRect.x1 + 1, z0: plateRect.z0 - 1, z1: plateRect.z1 + 1 };
// Height of the ground (or floor) under (x, z) for somebody whose feet are at height y.
export function groundFor(x, z, y = 1e9) {
  let best = groundAt(x, z);
  if (!inRect(INSIDE_BOX, x, z)) return best;
  const lim = y + 0.9;
  for (const p of PLATES) {
    if (p.y > best && p.y <= lim && inRect(p, x, z) && !p.holes.some((h) => inRect(h, x, z))) best = p.y;
  }
  for (const f of FLIGHTS) {
    const r = flightRect(f);
    if (!inRect(r, x, z)) continue;
    const v = f.ya + (f.yb - f.ya) * ((z - f.za) / (f.zb - f.za));
    if (v > best && v <= lim) best = v;
  }
  if (inRect(POOL, x, z) && POOL.bottom > best && POOL.bottom <= lim) best = POOL.bottom;
  return best;
}
// How deep the rooftop pool water is at this spot (0 outside the pool or when you are not at pool height).
export const poolDepth = (x, z, y) => (inRect(POOL, x, z) && y > POOL.bottom - 0.6 ? POOL.waterY - POOL.bottom : 0);
export const inMansion = (x, z) => inRect(INSIDE_BOX, x, z);
// Bike stands: one by the track start, one by the door of the big house.
export const BIKE_STANDS = [
  { x: TRACK.x, z: TRACK.z + TRACK.b + 9 },
  { x: MANSION.x - 8, z: MANSION.z + MANSION.hd + 7 },
];
export const BIKE_COLORS = { karan: 0x3b82c4, ishu: 0xff6fa8, hariom: 0xf08a2c, jaylakshmi: 0x9b6bd6 };
export const GAME_SPOT = { x: MANSION.x, z: MANSION.z, y: () => MFLOOR(1) };   // arcade table on the 1st floor
export const TOWN_SPAWN = { x: TRACK.x, z: TRACK.z + TRACK.b + 14 };
// Which tile of the track an (x, z) is on: angle around the oval and how far off the centre line (0 = on it).
export function trackPos(x, z) {
  const nx = (x - TRACK.x) / TRACK.a, nz = (z - TRACK.z) / TRACK.b;
  return { th: Math.atan2(nz, nx), off: Math.abs(Math.hypot(nx, nz) - 1) };
}

// Keeps a player inside the part of the world they are in.
export function clampToWorld(x, z) {
  if (inWild(x, z)) {
    return [Math.max(WILD.x - 14, Math.min(WILD.x + WILD.len, x)), Math.max(WILD.z - WILD.half, Math.min(WILD.z + WILD.half, z))];
  }
  if (inDen(x, z)) {
    const dx = x - DEN.x, dz = z - DEN.z, d = Math.hypot(dx, dz), max = DEN.r + 34;
    if (d > max) return [DEN.x + (dx / d) * max, DEN.z + (dz / d) * max];
    return [x, z];
  }
  const lim = WORLD_HALF - 3;
  return [Math.max(-lim, Math.min(lim, x)), Math.max(-lim, Math.min(lim, z))];
}

// ---------------------------------------------------------------- things to collect
export const ITEMS = [
  { id: 'kitten', kind: 'kitten', mission: 'kitten', x: -76, z: 60 },

  { id: 'apple1', kind: 'apple', mission: 'picnic', x: 34, z: -4 },
  { id: 'apple2', kind: 'apple', mission: 'picnic', x: 12, z: -34 },
  { id: 'apple3', kind: 'apple', mission: 'picnic', x: 60, z: 30 },
  { id: 'flower1', kind: 'flower', mission: 'picnic', x: -44, z: 22 },
  { id: 'flower2', kind: 'flower', mission: 'picnic', x: -50, z: 42 },
  { id: 'flower3', kind: 'flower', mission: 'picnic', x: 110, z: 62 },
  { id: 'snack1', kind: 'snack', mission: 'picnic', x: 64, z: 50 },
  { id: 'snack2', kind: 'snack', mission: 'picnic', x: 96, z: 6 },
  { id: 'snack3', kind: 'snack', mission: 'picnic', x: 8, z: 74 },

  { id: 'star1', kind: 'star', mission: 'stars', x: -100, z: -30 },
  { id: 'star2', kind: 'star', mission: 'stars', x: -20, z: -80 },
  { id: 'star3', kind: 'star', mission: 'stars', x: 40, z: -100 },
  { id: 'star4', kind: 'star', mission: 'stars', x: 140, z: 10 },
  { id: 'star5', kind: 'star', mission: 'stars', x: 130, z: 110 },
  { id: 'star6', kind: 'star', mission: 'stars', x: -10, z: 140 },
  { id: 'star7', kind: 'star', mission: 'stars', x: -140, z: 100 },
  { id: 'star8', kind: 'star', mission: 'stars', x: 70, z: -50 }, // on the hidden island

  // Story chapter 1: glowing moonflowers in the garden. Only Ishu and Jay Lakshmi can pick them, only at night.
  { id: 'moon1', kind: 'moonflower', mission: 'moon', x: -50, z: 38 },
  { id: 'moon2', kind: 'moonflower', mission: 'moon', x: -72, z: 33 },
  { id: 'moon3', kind: 'moonflower', mission: 'moon', x: -86, z: 46 },
  { id: 'moon4', kind: 'moonflower', mission: 'moon', x: -56, z: 66 },
  { id: 'moon5', kind: 'moonflower', mission: 'moon', x: -42, z: 54 },
  { id: 'moon6', kind: 'moonflower', mission: 'moon', x: -68, z: 72 },

  // Chapter 2 (only Karan and Hari Om collect these, and only in the right part of the story).
  { id: 'bag1', kind: 'bag', icon: '🎒', stage: 'captive', x: 6, z: 52 },
  { id: 'bag2', kind: 'bag', icon: '🔦', stage: 'captive', x: 46, z: 24 },
  { id: 'bag3', kind: 'bag', icon: '🥫', stage: 'captive', x: 38, z: 56 },
  { id: 'bag4', kind: 'bag', icon: '💧', stage: 'captive', x: -4, z: 24 },
  { id: 'bag5', kind: 'bag', icon: '⛺', stage: 'captive', x: 28, z: 8 },

  { id: 'part1', kind: 'part', icon: '🛞', stage: 'car', x: 70, z: 40 },
  { id: 'part2', kind: 'part', icon: '🛞', stage: 'car', x: -20, z: 20 },
  { id: 'part3', kind: 'part', icon: '⚙️', stage: 'car', x: 30, z: 84 },
  { id: 'part4', kind: 'part', icon: '⛽', stage: 'car', x: 96, z: 20 },

  { id: 'fruit1', kind: 'fruit', icon: '🍌', stage: 'jungle', x: WILD.x + 372, z: WILD.z - 14 },
  { id: 'fruit2', kind: 'fruit', icon: '🥭', stage: 'jungle', x: WILD.x + 395, z: WILD.z + 16 },
  { id: 'fruit3', kind: 'fruit', icon: '🍌', stage: 'jungle', x: WILD.x + 418, z: WILD.z - 18 },
  { id: 'fruit4', kind: 'fruit', icon: '🥭', stage: 'jungle', x: WILD.x + 436, z: WILD.z + 20 },

  { id: 'wood1', kind: 'wood', icon: '🪵', stage: 'camp', x: WILD.x + 448, z: WILD.z - 14 },
  { id: 'wood2', kind: 'wood', icon: '🪵', stage: 'camp', x: WILD.x + 462, z: WILD.z + 12 },
  { id: 'wood3', kind: 'wood', icon: '🪵', stage: 'camp', x: WILD.x + 430, z: WILD.z + 18 },
  { id: 'wood4', kind: 'wood', icon: '🪵', stage: 'camp', x: WILD.x + 470, z: WILD.z - 8 },

  { id: 'log1', kind: 'log', icon: '🪵', stage: 'lake', x: WILD.x + 500, z: WILD.z - 16 },
  { id: 'log2', kind: 'log', icon: '🪵', stage: 'lake', x: WILD.x + 506, z: WILD.z + 18 },
  { id: 'log3', kind: 'log', icon: '🪵', stage: 'lake', x: WILD.x + 488, z: WILD.z + 2 },
];
export const ITEM_BY_ID = Object.fromEntries(ITEMS.map((i) => [i.id, i]));
export const NIGHT_KINDS = new Set(['star', 'moonflower']);
export const itemNeedsNight = (it) => NIGHT_KINDS.has(it.kind);
export const canCollect = (it, who) => (it.kind === 'moonflower' ? isGirl(who) : it.stage ? !isGirl(who) : true);
// Chapter 2 items only exist while the story is in their stage.
export const itemActive = (it, stage) => !it.stage || it.stage === stage;
export const stageItems = (stage) => ITEMS.filter((i) => i.stage === stage);

export const MISSIONS = {
  kitten: { title: 'The Lost Kitten', icon: '🐱', reward: 25 },
  picnic: { title: 'Sunset Picnic', icon: '🧺', reward: 30 },
  stars: { title: 'Star Collector', icon: '⭐', reward: 40 },
};

export function progressOf(world) {
  const col = (world && world.collected) || {};
  const done = (world && world.done) || {};
  const have = (m) => ITEMS.filter((i) => i.mission === m && col[i.id]).length;
  const total = (m) => ITEMS.filter((i) => i.mission === m).length;
  return {
    kitten: { found: !!col.kitten, done: !!done.kitten },
    picnic: { have: have('picnic'), total: total('picnic'), done: !!done.picnic },
    stars: { have: have('stars'), total: total('stars'), done: !!done.stars },
    moon: { have: have('moon'), total: total('moon') },
    stage: (st) => { const l = stageItems(st); return { have: l.filter((i) => col[i.id]).length, total: l.length }; },
  };
}

// Story stages: 'flowers' (pick moonflowers) -> 'kidnap' (cutscene) -> 'captive' (girls are on the island)
// Chapter 2: 'captive' (pack the bags) -> 'car' (find car parts) -> 'drive' (drive to the mountain) -> 'climb' (cross the mountain)
// -> 'jungle' (find fruit) -> 'camp' (firewood) -> 'sleep' (night by the fire) -> 'lake' (raft logs) -> 'ferry' -> 'island'.
export const STORY_STAGES = ['flowers', 'kidnap', 'captive', 'car', 'drive', 'climb', 'jungle', 'camp', 'sleep', 'lake', 'ferry', 'island', 'boss', 'rescue', 'fly', 'freed'];
export const stageIndex = (st) => STORY_STAGES.indexOf(st);
export const girlsCaptive = (st) => stageIndex(st) >= 2 && stageIndex(st) < stageIndex('fly');
export const ITEM_STAGES = ['captive', 'car', 'jungle', 'camp', 'lake'];
export const STAGE_AFTER = (st) => STORY_STAGES[stageIndex(st) + 1];
// Where both boys must be together to finish a stage: { pt, r }.
export const STAGE_GOALS = {
  drive: { pt: WILD_PTS.base, r: 16 },
  climb: { pt: WILD_PTS.summit, r: 9 },
  sleep: { pt: WILD_PTS.camp, r: 9 },
  lake: { pt: WILD_PTS.raft, r: 7 },
  rescue: { pt: { x: CELL.x, z: CELL.z + CELL.half + 2 }, r: 9 },
};

// ---------------------------------------------------------------- chapter 3: the villains' island
// Cartoon fight: knives knock guards out from behind, blasters need a few hits, nobody is hurt for real.
export const PLAYER_HP = 100;
export const GUARD_HP = 2;
export const BOSS_HP = 10;
export const AMMO_PER_KO = 10;
export const MAX_AMMO = 40;
export const GUARD_SPAWNS = [
  { x: 865, z: 895, dx: 0, dz: 14 }, { x: 870, z: 925, dx: 12, dz: 0 }, { x: 872, z: 912, dx: 8, dz: 8 },
  { x: 890, z: 905, dx: 14, dz: 0 }, { x: 915, z: 900, dx: 0, dz: 14 }, { x: 930, z: 890, dx: -10, dz: 10 },
  { x: 920, z: 925, dx: -12, dz: 0 }, { x: 880, z: 937, dx: 12, dz: 0 }, { x: 900, z: 945, dx: 0, dz: -6 },
  { x: 935, z: 915, dx: 0, dz: 14 }, { x: 865, z: 880, dx: 0, dz: -12 }, { x: 935, z: 875, dx: 0, dz: 12 },
];
export const BOSS_SPAWNS = [{ id: 'hemant', x: 893, z: 880 }, { id: 'vishal', x: 907, z: 880 }];
export const FOE_NAMES = { hemant: 'Hemant', vishal: 'Vishal' };
export const newStory = () => ({ stage: 'flowers', at: 0 });

export function spawnFor(who) {
  const off = { karan: -4, ishu: 4, hariom: -8, jaylakshmi: 8 }[who] || 0;
  return { x: HOME.x + off, z: HOME.z + 11 };
}
export function cellSpawnFor(who) {
  const off = { ishu: -2.2, jaylakshmi: 2.2 }[who] || 0;
  return { x: CELL.x + off, z: CELL.z + 0.5 };
}

// ---------------------------------------------------------------- world clock
// World clock: { startMs, startHour }. Returns an hour in [0, 24).
export function hourAt(nowMs, clock) {
  const t = (nowMs - clock.startMs) / 1000;
  const h = (clock.startHour + (t / DAY_LEN) * 24) % 24;
  return (h + 24) % 24;
}
export function isNight(hour) {
  return hour < 5.5 || hour >= 19;
}
export function formatHour(hour) {
  let h = Math.floor(hour);
  const m = Math.floor((hour - h) * 60);
  const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12; if (h === 0) h = 12;
  return `${h}:${String(m).padStart(2, '0')} ${ap}`;
}

// ---------------------------------------------------------------- chapter 4: the flight home
export const HOMEFLY_MS = 40000; // length of the "fly home" cutscene
// Where the four friends stand when the plane has landed in front of their house (offsets from HOME).
export const HOME_ARRIVE = { karan: [-3, 9.5], ishu: [-1, 9.5], hariom: [1, 9.5], jaylakshmi: [3, 9.5] };
export const homeArrival = (who) => { const o = HOME_ARRIVE[who] || [0, 9.5]; return { x: HOME.x + o[0], z: HOME.z + o[1] }; };
