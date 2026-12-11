// Chapter 2 scenery: the wild lands (road, mountain, jungle, lake), the car, the camp, the raft and the animals.
import * as THREE from 'three';
import {
  WILD, WILD_PTS, LAKE_U, WATER_Y, wildHeight, raftAt, stageIndex, ITEMS,
} from './shared.js';

const lam = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function rng(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

let glowTex = null;
function glowSprite(color, scale, opacity = 1) {
  if (!glowTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    glowTex = new THREE.CanvasTexture(c);
  }
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
  sp.scale.set(scale, scale, 1);
  return sp;
}

// A soft grey noise that is multiplied onto the ground colours so grass and rock do not look flat.
let detailCache = null;
export function detailTexture(repeatX, repeatY) {
  if (!detailCache) {
    const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N;
    const g = cv.getContext('2d'), img = g.createImageData(N, N), r = rng(5);
    const grid = (n) => Array.from({ length: n * n }, () => r());
    const layers = [{ n: 8, w: 0.5, v: grid(8) }, { n: 32, w: 0.3, v: grid(32) }, { n: 128, w: 0.2, v: grid(128) }];
    const sample = (L, x, y) => {
      const fx = (x / N) * L.n, fy = (y / N) * L.n, x0 = Math.floor(fx) % L.n, y0 = Math.floor(fy) % L.n, x1 = (x0 + 1) % L.n, y1 = (y0 + 1) % L.n;
      const tx = fx - Math.floor(fx), ty = fy - Math.floor(fy), sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const a = L.v[y0 * L.n + x0], b = L.v[y0 * L.n + x1], c = L.v[y1 * L.n + x0], d = L.v[y1 * L.n + x1];
      return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
    };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let v = 0; for (const L of layers) v += sample(L, x, y) * L.w;
      const c = Math.round(255 * (0.72 + 0.34 * v));
      const i = (y * N + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = c; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    detailCache = new THREE.CanvasTexture(cv);
    detailCache.wrapS = detailCache.wrapT = THREE.RepeatWrapping;
    detailCache.colorSpace = THREE.NoColorSpace;
    detailCache.anisotropy = 4;
  }
  const t = detailCache.clone(); t.needsUpdate = true;
  t.repeat.set(repeatX, repeatY);
  return t;
}

// ------------------------------------------------------------------ pick-up models for chapter 2 (an emoji on a glowing disc)
const emojiCache = {};
export function makeChapterItem(kind, icon) {
  const g = new THREE.Group();
  const key = icon || '?';
  if (!emojiCache[key]) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'); x.font = '92px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(key, 64, 70);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    emojiCache[key] = tex;
  }
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiCache[key], transparent: true, depthWrite: false }));
  sp.scale.set(1.5, 1.5, 1);
  g.add(sp);
  const col = { bag: 0xffd27a, part: 0x9fd8ff, fruit: 0xffa9c9, wood: 0xffc58a, log: 0xffc58a }[kind] || 0xffffff;
  g.add(glowSprite(col, 3.4, 0.85));
  return g;
}

