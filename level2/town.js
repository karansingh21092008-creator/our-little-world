// Level 2: the town. Two small houses, a big house with 3 floors + a rooftop (lounge and pool),
// an oval bike track with 4 bikes, and the little bike stands. Everything is built from simple blocks.
import * as THREE from 'three';
import {
  TRACK, HOUSE_A, HOUSE_B, MANSION, MG, MFLOOR, FLIGHTS, POOL, PLATES, BIKE_STANDS, BIKE_COLORS, GAME_SPOT,
  groundAt, inMansion, trackPos,
} from '../shared.js';

const lam = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
const WHOS = ['karan', 'ishu', 'hariom', 'jaylakshmi'];

function box(parent, w, h, d, color, x, y, z, mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat || lam(color));
  m.position.set(x, y + h / 2, z); // y is the bottom
  parent.add(m);
  return m;
}
function cyl(parent, rt, rb, h, color, x, y, z, seg = 10) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), lam(color));
  m.position.set(x, y + h / 2, z); parent.add(m); return m;
}
function textSprite(text, w = 4, h = 1, bg = 'rgba(255,255,255,0.92)', fg = '#3b2a5c') {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = Math.round(512 * h / w);
  const c = cv.getContext('2d');
  c.fillStyle = bg;
  const r = 40; c.beginPath(); c.moveTo(r, 0); c.arcTo(cv.width, 0, cv.width, cv.height, r); c.arcTo(cv.width, cv.height, 0, cv.height, r); c.arcTo(0, cv.height, 0, 0, r); c.arcTo(0, 0, cv.width, 0, r); c.fill();
  c.fillStyle = fg; c.font = `bold ${Math.round(cv.height * 0.5)}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(text, cv.width / 2, cv.height / 2 + 4);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
  sp.scale.set(w, h, 1);
  return sp;
}
// a thin bar from point a to point b
function bar(parent, a, b, r, mat) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  parent.add(m); return m;
}

// ---------------------------------------------------------------- the bike (front of the bike is +z)
export function makeBike(color) {
  const g = new THREE.Group();
  const frame = lam(color), dark = lam(0x2a2d38), tyre = lam(0x15161b);
  const wheels = [];
  for (const z of [-0.55, 0.55]) {
    const w = new THREE.Group(); w.position.set(0, 0.33, z);
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.045, 6, 18), tyre); t.rotation.y = Math.PI / 2; w.add(t);
    for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.6, 0.015), dark); s.rotation.x = (i * Math.PI) / 3; w.add(s); }
    g.add(w); wheels.push(w);
  }
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  bar(g, V(0, 0.33, -0.55), V(0, 0.72, -0.28), 0.03, frame);
  bar(g, V(0, 0.72, -0.28), V(0, 0.76, 0.3), 0.03, frame);
  bar(g, V(0, 0.33, -0.55), V(0, 0.38, 0.0), 0.03, frame);
  bar(g, V(0, 0.38, 0.0), V(0, 0.76, 0.3), 0.03, frame);
  bar(g, V(0, 0.78, 0.3), V(0, 0.33, 0.55), 0.03, frame);
  bar(g, V(-0.26, 0.98, 0.34), V(0.26, 0.98, 0.34), 0.022, dark);
  box(g, 0.2, 0.06, 0.3, 0x2a2d38, 0, 0.74, -0.3);
  box(g, 0.08, 0.04, 0.2, 0x15161b, -0.2, 0.2, 0.0); box(g, 0.08, 0.04, 0.2, 0x15161b, 0.2, 0.12, 0.0);
  return { group: g, wheels };
}

// ---------------------------------------------------------------- the track
function buildTrack(scene) {
  const N = 140, pos = [], col = [], idx = [];
  const T = TRACK;
  const at = (th, off) => {
    const nx = Math.cos(th) / T.a, nz = Math.sin(th) / T.b, nl = Math.hypot(nx, nz);
    const x = T.x + T.a * Math.cos(th) + (nx / nl) * off, z = T.z + T.b * Math.sin(th) + (nz / nl) * off;
    return [x, groundAt(x, z) + 0.07, z];
  };
  const strip = (o0, o1, colorFn, lift = 0) => {
    const base = pos.length / 3;
    for (let i = 0; i <= N; i++) {
      const th = (i / N) * Math.PI * 2, c = colorFn(i);
      for (const o of [o0, o1]) { const p = at(th, o); pos.push(p[0], p[1] + lift, p[2]); col.push(c.r, c.g, c.b); }
    }
    for (let i = 0; i < N; i++) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  };
  const asphalt = new THREE.Color(0x4a4d57);
  strip(-T.w / 2, T.w / 2, () => asphalt);
  const red = new THREE.Color(0xd9433c), white = new THREE.Color(0xf4f4f4), yellow = new THREE.Color(0xf6d34a);
  strip(T.w / 2, T.w / 2 + 0.7, (i) => (Math.floor(i / 2) % 2 ? red : white), 0.02);
  strip(-T.w / 2 - 0.7, -T.w / 2, (i) => (Math.floor(i / 2) % 2 ? red : white), 0.02);
  strip(-0.12, 0.12, (i) => (i % 4 < 2 ? yellow : asphalt), 0.015);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx); geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  scene.add(mesh);

  // start / finish arch at the bottom of the oval (angle = PI/2), and checkpoint gates
  const gate = (th, c1, c2, label) => {
    const g = new THREE.Group();
    const [x, y, z] = at(th, 0);
    g.position.set(x, y, z);
    const nx = Math.cos(th) / T.a, nz = Math.sin(th) / T.b;
    g.rotation.y = Math.atan2(nz, nx) + Math.PI / 2 - Math.PI / 2; // gate plane faces along the normal
    g.rotation.y = Math.atan2(-nx, -nz) ;
    for (const s of [-1, 1]) cyl(g, 0.16, 0.16, 4.4, c1, s * (T.w / 2 + 0.9), 0, 0, 8);
    box(g, T.w + 2.4, 0.9, 0.3, c1, 0, 3.7, 0);
    if (label) { const sp = textSprite(label, 5, 0.9); sp.position.set(0, 4.6, 0); g.add(sp); }
    scene.add(g); return g;
  };
  const start = gate(Math.PI / 2, 0xe84a5f, 0xffffff, '🏁 START / FINISH');
  // checker line on the road
  const chk = document.createElement('canvas'); chk.width = chk.height = 64;
  const cc = chk.getContext('2d');
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { cc.fillStyle = (i + j) % 2 ? '#111' : '#fff'; cc.fillRect(i * 8, j * 8, 8, 8); }
  const line = new THREE.Mesh(new THREE.PlaneGeometry(T.w, 1.2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(chk) }));
  line.rotation.x = -Math.PI / 2; const sp0 = at(Math.PI / 2, 0); line.position.set(sp0[0], sp0[1] + 0.05, sp0[2]);
  scene.add(line);
  const marks = [[Math.PI, 0x6ec6ff, '1'], [Math.PI * 1.5, 0xffc857, '2'], [0, 0x9be564, '3']];
  for (const [th, c, l] of marks) gate(th, c, c, 'Checkpoint ' + l);
  return mesh;
}

// ---------------------------------------------------------------- small houses
function buildHouse(scene, cfg, wallColor, roofColor, colliders, accent) {
  const g = new THREE.Group();
  const y0 = groundAt(cfg.x, cfg.z);
  g.position.set(cfg.x, y0, cfg.z);
  scene.add(g);
  const H = 3.2, t = 0.3;
  const wallMat = lam(wallColor, { transparent: true });
  const walls = [];
  const wall = (w, d, x, z) => { const m = box(g, w, H, d, 0, x, 0, z, wallMat); walls.push(m); };
  wall(cfg.hw * 2 + t, t, 0, -cfg.hd);                 // north
  wall(t, cfg.hd * 2, -cfg.hw, 0);                     // west
  wall(t, cfg.hd * 2, cfg.hw, 0);                      // east
  const door = 1.5;
  wall(cfg.hw - door + t / 2, t, -(cfg.hw + door) / 2, cfg.hd);     // south left
  wall(cfg.hw - door + t / 2, t, (cfg.hw + door) / 2, cfg.hd);      // south right
  box(g, door * 2, 0.7, t, 0, 0, H - 0.7, cfg.hd, wallMat);          // above the door
  // colliders (y range = the height of the walls)
  const C = (x, z, hw, hd) => colliders.push({ x: cfg.x + x, z: cfg.z + z, hw, hd, y0: y0 - 0.3, y1: y0 + H });
  C(0, -cfg.hd, cfg.hw + t / 2, t / 2); C(-cfg.hw, 0, t / 2, cfg.hd); C(cfg.hw, 0, t / 2, cfg.hd);
  C(-(cfg.hw + door) / 2, cfg.hd, (cfg.hw - door) / 2 + t / 2, t / 2); C((cfg.hw + door) / 2, cfg.hd, (cfg.hw - door) / 2 + t / 2, t / 2);
  // floor slab, rug
  box(g, cfg.hw * 2 - 0.2, 0.12, cfg.hd * 2 - 0.2, 0xd9b38c, 0, 0, 0);
  box(g, 4, 0.02, 3, accent, -1.5, 0.12, 0.3);
  // roof (hidden when you are inside)
  const roofGeo = new THREE.ConeGeometry(1.4142, 2.6, 4); roofGeo.rotateY(Math.PI / 4);
  const roof = new THREE.Mesh(roofGeo, lam(roofColor));
  roof.scale.set(cfg.hw + 0.9, 1, cfg.hd + 0.9); roof.position.y = H + 1.3; g.add(roof);
  // windows and the door frame
  for (const x of [-3.6, 3.6]) box(g, 1.5, 1.1, 0.06, 0xbfe6ff, x, 1.0, cfg.hd + 0.16, new THREE.MeshBasicMaterial({ color: 0xbfe6ff }));
  box(g, 1.5, 0.1, 0.06, 0xbfe6ff, 0, 0, 0, new THREE.MeshBasicMaterial({ color: 0xbfe6ff })).visible = false;
  const sign = textSprite(cfg.name + ' 💕', 5.2, 0.9); sign.position.set(0, H + 0.35, cfg.hd + 0.5); g.add(sign);
  // furniture: bed, sofa, table, tv, wardrobe
  box(g, 2.2, 0.5, 1.5, 0x8a5a3c, -4.0, 0.12, -2.9);
  box(g, 2.1, 0.22, 1.4, accent, -4.0, 0.62, -2.9);
  box(g, 0.6, 0.18, 0.4, 0xffffff, -4.7, 0.84, -2.9);
  box(g, 2.2, 0.5, 1.5, 0x8a5a3c, -1.4, 0.12, -2.9);
  box(g, 2.1, 0.22, 1.4, 0xf2f2f2, -1.4, 0.62, -2.9);
  box(g, 0.6, 0.18, 0.4, 0xffffff, -2.1, 0.84, -2.9);
  box(g, 2.6, 0.45, 1.0, 0x6d7bd9, 3.4, 0.12, -3.0); box(g, 2.6, 0.7, 0.3, 0x5a67bd, 3.4, 0.5, -3.45);
  box(g, 1.6, 0.9, 0.12, 0x15161b, 3.4, 1.0, -4.2, new THREE.MeshBasicMaterial({ color: 0x1d2a4a }));
  box(g, 1.4, 0.5, 0.9, 0xb98a5e, 3.4, 0.12, -0.2); cyl(g, 0.45, 0.45, 0.06, 0xfff1d6, 3.4, 0.62, -0.2);
  box(g, 1.2, 2.2, 0.7, 0x9a6b44, 5.1, 0.12, 2.2);
  scene.userData.houses = scene.userData.houses || [];
  return { group: g, roof, walls, wallMat, cfg, y0, inside: (x, z, y) => Math.abs(x - cfg.x) < cfg.hw && Math.abs(z - cfg.z) < cfg.hd && y < y0 + 3 };
}

// ---------------------------------------------------------------- the big house
function buildMansion(scene, colliders) {
  const M = MANSION, g = new THREE.Group();
  g.position.set(M.x, 0, M.z); scene.add(g);
  const wallMat = lam(0xf3e6d3, { transparent: true });
  const trimMat = lam(0xb9a28a);
  const walls = [];
  const t = 0.4;
  const plates = [];
  // floors / ceilings (extruded shapes with holes for the stairs and the pool)
  for (const p of PLATES) {
    const sh = new THREE.Shape();
    const rx0 = p.x0 - M.x, rx1 = p.x1 - M.x, rz0 = p.z0 - M.z, rz1 = p.z1 - M.z;
    sh.moveTo(rx0, -rz0); sh.lineTo(rx1, -rz0); sh.lineTo(rx1, -rz1); sh.lineTo(rx0, -rz1); sh.lineTo(rx0, -rz0);
    for (const h of p.holes) {
      const hp = new THREE.Path();
      const a = h.x0 - M.x, b = h.x1 - M.x, c = h.z0 - M.z, d = h.z1 - M.z;
      hp.moveTo(a, -c); hp.lineTo(a, -d); hp.lineTo(b, -d); hp.lineTo(b, -c); hp.lineTo(a, -c);
      sh.holes.push(hp);
    }
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.35, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, lam(p === PLATES[2] ? 0xcfd6dc : 0xe4d3b8));
    m.position.y = p.y - 0.35 + 0.0; g.add(m);
    plates.push({ mesh: m, y: p.y });
  }
  // ground floor slab
  box(g, M.hw * 2, 0.2, M.hd * 2, 0xd8c3a5, 0, MG - 0.12, 0);
  // walls of the three floors, with the door in the ground floor
  const door = 1.7;
  for (let k = 0; k < 3; k++) {
    const y = MFLOOR(k), H = M.fh;
    const W = (w, d, x, z) => { const m = box(g, w, H, d, 0, x, y, z, wallMat); walls.push(m); };
    W(M.hw * 2 + t, t, 0, -M.hd);
    W(t, M.hd * 2, -M.hw, 0); W(t, M.hd * 2, M.hw, 0);
    if (k === 0) {
      W(M.hw - door + t / 2, t, -(M.hw + door) / 2, M.hd); W(M.hw - door + t / 2, t, (M.hw + door) / 2, M.hd);
      const lintel = box(g, door * 2, H - 3.2, t, 0, 0, y + 3.2, M.hd, wallMat); walls.push(lintel);
    } else W(M.hw * 2 + t, t, 0, M.hd);
    const C = (x, z, hw, hd) => colliders.push({ x: M.x + x, z: M.z + z, hw, hd, y0: y, y1: y + H });
    C(0, -M.hd, M.hw + t / 2, t / 2); C(-M.hw, 0, t / 2, M.hd); C(M.hw, 0, t / 2, M.hd);
    if (k === 0) { C(-(M.hw + door) / 2, M.hd, (M.hw - door) / 2 + t / 2, t / 2); C((M.hw + door) / 2, M.hd, (M.hw - door) / 2 + t / 2, t / 2); }
    else C(0, M.hd, M.hw + t / 2, t / 2);
    // windows on every side
    const win = new THREE.MeshBasicMaterial({ color: 0xbfe6ff });
    for (const x of [-11, -6, 6, 11]) { box(g, 2, 1.5, 0.08, 0, x, y + 1.6, M.hd + 0.22, win); box(g, 2, 1.5, 0.08, 0, x, y + 1.6, -M.hd - 0.22, win); }
    for (const z of [-6, 0, 6]) { box(g, 0.08, 1.5, 2, 0, M.hw + 0.22, y + 1.6, z, win); box(g, 0.08, 1.5, 2, 0, -M.hw - 0.22, y + 1.6, z, win); }
    box(g, M.hw * 2 + 1, 0.25, M.hd * 2 + 1, 0, 0, y + H - 0.1, 0, trimMat).visible = false;
  }
  // rooftop railing (so nobody walks off the roof), with colliders
  const R = MFLOOR(3);
  const rail = (w, d, x, z) => { box(g, w, 1.1, d, 0xdfe6ea, x, R, z); colliders.push({ x: M.x + x, z: M.z + z, hw: w / 2, hd: d / 2, y0: R, y1: R + 1.3 }); };
  rail(M.hw * 2 + 0.4, 0.2, 0, -M.hd); rail(M.hw * 2 + 0.4, 0.2, 0, M.hd); rail(0.2, M.hd * 2, -M.hw, 0); rail(0.2, M.hd * 2, M.hw, 0);
  // stairs: slanted slabs with steps
  for (const f of FLIGHTS) {
    const len = Math.hypot(f.za - f.zb, f.yb - f.ya), ang = Math.atan2(f.yb - f.ya, Math.abs(f.zb - f.za));
    const dirZ = Math.sign(f.zb - f.za);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(f.w, 0.3, len), lam(0xb08968));
    slab.position.set(f.x + f.w / 2 - M.x, (f.ya + f.yb) / 2 - 0.15, (f.za + f.zb) / 2 - M.z);
    slab.rotation.x = dirZ > 0 ? -ang : ang;
    g.add(slab);
    for (let i = 0; i < 10; i++) {
      const u = (i + 0.5) / 10;
      const z = f.za + (f.zb - f.za) * u, y = f.ya + (f.yb - f.ya) * u;
      box(g, f.w, 0.06, 0.2, i % 2 ? 0xd7b894 : 0xc9a47c, f.x + f.w / 2 - M.x, y, z - M.z);
    }
  }
  // door mat and sign
  box(g, 2.6, 0.04, 1.4, 0xb23a48, 0, MG, M.hd + 0.8);
  const sign = textSprite(M.name + ' 🏠', 7, 1.1); sign.position.set(0, MFLOOR(1) + 0.9, M.hd + 0.5); g.add(sign);

  const rel = (x, z) => [x, z];
  // ---- ground floor: living room + kitchen
  let y = MG + 0.0;
  const sofa = (x, z, ry, color) => { const s = new THREE.Group(); s.position.set(x, y, z); s.rotation.y = ry; g.add(s); box(s, 3, 0.5, 1.1, color, 0, 0, 0); box(s, 3, 0.8, 0.3, color, 0, 0.3, -0.5); box(s, 0.3, 0.7, 1.1, color, -1.4, 0.2, 0); box(s, 0.3, 0.7, 1.1, color, 1.4, 0.2, 0); return s; };
  sofa(-6, -6, 0, 0xe86a92); sofa(-10.5, -2, Math.PI / 2, 0x6d7bd9);
  box(g, 2.2, 0.45, 1.2, 0xb98a5e, -6, y, -3.6); box(g, 4, 0.03, 3, 0xf2b5c5, -6, y, -4);
  box(g, 3.2, 1.2, 0.2, 0x15161b, -6, y + 0.9, -11.6, new THREE.MeshBasicMaterial({ color: 0x1d2a4a }));
  box(g, 5, 1.0, 1.1, 0xf5f5f5, 8, y, -11); box(g, 5, 0.1, 1.2, 0x7a5a3a, 8, y + 1.0, -11); box(g, 1.2, 1.0, 1.1, 0xcfd6dc, 12, y, -11);
  box(g, 3.4, 0.1, 2, 0xb98a5e, 6, y + 0.8, 0); for (const [dx, dz] of [[-1.5, -0.8], [1.5, -0.8], [-1.5, 0.8], [1.5, 0.8]]) box(g, 0.12, 0.8, 0.12, 0x8a6240, 6 + dx, y, dz);
  for (const dx of [-1.1, 0, 1.1]) { box(g, 0.5, 0.5, 0.5, 0xe9d9bf, 6 + dx, y, -1.7); box(g, 0.5, 0.5, 0.5, 0xe9d9bf, 6 + dx, y, 1.7); }
  for (const [x, z] of [[-14, 10], [14, 10], [14, -4]]) { cyl(g, 0.35, 0.28, 0.6, 0xc8623f, x, y, z); const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8, 1), lam(0x3f9a43)); b.position.set(x, y + 1.3, z); g.add(b); }
  // ---- floor 1: the games room
  y = MFLOOR(1);
  box(g, 6, 0.06, 4, 0x3a3f66, 0, y, 0);
  box(g, 4.2, 0.9, 2.4, 0x2f6b4f, 0, y, 0); box(g, 3.8, 0.1, 2.0, 0x3fae7c, 0, y + 0.9, 0);          // game table
  cyl(g, 0.22, 0.22, 0.12, 0xffd54f, 0, y + 1.0, 0, 12);
  const gt = textSprite('🎮 GAME TABLE', 4, 0.8); gt.position.set(0, y + 2.4, 0); g.add(gt);
  for (let i = 0; i < 4; i++) { const x = -9 + i * 3; box(g, 1.3, 2.2, 1.0, 0x22253a, x, y, -10.9); box(g, 1.0, 0.8, 0.06, 0x15161b, x, y + 1.1, -10.35, new THREE.MeshBasicMaterial({ color: [0xff6fa8, 0x6ec6ff, 0xffd54f, 0x9be564][i] })); }
  for (const [x, z, c] of [[8, 6, 0xff6fa8], [10.5, 3, 0x6ec6ff], [11, 8, 0xffd54f], [-10, 7, 0x9be564], [-12, 4, 0xc58bff]]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.85, 10, 8), lam(c)); b.scale.y = 0.55; b.position.set(x, y + 0.5, z); g.add(b); }
  box(g, 4.4, 0.8, 2.2, 0x1d6f8c, 9, y, -5); box(g, 4.2, 0.06, 0.05, 0xffffff, 9, y + 0.83, -5);   // ping-pong table
  // ---- floor 2: four bedrooms (one bed each)
  y = MFLOOR(2);
  const beds = [['karan', -10, -9.2], ['ishu', -3.5, -9.2], ['hariom', 3.5, -9.2], ['jaylakshmi', 10, -9.2]];
  const nm = { karan: 'Karan', ishu: 'Ishu', hariom: 'Hari Om', jaylakshmi: 'Jay Lakshmi' };
  for (const [w, x, z] of beds) {
    box(g, 2.4, 0.5, 3.0, 0x8a5a3c, x, y, z); box(g, 2.2, 0.28, 2.8, BIKE_COLORS[w], x, y + 0.5, z); box(g, 1.2, 0.2, 0.6, 0xffffff, x, y + 0.78, z - 1.0);
    const lab = textSprite(nm[w] + "'s bed", 3.2, 0.7); lab.position.set(x, y + 2.2, z); g.add(lab);
    box(g, 0.12, 2.6, 4.0, 0xd8c3a5, x + (x < 0 ? 3.2 : -3.2) * 0 + (x === -3.5 ? 3.5 : x === 10 ? 0 : x === -10 ? 0 : 0), y, -8.5).visible = false;
  }
  box(g, 6, 0.06, 5, 0x6d7bd9, 0, y, 4); sofa2(g, y);
  // partition walls between the bedrooms (with colliders)
  for (const x of [-6.75, 0, 6.75]) { box(g, 0.2, 2.6, 5.4, 0xf0e3d0, x, y, -9.3); colliders.push({ x: M.x + x, z: M.z - 9.3, hw: 0.1, hd: 2.7, y0: y, y1: y + 2.6 }); }
  // ---- the rooftop: lounge, table, umbrella, loungers and the pool
  y = R;
  const lounge = new THREE.Group(); lounge.position.set(-7, y, -5); g.add(lounge);
  box(lounge, 6.4, 0.04, 5, 0xc79a6b, 0, 0, 0);                                      // wooden deck
  const rs = (x, z, ry, c) => { const s = new THREE.Group(); s.position.set(x, 0.04, z); s.rotation.y = ry; lounge.add(s); box(s, 2.6, 0.5, 1.0, c, 0, 0, 0); box(s, 2.6, 0.7, 0.28, c, 0, 0.3, -0.45); return s; };
  rs(0, -2.0, 0, 0xe86a92); rs(0, 2.0, Math.PI, 0x6d7bd9); rs(-2.6, 0, Math.PI / 2, 0x3fae7c); rs(2.6, 0, -Math.PI / 2, 0xffa94d);
  cyl(lounge, 0.7, 0.7, 0.5, 0xf5ead8, 0, 0.04, 0, 14);
  cyl(g, 0.06, 0.06, 2.6, 0xdfe6ea, -7, y, -5); const um = new THREE.Mesh(new THREE.ConeGeometry(2.6, 0.8, 12), lam(0xff6fa8)); um.position.set(-7, y + 3.0, -5); g.add(um);
  const lab = textSprite('☀️ Rooftop lounge — sit here with the 🪑 button', 6, 0.9); lab.position.set(-7, y + 4.4, -5); g.add(lab);
  // pool: tiled sides, blue water
  const pw = POOL.x1 - POOL.x0, pd = POOL.z1 - POOL.z0, pcx = (POOL.x0 + POOL.x1) / 2 - M.x, pcz = (POOL.z0 + POOL.z1) / 2 - M.z;
  const basin = lam(0x8fd3ee);
  box(g, pw, 0.2, pd, 0, pcx, POOL.bottom - 0.2, pcz, basin);
  for (const [w, d, x, z] of [[pw + 0.4, 0.2, pcx, pcz - pd / 2 - 0.1], [pw + 0.4, 0.2, pcx, pcz + pd / 2 + 0.1], [0.2, pd, pcx - pw / 2 - 0.1, pcz], [0.2, pd, pcx + pw / 2 + 0.1, pcz]]) box(g, w, 1.5, d, 0, x, POOL.bottom - 0.1, z, basin);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(pw, pd), new THREE.MeshPhongMaterial({ color: 0x38b6ff, transparent: true, opacity: 0.72, shininess: 90, specular: 0xffffff, emissive: 0x0a3b6b }));
  water.rotation.x = -Math.PI / 2; water.position.set(pcx, POOL.waterY, pcz); g.add(water);
  for (const dz of [-2, 2]) { const lg = new THREE.Group(); lg.position.set(pcx - 2 + dz * 0, y, POOL.z1 - M.z + 1.4 + (dz > 0 ? 1.2 : 0)); g.add(lg); box(lg, 2.0, 0.25, 0.8, 0xffd54f, 0, 0.1, 0); box(lg, 0.5, 0.5, 0.8, 0xffd54f, -0.9, 0.3, 0); lg.visible = dz < 0; }
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), lam(0xff6fa8)); ball.position.set(pcx + 2, POOL.waterY + 0.2, pcz); g.add(ball);
  const pl = textSprite('🏊 Pool', 2.4, 0.6); pl.position.set(pcx, y + 2.2, pcz + pd / 2 + 1); g.add(pl);

  function sofa2(parent, yy) { for (const x of [-4, 4]) { box(parent, 3, 0.5, 1.1, 0x3fae7c, x, yy, 6); box(parent, 3, 0.8, 0.3, 0x3fae7c, x, yy + 0.3, 6.5); } }
  return { group: g, walls, wallMat, plates, water, ball };
}

// ---------------------------------------------------------------- everything together
export function buildTown(scene) {
  const colliders = [];
  const track = buildTrack(scene);
  // a few trees around the town for shade
  const tmat = lam(0x2f8f4a);
  const trees = new THREE.Group(); scene.add(trees);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + 0.2, rr = 1 + 0.18 * Math.sin(i * 5);
    const x = TRACK.x + Math.cos(a) * (TRACK.a + 16) * rr, z = TRACK.z + Math.sin(a) * (TRACK.b + 16) * rr;
    if (z > 150 + 0 && z > 232) continue;
    const gy = groundAt(x, z);
    const tg = new THREE.Group(); tg.position.set(x, gy, z); trees.add(tg);
    cyl(tg, 0.25, 0.35, 2.4, 0x7a5233, 0, 0, 0, 6);
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(1.6, 1), tmat); b.position.y = 3.6; tg.add(b);
    colliders.push({ x, z, r: 0.45 });
  }
  const A = buildHouse(scene, HOUSE_A, 0xfde7ef, 0xd9566e, colliders, 0xff9ab8);
  const B = buildHouse(scene, HOUSE_B, 0xe7f1fd, 0x4f7fd1, colliders, 0x8cb4ff);
  const Mn = buildMansion(scene, colliders);

  // bike stands (4 bikes each, one per player colour)
  const rackBikes = { karan: [], ishu: [], hariom: [], jaylakshmi: [] };
  BIKE_STANDS.forEach((st, si) => {
    const g = new THREE.Group(); g.position.set(st.x, groundAt(st.x, st.z), st.z); scene.add(g);
    box(g, 9, 0.12, 2.6, 0x8a6d4f, 0, 0, 0);
    box(g, 9, 0.1, 0.2, 0x555b6e, 0, 0.9, -1.1);
    const lab = textSprite('🚲 Bikes', 2.6, 0.7); lab.position.set(0, 2.4, -1.1); g.add(lab);
    WHOS.forEach((w, i) => {
      const bk = makeBike(BIKE_COLORS[w]);
      bk.group.position.set(-3.3 + i * 2.2, 0.12, 0); bk.group.rotation.y = Math.PI / 2 * 0 + (si ? 0.15 : -0.15);
      g.add(bk.group); rackBikes[w].push(bk.group);
    });
  });

  const api = {
    colliders, track, houses: [A, B], mansion: Mn,
    setRiding(who, on) { for (const b of rackBikes[who]) b.visible = !on; },
    // call every frame with the local player so the walls/ceilings you would look through disappear
    update(me, t) {
      const inM = inMansion(me.x, me.z) && me.y > MG - 0.6 && me.y < MFLOOR(3) + 2.5;
      Mn.wallMat.opacity += ((inM ? 0.18 : 1) - Mn.wallMat.opacity) * 0.2;
      Mn.wallMat.depthWrite = Mn.wallMat.opacity > 0.95;
      for (const p of Mn.plates) p.mesh.visible = !(inM && p.y > me.y + 2.2);
      for (const H of [A, B]) {
        const inside = H.inside(me.x, me.z, me.y);
        H.roof.visible = !inside;
        H.wallMat.opacity += ((inside ? 0.22 : 1) - H.wallMat.opacity) * 0.2;
        H.wallMat.depthWrite = H.wallMat.opacity > 0.95;
      }
      Mn.ball.position.y = POOL.waterY + 0.2 + Math.sin(t * 2) * 0.05;
      Mn.water.material.opacity = 0.7 + Math.sin(t * 1.3) * 0.03;
    },
  };
  void trackPos; void GAME_SPOT;
  return api;
}
