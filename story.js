// Chapter 1 cutscene: "The Moonflower Night". Hemant and Vishal arrive by plane, take Ishu and
// Jay Lakshmi away. The scene is driven by one clock value, so every phone shows the same moment.
import * as THREE from 'three';
import { makeAvatar, animateAvatar, showEmote } from './avatar.js';
import { KIDNAP_SPOT, KIDNAP_MS, groundAt } from './shared.js';

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const ease = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const B = KIDNAP_SPOT;
const PLANE_V = 14; // the runway runs along this line, south of the girls
const STOP_U = -8;  // where the plane stops
const DOOR = { u: STOP_U + 1, v: PLANE_V - 1.6 };

export const CAPTIONS = [
  [0.2, 3.6, '🌙 A quiet night in the flower garden…'],
  [3.6, 7.0, 'Ishu: These moonflowers are so beautiful!'],
  [7.0, 9.3, 'Jay Lakshmi: Wait… who is there?'],
  [9.3, 11.6, 'Hemant: Well, well. Two little flower pickers.'],
  [11.6, 13.4, 'Vishal: Boss wants them. Grab them!'],
  [13.4, 17.0, 'Ishu: Let us go!! KARAN! HARI OM!'],
  [19.2, 22.6, 'Hemant: Nobody will ever find our island.'],
  [22.6, 25.6, 'The plane vanishes into the night…'],
];

// camera keyframes: [time, position(u, height, v), look-at(u, height, v)]
const CAM = [
  [0, [22, 3.4, 7], [0, 1.3, 0]],
  [5, [13, 2.2, 5], [0, 1.3, 0]],
  [9, [9, 1.7, 3], [-1, 1.4, 0]],
  [11.5, [6, 1.8, 3.4], [-2, 1.3, 1]],
  [14, [3, 2.4, -6], [-4, 1.3, 7]],
  [17.5, [4, 2.8, 5], [-7, 1.6, 12]],
  [20, [10, 3.2, 6], [-9, 2, 14]],
];

function makePlane() {
  const g = new THREE.Group();
  const white = new THREE.MeshLambertMaterial({ color: 0xf1f1f1 });
  const red = new THREE.MeshLambertMaterial({ color: 0xd32f2f });
  const dark = new THREE.MeshLambertMaterial({ color: 0x24324a });
  const fus = new THREE.Mesh(new THREE.CapsuleGeometry(0.78, 5.0, 6, 14), white);
  fus.rotation.z = Math.PI / 2; g.add(fus);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.7, 14), red);
  band.rotation.z = Math.PI / 2; band.position.x = 0.4; g.add(band);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.14, 12.4), white);
  wing.position.set(0.5, -0.2, 0); g.add(wing);
  const wtipL = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.16, 0.5), red); wtipL.position.set(0.5, -0.2, -6.1); g.add(wtipL);
  const wtipR = wtipL.clone(); wtipR.position.z = 6.1; g.add(wtipR);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.9, 0.12), red); fin.position.set(-3.3, 1.0, 0); g.add(fin);
  const stab = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.1, 4), white); stab.position.set(-3.3, 0.25, 0); g.add(stab);
  const cock = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 8), dark); cock.scale.set(1.3, 0.8, 1); cock.position.set(1.4, 0.5, 0); g.add(cock);
  for (const sz of [-1, 1]) for (const x of [-0.6, 0.5]) {
    const w = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe9a8 }));
    w.position.set(x, 0.25, sz * 0.74); g.add(w);
  }
  for (const [x, z] of [[1.4, -0.9], [1.4, 0.9], [-2.8, 0]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.8, 5), dark); leg.position.set(x, -0.8, z); g.add(leg);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.18, 10), new THREE.MeshLambertMaterial({ color: 0x111111 }));
    wheel.rotation.x = Math.PI / 2; wheel.position.set(x, -1.15, z); g.add(wheel);
  }
  const prop = new THREE.Group(); prop.position.x = 3.55;
  prop.add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), red));
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.0, 0.28), dark); prop.add(blade);
  g.add(prop);
  const glow = (color, size, pos) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const c = cv.getContext('2d');
    const gr = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gr; c.fillRect(0, 0, 64, 64);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp.scale.set(size, size, 1); sp.position.set(...pos); g.add(sp); return sp;
  };
  const lights = {
    land: glow(0xfff4c2, 9, [4.4, 0, 0]),
    red: glow(0xff2a2a, 2.2, [0.5, -0.1, -6.3]),
    green: glow(0x33ff66, 2.2, [0.5, -0.1, 6.3]),
    strobe: glow(0xffffff, 3.2, [-3.6, 0.5, 0]),
  };
  return { group: g, prop, lights };
}

