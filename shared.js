// Shared by the server and the browser: terrain, world layout, missions and the world clock.
// Keep this file free of any browser or Node specific code.

export const WORLD_HALF = 240;
export const WATER_Y = 0;
export const DAY_LEN = 600; // real seconds for one in-game day

export const WHOS = ['karan', 'ishu'];
export const NAMES = { karan: 'Karan', ishu: 'Ishu' };
export const ANIMS = ['idle', 'walk', 'run', 'swim', 'jump', 'sit'];
export const EMOTES = ['❤️', '😊', '👋', '😂', '😘', '⭐', '🌸', '🥰'];
export const COLLECT_RADIUS = 2.8;

export const LAKE = { x: 70, z: -50, r: 34 };
export const ISLAND = { x: 70, z: -50, r: 8 };
export const HOME = { x: 22, z: 34 };
export const CAFE = { x: 54, z: 62 };
export const PICNIC = { x: 70, z: -13 };
export const GARDEN = { x: -62, z: 48, r: 32 };
export const CHERRY = { x: -85, z: -70, r: 30 };
export const LAVENDER = { x: -15, z: -115, w: 46, d: 24 };
export const PINK_VALLEY = { x: 115, z: 75, r: 28 };

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const smooth = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };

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

const FLATS = [
  { x: HOME.x, z: HOME.z, r1: 13, r2: 24 },
  { x: CAFE.x, z: CAFE.z, r1: 13, r2: 22 },
  { x: PICNIC.x, z: PICNIC.z, r1: 2.5, r2: 6 },
].map((f) => ({ ...f, h: baseH(f.x, f.z) }));

export function heightAt(x, z) {
  let h = baseH(x, z);
  for (const f of FLATS) {
    const d = Math.hypot(x - f.x, z - f.z);
    if (d < f.r2) {
      const w = 1 - smooth((d - f.r1) / (f.r2 - f.r1));
      h = h * (1 - w) + f.h * w;
    }
  }
  const edge = Math.max(Math.abs(x), Math.abs(z));
  if (edge > 150) {
    const t = clamp01((edge - 150) / 90);
    h += smooth(t) * 68 + t * 6 * Math.sin(x * 0.07) * Math.cos(z * 0.09);
  }
  return h;
}

// Positive when the ground is below the water surface (only the lake has water).
export function waterDepth(x, z) {
  if (Math.hypot(x - LAKE.x, z - LAKE.z) > LAKE.r + 20) return 0;
  return WATER_Y - heightAt(x, z);
}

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
];
export const ITEM_BY_ID = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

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
  };
}

export function spawnFor(who) {
  return { x: HOME.x + (who === 'karan' ? -4 : 4), z: HOME.z + 11 };
}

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
