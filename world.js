// The world: terrain, lake, trees, flowers, buildings, sky, mission objects and little effects.
import * as THREE from 'three';
import {
  WORLD_HALF, WATER_Y, LAKE, ISLAND, HOME, CAFE, PICNIC, GARDEN, CHERRY, LAVENDER, PINK_VALLEY,
  ITEMS, KIDNAP_SPOT, inTown, heightAt, progressOf, isNight, DEN, CELL, DEN_MOUNTAIN, groundAt, denHeight, NIGHT_KINDS, stageIndex,
} from './shared.js';
import { buildWild, makeChapterItem } from './level1/wild.js';
import { buildTown } from './level2/town.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const lam = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let _glow = null;
function glowTexture() {
  if (_glow) return _glow;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  _glow = new THREE.CanvasTexture(cv);
  _glow.colorSpace = THREE.SRGBColorSpace;
  return _glow;
}
function glowSprite(color, scale, opacity = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  s.scale.set(scale, scale, 1);
  return s;
}

function textSprite(text, w, h, font, bg, fg) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  if (bg) { g.fillStyle = bg; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, h / 2.5); g.fill(); }
  g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
}

// ------------------------------------------------------------------ paths and terrain colour
const GARDEN_EDGE = { x: GARDEN.x + 24, z: GARDEN.z - 8 };
const PATHS = [[HOME, CAFE], [HOME, PICNIC], [HOME, GARDEN_EDGE]];

function distSeg(px, pz, a, b) {
  const abx = b.x - a.x, abz = b.z - a.z;
  const t = clamp(((px - a.x) * abx + (pz - a.z) * abz) / (abx * abx + abz * abz), 0, 1);
  return Math.hypot(px - (a.x + abx * t), pz - (a.z + abz * t));
}
function distToPaths(x, z) {
  let best = 1e9;
  for (const [a, b] of PATHS) best = Math.min(best, distSeg(x, z, a, b));
  return best;
}
const inLavender = (x, z, pad = 0) => Math.abs(x - LAVENDER.x) < LAVENDER.w / 2 + pad && Math.abs(z - LAVENDER.z) < LAVENDER.d / 2 + pad;

function terrainColor(x, z, h, out) {
  const n = 0.5 + 0.5 * Math.sin(x * 0.09) * Math.cos(z * 0.07);
  const n2 = 0.5 + 0.5 * Math.sin(x * 0.31 + z * 0.17);
  let r = 0.4 + 0.08 * n, g = 0.68 + 0.08 * n - 0.03 * n2, b = 0.32 + 0.05 * n;
  const mix = (cr, cg, cb, t) => { t = clamp(t, 0, 1); r += (cr - r) * t; g += (cg - g) * t; b += (cb - b) * t; };

  const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
  if (dl < LAKE.r + 12) mix(0.93, 0.84, 0.6, smooth((2.4 - h) / 1.6) * smooth((LAKE.r + 12 - dl) / 6));
  if (h < -0.3) mix(0.55, 0.62, 0.52, smooth((-0.3 - h) / 1.5) * 0.9);

  const dGar = Math.hypot(x - GARDEN.x, z - GARDEN.z);
  if (dGar < GARDEN.r + 6) mix(0.5, 0.78, 0.38, 0.7 * smooth((GARDEN.r + 6 - dGar) / 14));
  const dCh = Math.hypot(x - CHERRY.x, z - CHERRY.z);
  if (dCh < CHERRY.r + 6) mix(0.96, 0.8, 0.88, 0.45 * smooth((CHERRY.r + 6 - dCh) / 14));
  const dLav = Math.max(Math.abs(x - LAVENDER.x) - LAVENDER.w / 2, Math.abs(z - LAVENDER.z) - LAVENDER.d / 2);
  if (dLav < 8) mix(0.62, 0.48, 0.78, 0.5 * smooth((8 - dLav) / 8));
  const dPv = Math.hypot(x - PINK_VALLEY.x, z - PINK_VALLEY.z);
  if (dPv < PINK_VALLEY.r + 6) mix(0.98, 0.78, 0.88, 0.4 * smooth((PINK_VALLEY.r + 6 - dPv) / 14));

  const dp = distToPaths(x, z);
  if (dp < 2.6) mix(0.84, 0.72, 0.52, smooth((2.6 - dp) / 1.2) * 0.95);

  if (h > 13) mix(0.52, 0.5, 0.5, smooth((h - 13) / 14));
  if (h > 30) mix(0.97, 0.98, 1.0, smooth((h - 30) / 7));
  out.setRGB(r, g, b, THREE.SRGBColorSpace);
}

// ------------------------------------------------------------------ sky colours
const SKY_KEYS = [
  [0, '#0a1030'], [4.5, '#121a45'], [5.8, '#ff9d7a'], [7.5, '#9fd8ff'], [10, '#86cfff'],
  [16, '#86cfff'], [17.8, '#ffa079'], [19.2, '#4a2f78'], [20.5, '#0e1438'], [24, '#0a1030'],
].map(([h, c]) => [h, new THREE.Color(c)]);
function skyAt(hour, out) {
  for (let i = 0; i < SKY_KEYS.length - 1; i++) {
    const [h0, c0] = SKY_KEYS[i], [h1, c1] = SKY_KEYS[i + 1];
    if (hour <= h1) { out.copy(c0).lerp(c1, clamp((hour - h0) / (h1 - h0), 0, 1)); return out; }
  }
  return out.copy(SKY_KEYS[SKY_KEYS.length - 1][1]);
}

// ------------------------------------------------------------------ item models
function starGeometry() {
  const s = new THREE.Shape();
  const R = 0.55, r = 0.24;
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? R : r;
    const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1 });
  g.translate(0, 0, -0.08);
  return g;
}

function makeKitten() {
  const g = new THREE.Group();
  const fur = lam(0xf2a65a), cream = lam(0xfff1e0), dark = new THREE.MeshBasicMaterial({ color: 0x1d1420 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 10), fur);
  body.scale.set(1, 0.85, 1.3); body.position.y = 0.3; g.add(body);
  const head = new THREE.Group(); head.position.set(0, 0.55, 0.3); g.add(head);
  head.add(new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 10), fur));
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.17, 4), fur);
    ear.position.set(sx * 0.12, 0.19, -0.02); ear.rotation.z = -sx * 0.25; head.add(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), dark);
    eye.position.set(sx * 0.08, 0.03, 0.18); head.add(eye);
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), cream);
    paw.position.set(sx * 0.13, -0.27, 0.2); head.add(paw);
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 5), lam(0xff8fa3));
  nose.position.set(0, -0.01, 0.205); head.add(nose);
  const tail = new THREE.Group(); tail.position.set(0, 0.34, -0.34);
  const tm = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.34, 4, 8), fur);
  tm.position.y = 0.2; tail.add(tm); g.add(tail);
  g.userData = { head, tail };
  return g;
}

