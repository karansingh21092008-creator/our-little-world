// Our characters: small, cute people built from simple shapes (no model files to download).
// Karan, Ishu, Hari Om and Jay Lakshmi are the players; Hemant and Vishal are the villains.
import * as THREE from 'three';

const lam = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
const SKIN = 0xf4cba8;
const SKIN_DARK = 0xd9a77e;

// How each person looks.
const LOOKS = {
  karan:      { g: 'm', shirt: 0x5aa9e6, pants: 0x3d4a73, hair: 0x2b1d17, shoe: 0xffffff, label: '#3b82c4', style: 'tuft' },
  ishu:       { g: 'f', shirt: 0xff8fb8, pants: SKIN,     hair: 0x3b2118, shoe: 0xffd1e3, label: '#e0559a', style: 'ponytail' },
  hariom:     { g: 'm', shirt: 0xff9f43, pants: 0xf3ead7, hair: 0x15100d, shoe: 0x8a5a3c, label: '#d9741a', style: 'side', tilak: true, skin: SKIN_DARK },
  jaylakshmi: { g: 'f', shirt: 0x2bb8a8, pants: SKIN,     hair: 0x20120c, shoe: 0xffe0a8, label: '#12998a', style: 'bun', bindi: true },
  hemant:     { g: 'm', shirt: 0x1d1d25, pants: 0x2b2b36, hair: 0x101010, shoe: 0x111111, label: '#d32f2f', style: 'cap', shades: true, skin: SKIN_DARK },
  guard:      { g: 'm', shirt: 0x4f6b3a, pants: 0x2f3b2a, hair: 0x15100d, shoe: 0x111111, label: '#5b7a3a', style: 'cap', shades: true },
  guard:      { g: 'm', shirt: 0x4d6b3a, pants: 0x2f3b2a, hair: 0x15100d, shoe: 0x141414, label: '#5b7a3a', style: 'cap', shades: true },
  vishal:     { g: 'm', shirt: 0x4a2f63, pants: 0x1d1d25, hair: 0x101010, shoe: 0x222222, label: '#b71c1c', style: 'beanie', shades: true },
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

function limb(r, len, mat) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), mat);
  m.position.y = -(len / 2 + r);
  g.add(m);
  return g;
}

