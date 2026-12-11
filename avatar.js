// Our characters: people with realistic proportions built from simple shapes (no model files to download).
// Karan, Ishu, Hari Om and Jay Lakshmi are the players; Hemant, Vishal and the guards are the villains' side.
import * as THREE from 'three';

const std = (color, rough = 0.85) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 });
const SKIN = 0xefc19b;
const SKIN_DARK = 0xc48a60;

// How each person looks. long = long sleeves, skirt = girls wear a skirt.
const LOOKS = {
  karan:      { g: 'm', shirt: 0x4f9bd9, pants: 0x34405f, hair: 0x2a1c15, shoe: 0xf2f2f2, label: '#3b82c4', style: 'tuft', belt: 0x2a2018 },
  ishu:       { g: 'f', shirt: 0xff8fb8, pants: SKIN,     hair: 0x38201a, shoe: 0xffd1e3, label: '#e0559a', style: 'ponytail', skirt: true },
  hariom:     { g: 'm', shirt: 0xf08a2c, pants: 0xe9dfc8, hair: 0x15100d, shoe: 0x7a4e32, label: '#d9741a', style: 'side', tilak: true, skin: SKIN_DARK, belt: 0x4a3524 },
  jaylakshmi: { g: 'f', shirt: 0x24b3a2, pants: SKIN,     hair: 0x1d110b, shoe: 0xffe0a8, label: '#12998a', style: 'bun', bindi: true, skirt: true },
  hemant:     { g: 'm', shirt: 0x1d1d25, pants: 0x2b2b36, hair: 0x101010, shoe: 0x111111, label: '#d32f2f', style: 'cap', shades: true, skin: SKIN_DARK, long: true, belt: 0x0a0a0a },
  vishal:     { g: 'm', shirt: 0x4a2f63, pants: 0x1d1d25, hair: 0x101010, shoe: 0x222222, label: '#b71c1c', style: 'beanie', shades: true, long: true, belt: 0x0a0a0a },
  guard:      { g: 'm', shirt: 0x4d6b3a, pants: 0x2f3b2a, hair: 0x15100d, shoe: 0x141414, label: '#5b7a3a', style: 'cap', shades: true, long: true, belt: 0x141414 },
};
export const LABEL_COLORS = Object.fromEntries(Object.entries(LOOKS).map(([k, v]) => [k, v.label]));

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function labelSprite(text, color) {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 72;
  const g = cv.getContext('2d');
  g.fillStyle = 'rgba(255,255,255,0.9)';
  roundRect(g, 6, 6, 244, 60, 30);
  g.fill();
  g.fillStyle = color;
  g.font = 'bold 32px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 128, 38, 230);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(1.5, 0.42, 1);
  sp.renderOrder = 10;
  return sp;
}

const emojiCache = new Map();
function emojiTexture(e) {
  if (emojiCache.has(e)) return emojiCache.get(e);
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  g.fillStyle = 'rgba(255,255,255,0.92)';
  g.beginPath(); g.arc(64, 62, 54, 0, Math.PI * 2); g.fill();
  g.font = '70px system-ui, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(e, 64, 68);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  emojiCache.set(e, tex);
  return tex;
}

// A capsule that hangs down from its pivot (the top of the capsule sits at the pivot).
function hang(r, len, mat) {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 5, 12), mat);
  m.position.y = -(len / 2 + r);
  return m;
}
const lathe = (pts, seg = 22) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