function makeItemModel(kind, icon) {
  const g = new THREE.Group();
  switch (kind) {
    case 'apple': {
      const a = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 10), lam(0xe53935, { emissive: 0x330808 }));
      a.scale.set(1, 0.92, 1); g.add(a);
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.14, 5), lam(0x6b4423));
      st.position.y = 0.3; g.add(st);
      const lf = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), lam(0x4caf50));
      lf.scale.set(1.6, 0.3, 0.8); lf.position.set(0.09, 0.34, 0); lf.rotation.z = 0.4; g.add(lf);
      g.add(glowSprite(0xff8a80, 1.8, 0.55));
      break;
    }
    case 'flower': {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.5, 5), lam(0x43a047));
      stem.position.y = -0.2; g.add(stem);
      const petal = lam(0xff7eb6);
      for (let i = 0; i < 6; i++) {
        const p = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), petal);
        const a = (i / 6) * Math.PI * 2;
        p.position.set(Math.cos(a) * 0.17, 0.08, Math.sin(a) * 0.17); p.scale.set(1, 0.5, 1); g.add(p);
      }
      g.add(new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), lam(0xffd54f)));
      g.add(glowSprite(0xff9ccf, 1.9, 0.55));
      break;
    }
    case 'snack': {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.14, 0.22, 10), lam(0xf4c27a));
      cup.position.y = -0.08; g.add(cup);
      const top = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), lam(0xff8ab4));
      top.scale.set(1, 0.8, 1); top.position.y = 0.1; g.add(top);
      const ch = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), lam(0xd32f2f));
      ch.position.y = 0.28; g.add(ch);
      g.add(glowSprite(0xffc2a0, 1.8, 0.55));
      break;
    }
    case 'moonflower': {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.9, 5), lam(0x2f8f6a));
      stem.position.y = -0.45; g.add(stem);
      const petal = new THREE.MeshBasicMaterial({ color: 0xbfe0ff });
      for (let i = 0; i < 7; i++) {
        const p = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), petal);
        const a = (i / 7) * Math.PI * 2;
        p.position.set(Math.cos(a) * 0.26, 0.04, Math.sin(a) * 0.26); p.scale.set(1, 0.45, 1.5); p.rotation.y = -a; g.add(p);
      }
      g.add(new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff3a8 })));
      g.add(glowSprite(0x8fb6ff, 4.2, 0.95));
      g.add(glowSprite(0xffffff, 1.4, 0.8));
      break;
    }
    case 'star': {
      g.add(new THREE.Mesh(starGeometry(), new THREE.MeshBasicMaterial({ color: 0xffe066 })));
      g.add(glowSprite(0xffd54f, 3.6, 0.9));
      break;
    }
    default: return makeChapterItem(kind, icon);
  }
  return g;
}