export function createStory(scene) {
  const cast = {
    ishu: makeAvatar('ishu', 'Ishu'),
    jay: makeAvatar('jaylakshmi', 'Jay Lakshmi'),
    hemant: makeAvatar('hemant', 'Hemant'),
    vishal: makeAvatar('vishal', 'Vishal'),
  };
  const plane = makePlane();
  const light = new THREE.PointLight(0xffd9a8, 40, 20, 2);
  const stage = new THREE.Group();
  stage.visible = false;
  for (const a of Object.values(cast)) stage.add(a.root);
  stage.add(plane.group, light);
  scene.add(stage);

  const S = {
    active: false,
    t: 0,
    caption: '',
    camera: { pos: new THREE.Vector3(), look: new THREE.Vector3() },
    done: false,
    onEnd: null,
    _getNow: null,
    _startAt: 0,
    _emoted: false,
    shake: 0,
  };

  const wx = (u) => B.x + u;
  const wz = (v) => B.z + v;
  const place = (av, u, v, ry, anim, dt, scale = 1) => {
    const x = wx(u), z = wz(v);
    av.root.position.set(x, groundAt(x, z), z);
    av.root.rotation.y = ry;
    av.root.scale.setScalar(scale);
    av.root.visible = scale > 0.02;
    animateAvatar(av, anim, dt);
  };

  function planeAt(t) {
    let u, alt = 0, pitch = 0, speed = 0;
    if (t < 7) { const s = t / 7; u = lerp(130, 8, s); alt = Math.max(0, (u - 8) * 0.18); pitch = -0.1; speed = 20; }
    else if (t < 10) { const s = (t - 7) / 3; u = lerp(8, STOP_U, 1 - (1 - s) * (1 - s)); speed = 20 * (1 - s); }
    else if (t < 20) { u = STOP_U; }
    else {
      const tp = t - 20;
      if (tp < 4) { u = STOP_U - 2.5 * tp * tp; speed = 5 * tp; }
      else { const tau = tp - 4, d = 20 * tau + 2.5 * tau * tau; u = STOP_U - 40 - d; alt = 0.36 * d; pitch = 0.3; speed = 20 + 5 * tau; }
    }
    return { u, alt, pitch, speed };
  }

  function update(dt) {
    if (!S.active) return;
    const t = Math.max(0, (S._getNow() - S._startAt) / 1000);
    S.t = t;
    if (t >= KIDNAP_MS / 1000) { stop(true); return; }

    // ---- plane
    const p = planeAt(t);
    const px = wx(p.u), pz = wz(PLANE_V);
    const py = Math.max(groundAt(px, pz) + 1.15 + p.alt, groundAt(px, pz) + (p.alt > 0 ? 3 : 1.15));
    plane.group.position.set(px, py, pz);
    plane.group.rotation.order = 'YZX';
    plane.group.rotation.set(0, Math.PI, p.pitch);
    plane.prop.rotation.x += dt * (t < 10 || t > 18 ? 45 : 14);
    plane.lights.red.visible = Math.floor(t * 1.6) % 2 === 0;
    plane.lights.green.visible = plane.lights.red.visible;
    plane.lights.strobe.visible = Math.floor(t * 3) % 6 === 0;

    // ---- the girls
    const G = [{ av: cast.ishu, v: -1.5 }, { av: cast.jay, v: 1.5 }];
    const walkT = clamp01((t - 10.8) / 6.4);
    const dx = DOOR.u - 0, dz = DOOR.v;
    const dirLen = Math.hypot(dx, dz);
    const ux = dx / dirLen, uz = dz / dirLen;
    const board = clamp01((t - 17.2) / 0.8);
    const walking = t > 10.8 && t < 17.2;
    const face = t < 8.2 ? Math.PI / 2 : Math.PI / 2 + (-Math.PI) * ease((t - 8.2) / 0.7);
    G.forEach((gx, i) => {
      const u = lerp(0, DOOR.u + (i ? 0.4 : -0.4), ease(walkT));
      const v = lerp(gx.v, DOOR.v + (i ? 0.7 : -0.7), ease(walkT));
      const ry = walking ? Math.atan2(ux, uz) : face;
      const anim = t < 8.2 ? 'idle' : walking ? 'walk' : 'scared';
      place(gx.av, u, v, ry, anim, dt, 1 - ease(board));
    });
    if (t >= 8.2 && !S._emoted) { S._emoted = true; showEmote(cast.ishu, '😨'); showEmote(cast.jay, '😨'); }

    // ---- the villains
    const approach = ease((t - 2.5) / 7);
    const V = [{ av: cast.hemant, u0: -26, v0: -3, su: -3.0, sv: -1.5, side: -1 }, { av: cast.vishal, u0: -26, v0: 4, su: -3.0, sv: 1.5, side: 1 }];
    V.forEach((vv, i) => {
      let u, v, ry, anim = 'idle';
      if (t < 2.5) { u = vv.u0; v = vv.v0; ry = Math.PI / 2; vv.av.root.visible = false; }
      else if (t < 10.8) {
        u = lerp(vv.u0, vv.su, approach); v = lerp(vv.v0, vv.sv, approach);
        ry = t < 9.5 ? Math.PI / 2 : Math.PI / 2 - 0.3 * i;
        anim = t < 9.5 ? 'walk' : 'idle';
      } else {
        // marching right behind the girls
        const gu = lerp(0, DOOR.u + (i ? 0.4 : -0.4), ease(walkT)), gv = lerp(i ? 1.5 : -1.5, DOOR.v + (i ? 0.7 : -0.7), ease(walkT));
        u = lerp(vv.su, gu - ux * 1.5, ease(clamp01((t - 10.8) / 1.5))) + (walking ? 0 : 0);
        v = lerp(vv.sv, gv - uz * 1.5 + vv.side * 0.6, ease(clamp01((t - 10.8) / 1.5)));
        if (walkT > 0) { u = gu - ux * 1.5; v = gv - uz * 1.5 + vv.side * 0.6; }
        ry = Math.atan2(ux, uz);
        anim = walking ? 'walk' : 'idle';
      }
      place(vv.av, u, v, ry, anim, dt, t >= 2.5 ? 1 - ease(board) : 0.001);
      if (t >= 2.5 && t < 2.6) vv.av.root.visible = true;
    });

    light.position.set(wx(-1), groundAt(wx(-1), wz(0)) + 3.2, wz(0) + (walkT > 0 ? lerp(0, 8, ease(walkT)) : 0));

    // ---- camera
    let k = 0;
    while (k < CAM.length - 2 && t > CAM[k + 1][0]) k++;
    const a = CAM[k], b = CAM[k + 1];
    const s = ease((t - a[0]) / (b[0] - a[0]));
    const gh = groundAt(B.x, B.z);
    const cu = lerp(a[1][0], b[1][0], s), ch = lerp(a[1][1], b[1][1], s), cv = lerp(a[1][2], b[1][2], s);
    const lu = lerp(a[2][0], b[2][0], s), lh = lerp(a[2][1], b[2][1], s), lv = lerp(a[2][2], b[2][2], s);
    let look = new THREE.Vector3(wx(lu), gh + lh, wz(lv));
    if (t >= 20) {
      // follow the plane while it leaves
      const follow = ease((t - 20) / 1.2);
      look = look.clone().lerp(new THREE.Vector3(px, py + 0.5, pz), follow);
    }
    const shake = S.shake;
    S.camera.pos.set(wx(cu) + Math.sin(t * 9) * 0.02 * shake, gh + ch + Math.sin(t * 7.3) * 0.02 * shake, wz(cv) + Math.cos(t * 8.1) * 0.02 * shake);
    S.camera.pos.y = Math.max(S.camera.pos.y, groundAt(S.camera.pos.x, S.camera.pos.z) + 0.8);
    S.camera.look.copy(look);

    // ---- captions
    let cap = '';
    for (const [t0, t1, text] of CAPTIONS) if (t >= t0 && t < t1) cap = text;
    S.caption = cap;
  }

  // startAt: the moment (in the same clock as getNow, milliseconds) the cutscene began
  function start(startAt, getNow, opts = {}) {
    S.active = true; S.done = false; S._emoted = false;
    S._startAt = startAt; S._getNow = getNow;
    S.shake = opts.shake || 0;
    S.onEnd = opts.onEnd || null;
    stage.visible = true;
    for (const a of Object.values(cast)) { a.root.visible = true; a.root.scale.setScalar(1); }
    update(0.016);
  }

  function stop(finished = false) {
    S.active = false;
    S.done = finished;
    S.caption = '';
    stage.visible = false;
    if (finished && S.onEnd) S.onEnd();
  }

  // For tests and screenshots: freeze the scene at a chosen second.
  function showAt(sec, shake = 0) {
    const fake = performance.now();
    start(fake - sec * 1000, () => fake, { shake });
  }

  Object.assign(S, { update, start, stop, showAt, cast, plane });
  return S;
}