// ------------------------------------------------------------------ models
function makeDeer() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.8, 4, 8), lam(0xb07a45)); body.rotation.x = Math.PI / 2; body.position.y = 0.95; g.add(body);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, 0.6, 6), lam(0xb07a45)); neck.position.set(0, 1.35, 0.5); neck.rotation.x = 0.5; g.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 6), lam(0xb88552)); head.scale.set(0.9, 0.9, 1.25); head.position.set(0, 1.6, 0.72); g.add(head);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), lam(0x222222)); nose.position.set(0, 1.58, 0.95); g.add(nose);
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.8, 5), lam(0x8a5a30));
    for (const lz of [-0.4, 0.4]) { const l = leg.clone(); l.position.set(sx * 0.17, 0.4, lz); g.add(l); }
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.025, 0.4, 4), lam(0xe9d9b5)); ant.position.set(sx * 0.1, 1.9, 0.68); ant.rotation.z = -sx * 0.4; g.add(ant);
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), lam(0xb07a45)); ear.scale.set(0.6, 1.2, 0.5); ear.position.set(sx * 0.17, 1.72, 0.62); g.add(ear);
  }
  for (const [sx, sz] of [[-0.12, -0.2], [0.14, 0.05], [-0.1, 0.25], [0.12, -0.3]]) { const sp = new THREE.Mesh(new THREE.SphereGeometry(0.05, 5, 4), lam(0xfff3d6)); sp.position.set(sx, 1.2, sz); g.add(sp); }
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.07, 5, 4), lam(0xfff3d6)); tail.position.set(0, 1.1, -0.6); g.add(tail);
  return g;
}
function makeRabbit() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), lam(0xf4ead8)); body.scale.set(1, 0.9, 1.3); body.position.y = 0.25; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), lam(0xf4ead8)); head.position.set(0, 0.4, 0.26); g.add(head);
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.2, 3, 5), lam(0xf4ead8)); ear.position.set(sx * 0.06, 0.65, 0.22); ear.rotation.z = sx * 0.15; g.add(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.02, 4, 4), lam(0x222222)); eye.position.set(sx * 0.07, 0.43, 0.38); g.add(eye);
  }
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), lam(0xffffff)); tail.position.set(0, 0.28, -0.3); g.add(tail);
  return g;
}
function makeMonkey() {
  const g = new THREE.Group();
  const brown = lam(0x7b4b2a);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.4, 4, 8), brown); body.position.y = 0.55; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), brown); head.position.y = 1.05; g.add(head);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), lam(0xf0c9a0)); face.position.set(0, 1.03, 0.1); g.add(face);
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 5, 4), lam(0x111111)); eye.position.set(sx * 0.06, 1.08, 0.2); g.add(eye);
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), lam(0xf0c9a0)); ear.position.set(sx * 0.21, 1.08, 0); g.add(ear);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.4, 3, 5), brown); arm.position.set(sx * 0.3, 0.7, 0.05); arm.rotation.z = sx * 0.4; arm.name = sx < 0 ? 'armL' : 'armR'; g.add(arm);
  }
  const tail = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.04, 5, 14, Math.PI * 1.4), brown); tail.position.set(0, 0.45, -0.25); tail.rotation.set(0, Math.PI / 2, 0); g.add(tail);
  return g;
}
function makeParrot() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), lam(0xe53935)); body.scale.set(0.8, 0.8, 1.5); g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), lam(0xe53935)); head.position.set(0, 0.08, 0.3); g.add(head);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 5), lam(0xffd54f)); beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.06, 0.45); g.add(beak);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 0.5), lam(0x1e88e5)); tail.position.set(0, 0, -0.5); g.add(tail);
  for (const sx of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.03, 0.3), lam(sx < 0 ? 0x43a047 : 0xfdd835)); wing.position.set(sx * 0.3, 0.02, 0); wing.name = sx < 0 ? 'wingL' : 'wingR'; g.add(wing);
  }
  return g;
}
function makeCar() {
  const g = new THREE.Group();
  const red = lam(0xe0413a), dark = lam(0x25252b);
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.6, 3.6), red); body.position.y = 0.75; g.add(body);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.65, 1.8), lam(0xf06a60)); cab.position.set(0, 1.3, -0.2); g.add(cab);
  const glass = new THREE.MeshLambertMaterial({ color: 0x9fd8ff, emissive: 0x16384f });
  const ws = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.5, 0.05), glass); ws.position.set(0, 1.32, 0.72); ws.rotation.x = -0.25; g.add(ws);
  for (const sx of [-1, 1]) { const sw = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.45, 1.3), glass); sw.position.set(sx * 0.91, 1.32, -0.2); g.add(sw); }
  const rack = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 1.2), dark); rack.position.set(0, 1.66, -0.2); g.add(rack);
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.4, 0.6), lam(0xffb300)); bag.position.set(0, 1.9, -0.2); g.add(bag);
  g.userData.wheels = [];
  for (const [wx, wz] of [[-1.05, 1.15], [1.05, 1.15], [-1.05, -1.15], [1.05, -1.15]]) {
    const w = new THREE.Group();
    const tyre = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.34, 14), dark); tyre.rotation.z = Math.PI / 2; w.add(tyre);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.36, 8), lam(0xdddddd)); hub.rotation.z = Math.PI / 2; w.add(hub);
    w.position.set(wx, 0.46, wz); g.add(w); g.userData.wheels.push(w);
  }
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff6c0 })); hl.position.set(sx * 0.7, 0.8, 1.82); g.add(hl);
    const gl = glowSprite(0xfff0a0, 2.6, 0.7); gl.position.set(sx * 0.7, 0.8, 2.0); g.add(gl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.05), new THREE.MeshBasicMaterial({ color: 0xff2020 })); tl.position.set(sx * 0.7, 0.85, -1.82); g.add(tl);
  }
  return g;
}
function makeRaft() {
  const g = new THREE.Group();
  const wood = lam(0x9a6a3a), wood2 = lam(0xb98550);
  for (let i = 0; i < 7; i++) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 4.6, 8), i % 2 ? wood : wood2);
    l.rotation.x = Math.PI / 2; l.position.set(-1.8 + i * 0.6, 0.15, 0); g.add(l);
  }
  for (const z of [-1.4, 1.4]) { const b = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.12, 0.3), wood); b.position.set(0, 0.5, z); g.add(b); }
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3, 6), lam(0x6b4423)); mast.position.set(0, 1.9, -1.1); g.add(mast);
  const flag = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 0.04), lam(0xff7eb6)); flag.position.set(0.55, 3, -1.1); g.add(flag);
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd180 })); lantern.position.set(0, 1.2, 1.4); g.add(lantern);
  const lg = glowSprite(0xffc870, 3, 0.8); lg.position.set(0, 1.2, 1.4); g.add(lg);
  return g;
}