// ------------------------------------------------------------------ the world
export function buildWorld(scene) {
  const colliders = []; // {x,z,r} circles or {x,z,hw,hd} boxes
  const windowMats = [];
  const bulbMats = [];
  const bulbGlow = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffd27a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const groundY = (x, z) => groundAt(x, z);

  scene.background = new THREE.Color('#86cfff');
  scene.fog = new THREE.Fog('#86cfff', 90, 420);

  // ---- lights
  const hemi = new THREE.HemisphereLight(0xbfe3ff, 0x6a8f5a, 2.2);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2d6, 2.4);
  scene.add(sun, sun.target);

  // ---- sun, moon, stars
  const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(14, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff1a8, fog: false }));
  const sunGlow = glowSprite(0xffe9a0, 150, 0.7); sunGlow.material.fog = false;
  sunDisc.add(sunGlow);
  const moonDisc = new THREE.Mesh(new THREE.SphereGeometry(10, 16, 12), new THREE.MeshBasicMaterial({ color: 0xeef3ff, fog: false }));
  const moonGlow = glowSprite(0xbfd0ff, 90, 0.5); moonGlow.material.fog = false;
  moonDisc.add(moonGlow);
  scene.add(sunDisc, moonDisc);
  const starPos = new Float32Array(900 * 3);
  const srnd = mulberry32(77);
  for (let i = 0; i < 900; i++) {
    const u = srnd() * 2 - 1, a = srnd() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    starPos.set([Math.cos(a) * s * 700, Math.abs(u) * 700 + 30, Math.sin(a) * s * 700], i * 3);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const skyStars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false }));
  skyStars.frustumCulled = false;
  scene.add(skyStars);

  // ---- terrain
  const SEG = 240, SIZE = WORLD_HALF * 2;
  const tgeo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  tgeo.rotateX(-Math.PI / 2);
  const tp = tgeo.attributes.position;
  const tcol = new Float32Array(tp.count * 3);
  const tc = new THREE.Color();
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i), z = tp.getZ(i), h = groundY(x, z);
    tp.setY(i, h);
    terrainColor(x, z, h, tc);
    tcol[i * 3] = tc.r; tcol[i * 3 + 1] = tc.g; tcol[i * 3 + 2] = tc.b;
  }
  tgeo.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
  tgeo.computeVertexNormals();
  scene.add(new THREE.Mesh(tgeo, new THREE.MeshLambertMaterial({ vertexColors: true })));

  // ---- lake
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(LAKE.r + 20, 64),
    new THREE.MeshPhongMaterial({ color: 0x4fb7e8, emissive: 0x0b3550, shininess: 90, specular: 0xaaddff, transparent: true, opacity: 0.78, depthWrite: false }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.set(LAKE.x, WATER_Y, LAKE.z);
  scene.add(water);

  // ---- trees
  const rnd = mulberry32(1234);
  const treeSpots = [];
  const nearItem = (x, z, r) => ITEMS.some((i) => Math.hypot(i.x - x, i.z - z) < r);
  for (let tries = 0; tries < 4000 && treeSpots.length < 520; tries++) {
    const x = (rnd() * 2 - 1) * 210, z = (rnd() * 2 - 1) * 210;
    const h = groundY(x, z);
    if (h < 1.8 || h > 28) continue;
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 5) continue;
    if (Math.hypot(x - HOME.x, z - HOME.z) < 18 || Math.hypot(x - CAFE.x, z - CAFE.z) < 20 || Math.hypot(x - PICNIC.x, z - PICNIC.z) < 12) continue;
    if (distToPaths(x, z) < 4.5 || inLavender(x, z, 6) || nearItem(x, z, 4) || inTown(x, z, 3)) continue;
    const dGar = Math.hypot(x - GARDEN.x, z - GARDEN.z);
    const dPv = Math.hypot(x - PINK_VALLEY.x, z - PINK_VALLEY.z);
    const inCherry = Math.hypot(x - CHERRY.x, z - CHERRY.z) < CHERRY.r;
    if ((dGar < GARDEN.r && rnd() < 0.9) || (dPv < PINK_VALLEY.r && rnd() < 0.85)) continue;
    const forest = 0.5 + 0.5 * Math.sin(x * 0.035) * Math.sin(z * 0.04 + 1);
    if (!inCherry && rnd() > forest * 0.9 + 0.08) continue;
    const type = inCherry ? 'cherry' : h > 16 ? 'pine' : 'round';
    treeSpots.push({ x, z, h, type, s: 0.8 + rnd() * 0.7, ry: rnd() * 6.28, v: rnd() });
  }
  // little helper: glue several blobs into one geometry so a tree is still a single instanced mesh
  const blobs = (parts) => {
    const pos = [], nor = [];
    for (const [g0, x, y, z, sx = 1, sy = 1, sz = 1] of parts) {
      const g = g0.index ? g0.toNonIndexed() : g0;
      g.scale(sx, sy, sz); g.translate(x, y, z); g.computeVertexNormals();
      pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    return out;
  };
  const ico = (r, d = 1) => new THREE.IcosahedronGeometry(r, d);
  const trunkGeo = blobs([
    [new THREE.CylinderGeometry(0.2, 0.36, 2.9, 7), 0, 1.45, 0],
    [new THREE.CylinderGeometry(0.1, 0.16, 1.3, 5), 0.5, 3.0, 0.1],
    [new THREE.CylinderGeometry(0.09, 0.14, 1.1, 5), -0.45, 3.1, -0.15],
  ]);
  const roundGeo = blobs([[ico(1.75), 0, 3.9, 0, 1, 0.92, 1], [ico(1.25), 1.15, 3.3, 0.5], [ico(1.2), -1.1, 3.5, -0.6], [ico(1.15), 0.2, 5.0, -0.2], [ico(1.0), -0.5, 3.2, 1.2]]);
  const pineGeo = blobs([[new THREE.ConeGeometry(2.0, 2.6, 8), 0, 3.2, 0], [new THREE.ConeGeometry(1.6, 2.5, 8), 0, 4.6, 0], [new THREE.ConeGeometry(1.15, 2.3, 8), 0, 6.0, 0], [new THREE.ConeGeometry(0.7, 1.7, 8), 0, 7.2, 0]]);
  const cherryGeo = blobs([[ico(1.9), 0, 3.9, 0, 1, 0.9, 1], [ico(1.3), 1.4, 3.4, 0.6], [ico(1.3), -1.3, 3.5, -0.7], [ico(1.2), 0.1, 5.1, 0.2]]);
  const count = (t) => treeSpots.filter((s) => s.type === t).length;
  const trunks = new THREE.InstancedMesh(trunkGeo, lam(0x7a5233), treeSpots.length);
  const rounds = new THREE.InstancedMesh(roundGeo, lam(0xffffff), Math.max(1, count('round')));
  const pines = new THREE.InstancedMesh(pineGeo, lam(0xffffff), Math.max(1, count('pine')));
  const cherries = new THREE.InstancedMesh(cherryGeo, lam(0xffffff), Math.max(1, count('cherry')));
  rounds.count = count('round'); pines.count = count('pine'); cherries.count = count('cherry');
  const dm = new THREE.Object3D(), col = new THREE.Color();
  let ir = 0, ip = 0, ic = 0;
  treeSpots.forEach((t, i) => {
    dm.position.set(t.x, t.h - 0.1, t.z); dm.rotation.set(0, t.ry, 0); dm.scale.setScalar(t.s); dm.updateMatrix();
    trunks.setMatrixAt(i, dm.matrix);
    if (t.type === 'round') { rounds.setMatrixAt(ir, dm.matrix); rounds.setColorAt(ir++, col.setHSL(0.27 + t.v * 0.06, 0.5, 0.36 + t.v * 0.1)); }
    else if (t.type === 'pine') { pines.setMatrixAt(ip, dm.matrix); pines.setColorAt(ip++, col.setHSL(0.38 + t.v * 0.04, 0.45, 0.28 + t.v * 0.08)); }
    else { cherries.setMatrixAt(ic, dm.matrix); cherries.setColorAt(ic++, col.setHSL(0.93 + t.v * 0.04, 0.7, 0.8 + t.v * 0.08)); }
    colliders.push({ x: t.x, z: t.z, r: 0.45 * t.s });
  });
  for (const m of [trunks, rounds, pines, cherries]) {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    scene.add(m);
  }

  // ---- bushes and hedges: round green bushes scattered around the garden, the paths and the meadows
  {
    const br = mulberry32(777);
    const bushSpots = [];
    const tryBush = (x, z, s, kind) => {
      const h = groundY(x, z);
      if (h < 1.9 || h > 24) return;
      if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 3) return;
      if (Math.hypot(x - HOME.x, z - HOME.z) < 9.5 || Math.hypot(x - CAFE.x, z - CAFE.z) < 9 || Math.hypot(x - PICNIC.x, z - PICNIC.z) < 6) return;
      if (distToPaths(x, z) < 1.8 || inLavender(x, z, 3) || nearItem(x, z, 1.8)) return;
      if (Math.hypot(x - GARDEN.x, z - GARDEN.z) < 5 || inTown(x, z, 1)) return;
      if (x > HOME.x - 2 && x < HOME.x + 140 && Math.abs(z - (HOME.z + 16)) < 4.5) return; // plane landing strip at home
      if (Math.hypot(x - KIDNAP_SPOT.x, z - KIDNAP_SPOT.z) < 22 && Math.abs(z - KIDNAP_SPOT.z - 14) < 6) return; // keep the little runway clear
      bushSpots.push({ x, z, h, s, kind, ry: br() * 6.28, v: br() });
    };
    // a hedge ring around the flower garden, with an opening where the path comes in
    const ringR = GARDEN.r + 1.5;
    for (let a = 0; a < Math.PI * 2; a += 0.085) {
      const x = GARDEN.x + Math.cos(a) * ringR, z = GARDEN.z + Math.sin(a) * ringR;
      if (Math.hypot(x - GARDEN_EDGE.x, z - GARDEN_EDGE.z) < 7) continue;
      tryBush(x, z, 0.9 + br() * 0.4, br() < 0.18 ? 'flower' : 'green');
    }
    // scattered bushes inside the garden
    for (let i = 0; i < 70; i++) { const a = br() * 6.28, d = 7 + Math.sqrt(br()) * (GARDEN.r - 9); tryBush(GARDEN.x + Math.cos(a) * d, GARDEN.z + Math.sin(a) * d, 0.7 + br() * 0.7, br() < 0.3 ? 'flower' : 'green'); }
    // along the paths, in the meadow and near the trees
    for (let i = 0; i < 700; i++) { const x = (br() * 2 - 1) * 200, z = (br() * 2 - 1) * 200; if (br() < 0.55 && treeSpots.length) { const t = treeSpots[Math.floor(br() * treeSpots.length)]; tryBush(t.x + (br() - 0.5) * 7, t.z + (br() - 0.5) * 7, 0.6 + br() * 0.8, br() < 0.12 ? 'flower' : 'green'); } else tryBush(x, z, 0.6 + br() * 0.7, br() < 0.1 ? 'flower' : 'green'); }
    for (const P of PATHS) for (let i = 0; i < 26; i++) {
      const u = br(), side = br() < 0.5 ? -1 : 1, dx = P[1].x - P[0].x, dz = P[1].z - P[0].z, L = Math.hypot(dx, dz);
      tryBush(P[0].x + dx * u + (-dz / L) * side * (3 + br() * 2), P[0].z + dz * u + (dx / L) * side * (3 + br() * 2), 0.6 + br() * 0.5, br() < 0.35 ? 'flower' : 'green');
    }
    const bushGeo = blobs([[ico(0.8), 0, 0.55, 0, 1, 0.8, 1], [ico(0.6), 0.65, 0.4, 0.25], [ico(0.58), -0.6, 0.42, -0.2], [ico(0.5), 0.1, 0.45, -0.7]]);
    const bushes = new THREE.InstancedMesh(bushGeo, lam(0xffffff), bushSpots.length);
    const dmb = new THREE.Object3D(), cb = new THREE.Color();
    bushSpots.forEach((b, i) => {
      dmb.position.set(b.x, b.h - 0.1, b.z); dmb.rotation.set(0, b.ry, 0); dmb.scale.set(b.s * (1 + b.v * 0.3), b.s, b.s * (1.1 - b.v * 0.2)); dmb.updateMatrix();
      bushes.setMatrixAt(i, dmb.matrix);
      bushes.setColorAt(i, b.kind === 'flower' ? cb.setHSL(0.30 + b.v * 0.05, 0.5, 0.3) : cb.setHSL(0.27 + b.v * 0.09, 0.5, 0.28 + b.v * 0.12));
      colliders.push({ x: b.x, z: b.z, r: 0.6 * b.s });
    });
    bushes.instanceMatrix.needsUpdate = true; bushes.instanceColor.needsUpdate = true;
    scene.add(bushes);
    // bright little blossoms on the flowering bushes
    const blossoms = bushSpots.filter((b) => b.kind === 'flower');
    const blGeo = new THREE.SphereGeometry(0.11, 6, 4);
    const bl = new THREE.InstancedMesh(blGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), blossoms.length * 9);
    const palette = [0xff6fa8, 0xffd54f, 0xffffff, 0xff8a65, 0xc58bff];
    let k = 0;
    for (const b of blossoms) for (let j = 0; j < 9; j++) {
      const a = br() * 6.28, up = br() * 1.2 + 0.2, rr = 0.75 * b.s;
      dmb.position.set(b.x + Math.cos(a) * rr * (1 - up * 0.3), b.h + 0.2 + up * 0.8 * b.s, b.z + Math.sin(a) * rr * (1 - up * 0.3)); dmb.rotation.set(0, 0, 0); dmb.scale.setScalar(b.s); dmb.updateMatrix();
      bl.setMatrixAt(k, dmb.matrix); bl.setColorAt(k++, cb.setHex(palette[Math.floor(br() * palette.length)]));
    }
    bl.instanceMatrix.needsUpdate = true; if (bl.instanceColor) bl.instanceColor.needsUpdate = true;
    scene.add(bl);
  }

  // ---- flowers (garden, pink valley, meadow) and lavender
  const flowerSpots = [];
  const addFlowers = (cx, cz, rad, n, palette, seed, skip) => {
    const fr = mulberry32(seed);
    for (let i = 0; i < n; i++) {
      const a = fr() * Math.PI * 2, d = Math.sqrt(fr()) * rad;
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      const h = groundY(x, z);
      if (h < 1.6 || (skip && skip(x, z))) continue;
      flowerSpots.push({ x, z, h, c: palette[Math.floor(fr() * palette.length)], hh: 0.4 + fr() * 0.35, r: 0.11 + fr() * 0.07 });
    }
  };
  const nearHome = (x, z) => Math.hypot(x - HOME.x, z - HOME.z) < 9 || distToPaths(x, z) < 1.6;
  addFlowers(GARDEN.x, GARDEN.z, GARDEN.r, 900, [0xff6fa8, 0xffffff, 0xffd54f, 0xc58bff, 0xff8a65, 0xff4d6d], 11, (x, z) => Math.hypot(x - GARDEN.x, z - GARDEN.z) < 4);
  addFlowers(PINK_VALLEY.x, PINK_VALLEY.z, PINK_VALLEY.r, 650, [0xff9ccf, 0xffc2e0, 0xffffff, 0xff7eb6], 12);
  addFlowers(HOME.x, HOME.z + 8, 45, 450, [0xffffff, 0xffe066, 0xffb3d1, 0xb3d9ff], 13, nearHome);
  const stemGeo = new THREE.CylinderGeometry(0.02, 0.025, 1, 4); stemGeo.translate(0, 0.5, 0);
  const headGeo = new THREE.SphereGeometry(1, 7, 5);
  const stems = new THREE.InstancedMesh(stemGeo, lam(0x3f9a43), flowerSpots.length);
  const heads = new THREE.InstancedMesh(headGeo, lam(0xffffff), flowerSpots.length);
  flowerSpots.forEach((f, i) => {
    dm.position.set(f.x, f.h - 0.05, f.z); dm.rotation.set(0, 0, 0); dm.scale.set(1, f.hh, 1); dm.updateMatrix();
    stems.setMatrixAt(i, dm.matrix);
    dm.position.set(f.x, f.h + f.hh, f.z); dm.scale.setScalar(f.r); dm.updateMatrix();
    heads.setMatrixAt(i, dm.matrix);
    heads.setColorAt(i, col.setHex(f.c));
  });
  stems.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true;
  heads.instanceColor.needsUpdate = true;
  scene.add(stems, heads);

  const lavSpots = [];
  const lr = mulberry32(21);
  for (let x = LAVENDER.x - LAVENDER.w / 2; x < LAVENDER.x + LAVENDER.w / 2; x += 1.3) {
    for (let z = LAVENDER.z - LAVENDER.d / 2; z < LAVENDER.z + LAVENDER.d / 2; z += 2.2) {
      const px = x + (lr() - 0.5) * 0.4, pz = z + (lr() - 0.5) * 0.3;
      lavSpots.push({ x: px, z: pz, h: groundY(px, pz), s: 0.8 + lr() * 0.5, v: lr() });
    }
  }
  const lavGeo = new THREE.ConeGeometry(0.22, 1, 5); lavGeo.translate(0, 0.5, 0);
  const lav = new THREE.InstancedMesh(lavGeo, lam(0xffffff), lavSpots.length * 2);
  let li = 0;
  for (const s of lavSpots) {
    for (let k = 0; k < 2; k++) {
      dm.position.set(s.x + (k ? 0.28 : -0.2), s.h - 0.05, s.z + (k ? 0.1 : -0.1)); dm.rotation.set(0, 0, 0); dm.scale.set(1, s.s * (k ? 0.85 : 1.1), 1); dm.updateMatrix();
      lav.setMatrixAt(li, dm.matrix);
      lav.setColorAt(li++, col.setHSL(0.74 + s.v * 0.05, 0.55, 0.5 + s.v * 0.15));
    }
  }
  lav.instanceMatrix.needsUpdate = true; lav.instanceColor.needsUpdate = true;
  scene.add(lav);

  // ---- rocks on the slopes
  const rockSpots = [];
  const rr = mulberry32(5);
  for (let i = 0; i < 400 && rockSpots.length < 160; i++) {
    const x = (rr() * 2 - 1) * 235, z = (rr() * 2 - 1) * 235, h = groundY(x, z);
    if (h > 12 && h < 60) rockSpots.push({ x, z, h, s: 0.6 + rr() * 1.6 });
  }
  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), lam(0x8a8a90), Math.max(1, rockSpots.length));
  rocks.count = rockSpots.length;
  rockSpots.forEach((r, i) => { dm.position.set(r.x, r.h, r.z); dm.rotation.set(r.s, r.x, 0); dm.scale.set(r.s, r.s * 0.7, r.s); dm.updateMatrix(); rocks.setMatrixAt(i, dm.matrix); });
  rocks.instanceMatrix.needsUpdate = true;
  scene.add(rocks);

  // ---- cottage (home)
  {
    const g = new THREE.Group();
    const wall = lam(0xf7ead2), roofM = lam(0xc9583f), wood = lam(0x8a5a3c);
    const walls = new THREE.Mesh(new THREE.BoxGeometry(6, 3.2, 5), wall); walls.position.y = 1.6; g.add(walls);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.6, 2.4, 4), roofM);
    roof.rotation.y = Math.PI / 4; roof.scale.set(1.08, 1, 0.92); roof.position.y = 4.4; g.add(roof);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.1, 0.12), wood); door.position.set(0, 1.05, 2.54); g.add(door);
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.2, 1), lam(0xb9a99a)); step.position.set(0, 0.1, 3.0); g.add(step);
    for (const sx of [-1.9, 1.9]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 0.1), wood); frame.position.set(sx, 1.9, 2.52); g.add(frame);
      const m = lam(0xcfeaff, { emissive: 0xffd27a, emissiveIntensity: 0 }); windowMats.push(m);
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 0.1), m); win.position.set(sx, 1.9, 2.57); g.add(win);
      const bx = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.25, 0.3), wood); bx.position.set(sx, 1.25, 2.7); g.add(bx);
      for (let k = -1; k <= 1; k++) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), lam(k ? 0xff6fa8 : 0xffe066)); f.position.set(sx + k * 0.34, 1.45, 2.72); g.add(f); }
    }
    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.6, 0.7), lam(0xa05a45)); chim.position.set(2, 4.6, -1); g.add(chim);
    g.position.set(HOME.x, groundY(HOME.x, HOME.z), HOME.z);
    scene.add(g);
    colliders.push({ x: HOME.x, z: HOME.z, hw: 3.15, hd: 2.65 });
  }

  // ---- little cafe
  {
    const g = new THREE.Group();
    const walls = new THREE.Mesh(new THREE.BoxGeometry(9, 3.6, 6), lam(0xffdde6)); walls.position.y = 1.8; g.add(walls);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.35, 6.8), lam(0xb5524a)); roof.position.y = 3.8; g.add(roof);
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 2.3), lam(i % 2 ? 0xffffff : 0xff8fb8));
      s.position.set(-3.75 + i * 1.5, 3.05, 3.9); s.rotation.x = 0.35; g.add(s);
    }
    const dm2 = lam(0x8a5a3c);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.3, 0.12), dm2); door.position.set(0, 1.15, 3.03); g.add(door);
    for (const sx of [-2.8, 2.8]) {
      const m = lam(0xcfeaff, { emissive: 0xffd27a, emissiveIntensity: 0 }); windowMats.push(m);
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.4, 0.1), m); win.position.set(sx, 1.8, 3.03); g.add(win);
    }
    const sign = textSprite('Little Café ☕', 512, 128, 'bold 64px system-ui, sans-serif', 'rgba(255,255,255,0.95)', '#c2185b');
    sign.scale.set(4.4, 1.1, 1); sign.position.set(0, 4.9, 3.2); g.add(sign);
    const tables = [[-5.6, 5.2], [5.6, 5.4], [-2.2, 7.4]];
    for (const [tx, tz] of tables) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.08, 14), lam(0xffffff)); t.position.set(tx, 0.9, tz); g.add(t);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.9, 6), dm2); leg.position.set(tx, 0.45, tz); g.add(leg);
      const um = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.55, 10), lam(0xff9ec4)); um.position.set(tx, 2.5, tz); g.add(um);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.7, 5), dm2); pole.position.set(tx, 1.65, tz); g.add(pole);
      for (const sx of [-0.95, 0.95]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.5, 8), lam(0xf6c453)); st.position.set(tx + sx, 0.25, tz); g.add(st); }
      colliders.push({ x: CAFE.x + tx, z: CAFE.z + tz, r: 0.9 });
    }
    g.position.set(CAFE.x, groundY(CAFE.x, CAFE.z), CAFE.z);
    scene.add(g);
    colliders.push({ x: CAFE.x, z: CAFE.z, hw: 4.65, hd: 3.15 });
  }

  // ---- lamp posts along the paths
  {
    const poleM = lam(0x3b3b4f);
    const bulbM = lam(0xfff3c4, { emissive: 0xffd27a, emissiveIntensity: 0 }); bulbMats.push(bulbM);
    for (const [a, b] of PATHS) {
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len;
      for (let d = 14; d < len - 8; d += 16) {
        const x = a.x + ((b.x - a.x) * d) / len + nx * 2.6, z = a.z + ((b.z - a.z) * d) / len + nz * 2.6;
        const y = groundY(x, z);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.6, 6), poleM); pole.position.set(x, y + 1.3, z);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), bulbM); bulb.position.set(x, y + 2.75, z);
        const gl = new THREE.Sprite(bulbGlow); gl.scale.set(3, 3, 1); gl.position.set(x, y + 2.75, z);
        scene.add(pole, bulb, gl);
      }
    }
  }

  // ---- fountain in the flower garden
  {
    const y = groundY(GARDEN.x, GARDEN.z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.6, 0.6, 18), lam(0xd9d4cc)); base.position.set(GARDEN.x, y + 0.3, GARDEN.z);
    const wat = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 0.1, 18), new THREE.MeshPhongMaterial({ color: 0x6cc8f0, shininess: 80 })); wat.position.set(GARDEN.x, y + 0.62, GARDEN.z);
    const col2 = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 1.6, 8), lam(0xd9d4cc)); col2.position.set(GARDEN.x, y + 1.3, GARDEN.z);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.35, 0.3, 12), lam(0xd9d4cc)); bowl.position.set(GARDEN.x, y + 2.1, GARDEN.z);
    scene.add(base, wat, col2, bowl);
    colliders.push({ x: GARDEN.x, z: GARDEN.z, r: 2.6 });
  }

  // ---- hidden island: a palm tree and a lantern
  {
    const y = groundY(ISLAND.x, ISLAND.z);
    const g = new THREE.Group(); g.position.set(ISLAND.x - 1.2, y, ISLAND.z + 0.6);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.25, 4.4, 7), lam(0x9a6b3f)); trunk.position.y = 2.1; trunk.rotation.z = 0.12; g.add(trunk);
    for (let i = 0; i < 7; i++) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.3, 2.6, 4), lam(0x2e9e5b));
      const a = (i / 7) * Math.PI * 2;
      f.position.set(Math.cos(a) * 0.9 + 0.5, 4.5, Math.sin(a) * 0.9); f.rotation.set(Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2 - 0.3); g.add(f);
    }
    scene.add(g);
    colliders.push({ x: ISLAND.x - 0.7, z: ISLAND.z + 0.6, r: 0.5 });
  }

  // ---- the villains' island (far away from the main land): beach, jungle, mountain, the cell
  let seaDen = null;
  let cellGate = null;
  let gateGroup = null;
  {
    const R = DEN.r + 62, seg = 130;
    const igeo = new THREE.PlaneGeometry(R * 2, R * 2, seg, seg);
    igeo.rotateX(-Math.PI / 2);
    const ip = igeo.attributes.position;
    const icol = new Float32Array(ip.count * 3);
    const ic2 = new THREE.Color();
    for (let i = 0; i < ip.count; i++) {
      const x = ip.getX(i) + DEN.x, z = ip.getZ(i) + DEN.z, h = denHeight(x, z);
      ip.setY(i, h);
      const n = 0.5 + 0.5 * Math.sin(x * 0.3) * Math.cos(z * 0.25);
      let r, g, b;
      if (h < 0.2) { r = 0.55; g = 0.6; b = 0.5; }
      else if (h < 1.7) { r = 0.93; g = 0.85; b = 0.63; }
      else if (h < 14) { r = 0.3 + 0.06 * n; g = 0.52 + 0.06 * n; b = 0.26; }
      else { r = 0.42 + 0.05 * n; g = 0.4 + 0.04 * n; b = 0.4; }
      ic2.setRGB(r, g, b, THREE.SRGBColorSpace);
      icol[i * 3] = ic2.r; icol[i * 3 + 1] = ic2.g; icol[i * 3 + 2] = ic2.b;
    }
    igeo.setAttribute('color', new THREE.BufferAttribute(icol, 3));
    igeo.computeVertexNormals();
    const island = new THREE.Mesh(igeo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    island.position.set(DEN.x, 0, DEN.z);
    scene.add(island);

    seaDen = new THREE.Mesh(new THREE.CircleGeometry(700, 48), water.material);
    seaDen.rotation.x = -Math.PI / 2;
    seaDen.position.set(DEN.x, WATER_Y, DEN.z);
    scene.add(seaDen);

    // palm trees on the beach and in the jungle
    const pr2 = mulberry32(808);
    const palmTrunk = lam(0x9a6b3f), palmLeaf = lam(0x2e9e5b);
    for (let i = 0; i < 34; i++) {
      const a = pr2() * Math.PI * 2, d = 12 + pr2() * (DEN.r - 6);
      const x = DEN.x + Math.cos(a) * d, z = DEN.z + Math.sin(a) * d;
      if (Math.hypot(x - CELL.x, z - CELL.z) < 12 || Math.hypot(x - DEN_MOUNTAIN.x, z - DEN_MOUNTAIN.z) < 14) continue;
      const h = denHeight(x, z);
      if (h < 1.6 || h > 9) continue;
      const g = new THREE.Group(); g.position.set(x, h, z);
      const s = 0.8 + pr2() * 0.7;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.22, 4.4 * s, 7), palmTrunk);
      trunk.position.y = 2.1 * s; trunk.rotation.z = (pr2() - 0.5) * 0.3; g.add(trunk);
      for (let k = 0; k < 7; k++) {
        const f = new THREE.Mesh(new THREE.ConeGeometry(0.3, 2.6 * s, 4), palmLeaf);
        const aa = (k / 7) * Math.PI * 2;
        f.position.set(Math.cos(aa) * 0.9 * s, 4.4 * s, Math.sin(aa) * 0.9 * s); f.rotation.set(Math.sin(aa) * 1.2, 0, -Math.cos(aa) * 1.2); g.add(f);
      }
      scene.add(g);
      colliders.push({ x, z, r: 0.4 });
    }

    // the cell: a fenced yard with a gate, a lean-to roof, hay and lanterns
    const cy = groundAt(CELL.x, CELL.z), half = CELL.half;
    const wood = lam(0x8a5a3c), dark = lam(0x5c3b25), hay = lam(0xe2c05a);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(half * 2, 0.08, half * 2), lam(0x9c7650));
    floor.position.set(CELL.x, cy + 0.04, CELL.z); scene.add(floor);
    const barGeo = new THREE.CylinderGeometry(0.06, 0.06, 3.1, 6); barGeo.translate(0, 1.55, 0);
    const bars = [];
    const step = 0.72, nb = Math.floor((half * 2) / step);
    for (let i = 0; i <= nb; i++) {
      const o = -half + (i / nb) * half * 2;
      bars.push([CELL.x + o, CELL.z - half], [CELL.x - half, CELL.z + o], [CELL.x + half, CELL.z + o]);
      if (Math.abs(o) > 1.35) bars.push([CELL.x + o, CELL.z + half]);
    }
    const barMesh = new THREE.InstancedMesh(barGeo, wood, bars.length);
    bars.forEach(([x, z], i) => { dm.position.set(x, cy, z); dm.rotation.set(0, 0, 0); dm.scale.set(1, 1, 1); dm.updateMatrix(); barMesh.setMatrixAt(i, dm.matrix); });
    barMesh.instanceMatrix.needsUpdate = true;
    scene.add(barMesh);
    const rail = (cx, cz, w, d, y) => { const r = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, d), dark); r.position.set(cx, cy + y, cz); scene.add(r); };
    for (const y of [0.35, 1.7, 3.1]) {
      rail(CELL.x, CELL.z - half, half * 2 + 0.3, 0.14, y);
      rail(CELL.x - half, CELL.z, 0.14, half * 2, y);
      rail(CELL.x + half, CELL.z, 0.14, half * 2, y);
      rail(CELL.x - (half + 1.2) / 2, CELL.z + half, half - 1.2, 0.14, y);
      rail(CELL.x + (half + 1.2) / 2, CELL.z + half, half - 1.2, 0.14, y);
    }
    // the locked gate
    const gate = new THREE.Group(); gate.position.set(CELL.x, cy, CELL.z + half);
    for (let k = -3; k <= 3; k++) { const b = new THREE.Mesh(barGeo, dark); b.position.x = k * 0.38; gate.add(b); }
    for (const y of [0.5, 2.5]) { const r = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.16, 0.16), dark); r.position.y = y; gate.add(r); }
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.4, 0.14), lam(0xffd54f)); lock.position.set(0.9, 1.6, 0.12); gate.add(lock);
    scene.add(gate);
    gateGroup = gate;
    // lean-to roof over the back of the yard
    const roofM = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 0.8, 0.18, 4.6), lam(0x6d4b2f));
    roofM.position.set(CELL.x, cy + 3.5, CELL.z - half + 1.9); roofM.rotation.x = -0.12; scene.add(roofM);
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3.5, 6), dark);
      post.position.set(CELL.x + sx * (half - 0.4), cy + 1.75, CELL.z - half + 4); scene.add(post);
    }
    // hay beds, a bucket and a blanket
    for (const [sx, sz] of [[-3.6, -3.6], [-1.2, -4.1], [3.4, -3.8]]) {
      const h = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.35, 1.2), hay); h.position.set(CELL.x + sx, cy + 0.22, CELL.z + sz); h.rotation.y = sx * 0.1; scene.add(h);
    }
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.45, 10), lam(0x777b85)); bucket.position.set(CELL.x + 4, cy + 0.3, CELL.z - 1.5); scene.add(bucket);
    const blanket = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.05, 1.1), lam(0xa05a6a)); blanket.position.set(CELL.x + 1.6, cy + 0.1, CELL.z - 3.1); scene.add(blanket);
    // lanterns at the corners and by the gate
    const lanternBulb = lam(0xfff3c4, { emissive: 0xffa94d, emissiveIntensity: 0 }); bulbMats.push(lanternBulb);
    for (const [lx, lz] of [[-half - 0.7, -half - 0.7], [half + 0.7, -half - 0.7], [-half - 0.7, half + 0.7], [half + 0.7, half + 0.7], [-2.2, half + 1.2], [2.2, half + 1.2]]) {
      const x = CELL.x + lx, z = CELL.z + lz, y = groundAt(x, z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.6, 6), dark); pole.position.set(x, y + 1.3, z);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), lanternBulb); bulb.position.set(x, y + 2.75, z);
      const gl = new THREE.Sprite(bulbGlow); gl.scale.set(3.4, 3.4, 1); gl.position.set(x, y + 2.75, z);
      scene.add(pole, bulb, gl);
    }
    // a warning sign on the beach path
    {
      const sx = DEN.x + 8, sz = DEN.z + 46, sy = groundAt(sx, sz);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.6, 6), dark); post.position.set(sx, sy + 1.3, sz); scene.add(post);
      const board = textSprite('KEEP OUT! Hemant & Vishal', 512, 128, 'bold 52px system-ui, sans-serif', 'rgba(60,20,20,0.92)', '#ffd7d7');
      board.scale.set(3.6, 0.9, 1); board.position.set(sx, sy + 2.9, sz); scene.add(board);
    }
    // the villains' lair on top of the mountain: a dark stone hall with a red light
    {
      const px = DEN_MOUNTAIN.x, pz = DEN_MOUNTAIN.z, py = groundAt(px, pz);
      const hall = new THREE.Mesh(new THREE.BoxGeometry(10, 5, 8), lam(0x4a4650)); hall.position.set(px, py + 2.3, pz); scene.add(hall);
      const hroof = new THREE.Mesh(new THREE.ConeGeometry(7.4, 3.6, 4), lam(0x3a1f26)); hroof.rotation.y = Math.PI / 4; hroof.position.set(px, py + 6.6, pz); scene.add(hroof);
      const red = glowSprite(0xff3b30, 26, 0.85); red.position.set(px, py + 8.5, pz); scene.add(red);
      const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4, 5), dark); flagPole.position.set(px + 4.5, py + 7.2, pz); scene.add(flagPole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(2, 1.2), new THREE.MeshBasicMaterial({ color: 0xb71c1c, side: THREE.DoubleSide })); flag.position.set(px + 5.5, py + 8.6, pz); scene.add(flag);
    }

    // fence walls the players bump into, and a locked gate (removed later when the girls are rescued)
    const t = 0.3;
    colliders.push({ x: CELL.x, z: CELL.z - half, hw: half + t, hd: t });
    colliders.push({ x: CELL.x - half, z: CELL.z, hw: t, hd: half });
    colliders.push({ x: CELL.x + half, z: CELL.z, hw: t, hd: half });
    colliders.push({ x: CELL.x - (half + 1.2) / 2, z: CELL.z + half, hw: (half - 1.2) / 2 + t, hd: t });
    colliders.push({ x: CELL.x + (half + 1.2) / 2, z: CELL.z + half, hw: (half - 1.2) / 2 + t, hd: t });
    cellGate = { x: CELL.x, z: CELL.z + half, hw: 1.2, hd: t, gate: true };
    colliders.push(cellGate);
  }

  // ---- clouds
  const clouds = [];
  const cr = mulberry32(99);
  const cloudMat = lam(0xffffff, { transparent: true, opacity: 0.92 });
  for (let i = 0; i < 14; i++) {
    const g = new THREE.Group();
    const n = 3 + Math.floor(cr() * 3);
    for (let k = 0; k < n; k++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(6 + cr() * 5, 8, 6), cloudMat);
      s.position.set((k - n / 2) * 8, cr() * 3, cr() * 5); s.scale.y = 0.55; g.add(s);
    }
    g.position.set((cr() * 2 - 1) * 280, 85 + cr() * 35, (cr() * 2 - 1) * 280);
    scene.add(g); clouds.push(g);
  }

  // ---- mission objects
  const itemObjs = {};
  const itemById = {};
  for (const it of ITEMS) itemById[it.id] = it;
  const kittenSpot = itemById.kitten;
  const kitten = makeKitten();
  kitten.position.set(kittenSpot.x, groundY(kittenSpot.x, kittenSpot.z), kittenSpot.z);
  scene.add(kitten);
  {
    const kr = mulberry32(3);
    const bushM = lam(0x3f9a43);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.4;
      const bx = kittenSpot.x + Math.cos(a) * 1.5, bz = kittenSpot.z + Math.sin(a) * 1.5;
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95 + kr() * 0.3, 1), bushM);
      b.position.set(bx, groundY(bx, bz) + 0.55, bz); scene.add(b);
    }
  }
  for (const it of ITEMS) {
    if (it.kind === 'kitten') continue;
    const model = makeItemModel(it.kind, it.icon);
    const baseY = groundY(it.x, it.z) + (it.kind === 'star' ? 2.2 : it.kind === 'moonflower' ? 0.95 : 1.1);
    model.position.set(it.x, baseY, it.z);
    scene.add(model);
    itemObjs[it.id] = { group: model, baseY, phase: Math.random() * 6.28, collected: false, kind: it.kind, stage: it.stage };
  }

  // picnic: glowing ring while waiting, then blanket and basket
  const picnicY = groundY(PICNIC.x, PICNIC.z);
  const ringMat = () => new THREE.MeshBasicMaterial({ color: 0xff7eb6, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  const picnicRing = new THREE.Mesh(new THREE.RingGeometry(3.4, 4, 40), ringMat());
  picnicRing.rotation.x = -Math.PI / 2; picnicRing.position.set(PICNIC.x, picnicY + 0.15, PICNIC.z); picnicRing.visible = false;
  scene.add(picnicRing);
  const homeRing = new THREE.Mesh(new THREE.RingGeometry(3.4, 4, 40), ringMat());
  homeRing.rotation.x = -Math.PI / 2;
  homeRing.position.set(HOME.x, groundY(HOME.x, HOME.z + 8) + 0.15, HOME.z + 8); homeRing.visible = false;
  scene.add(homeRing);

  const picnicSet = new THREE.Group();
  {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d');
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g.fillStyle = (i + j) % 2 ? '#ffffff' : '#ff8fa8'; g.fillRect(i * 16, j * 16, 16, 16); }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const blanket = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.06, 3.6), new THREE.MeshLambertMaterial({ map: tex }));
    blanket.position.y = 0.1; picnicSet.add(blanket);
    const basket = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.6), lam(0xc58a4a)); basket.position.set(-0.9, 0.38, -0.7); picnicSet.add(basket);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.04, 6, 12, Math.PI), lam(0xa8703a)); handle.position.set(-0.9, 0.63, -0.7); picnicSet.add(handle);
    for (const [cx, cz] of [[0.6, 0.4], [1.0, -0.2]]) { const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.22, 10), lam(0xffffff)); cup.position.set(cx, 0.24, cz); picnicSet.add(cup); }
    for (const [ax, az] of [[0.1, 0.9], [-0.5, 0.5], [0.4, 0.0]]) { const a = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), lam(0xe53935)); a.position.set(ax, 0.26, az); picnicSet.add(a); }
    for (const [cx, cz] of [[-0.4, -0.2], [0.9, 0.9]]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.1, 0.18, 8), lam(0xf4c27a)); c.position.set(cx, 0.23, cz); picnicSet.add(c); const t = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), lam(0xff8ab4)); t.position.set(cx, 0.35, cz); t.scale.y = 0.7; picnicSet.add(t); }
    const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.3, 8), lam(0x9fd8ff)); vase.position.set(0.0, 0.28, -0.5); picnicSet.add(vase);
    for (let k = 0; k < 4; k++) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), lam([0xff6fa8, 0xffe066, 0xffffff, 0xc58bff][k])); f.position.set((k - 1.5) * 0.12, 0.55 + (k % 2) * 0.08, -0.5); picnicSet.add(f); }
    const dhdx = (groundY(PICNIC.x + 1.5, PICNIC.z) - groundY(PICNIC.x - 1.5, PICNIC.z)) / 3;
    const dhdz = (groundY(PICNIC.x, PICNIC.z + 1.5) - groundY(PICNIC.x, PICNIC.z - 1.5)) / 3;
    picnicSet.rotation.set(-Math.atan(dhdz), 0, Math.atan(dhdx));
    picnicSet.position.set(PICNIC.x, picnicY, PICNIC.z);
    picnicSet.visible = false;
    scene.add(picnicSet);
  }

  // ---- particles: item bursts, fireworks, fireflies, petals, beacons
  const MAXP = 700;
  const pPos = new Float32Array(MAXP * 3), pCol = new Float32Array(MAXP * 3), pBase = new Float32Array(MAXP * 3), pVel = new Float32Array(MAXP * 3);
  const pLife = new Float32Array(MAXP), pMax = new Float32Array(MAXP);
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const fx = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.7, map: glowTexture(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  fx.frustumCulled = false;
  scene.add(fx);
  const tmpC = new THREE.Color();
  function burst(x, y, z, hex, n = 18, speed = 4) {
    tmpC.set(hex);
    let made = 0;
    for (let i = 0; i < MAXP && made < n; i++) {
      if (pLife[i] > 0) continue;
      const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, s = Math.sqrt(1 - u * u), sp = speed * (0.5 + Math.random() * 0.7);
      pPos[i * 3] = x; pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = z;
      pVel[i * 3] = Math.cos(a) * s * sp; pVel[i * 3 + 1] = u * sp + speed * 0.3; pVel[i * 3 + 2] = Math.sin(a) * s * sp;
      pLife[i] = pMax[i] = 0.9 + Math.random() * 0.6;
      pBase[i * 3] = tmpC.r; pBase[i * 3 + 1] = tmpC.g; pBase[i * 3 + 2] = tmpC.b;
      made++;
    }
  }
  function fireworks(cx, cz) {
    const colors = [0xff7eb6, 0xffe066, 0x8fd3ff, 0xc58bff, 0xff9a76, 0x9dffb0];
    for (let i = 0; i < 9; i++) {
      setTimeout(() => {
        const x = cx + (Math.random() * 2 - 1) * 22, z = cz + (Math.random() * 2 - 1) * 22;
        burst(x, groundY(x, z) + 14 + Math.random() * 9, z, colors[i % colors.length], 60, 9);
      }, i * 380);
    }
  }

  const FF = 110;
  const ffPos = new Float32Array(FF * 3), ffSeed = new Float32Array(FF);
  for (let i = 0; i < FF; i++) { ffPos[i * 3 + 1] = -500; ffSeed[i] = Math.random() * 6.28; }
  const ffGeo = new THREE.BufferGeometry();
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  const ffMat = new THREE.PointsMaterial({ size: 0.4, map: glowTexture(), color: 0xe8ff7a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const fireflies = new THREE.Points(ffGeo, ffMat); fireflies.frustumCulled = false; scene.add(fireflies);

  const PET = 260;
  const petPos = new Float32Array(PET * 3), petGround = new Float32Array(PET);
  const pr = mulberry32(31);
  for (let i = 0; i < PET; i++) {
    const a = pr() * 6.28, d = Math.sqrt(pr()) * CHERRY.r;
    const x = CHERRY.x + Math.cos(a) * d, z = CHERRY.z + Math.sin(a) * d;
    petGround[i] = groundY(x, z);
    petPos.set([x, petGround[i] + pr() * 14, z], i * 3);
  }
  const petGeo = new THREE.BufferGeometry();
  petGeo.setAttribute('position', new THREE.BufferAttribute(petPos, 3));
  scene.add(new THREE.Points(petGeo, new THREE.PointsMaterial({ size: 0.28, map: glowTexture(), color: 0xffb7d5, transparent: true, opacity: 0.95, depthWrite: false })));

  const beacons = [];
  function showBeacon(x, z, secs = 10) {
    const y = groundY(x, z);
    const bm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.4, 80, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xff7eb6, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    bm.position.set(x, y + 40, z);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.5, 24), ringMat());
    ring.rotation.x = -Math.PI / 2; ring.position.set(x, y + 0.2, z);
    scene.add(bm, ring);
    beacons.push({ bm, ring, t: secs, max: secs });
  }

  // ---- per-frame
  let t = 0;
  let state = { collected: {}, done: {}, hearts: 0, story: { stage: 'flowers' } };
  const skyC = new THREE.Color();
  const sunDir = new THREE.Vector3();
  const lightDir = new THREE.Vector3();
  const warm = new THREE.Color(0xfff0d0), dusk = new THREE.Color(0xffa070), moonC = new THREE.Color(0x9db4ff);
  const hemiSkyDay = new THREE.Color(0xbfe3ff), hemiSkyNight = new THREE.Color(0x3a4a8a);
  const hemiGndDay = new THREE.Color(0x6a8f5a), hemiGndNight = new THREE.Color(0x1c2a2c);
  const setGate = (open) => {
    if (!gateGroup) return;
    gateGroup.visible = !open;
    const i = colliders.indexOf(cellGate);
    if (open && i >= 0) colliders.splice(i, 1);
    if (!open && i < 0) colliders.push(cellGate);
  };
  const wild = buildWild(scene);
  for (const c of wild.colliders) colliders.push(c);
  const town = buildTown(scene);
  for (const c of town.colliders) colliders.push(c);
  const api = { colliders, night: 0, state, wild, town, setGate };

  api.update = function update(dt, hour, focus, players, serverNow = Date.now()) {
    t += dt;

    // time of day
    const ang = ((hour - 6) * Math.PI) / 12;
    sunDir.set(Math.cos(ang), Math.sin(ang), 0.35).normalize();
    const elev = sunDir.y;
    const day = smooth((elev + 0.08) / 0.5);
    api.night = 1 - day;
    skyAt(hour, skyC);
    scene.background.copy(skyC);
    scene.fog.color.copy(skyC);
    hemi.intensity = 1.35 + 1.05 * day;
    hemi.color.copy(hemiSkyNight).lerp(hemiSkyDay, day);
    hemi.groundColor.copy(hemiGndNight).lerp(hemiGndDay, day);
    sun.intensity = 0.45 + 2.0 * day;
    const low = smooth(1 - Math.abs(elev) / 0.4) * day;
    sun.color.copy(moonC).lerp(warm, day).lerp(dusk, low * 0.7);
    lightDir.copy(elev > 0 ? sunDir : lightDir.copy(sunDir).negate());
    sun.position.copy(focus).addScaledVector(lightDir, 100);
    sun.target.position.copy(focus);
    sunDisc.position.copy(focus).addScaledVector(sunDir, 520);
    sunDisc.visible = elev > -0.12;
    moonDisc.position.copy(focus).addScaledVector(sunDir, -520);
    moonDisc.visible = elev < 0.12;
    skyStars.position.copy(focus);
    skyStars.material.opacity = clamp((1 - day) * 1.1 - 0.05, 0, 1);
    for (const m of windowMats) m.emissiveIntensity = 1.1 * (1 - day);
    for (const m of bulbMats) m.emissiveIntensity = 1.4 * (1 - day);
    bulbGlow.opacity = 0.85 * (1 - day);
    water.material.opacity = 0.74 + Math.sin(t * 0.8) * 0.03;
    water.position.y = WATER_Y + Math.sin(t * 1.1) * 0.03;
    if (seaDen) seaDen.position.y = water.position.y;
    for (const c of clouds) { c.position.x += dt * 1.4; if (c.position.x > 300) c.position.x = -300; }

    // mission objects
    const curStage = (state.story && state.story.stage) || 'flowers';
    for (const id in itemObjs) {
      const o = itemObjs[id];
      const night = NIGHT_KINDS.has(o.kind) ? isNight(hour) : true;
      o.group.visible = !o.collected && night && (!o.stage || o.stage === curStage);
      if (!o.group.visible) continue;
      o.group.position.y = o.baseY + Math.sin(t * 2 + o.phase) * 0.18;
      o.group.rotation.y = t * 1.1 + o.phase;
    }
    // the kitten: hides in the garden, then follows whoever found it, then sleeps on the porch
    {
      const holder = state.collected.kitten;
      const tail = kitten.userData.tail, head = kitten.userData.head;
      tail.rotation.z = Math.sin(t * 3) * 0.4;
      head.rotation.z = Math.sin(t * 1.3) * 0.08;
      let tx = kittenSpot.x, tz = kittenSpot.z, hop = 0, moving = false;
      if (holder && state.done.kitten) { tx = HOME.x + 2.6; tz = HOME.z + 4.2; }
      else if (holder && players[holder]) {
        const p = players[holder];
        tx = p.x - Math.sin(p.ry) * 1.5 + Math.cos(p.ry) * 0.7;
        tz = p.z - Math.cos(p.ry) * 1.5 - Math.sin(p.ry) * 0.7;
      }
      const dx = tx - kitten.position.x, dz = tz - kitten.position.z, dist = Math.hypot(dx, dz);
      if (dist > 0.15) {
        moving = true;
        const step = Math.min(dist, (dist > 6 ? 14 : 5.2) * dt);
        kitten.position.x += (dx / dist) * step; kitten.position.z += (dz / dist) * step;
        kitten.rotation.y = Math.atan2(dx, dz);
        hop = Math.abs(Math.sin(t * 11)) * 0.18;
      }
      if (dist > 40) { kitten.position.x = tx; kitten.position.z = tz; }
      kitten.position.y = groundY(kitten.position.x, kitten.position.z) + (moving ? hop : 0);
    }
    const prog = progressOf(state);
    const pulse = 1 + Math.sin(t * 3) * 0.06;
    picnicRing.visible = prog.picnic.have === prog.picnic.total && !prog.picnic.done;
    picnicRing.scale.setScalar(pulse);
    homeRing.visible = prog.kitten.found && !prog.kitten.done;
    homeRing.scale.setScalar(pulse);

    // beacons
    for (let i = beacons.length - 1; i >= 0; i--) {
      const b = beacons[i];
      b.t -= dt;
      const f = clamp(b.t / 2, 0, 1) * 0.35;
      b.bm.material.opacity = f * (0.8 + 0.2 * Math.sin(t * 4));
      b.ring.scale.setScalar(1 + (1 - b.t / b.max) * 0.3 + Math.sin(t * 4) * 0.1);
      b.ring.material.opacity = f * 2;
      if (b.t <= 0) {
        scene.remove(b.bm, b.ring);
        b.bm.geometry.dispose(); b.bm.material.dispose(); b.ring.geometry.dispose(); b.ring.material.dispose();
        beacons.splice(i, 1);
      }
    }

    // particles
    for (let i = 0; i < MAXP; i++) {
      if (pLife[i] <= 0) continue;
      pLife[i] -= dt;
      if (pLife[i] <= 0) { pCol[i * 3] = pCol[i * 3 + 1] = pCol[i * 3 + 2] = 0; continue; }
      pVel[i * 3 + 1] -= 5 * dt;
      pPos[i * 3] += pVel[i * 3] * dt; pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt; pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
      const f = pLife[i] / pMax[i];
      pCol[i * 3] = pBase[i * 3] * f; pCol[i * 3 + 1] = pBase[i * 3 + 1] * f; pCol[i * 3 + 2] = pBase[i * 3 + 2] * f;
    }
    pGeo.attributes.position.needsUpdate = true;
    pGeo.attributes.color.needsUpdate = true;

    // fireflies (only at night)
    ffMat.opacity = clamp(api.night * 1.2 - 0.1, 0, 1) * (0.7 + 0.3 * Math.sin(t * 5));
    fireflies.visible = ffMat.opacity > 0.02;
    if (fireflies.visible) {
      for (let i = 0; i < FF; i++) {
        let x = ffPos[i * 3], z = ffPos[i * 3 + 2];
        if (Math.hypot(x - focus.x, z - focus.z) > 45 || ffPos[i * 3 + 1] < -100) {
          const a = Math.random() * 6.28, d = 5 + Math.random() * 38;
          x = focus.x + Math.cos(a) * d; z = focus.z + Math.sin(a) * d;
          ffPos[i * 3 + 1] = groundY(x, z) + 0.6 + Math.random() * 2.4;
        }
        ffPos[i * 3] = x + Math.sin(t * 0.7 + ffSeed[i]) * 0.012 * 60 * dt;
        ffPos[i * 3 + 2] = z + Math.cos(t * 0.6 + ffSeed[i]) * 0.012 * 60 * dt;
        ffPos[i * 3 + 1] += Math.sin(t * 1.3 + ffSeed[i]) * 0.01;
      }
      ffGeo.attributes.position.needsUpdate = true;
    }

    // cherry petals
    for (let i = 0; i < PET; i++) {
      petPos[i * 3 + 1] -= 0.9 * dt;
      petPos[i * 3] += Math.sin(t * 0.8 + i) * 0.35 * dt;
      petPos[i * 3 + 2] += Math.cos(t * 0.7 + i * 1.3) * 0.3 * dt;
      if (petPos[i * 3 + 1] < petGround[i]) petPos[i * 3 + 1] = petGround[i] + 12 + (i % 5);
    }
    petGeo.attributes.position.needsUpdate = true;
    wild.update(dt, hour, players, state, serverNow);
  };

  // snapshot from the server; silent = no sparkles (used when joining)
  api.applyState = function applyState(st, silent = false) {
    state = st;
    api.state = st;
    setGate(stageIndex((st.story && st.story.stage) || 'flowers') >= stageIndex('fly'));
    for (const id in itemObjs) {
      const o = itemObjs[id];
      const got = !!st.collected[id];
      if (got && !o.collected && !silent) {
        const c = { apple: 0xff8a80, flower: 0xff9ccf, snack: 0xffc2a0, star: 0xffe066, moonflower: 0xa9c8ff, bag: 0xffd27a, part: 0x9fd8ff, fruit: 0xffa9c9, wood: 0xffc58a, log: 0xffc58a }[o.kind] || 0xffffff;
        burst(o.group.position.x, o.group.position.y, o.group.position.z, c, 26, 4);
      }
      o.collected = got;
    }
    if (st.collected.kitten && !silent) burst(kitten.position.x, kitten.position.y + 0.6, kitten.position.z, 0xff9ccf, 26, 4);
    picnicSet.visible = !!st.done.picnic;
  };

  api.burst = burst;
  api.fireworks = fireworks;
  api.showBeacon = showBeacon;
  api.itemPosition = (id) => { const it = itemById[id]; return it ? { x: it.x, z: it.z } : null; };
  return api;
}