export function makeAvatar(who, displayName) {
  const look = LOOKS[who] || LOOKS.karan;
  const isM = look.g === 'm';
  const root = new THREE.Group();
  const rig = new THREE.Group(); // pivots around the hips
  rig.position.y = 0.62;
  root.add(rig);

  const skin = lam(look.skin || SKIN);
  const shirt = lam(look.shirt);
  const pants = lam(look.pants);
  const hair = lam(look.hair);
  const shoe = lam(look.shoe);

  // legs
  const legL = limb(0.09, 0.4, pants); legL.position.x = -0.11;
  const legR = limb(0.09, 0.4, pants); legR.position.x = 0.11;
  for (const leg of [legL, legR]) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), shoe);
    s.scale.set(1, 0.6, 1.5);
    s.position.set(0, -0.57, 0.04);
    leg.add(s);
    rig.add(leg);
  }

  // torso (+ skirt for the girls)
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.22, 4, 12), shirt);
  torso.position.y = 0.3;
  rig.add(torso);
  if (!isM) {
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.37, 0.36, 16), shirt);
    skirt.position.y = 0.08;
    rig.add(skirt);
  }

  // arms
  const armMat = isM ? shirt : skin;
  const armL = limb(0.065, 0.3, armMat); armL.position.set(-0.26, 0.5, 0);
  const armR = limb(0.065, 0.3, armMat); armR.position.set(0.26, 0.5, 0);
  for (const arm of [armL, armR]) {
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.066, 10, 8), skin);
    hand.position.y = -0.44;
    arm.add(hand);
    if (!isM) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), shirt);
      arm.add(puff);
    }
    rig.add(arm);
  }

  // head
  const head = new THREE.Group();
  head.position.y = 0.8;
  rig.add(head);
  head.add(new THREE.Mesh(new THREE.SphereGeometry(0.26, 24, 18), skin));

  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.285, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.42), hair);
  cap.position.set(0, 0.01, -0.012);
  const back = new THREE.Mesh(new THREE.SphereGeometry(isM ? 0.272 : 0.28, 20, 14), hair);
  back.scale.set(1, isM ? 0.95 : 1.05, 0.85);
  back.position.set(0, isM ? 0.01 : -0.01, -0.075);

  switch (look.style) {
    case 'ponytail': {
      head.add(cap, back);
      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.45, 4, 12), hair);
      tail.scale.set(1.1, 1, 0.7);
      tail.position.set(0, -0.1, -0.17);
      head.add(tail);
      const clip = new THREE.Group();
      const petal = lam(0xff6fa8);
      for (let i = 0; i < 5; i++) {
        const p = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), petal);
        const a = (i / 5) * Math.PI * 2;
        p.position.set(Math.cos(a) * 0.045, Math.sin(a) * 0.045, 0);
        clip.add(p);
      }
      clip.add(new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), lam(0xffe066)));
      clip.position.set(0.19, 0.12, 0.13);
      clip.rotation.y = 0.9;
      head.add(clip);
      break;
    }
    case 'bun': {
      head.add(cap, back);
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), hair);
      bun.position.set(0, 0.3, -0.1);
      head.add(bun);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.025, 6, 14), lam(0xffd54f));
      band.position.set(0, 0.22, -0.1);
      band.rotation.x = Math.PI / 2;
      head.add(band);
      // jasmine flowers in the hair
      for (let i = 0; i < 3; i++) {
        const f = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), lam(0xffffff));
        f.position.set(-0.17 + i * 0.05, 0.1 - i * 0.03, 0.16 - i * 0.02);
        head.add(f);
      }
      break;
    }
    case 'side': {
      head.add(cap, back);
      const sweep = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), hair);
      sweep.scale.set(1.6, 0.7, 1);
      sweep.position.set(-0.07, 0.2, 0.17);
      sweep.rotation.z = 0.35;
      head.add(sweep);
      break;
    }
    case 'cap': {
      head.add(back);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.29, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.46), lam(0x15151b));
      dome.position.set(0, 0.015, -0.01);
      head.add(dome);
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.025, 0.2), lam(0x15151b));
      brim.position.set(0, 0.1, 0.27);
      brim.rotation.x = 0.12;
      head.add(brim);
      break;
    }
    case 'beanie': {
      head.add(back);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.3, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), lam(0x8e2b2b));
      dome.position.set(0, 0.02, -0.01);
      head.add(dome);
      const roll = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.035, 8, 22), lam(0x6d1f1f));
      roll.position.set(0, 0.04, -0.005);
      roll.rotation.x = Math.PI / 2 + 0.1;
      head.add(roll);
      break;
    }
    default: { // 'tuft'
      head.add(cap, back);
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), hair);
      tuft.scale.set(1.4, 0.8, 1);
      tuft.position.set(0.06, 0.2, 0.2);
      head.add(tuft);
    }
  }

  // face
  const eyes = new THREE.Group();
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1d1420 });
  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), eyeMat);
    e.scale.set(1, 1.25, 0.6);
    e.position.set(sx * 0.09, 0, 0.238);
    eyes.add(e);
    const sh = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 5), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    sh.position.set(sx * 0.09 + 0.012, 0.016, 0.268);
    eyes.add(sh);
  }
  if (!look.shades) head.add(eyes);
  else {
    const shades = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.075, 0.07), new THREE.MeshBasicMaterial({ color: 0x050505 }));
    shades.position.set(0, 0.005, 0.235);
    head.add(shades);
    const dummy = new THREE.Group(); // keeps blinking code harmless
    head.add(dummy);
    eyes.scale.set(1, 1, 1);
  }
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.009, 6, 14, Math.PI), new THREE.MeshBasicMaterial({ color: 0xb5535f }));
  if (look.shades) { mouth.rotation.z = 0; mouth.position.set(0, -0.09, 0.245); mouth.scale.set(0.8, 0.5, 1); } // a flat smirk
  else { mouth.rotation.z = Math.PI; mouth.position.set(0, -0.075, 0.245); }
  head.add(mouth);
  const blushMat = new THREE.MeshBasicMaterial({ color: 0xff8fa3, transparent: true, opacity: 0.55 });
  if (!look.shades) {
    for (const sx of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), blushMat);
      b.scale.set(1.1, 0.65, 0.3);
      b.position.set(sx * 0.15, -0.055, 0.2);
      b.rotation.y = sx * 0.6;
      head.add(b);
    }
  }
  if (look.tilak) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.09, 0.02), new THREE.MeshBasicMaterial({ color: 0xe53935 }));
    t.position.set(0, 0.12, 0.255);
    head.add(t);
  }
  if (look.bindi) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), new THREE.MeshBasicMaterial({ color: 0xd81b60 }));
    b.position.set(0, 0.1, 0.258);
    head.add(b);
  }

  // soft blob shadow
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.45, 16),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.06;
  root.add(shadow);

  const label = labelSprite(displayName || who, look.label);
  label.position.y = 2.0;
  root.add(label);

  const bubble = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
  bubble.scale.set(0.8, 0.8, 1);
  bubble.position.y = 2.55;
  bubble.visible = false;
  bubble.renderOrder = 11;
  root.add(bubble);

  return {
    root, rig, head, legL, legR, armL, armR, eyes, bubble, label, who,
    time: 0, phase: 0, blinkIn: 2 + Math.random() * 2, blink: 0, bubbleT: 0,
    pose: { lL: 0, lR: 0, aL: 0, aR: 0, lean: 0, y: 0, aZ: 0.08 },
  };
}

