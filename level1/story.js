// Chapter 1 cutscene: "The Moonflower Night". Hemant and Vishal arrive by plane, take Ishu and
// Jay Lakshmi away. The scene is driven by one clock value, so every phone shows the same moment.
import * as THREE from 'three';
import { makeAvatar, animateAvatar, showEmote } from '../avatar.js';
import { KIDNAP_SPOT, KIDNAP_MS, groundAt, HOME, CELL, HOMEFLY_MS, homeArrival } from '../shared.js';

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
    karan: makeAvatar('karan', 'Karan'),
    hariom: makeAvatar('hariom', 'Hari Om'),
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
    kind: 'kidnap',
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

  // ------------------------------------------------------------ chapter 4: the flight home
  const HT = { board: 6.2, fly: 10, land: 27, landed: 33, out: 33.8, end: HOMEFLY_MS / 1000 };
  const GATE = { x: CELL.x, z: CELL.z + CELL.half + 0.5 };
  const RUNW = { z: GATE.z + 10, x0: GATE.x + 5 };               // the plane waits here on the island, nose to the east
  const DOOR_I = { x: RUNW.x0 + 0.6, z: RUNW.z - 1.8 };
  const TAKEOFF = { x: GATE.x + 52, z: RUNW.z };
  const LAND = { z: HOME.z + 16, xStop: HOME.x + 5, xAppr: HOME.x + 130 };
  const DOOR_H = { x: LAND.xStop + 1, z: LAND.z - 1.8 };
  const bez = (p0, p1, p2, p3, s) => {
    const k = 1 - s, a = k * k * k, b = 3 * k * k * s, c = 3 * k * s * s, d = s * s * s;
    return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
  };
  const P0 = [TAKEOFF.x, TAKEOFF.z], P3 = [LAND.xAppr, LAND.z];
  const P1 = [P0[0] + 160, P0[1] - 20], P2 = [P3[0] + 320, P3[1] + 10];
  const FLY_ALT0 = 14, FLY_ARC = 110;
  const HOME_CAPS = [
    [0.3, 3.0, 'The gate is open! Ishu: KARAN! HARI OM! 🥹'],
    [3.0, 6.0, 'Jay Lakshmi: Let us go home. Please, take us home!'],
    [6.4, 10, 'Karan: Hold on tight everyone! ✈️'],
    [10.5, 17, 'Hari Om: Look at that sea… we are really leaving it behind.'],
    [17, 24, 'Ishu: Thank you for coming for us. 💕'],
    [24, 29, 'Jay Lakshmi: I can see our home! 🏠'],
    [29, 33.5, 'The plane lands softly in front of the house…'],
    [34.5, 40, 'Karan, Ishu, Hari Om and Jay Lakshmi: Home sweet home! 🏠💕'],
  ];
  const _fwd = new THREE.Vector3();
  const home = { px: 0, pz: 0, py: 0, heading: 0, prevX: 0, prevZ: 0, smoothH: 0, init: false };

  function planeHome(t) {
    let x, z, alt = 0, pitch = 0, ground = true;
    if (t < HT.board) { x = RUNW.x0; z = RUNW.z; }
    else if (t < HT.fly) {
      const s = (t - HT.board) / (HT.fly - HT.board);                // takeoff run
      x = lerp(RUNW.x0, TAKEOFF.x, s * s); z = RUNW.z;
      if (s > 0.55) { alt = (s - 0.55) / 0.45 * FLY_ALT0; pitch = 0.26; ground = false; }
    } else if (t < HT.land) {
      const s = (t - HT.fly) / (HT.land - HT.fly);
      [x, z] = bez(P0, P1, P2, P3, s);
      alt = FLY_ALT0 + FLY_ARC * Math.sin(Math.PI * s) ** 0.9;
      pitch = Math.cos(Math.PI * s) * 0.12; ground = false;
    } else if (t < HT.landed) {
      const s = (t - HT.land) / (HT.landed - HT.land);
      const e = 1 - (1 - s) * (1 - s);
      x = lerp(LAND.xAppr, LAND.xStop, e); z = LAND.z;
      alt = FLY_ALT0 * Math.max(0, 1 - s / 0.7); pitch = s < 0.7 ? -0.08 : 0; ground = alt <= 0;
    } else { x = LAND.xStop; z = LAND.z; }
    return { x, z, alt, pitch, ground };
  }

  function updateHome(dt, t) {
    const p = planeHome(t);
    const gy = groundAt(p.x, p.z);
    const py = p.alt > 0 ? gy + 1.15 + p.alt : gy + 1.15;
    // heading follows the direction of travel
    if (!home.init) { home.init = true; home.prevX = p.x; home.prevZ = p.z; home.smoothH = 0; }
    const mx = p.x - home.prevX, mz = p.z - home.prevZ;
    if (Math.hypot(mx, mz) > 0.02) { const target = Math.atan2(-mz, mx); let d = target - home.smoothH; d = Math.atan2(Math.sin(d), Math.cos(d)); home.smoothH += d * Math.min(1, dt * 5); }
    const turn = Math.atan2(Math.sin(home.smoothH - (home.lastH ?? home.smoothH)), Math.cos(home.smoothH - (home.lastH ?? home.smoothH)));
    home.lastH = home.smoothH;
    home.prevX = p.x; home.prevZ = p.z;
    plane.group.position.set(p.x, py, p.z);
    plane.group.rotation.order = 'YZX';
    plane.group.rotation.set(p.alt > 0 ? -Math.max(-0.5, Math.min(0.5, turn * 6)) : 0, home.smoothH, p.pitch);
    plane.prop.rotation.x += dt * (t > HT.board && t < HT.land + 5 ? 45 : 14);
    plane.lights.red.visible = plane.lights.green.visible = Math.floor(t * 1.6) % 2 === 0;
    plane.lights.strobe.visible = Math.floor(t * 3) % 6 === 0;
    light.position.set(p.x, py + 3, p.z);

    // ---- the four friends
    const at = (av, x, z, ry, anim, scale) => {
      av.root.position.set(x, groundAt(x, z), z); av.root.rotation.y = ry; av.root.scale.setScalar(scale);
      av.root.visible = scale > 0.02; animateAvatar(av, anim, dt);
    };
    cast.hemant.root.visible = false; cast.vishal.root.visible = false;
    const names = ['karan', 'hariom', 'ishu', 'jay'];
    const key = { karan: 'karan', hariom: 'hariom', ishu: 'ishu', jay: 'jaylakshmi' };
    const meet = { karan: [-1.5, 3.2], hariom: [1.5, 3.2], ishu: [-0.9, 1.4], jay: [0.9, 1.4] };
    if (t < HT.board) {
      const walk = clamp01((t - 3.0) / 2.6), run = ease(clamp01((t - 0.4) / 2.2));
      const board = ease(clamp01((t - 5.6) / 0.6));
      names.forEach((n, i) => {
        const av = cast[n], girl = n === 'ishu' || n === 'jay';
        const slot = [-1.2, 1.2, -0.4, 0.4][i];
        const mx0 = GATE.x + meet[n][0], mz0 = GATE.z + meet[n][1];
        let x, z, ry, anim;
        if (girl && t < 3.0) { const sx = GATE.x + (n === 'ishu' ? -1.2 : 1.2), sz = GATE.z - 4; x = lerp(sx, mx0, run); z = lerp(sz, mz0, run); ry = 0; anim = run < 1 ? 'run' : 'idle'; }
        else if (t < 3.0) { x = mx0; z = mz0; ry = Math.PI; anim = 'idle'; }
        else { const tx = DOOR_I.x + slot * 0.6, tz = DOOR_I.z - 0.6 - Math.abs(slot); x = lerp(mx0, tx, ease(walk)); z = lerp(mz0, tz, ease(walk)); ry = Math.atan2(tx - mx0, tz - mz0); anim = walk < 1 ? 'walk' : 'idle'; }
        at(av, x, z, ry, anim, 1 - board);
      });
      if (t > 2.4 && !S._emoted) { S._emoted = true; showEmote(cast.ishu, '❤️'); showEmote(cast.karan, '🥰'); }
    } else if (t < HT.out) {
      for (const n of names) cast[n].root.visible = false;
    } else {
      const out = ease(clamp01((t - HT.out) / 0.7)), walk = ease(clamp01((t - 34.8) / 4.2));
      names.forEach((n, i) => {
        const a = homeArrival(key[n]);
        const sx = DOOR_H.x + (i - 1.5) * 0.35, sz = DOOR_H.z;
        const x = lerp(sx, a.x, walk), z = lerp(sz, a.z, walk);
        const ry = walk < 1 ? Math.atan2(a.x - sx, a.z - sz) : 0;
        at(cast[n], x, z, ry, walk > 0 && walk < 1 ? 'walk' : 'idle', out);
      });
      if (t > 39 && !S._emoted2) { S._emoted2 = true; for (const n of names) showEmote(cast[n], '❤️'); }
    }

    // ---- camera
    const cp = S.camera.pos, cl = S.camera.look;
    const gh = (x, z) => groundAt(x, z);
    const above = (x, z, h) => Math.max(h, gh(x, z) + 1.2);
    if (t < HT.board) {
      const k = t / HT.board;
      const x = GATE.x + lerp(14, 11, k), z = GATE.z + lerp(-3, 5, k);
      cp.set(x, above(x, z, gh(x, z) + 2.4), z);
      cl.set(lerp(GATE.x + 1, DOOR_I.x - 1, ease(k)), gh(GATE.x, GATE.z) + 1.4, lerp(GATE.z + 3, DOOR_I.z, ease(k)));
    } else if (t < HT.fly) {
      const x = RUNW.x0 + 22, z = RUNW.z - 14;
      cp.set(x, above(x, z, gh(x, z) + 3), z);
      cl.set(p.x, py + 0.6, p.z);
    } else if (t < HT.land + 2) {
      _fwd.set(Math.cos(home.smoothH), 0, -Math.sin(home.smoothH));
      const s = Math.min(1, (t - HT.fly) / (HT.land - HT.fly));
      const side = Math.sin(s * 4.5);                                  // slowly swings round the plane
      const back = lerp(15, 20, Math.abs(side)), sidew = side * 12;
      cp.set(p.x - _fwd.x * back - _fwd.z * sidew, py + 4.5 + 2 * Math.cos(s * 3), p.z - _fwd.z * back + _fwd.x * sidew);
      cl.set(p.x, py + 0.4, p.z);
    } else if (t < HT.landed) {
      const x = HOME.x + 14, z = HOME.z + 29;
      cp.set(x, above(x, z, gh(x, z) + 2.2), z);
      cl.set(p.x, py + 0.4, p.z);
    } else {
      const k = clamp01((t - HT.landed) / (HT.end - HT.landed));
      const x = HOME.x + lerp(15, 9, k), z = HOME.z + lerp(27, 24, k);
      cp.set(x, above(x, z, gh(x, z) + 1.9), z);
      cl.set(lerp(DOOR_H.x, HOME.x, ease(k)), gh(HOME.x, HOME.z) + 1.3, lerp(DOOR_H.z, HOME.z + 8.5, ease(k)));
    }
    let cap = '';
    for (const [t0, t1, text] of HOME_CAPS) if (t >= t0 && t < t1) cap = text;
    S.caption = cap;
  }

  function update(dt) {
    if (!S.active) return;
    const t = Math.max(0, (S._getNow() - S._startAt) / 1000);
    S.t = t;
    if (S.kind === 'home') {
      if (t >= HOMEFLY_MS / 1000) { stop(true); return; }
      updateHome(dt, t);
      return;
    }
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
    S.active = true; S.done = false; S._emoted = false; S._emoted2 = false;
    S.kind = opts.kind || 'kidnap';
    home.init = false; home.lastH = undefined;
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
  function showAt(sec, shake = 0, kind = 'kidnap') {
    const fake = performance.now();
    start(fake - sec * 1000, () => fake, { shake, kind });
  }

  Object.assign(S, { update, start, stop, showAt, cast, plane });
  return S;
}