// ------------------------------------------------------------------ build
export function buildWild(scene) {
  const colliders = [];
  const root = new THREE.Group();
  scene.add(root);
  const rnd = rng(77);
  const W = WILD;
  const gy = (x, z) => wildHeight(x, z);

  // ---- terrain
  const x0 = W.x - 30, x1 = W.x + W.len + 20, z0 = W.z - 110, z1 = W.z + 110, step = 2;
  const nx = Math.round((x1 - x0) / step), nz = Math.round((z1 - z0) / step);
  const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  const cols = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + (x0 + x1) / 2, z = p.getZ(i) + (z0 + z1) / 2;
    const h = gy(x, z), u = x - W.x, v = Math.abs(z - W.z);
    p.setY(i, h);
    const n = 0.5 + 0.5 * Math.sin(x * 0.31) * Math.cos(z * 0.27);
    if (h < 0.3 && u > LAKE_U.a - 20 && u < LAKE_U.b + 20) c.setRGB(0.55, 0.55, 0.5);
    else if (h < 1.7 && u > LAKE_U.a - 25 && u < LAKE_U.b + 25) c.setRGB(0.93, 0.85, 0.62);
    else if (h > 36) c.setRGB(0.95, 0.96, 1);
    else if (h > 22) c.setRGB(0.5 + 0.05 * n, 0.5 + 0.05 * n, 0.52);
    else if (u < 232 && v < 3.2) c.setRGB(0.62, 0.5, 0.36);
    else if (u > 340 && u < 520) c.setRGB(0.12 + 0.05 * n, 0.36 + 0.07 * n, 0.14);
    else if (h > 12) c.setRGB(0.36 + 0.05 * n, 0.5 + 0.04 * n, 0.3);
    else c.setRGB(0.3 + 0.07 * n, 0.58 + 0.06 * n, 0.27);
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  const terrain = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, map: detailTexture((x1 - x0) / 5, (z1 - z0) / 5) }));
  terrain.receiveShadow = true;
  terrain.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
  root.add(terrain);

  // ---- lake water
  const lw = (LAKE_U.b - LAKE_U.a) * 1.6;
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(lw, 130),
    new THREE.MeshPhongMaterial({ color: 0x4fb7e8, emissive: 0x0b3550, shininess: 90, specular: 0xaaddff, transparent: true, opacity: 0.8, depthWrite: false }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.set(W.x + (LAKE_U.a + LAKE_U.b) / 2, WATER_Y, W.z);
  root.add(water);

  // ---- keep-clear spots for trees
  const clear = [
    ...ITEMS.filter((i) => i.stage && i.x < -500).map((i) => ({ x: i.x, z: i.z, r: 4 })),
    { x: WILD_PTS.camp.x, z: WILD_PTS.camp.z, r: 12 }, { x: WILD_PTS.raft.x, z: WILD_PTS.raft.z, r: 12 },
    { x: WILD_PTS.start.x, z: WILD_PTS.start.z, r: 14 }, { x: WILD_PTS.summit.x, z: WILD_PTS.summit.z, r: 8 },
  ];
  const free = (x, z) => !clear.some((k) => Math.hypot(x - k.x, z - k.z) < k.r);

  // ---- trees (instanced)
  const spots = [];
  const add = (x, z, type, s) => { const h = gy(x, z); if (h < 1.1 || !free(x, z)) return; spots.push({ x, z, h, type, s, ry: rnd() * 6.28, v: rnd() }); };
  for (let i = 0; i < 330; i++) add(W.x + 345 + rnd() * 175, W.z + (rnd() * 2 - 1) * 56, 'jungle', 1.1 + rnd() * 0.9); // dense jungle
  for (let i = 0; i < 90; i++) { const u = 236 + rnd() * 100, z = W.z + (rnd() < 0.5 ? -1 : 1) * (7 + rnd() * 45); add(W.x + u, z, 'pine', 0.9 + rnd() * 0.7); } // mountain slopes
  for (let i = 0; i < 90; i++) { const u = 10 + rnd() * 220, z = W.z + (rnd() < 0.5 ? -1 : 1) * (9 + rnd() * 42); add(W.x + u, z, rnd() < 0.5 ? 'round' : 'pine', 0.8 + rnd() * 0.8); } // roadside
  for (let i = 0; i < 40; i++) { const u = LAKE_U.a - 16 + rnd() * 20, z = W.z + (rnd() < 0.5 ? -1 : 1) * (10 + rnd() * 40); add(W.x + u, z, 'palm', 1 + rnd() * 0.5); }
  for (let i = 0; i < 25; i++) { const u = LAKE_U.b + 2 + rnd() * 20, z = W.z + (rnd() * 2 - 1) * 44; add(W.x + u, z, 'palm', 1 + rnd() * 0.5); }
  const cnt = (t) => spots.filter((s) => s.type === t).length;
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 2.6, 6); trunkGeo.translate(0, 1.3, 0);
  const jungleGeo = new THREE.IcosahedronGeometry(2.3, 1); jungleGeo.translate(0, 4.4, 0);
  const roundGeo = new THREE.IcosahedronGeometry(1.7, 1); roundGeo.translate(0, 3.6, 0);
  const pineGeo = new THREE.ConeGeometry(1.5, 4.4, 7); pineGeo.translate(0, 4.3, 0);
  const palmGeo = new THREE.ConeGeometry(2.1, 0.6, 7); palmGeo.translate(0, 5.3, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, lam(0x6e4b2c), Math.max(1, spots.length));
  const meshes = { jungle: new THREE.InstancedMesh(jungleGeo, lam(0xffffff), Math.max(1, cnt('jungle'))), round: new THREE.InstancedMesh(roundGeo, lam(0xffffff), Math.max(1, cnt('round'))), pine: new THREE.InstancedMesh(pineGeo, lam(0xffffff), Math.max(1, cnt('pine'))), palm: new THREE.InstancedMesh(palmGeo, lam(0xffffff), Math.max(1, cnt('palm'))) };
  const idx = { jungle: 0, round: 0, pine: 0, palm: 0 };
  const dm = new THREE.Object3D(), col = new THREE.Color();
  spots.forEach((t, i) => {
    dm.position.set(t.x, t.h - 0.1, t.z); dm.rotation.set(0, t.ry, 0);
    dm.scale.set(t.s, t.type === 'palm' ? t.s * 1.5 : t.s, t.s); dm.updateMatrix();
    trunks.setMatrixAt(i, dm.matrix);
    const m = meshes[t.type];
    m.setMatrixAt(idx[t.type], dm.matrix);
    const hsl = { jungle: [0.33 + t.v * 0.05, 0.6, 0.2 + t.v * 0.08], round: [0.27 + t.v * 0.06, 0.5, 0.36 + t.v * 0.1], pine: [0.38 + t.v * 0.04, 0.45, 0.26 + t.v * 0.08], palm: [0.3 + t.v * 0.05, 0.6, 0.38] }[t.type];
    m.setColorAt(idx[t.type]++, col.setHSL(...hsl));
    colliders.push({ x: t.x, z: t.z, r: 0.5 * t.s });
  });
  for (const m of [trunks, ...Object.values(meshes)]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; root.add(m); }

  // ---- rocks and boulders on the mountain, road signs, cairns, summit flag
  {
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rockM = lam(0x8b8d92);
    for (let i = 0; i < 70; i++) {
      const u = 220 + rnd() * 130, z = W.z + (rnd() * 2 - 1) * 48;
      if (Math.abs(z - W.z) < 5) continue;
      const r = 0.6 + rnd() * 1.4, x = W.x + u;
      const m = new THREE.Mesh(rockGeo, rockM); m.scale.set(r, r * 0.7, r); m.position.set(x, gy(x, z) + r * 0.2, z); m.rotation.y = rnd() * 6; root.add(m);
      colliders.push({ x, z, r: r * 0.85 });
    }
    // little stone stacks mark the climbing path
    for (let u = 238; u < 300; u += 14) {
      const x = W.x + u, z = W.z + (u % 28 === 0 ? 4 : -4), y = gy(x, z);
      for (let k = 0; k < 3; k++) { const s = new THREE.Mesh(rockGeo, rockM); s.scale.set(0.5 - k * 0.1, 0.22, 0.5 - k * 0.1); s.position.set(x, y + 0.15 + k * 0.3, z); root.add(s); }
    }
    // summit flag
    const sx = WILD_PTS.summit.x, sz = WILD_PTS.summit.z, sy = gy(sx, sz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 5, 6), lam(0xdddddd)); pole.position.set(sx, sy + 2.5, sz); root.add(pole);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(2, 1.2, 0.05), lam(0xff7eb6)); flag.position.set(sx + 1, sy + 4.3, sz); root.add(flag);
    summitFlag = flag;
    // signs
    const mkSign = (x, z, text, ry) => {
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 96;
      const g = cv.getContext('2d'); g.fillStyle = '#8a5a30'; g.fillRect(0, 0, 256, 96); g.strokeStyle = '#5a3a1a'; g.lineWidth = 6; g.strokeRect(3, 3, 250, 90);
      g.fillStyle = '#fff3d6'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 48);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const y = gy(x, z);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.2, 5), lam(0x5a3a1a)); post.position.set(x, y + 1.1, z); root.add(post);
      const board = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.9), new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide })); board.position.set(x, y + 2.1, z); board.rotation.y = ry; root.add(board);
    };
    mkSign(W.x + 60, W.z - 6, 'MOUNTAIN ->', Math.PI / 2);
    mkSign(W.x + 228, W.z + 5, 'MOUNTAIN BASE', Math.PI / 2);
    mkSign(W.x + 342, W.z + 6, 'JUNGLE', Math.PI / 2);
    mkSign(W.x + 512, W.z + 6, 'LAKE', Math.PI / 2);
  }

  // ---- the camp: tent, log seats, campfire
  const camp = new THREE.Group();
  const cx = WILD_PTS.camp.x, cz = WILD_PTS.camp.z;
  camp.position.set(cx, gy(cx, cz), cz);
  root.add(camp);
  const fireLogs = [];
  const fire = new THREE.Group();
  {
    for (let i = 0; i < 4; i++) {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.1, 6), lam(0x5a3a1a));
      const a = (i / 4) * Math.PI * 2; l.position.set(Math.cos(a) * 0.35, 0.18, Math.sin(a) * 0.35); l.rotation.set(Math.PI / 2 - 0.4, 0, a + Math.PI / 2); l.rotation.order = 'YXZ'; l.rotation.y = a; l.rotation.x = 0.8;
      fire.add(l); fireLogs.push(l); l.visible = false;
    }
    for (let i = 0; i < 8; i++) { const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 0), lam(0x777777)); const a = (i / 8) * 6.28; st.position.set(Math.cos(a) * 0.95, 0.1, Math.sin(a) * 0.95); fire.add(st); }
    camp.add(fire);
    for (const [a, c1] of [[0.4, 0xff9f1c], [-0.3, 0xffd23f], [0.1, 0xff5a1f]]) {
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.0, 7), new THREE.MeshBasicMaterial({ color: c1, transparent: true, opacity: 0.92 }));
      fl.position.set(a * 0.3, 0.7, a * 0.2); fl.userData.k = a; fire.add(fl); flames.push(fl);
    }
    fireGlow = glowSprite(0xff9a3c, 9, 0.9); fireGlow.position.y = 1.2; fire.add(fireGlow);
    fireLight = new THREE.PointLight(0xff9a50, 0, 26, 1.6); fireLight.position.y = 1.5; fire.add(fireLight);
    for (const [lx, lz, ry] of [[2.4, 0.6, 0.3], [-2.2, 1.1, -0.4], [0.4, -2.4, 1.5]]) {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.5, 8), lam(0x7a5233)); l.rotation.set(0, ry, Math.PI / 2); l.position.set(lx, 0.3, lz); camp.add(l);
    }
    const tent = new THREE.Mesh(new THREE.ConeGeometry(2.1, 2.2, 4), lam(0xff8a65)); tent.rotation.y = Math.PI / 4; tent.position.set(-5.5, 1.1, -2.5); camp.add(tent);
    const tent2 = tent.clone(); tent2.material = lam(0x64b5f6); tent2.position.set(-5.2, 1.1, 2.6); camp.add(tent2);
    colliders.push({ x: cx - 5.5, z: cz - 2.5, r: 1.8 }, { x: cx - 5.2, z: cz + 2.6, r: 1.8 });
  }
  camp.visible = true;

  // ---- raft
  const raft = makeRaft();
  root.add(raft);
  raft.visible = false;

  // ---- car
  const car = makeCar();
  car.visible = false;
  root.add(car);
  const carState = { x: 0, z: 0, ry: 0, speed: 0, spin: 0 };

  // ---- animals
  const animals = [];
  const spawn = (kind, n, uA, uB, vMax) => {
    for (let i = 0; i < n; i++) {
      const g = kind === 'deer' ? makeDeer() : makeRabbit();
      const x = W.x + uA + rnd() * (uB - uA), z = W.z + (rnd() * 2 - 1) * vMax;
      g.position.set(x, gy(x, z), z); root.add(g);
      animals.push({ kind, g, tx: x, tz: z, wait: rnd() * 3, speed: kind === 'deer' ? 1.3 : 1.8, flee: kind === 'deer' ? 9 : 6, hx: x, hz: z, hop: 0 });
    }
  };
  spawn('deer', 6, 30, 210, 40); spawn('deer', 4, 345, 430, 40); spawn('rabbit', 10, 20, 220, 40); spawn('rabbit', 6, 350, 500, 40);
  const monkeys = [];
  for (let i = 0; i < 6; i++) {
    const g = makeMonkey();
    const sp = spots.filter((s) => s.type === 'jungle')[Math.floor(rnd() * cnt('jungle'))];
    if (!sp) break;
    g.position.set(sp.x + 0.4, sp.h + 3.6 * sp.s, sp.z); g.scale.setScalar(0.9); root.add(g);
    monkeys.push({ g, ph: rnd() * 6, y: g.position.y });
  }
  const birds = [];
  for (let i = 0; i < 9; i++) {
    const g = makeParrot(); root.add(g);
    birds.push({ g, cx: W.x + 360 + rnd() * 140, cz: W.z + (rnd() * 2 - 1) * 30, r: 10 + rnd() * 22, ph: rnd() * 6.28, sp: 0.35 + rnd() * 0.3, y: 12 + rnd() * 8 });
  }

  // ---- per-frame
  let t = 0;
  const api = {
    colliders, car, carState, raft,
    update(dt, hour, players, state, nowMs, night) {
      t += dt;
      water.position.y = WATER_Y + Math.sin(t * 1.1) * 0.03;
      if (summitFlag) summitFlag.rotation.y = Math.sin(t * 2) * 0.25;
      const story = state.story || { stage: 'flowers' };
      const si = stageIndex(story.stage);

      // fire: logs appear as wood is collected; lit while sleeping and afterwards
      const woodHave = ITEMS.filter((i) => i.kind === 'wood' && state.collected[i.id]).length;
      fireLogs.forEach((l, i) => { l.visible = i < woodHave || si > stageIndex('camp'); });
      const lit = (story.stage === 'sleep' && story.sleeping) || si > stageIndex('sleep');
      for (const fl of flames) { fl.visible = lit; if (lit) { fl.scale.set(1 + 0.2 * Math.sin(t * 12 + fl.userData.k * 9), 1 + 0.35 * Math.sin(t * 9 + fl.userData.k * 5), 1); } }
      fireGlow.visible = lit;
      fireLight.intensity = lit ? 2.2 + 0.5 * Math.sin(t * 11) : 0;

      // raft
      const logs = ITEMS.filter((i) => i.kind === 'log' && state.collected[i.id]).length;
      raft.visible = logs >= 3 || si >= stageIndex('ferry');
      if (raft.visible) {
        const r = raftAt(story, nowMs);
        raft.position.set(r.x, WATER_Y + 0.12 + Math.sin(t * 1.6) * 0.06, r.z);
        raft.rotation.set(Math.sin(t * 1.3) * 0.03, Math.PI / 2, Math.cos(t * 1.1) * 0.03);
        raft.rotation.order = 'YXZ';
        if (r.moving) raft.rotation.z = Math.sin(t * 2.2) * 0.04;
      }

      // car
      if (state.car) {
        car.visible = true;
        const cs = carState;
        const y = gy(cs.x, cs.z);
        car.position.set(cs.x, y, cs.z);
        car.rotation.y = cs.ry;
        cs.spin += cs.speed * dt / 0.46;
        for (const w of car.userData.wheels) w.rotation.x = cs.spin;
      } else car.visible = false;

      // animals
      for (const a of animals) {
        const g = a.g;
        let near = null, nd = a.flee;
        for (const k in players) { const d = Math.hypot(players[k].x - g.position.x, players[k].z - g.position.z); if (d < nd) { nd = d; near = players[k]; } }
        let sp = 0;
        if (near) {
          const dx = g.position.x - near.x, dz = g.position.z - near.z, d = Math.hypot(dx, dz) || 1;
          a.tx = g.position.x + (dx / d) * 8; a.tz = g.position.z + (dz / d) * 8; sp = a.speed * 3.2; a.wait = 0;
        } else {
          a.wait -= dt;
          if (a.wait <= 0 && Math.hypot(a.tx - g.position.x, a.tz - g.position.z) < 0.6) {
            a.wait = 2 + Math.random() * 5;
            a.tx = a.hx + (Math.random() * 2 - 1) * 12; a.tz = a.hz + (Math.random() * 2 - 1) * 12;
          }
          if (a.wait <= 0) sp = a.speed;
        }
        if (sp > 0) {
          const dx = a.tx - g.position.x, dz = a.tz - g.position.z, d = Math.hypot(dx, dz);
          if (d > 0.3) {
            const nx2 = g.position.x + (dx / d) * sp * dt, nz2 = g.position.z + (dz / d) * sp * dt;
            const [cx2, cz2] = [clamp(nx2, W.x - 10, W.x + W.len - 5), clamp(nz2, W.z - 46, W.z + 46)];
            if (gy(cx2, cz2) > 1.2) { g.position.x = cx2; g.position.z = cz2; }
            else { a.tx = g.position.x; a.tz = g.position.z; }
            let da = Math.atan2(dx, dz) - g.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da)); g.rotation.y += da * Math.min(1, dt * 8);
            a.hop += dt * sp * 4;
          }
        }
        const bob = a.kind === 'rabbit' ? (sp > 0 ? Math.abs(Math.sin(a.hop)) * 0.25 : 0) : (sp > 0 ? Math.sin(a.hop) * 0.04 : 0);
        g.position.y = gy(g.position.x, g.position.z) + bob;
      }
      for (const m of monkeys) {
        m.g.position.y = m.y + Math.abs(Math.sin(t * 2 + m.ph)) * 0.25;
        m.g.rotation.y = Math.sin(t * 0.7 + m.ph) * 0.8;
        const aL = m.g.getObjectByName('armL'), aR = m.g.getObjectByName('armR');
        if (aL) aL.rotation.z = -0.4 - Math.abs(Math.sin(t * 5 + m.ph)) * 1.4;
        if (aR) aR.rotation.z = 0.4 + Math.abs(Math.sin(t * 4 + m.ph)) * 1.4;
      }
      for (const b of birds) {
        const a = t * b.sp + b.ph;
        b.g.position.set(b.cx + Math.cos(a) * b.r, b.y + Math.sin(a * 2) * 1.2, b.cz + Math.sin(a) * b.r);
        b.g.rotation.y = -a + Math.PI; b.g.rotation.z = Math.sin(a * 6) * 0.12;
        const fl = Math.sin(t * 14 + b.ph) * 0.7;
        const wl = b.g.getObjectByName('wingL'), wr = b.g.getObjectByName('wingR');
        if (wl) wl.rotation.z = fl; if (wr) wr.rotation.z = -fl;
      }
    },
  };
  return api;
}

let summitFlag = null;
let fireGlow = null;
let fireLight = null;
const flames = [];