export function makeAvatar(who, displayName) {
  const look = LOOKS[who] || LOOKS.karan;
  const isM = look.g === 'm';
  const S = isM ? 1 : 0.94; // women are a little shorter
  const HIP = 0.95; // hip height before scaling
  const root = new THREE.Group();
  const rig = new THREE.Group(); // pivots around the hips
  rig.scale.setScalar(S);
  rig.position.y = HIP * S;
  root.add(rig);

  const skin = std(look.skin || SKIN, 0.6);
  const shirt = std(look.shirt, 0.9);
  const pants = std(look.pants, 0.9);
  const hair = std(look.hair, 0.55);
  const shoe = std(look.shoe, 0.7);
  const sleeve = look.long ? shirt : skin;

  // ---- legs: thigh, knee, shin, shoe
  const mkLeg = (x) => {
    const leg = new THREE.Group(); leg.position.set(x, 0, 0);
    leg.add(hang(0.088, 0.29, look.skirt ? skin : pants));
    const knee = new THREE.Group(); knee.position.y = -0.45; leg.add(knee);
    knee.add(hang(0.065, 0.32, look.skirt ? skin : pants));
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.068, 14, 10), shoe);
    s.scale.set(0.95, 0.8, 2.1); s.position.set(0, -0.455, 0.045); knee.add(s);
    rig.add(leg);
    return { leg, knee };
  };
  const L1 = mkLeg(-0.1), L2 = mkLeg(0.1);

  // ---- hips, torso, neck
  const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), look.skirt ? shirt : pants);
  pelvis.scale.set(isM ? 1 : 1.08, 0.72, 0.68); pelvis.position.y = 0.0; rig.add(pelvis);
  const torsoPts = isM
    ? [[0.15, -0.04], [0.158, 0.04], [0.152, 0.16], [0.165, 0.27], [0.19, 0.37], [0.197, 0.44], [0.15, 0.5], [0.062, 0.545]]
    : [[0.14, -0.04], [0.15, 0.04], [0.124, 0.16], [0.148, 0.27], [0.158, 0.37], [0.165, 0.44], [0.13, 0.5], [0.055, 0.545]];
  const torso = new THREE.Mesh(lathe(torsoPts), shirt);
  torso.scale.set(1.06, 1, isM ? 0.7 : 0.66);
  rig.add(torso);
  if (look.belt) {
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.153, 0.014, 6, 24), std(look.belt, 0.6));
    belt.rotation.x = Math.PI / 2; belt.scale.set(1, 0.62, 1); belt.position.y = 0.045; rig.add(belt);
  }
  if (look.skirt) {
    const sk = new THREE.Mesh(lathe([[0.14, 0.05], [0.17, -0.08], [0.205, -0.26], [0.225, -0.4]], 28), shirt);
    sk.material = shirt.clone(); sk.material.side = THREE.DoubleSide;
    sk.scale.z = 0.82; rig.add(sk);
  }
  // collar / neckline
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.014, 6, 16), shirt);
  collar.rotation.x = Math.PI / 2; collar.position.y = 0.535; rig.add(collar);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.057, 0.1, 12), skin);
  neck.position.y = 0.58; rig.add(neck);

  // ---- arms: shoulder, upper arm, elbow, forearm, hand
  const mkArm = (sx) => {
    const arm = new THREE.Group(); arm.position.set(sx * (isM ? 0.225 : 0.195), 0.465, 0);
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 10), shirt);
    arm.add(shoulder);
    arm.add(hang(0.05, 0.22, look.long ? shirt : skin));
    if (!look.long) { const sl = hang(0.058, 0.08, shirt); arm.add(sl); }
    const elbow = new THREE.Group(); elbow.position.y = -0.31; arm.add(elbow);
    elbow.add(hang(0.043, 0.2, sleeve));
    const hand = new THREE.Group(); hand.position.y = -0.285; elbow.add(hand);
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), skin);
    palm.scale.set(0.8, 1.2, 0.66); palm.position.y = -0.03; hand.add(palm);
    rig.add(arm);
    return { arm, elbow, hand };
  };
  const A1 = mkArm(-1), A2 = mkArm(1);

  // ---- head
  const head = new THREE.Group();
  head.position.y = 0.69;
  rig.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.095, 28, 20), skin);
  skull.scale.set(0.86, 1.2, 1.06); head.add(skull);
  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.07, 20, 14), skin);
  jaw.scale.set(isM ? 0.98 : 0.9, 0.85, 1); jaw.position.set(0, -0.068, 0.012); head.add(jaw);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), skin);
  nose.scale.set(0.8, 1.3, 1.5); nose.position.set(0, -0.012, 0.098); head.add(nose);
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), skin);
    ear.scale.set(0.45, 1, 0.8); ear.position.set(sx * 0.082, -0.006, -0.002); head.add(ear);
  }

  // hair (a cap hugging the skull plus style pieces)
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.1, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.3), hair);
  cap.scale.set(0.89, 1.22, 1.1); cap.position.set(0, 0.004, -0.008);
  const back = new THREE.Mesh(new THREE.SphereGeometry(0.104, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.64), hair);
  back.scale.set(0.9, 1.12, 0.98); back.position.set(0, 0.0, -0.02);
  switch (look.style) {
    case 'ponytail': {
      head.add(cap, back);
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.01, 6, 12), std(0xff6fa8, 0.5));
      tie.position.set(0, 0.02, -0.108); tie.rotation.x = 0.4; head.add(tie);
      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.27, 5, 10), hair);
      tail.position.set(0, -0.12, -0.14); tail.rotation.x = 0.28; tail.scale.set(1.2, 1, 0.9); head.add(tail);
      const fringe = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), hair);
      fringe.scale.set(1.3, 0.55, 0.6); fringe.position.set(0.012, 0.085, 0.075); fringe.rotation.z = -0.15; head.add(fringe);
      const clip = new THREE.Group();
      const petal = std(0xff6fa8, 0.5);
      for (let i = 0; i < 5; i++) {
        const p = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6), petal);
        const a = (i / 5) * Math.PI * 2; p.position.set(Math.cos(a) * 0.017, Math.sin(a) * 0.017, 0); clip.add(p);
      }
      clip.add(new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), std(0xffe066, 0.5)));
      clip.position.set(0.075, 0.06, 0.07); clip.rotation.y = 0.9; head.add(clip);
      break;
    }
    case 'bun': {
      head.add(cap, back);
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.052, 14, 10), hair);
      bun.position.set(0, 0.108, -0.085); head.add(bun);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.009, 6, 16), std(0xffd54f, 0.4));
      band.position.set(0, 0.09, -0.078); band.rotation.x = Math.PI / 2 - 0.35; head.add(band);
      const fringe = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), hair);
      fringe.scale.set(1.35, 0.5, 0.6); fringe.position.set(0, 0.088, 0.07); head.add(fringe);
      for (let i = 0; i < 5; i++) { // jasmine flowers around the bun
        const f = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6), std(0xffffff, 0.5));
        const a = (i / 5) * Math.PI * 2; f.position.set(Math.cos(a) * 0.06, 0.1 + Math.sin(a) * 0.01, -0.085 + Math.sin(a) * 0.06); head.add(f);
      }
      break;
    }
    case 'side': {
      head.add(cap, back);
      const sweep = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), hair);
      sweep.scale.set(1.5, 0.6, 0.8); sweep.position.set(-0.03, 0.09, 0.062); sweep.rotation.z = 0.3; head.add(sweep);
      break;
    }
    case 'cap': {
      head.add(back);
      const capMat = std(0x16161c, 0.7);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.103, 26, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), capMat);
      dome.scale.set(0.9, 1.1, 1.1); dome.position.set(0, 0.032, -0.004); head.add(dome);
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.012, 0.085), capMat);
      brim.position.set(0, 0.038, 0.115); brim.rotation.x = 0.1; head.add(brim);
      break;
    }
    case 'beanie': {
      head.add(back);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.106, 26, 16, 0, Math.PI * 2, 0, Math.PI * 0.52), std(0x8e2b2b, 0.95));
      dome.scale.set(0.92, 1.18, 1.12); dome.position.set(0, 0.02, -0.004); head.add(dome);
      const roll = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.014, 8, 26), std(0x6d1f1f, 0.95));
      roll.scale.set(0.92, 1.12, 1); roll.position.set(0, 0.026, -0.004); roll.rotation.x = Math.PI / 2 + 0.08; head.add(roll);
      break;
    }
    default: { // 'tuft' (short, messy)
      head.add(cap, back);
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), hair);
      tuft.scale.set(1.5, 0.7, 1); tuft.position.set(0.028, 0.105, 0.065); tuft.rotation.z = -0.25; head.add(tuft);
      const tuft2 = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), hair);
      tuft2.scale.set(1.2, 0.8, 1); tuft2.position.set(-0.035, 0.108, 0.04); head.add(tuft2);
    }
  }

  // face: eyes (white + iris), brows, mouth
  const eyes = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xfafafa, roughness: 0.3 });
  const iris = new THREE.MeshBasicMaterial({ color: look.g === 'f' ? 0x3a2418 : 0x2a1a12 });
  for (const sx of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.SphereGeometry(0.0165, 12, 10), white);
    w.scale.set(1.25, 0.85, 0.55); w.position.set(sx * 0.034, 0.022, 0.084); eyes.add(w);
    const ir = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 10, 8), iris);
    ir.scale.set(1, 1, 0.5); ir.position.set(sx * 0.034, 0.022, 0.0925); eyes.add(ir);
    const sh = new THREE.Mesh(new THREE.SphereGeometry(0.0028, 6, 5), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    sh.position.set(sx * 0.034 + 0.003, 0.0255, 0.097); eyes.add(sh);
  }
  if (!look.shades) head.add(eyes);
  else {
    const shades = new THREE.Mesh(new THREE.BoxGeometry(0.152, 0.03, 0.03), new THREE.MeshStandardMaterial({ color: 0x07070a, roughness: 0.2, metalness: 0.4 }));
    shades.position.set(0, 0.024, 0.088); head.add(shades);
  }
  for (const sx of [-1, 1]) {
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.004, 0.03, 3, 6), hair);
    brow.rotation.z = Math.PI / 2 + sx * 0.12; brow.position.set(sx * 0.034, 0.05, 0.088); head.add(brow);
  }
  const lips = new THREE.Mesh(new THREE.SphereGeometry(0.02, 12, 8), new THREE.MeshStandardMaterial({ color: isM ? 0xb0575c : 0xc6475f, roughness: 0.4 }));
  lips.scale.set(1.3, 0.34, 0.5); lips.position.set(0, -0.058, 0.09); head.add(lips);
  if (!isM) {
    for (const sx of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff8fa3, transparent: true, opacity: 0.28 }));
      b.scale.set(1.2, 0.7, 0.3); b.position.set(sx * 0.052, -0.022, 0.082); b.rotation.y = sx * 0.6; head.add(b);
    }
  }
  if (look.tilak) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.034, 0.006), new THREE.MeshBasicMaterial({ color: 0xe53935 }));
    t.position.set(0, 0.072, 0.1); head.add(t);
  }
  if (look.bindi) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 8, 6), new THREE.MeshBasicMaterial({ color: 0xd81b60 }));
    b.position.set(0, 0.062, 0.1); head.add(b);
  }

  // every body part throws a real shadow when shadows are on
  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });

  // soft blob shadow (always there, cheap)
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 18),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18, depthWrite: false })
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.05;
  root.add(blob);

  const height = 1.78 * S;
  const label = labelSprite(displayName || who, look.label);
  label.position.y = height + 0.28;
  root.add(label);

  const bubble = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
  bubble.scale.set(0.8, 0.8, 1);
  bubble.position.y = height + 0.85;
  bubble.visible = false;
  bubble.renderOrder = 11;
  root.add(bubble);

  return {
    root, rig, head, legL: L1.leg, legR: L2.leg, kneeL: L1.knee, kneeR: L2.knee,
    armL: A1.arm, armR: A2.arm, elbowL: A1.elbow, elbowR: A2.elbow, handR: A2.hand,
    eyes, bubble, label, who, hip: HIP * S, bubbleY: height + 0.85,
    time: 0, phase: 0, blinkIn: 2 + Math.random() * 2, blink: 0, bubbleT: 0,
    pose: { lL: 0, lR: 0, aL: 0, aR: 0, lean: 0, y: 0, aZ: 0.05, kL: 0, kR: 0, eL: 0, eR: 0, twist: 0 },
  };
}