// A toy-like blaster that can be shown or hidden on any avatar.
export function addGun(av) {
  if (av.gun) return av.gun;
  const g = new THREE.Group();
  const dark = new THREE.MeshLambertMaterial({ color: 0x2a2d33 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 0.55), dark); body.position.set(0, 0, 0.05); g.add(body);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.4, 6), new THREE.MeshLambertMaterial({ color: 0x6b7280 })); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.04, 0.45); g.add(barrel);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.22, 0.1), dark); grip.position.set(0, -0.17, -0.1); grip.rotation.x = 0.3; g.add(grip);
  g.position.set(0.33, 1.05, 0.38);
  g.visible = false;
  av.root.add(g);
  av.gun = g;
  return g;
}

export function showEmote(av, emoji) {
  av.bubble.material.map = emojiTexture(emoji);
  av.bubble.material.needsUpdate = true;
  av.bubble.visible = true;
  av.bubbleT = 3.2;
}

// anim: 'idle' | 'walk' | 'run' | 'swim' | 'jump' | 'sit' | 'carry' (arms up, used in cutscenes)
export function animateAvatar(av, anim, dt) {
  av.time += dt;
  const speed = anim === 'run' ? 11 : anim === 'walk' ? 7.5 : anim === 'swim' ? 4.5 : 0;
  av.phase += dt * speed;
  const sw = Math.sin(av.phase);
  const T = { lL: 0, lR: 0, aL: 0, aR: 0, lean: 0, y: 0, aZ: 0.08 + Math.sin(av.time * 2) * 0.02 };
  let bob = 0;

  switch (anim) {
    case 'walk':
      T.lL = sw * 0.7; T.lR = -sw * 0.7; T.aL = -sw * 0.6; T.aR = sw * 0.6; bob = Math.abs(sw) * 0.035;
      break;
    case 'run':
      T.lL = sw * 1.05; T.lR = -sw * 1.05; T.aL = -sw * 1.2 - 0.3; T.aR = sw * 1.2 - 0.3; T.lean = 0.2; bob = Math.abs(sw) * 0.07;
      break;
    case 'jump':
      T.lL = -0.5; T.lR = 0.35; T.aL = -2.6; T.aR = -2.6; T.aZ = 0.45;
      break;
    case 'swim':
      T.lean = 1.15; T.y = -0.05;
      T.aL = -1.7 + Math.sin(av.phase) * 1.2; T.aR = -1.7 + Math.sin(av.phase + Math.PI) * 1.2;
      T.lL = Math.sin(av.phase * 2) * 0.35; T.lR = -Math.sin(av.phase * 2) * 0.35; T.aZ = 0.2;
      break;
    case 'sit':
      T.y = -0.5; T.lL = -1.45; T.lR = -1.45; T.aL = -0.5; T.aR = -0.5; T.aZ = 0.15;
      break;
    case 'scared': // hands up near the face, trembling
      T.aL = -2.2 + Math.sin(av.time * 30) * 0.05; T.aR = -2.2 + Math.sin(av.time * 30 + 1) * 0.05; T.aZ = 0.5; T.lL = 0.1; T.lR = -0.1;
      break;
    default:
      break;
  }

  const k = Math.min(1, dt * 14);
  const P = av.pose;
  for (const key of Object.keys(T)) P[key] += (T[key] - P[key]) * k;

  av.legL.rotation.x = P.lL;
  av.legR.rotation.x = P.lR;
  av.armL.rotation.x = P.aL;
  av.armR.rotation.x = P.aR;
  av.armL.rotation.z = -P.aZ;
  av.armR.rotation.z = P.aZ;
  av.rig.rotation.x = P.lean;
  av.rig.position.y = 0.62 + P.y + bob;
  av.head.rotation.x = -P.lean * 0.6; // keep looking forward while swimming

  // blinking
  av.blinkIn -= dt;
  if (av.blinkIn <= 0) { av.blink = 0.12; av.blinkIn = 2.5 + Math.random() * 3; }
  if (av.blink > 0) av.blink -= dt;
  av.eyes.scale.y = av.blink > 0 ? 0.1 : 1;

  // emote bubble
  if (av.bubbleT > 0) {
    av.bubbleT -= dt;
    av.bubble.position.y = 2.55 + Math.sin(av.time * 4) * 0.04 + (1 - Math.min(1, av.bubbleT)) * 0.1;
    if (av.bubbleT <= 0) av.bubble.visible = false;
  }
}

// A toy-like blaster that an avatar can hold (shown in front of the body, pointing forward).
export function makeGun() {
  const g = new THREE.Group();
  const dark = new THREE.MeshLambertMaterial({ color: 0x2b2b33 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.5), dark); body.position.set(0, 0, 0.25); g.add(body);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.35, 6), new THREE.MeshLambertMaterial({ color: 0x555566 }));
  barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.03, 0.62); g.add(barrel);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.1), dark); grip.position.set(0, -0.14, 0.08); grip.rotation.x = 0.25; g.add(grip);
  g.position.set(0.28, 1.0, 0.3);
  return g;
}