// A toy-like blaster held in the right hand. It can be shown or hidden on any avatar.
export function addGun(av) {
  if (av.gun) return av.gun;
  const g = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.5, metalness: 0.3 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.085, 0.3), dark); body.position.set(0, 0.02, 0.08); g.add(body);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.22, 8), new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.4, metalness: 0.5 }));
  barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.035, 0.3); g.add(barrel);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.1, 0.045), dark); grip.position.set(0, -0.045, -0.02); grip.rotation.x = 0.25; g.add(grip);
  g.rotation.x = Math.PI / 2; // the barrel points along the forearm
  g.position.set(0, -0.04, 0.0);
  g.visible = false;
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  (av.handR || av.root).add(g);
  av.gun = g;
  return g;
}

export function showEmote(av, emoji) {
  av.bubble.material.map = emojiTexture(emoji);
  av.bubble.material.needsUpdate = true;
  av.bubble.visible = true;
  av.bubbleT = 3.2;
}

// anim: 'idle' | 'walk' | 'run' | 'swim' | 'jump' | 'sit' | 'scared'
export function animateAvatar(av, anim, dt) {
  av.time += dt;
  const speed = anim === 'run' ? 11 : anim === 'walk' ? 7.5 : anim === 'swim' ? 4.5 : 0;
  av.phase += dt * speed;
  const sw = Math.sin(av.phase), cw = Math.cos(av.phase);
  const breathe = Math.sin(av.time * 1.8) * 0.012;
  const T = { lL: 0, lR: 0, aL: 0, aR: 0, lean: 0, y: 0, aZ: 0.05 + breathe, kL: 0, kR: 0, eL: -0.12, eR: -0.12, twist: 0 };
  let bob = 0;

  switch (anim) {
    case 'walk':
      T.lL = sw * 0.55; T.lR = -sw * 0.55; T.aL = -sw * 0.5; T.aR = sw * 0.5;
      T.kL = Math.max(0, -cw) * 0.8; T.kR = Math.max(0, cw) * 0.8; T.eL = -0.25; T.eR = -0.25;
      T.twist = sw * 0.1; bob = Math.abs(sw) * 0.025;
      break;
    case 'run':
      T.lL = sw * 0.95; T.lR = -sw * 0.95; T.aL = -sw * 1.0; T.aR = sw * 1.0;
      T.kL = Math.max(0, -cw) * 1.5 + 0.15; T.kR = Math.max(0, cw) * 1.5 + 0.15; T.eL = -1.2; T.eR = -1.2;
      T.lean = 0.2; T.twist = sw * 0.2; bob = Math.abs(sw) * 0.06;
      break;
    case 'jump':
      T.lL = -0.5; T.lR = 0.3; T.kL = 0.7; T.kR = 0.9; T.aL = -2.5; T.aR = -2.5; T.aZ = 0.4; T.eL = -0.3; T.eR = -0.3;
      break;
    case 'swim':
      T.lean = 1.15; T.y = -0.05;
      T.aL = -1.9 + Math.sin(av.phase) * 1.1; T.aR = -1.9 + Math.sin(av.phase + Math.PI) * 1.1; T.eL = -0.4; T.eR = -0.4;
      T.lL = Math.sin(av.phase * 2) * 0.3; T.lR = -Math.sin(av.phase * 2) * 0.3; T.kL = 0.25; T.kR = 0.25; T.aZ = 0.2;
      break;
    case 'sit':
      T.y = -0.46; T.lL = -1.5; T.lR = -1.5; T.kL = 1.5; T.kR = 1.5; T.aL = -0.6; T.aR = -0.6; T.eL = -0.9; T.eR = -0.9; T.aZ = 0.12;
      break;
    case 'scared': // hands up near the face, trembling
      T.aL = -2.2 + Math.sin(av.time * 30) * 0.05; T.aR = -2.2 + Math.sin(av.time * 30 + 1) * 0.05; T.eL = -1.5; T.eR = -1.5; T.aZ = 0.4; T.lL = 0.1; T.lR = -0.1; T.kL = 0.2; T.kR = 0.2;
      break;
    default:
      break;
  }
  // holding a blaster: the right arm points forward
  if (av.gun && av.gun.visible && anim !== 'sit' && anim !== 'swim' && anim !== 'scared') { T.aR = -1.4 + (anim === 'run' ? -sw * 0.1 : 0); T.eR = -0.2; T.aZ = 0.02; }

  const k = Math.min(1, dt * 14);
  const P = av.pose;
  for (const key of Object.keys(T)) P[key] += (T[key] - P[key]) * k;

  av.legL.rotation.x = P.lL;
  av.legR.rotation.x = P.lR;
  av.kneeL.rotation.x = P.kL;
  av.kneeR.rotation.x = P.kR;
  av.armL.rotation.x = P.aL;
  av.armR.rotation.x = P.aR;
  av.elbowL.rotation.x = P.eL;
  av.elbowR.rotation.x = P.eR;
  av.armL.rotation.z = -P.aZ;
  av.armR.rotation.z = P.aZ;
  av.rig.rotation.x = P.lean;
  av.rig.rotation.y = P.twist;
  av.rig.position.y = av.hip + P.y + bob;
  av.head.rotation.x = -P.lean * 0.6; // keep looking forward while swimming
  av.head.rotation.y = -P.twist * 0.8;

  // blinking
  av.blinkIn -= dt;
  if (av.blinkIn <= 0) { av.blink = 0.12; av.blinkIn = 2.5 + Math.random() * 3; }
  if (av.blink > 0) av.blink -= dt;
  av.eyes.scale.y = av.blink > 0 ? 0.1 : 1;
  av.eyes.position.y = av.blink > 0 ? 0.022 * 0.9 : 0;

  // emote bubble
  if (av.bubbleT > 0) {
    av.bubbleT -= dt;
    av.bubble.position.y = av.bubbleY + Math.sin(av.time * 4) * 0.04 + (1 - Math.min(1, av.bubbleT)) * 0.1;
    if (av.bubbleT <= 0) av.bubble.visible = false;
  }
}
