// Karan & Ishu: Our Little World - the game client (controls, physics, camera, UI, multiplayer).
import * as THREE from 'three';
import {
  NAMES, EMOTES, COLLECT_RADIUS, WATER_Y, WORLD_HALF, HOME, MISSIONS, ITEMS,
  heightAt, waterDepth, progressOf, spawnFor, hourAt, isNight, formatHour,
} from './shared.js';
import { makeAvatar, animateAvatar, showEmote } from './avatar.js';
import { buildWorld } from './world.js';
import { Net } from './net.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

// ------------------------------------------------------------------ renderer
const canvas = $('c');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch, powerPreference: 'high-performance' });
} catch (e) {
  document.querySelector('#lobby .card').insertAdjacentHTML('beforeend', '<p class="msg">Your browser could not start 3D graphics. Please try Chrome or Safari.</p>');
  throw e;
}
let quality = store.get('kiw-quality') || (isTouch ? 'low' : 'high');
function applyQuality() {
  const dpr = window.devicePixelRatio || 1;
  renderer.setPixelRatio(quality === 'high' ? Math.min(dpr, 2) : Math.min(dpr, 1.25));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  $('btnQuality').textContent = `Graphics: ${quality === 'high' ? 'High' : 'Battery saver'}`;
}
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 900);
function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  applyQuality();
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 250));
onResize();

const world = buildWorld(scene);

// ------------------------------------------------------------------ game state
const me = {
  who: null, x: HOME.x, y: 0, z: HOME.z + 11, ry: Math.PI, vy: 0, grounded: true, swimming: false, sitting: false,
  anim: 'idle', avatar: null,
};
const peer = { who: null, connected: false, avatar: null, tx: 0, ty: 0, tz: 0, try_: 0, anim: 'idle', has: false };
let game = { code: null, clock: null, offset: 0, inGame: false, hearts: 0 };
let worldState = { collected: {}, done: {}, hearts: 0 };
const collectCooldown = {};
const cam = { yaw: 0, pitch: 0.38, dist: 7.5, pos: new THREE.Vector3(), ready: false };
const focus = new THREE.Vector3();

const input = { jx: 0, jy: 0, jump: false, keys: new Set(), run: false };
let uiOpen = false; // chat / menu open: don't steer

// ------------------------------------------------------------------ UI helpers
function toast(text, big = false) {
  const el = document.createElement('div');
  el.className = 'toast' + (big ? ' big' : '');
  el.textContent = text;
  $('toasts').appendChild(el);
  setTimeout(() => el.remove(), 4300);
  while ($('toasts').children.length > 3) $('toasts').firstChild.remove();
}
function chatLine(who, text) {
  const el = document.createElement('div');
  el.className = 'chatline';
  const b = document.createElement('b');
  b.className = who === 'karan' ? 'k' : 'i';
  b.textContent = NAMES[who] + ': ';
  el.append(b, document.createTextNode(text));
  $('chatlog').appendChild(el);
  setTimeout(() => el.remove(), 14000);
  while ($('chatlog').children.length > 5) $('chatlog').firstChild.remove();
}
function setLobbyMsg(text, ok = false) {
  const el = $('lobbyMsg');
  el.textContent = text || '';
  el.className = 'msg' + (ok ? ' ok' : '');
}

function renderMissions() {
  const p = progressOf(worldState);
  const rows = [];
  const bar = (a, b) => `<div class="bar"><i style="width:${Math.round((a / b) * 100)}%"></i></div>`;
  const row = (key, line, barHtml = '') => {
    const m = MISSIONS[key];
    const done = worldState.done[key];
    rows.push(`<div class="mission ${done ? 'done' : ''}"><b>${m.icon} ${m.title}${done ? ' ✓' : ''}</b><span>${done ? 'Completed together 💕' : line}</span>${done ? '' : barHtml}</div>`);
  };
  row('kitten', p.kitten.found ? 'Bring the kitten home, both of you!' : 'A little meow is coming from the flower garden…');
  row('picnic', p.picnic.have === p.picnic.total ? 'Meet at the lake to set up the picnic!' : `Collect fruits, flowers and snacks ${p.picnic.have}/${p.picnic.total}`, bar(p.picnic.have, p.picnic.total));
  row('stars', `Find glowing stars at night ${p.stars.have}/${p.stars.total}`, bar(p.stars.have, p.stars.total));
  const collapsed = $('missions').dataset.c === '1';
  $('missions').innerHTML = `<h4 id="mHead"><span>Our adventures</span><span>${collapsed ? '▸' : '▾'}</span></h4>${collapsed ? '' : rows.join('')}`;
  $('mHead').onclick = () => { $('missions').dataset.c = collapsed ? '0' : '1'; renderMissions(); };
}

function setHearts(n) {
  if (n !== game.hearts) { $('hearts').classList.remove('bump'); void $('hearts').offsetWidth; $('hearts').classList.add('bump'); }
  game.hearts = n;
  $('heartsN').textContent = n;
}

function setPeerUI() {
  const name = peer.who ? NAMES[peer.who] : 'Partner';
  $('peer').classList.toggle('on', peer.connected);
  $('peerText').textContent = peer.connected ? `${name} is here` : `Waiting for ${name}…`;
}

// ------------------------------------------------------------------ avatars
function ensureMyAvatar() {
  if (me.avatar && me.avatar.who === me.who) return;
  if (me.avatar) scene.remove(me.avatar.root);
  me.avatar = makeAvatar(me.who, NAMES[me.who]);
  scene.add(me.avatar.root);
}
function ensurePeerAvatar() {
  if (peer.avatar && peer.avatar.who === peer.who) return;
  if (peer.avatar) scene.remove(peer.avatar.root);
  peer.avatar = makeAvatar(peer.who, NAMES[peer.who]);
  peer.avatar.root.visible = false;
  scene.add(peer.avatar.root);
}

// ------------------------------------------------------------------ networking
const net = new Net({
  status(s) {
    $('banner').classList.toggle('hidden', !(game.inGame && s === 'reconnecting'));
    $('banner').textContent = '📶 Reconnecting…';
  },
  message: onMessage,
});

function applyWorld(w, silent) {
  worldState = w;
  world.applyState(w, silent);
  setHearts(w.hearts || 0);
  renderMissions();
}

function onMessage(m) {
  switch (m.t) {
    case 'joined': {
      const first = !game.inGame || game.code !== m.code;
      game.code = m.code; game.clock = m.clock; game.offset = m.serverNow - Date.now();
      me.who = m.who; peer.who = m.peer.who;
      store.set('kiw-session', JSON.stringify({ code: m.code, token: m.token, who: m.who }));
      store.set('kiw-who', m.who);
      ensureMyAvatar(); ensurePeerAvatar();
      peer.connected = m.peer.connected;
      if (m.peer.state) setPeerState(m.peer.state, true);
      peer.avatar.root.visible = peer.connected && peer.has;
      applyWorld(m.world, first);
      if (first) {
        const sp = m.spawn || { ...spawnFor(me.who), y: 0, ry: Math.PI };
        me.x = sp.x; me.z = sp.z; me.y = heightAt(sp.x, sp.z); me.ry = sp.ry || 0; me.vy = 0;
        cam.yaw = me.ry + Math.PI; cam.ready = false;
        $('lobby').classList.add('hidden');
        $('hud').classList.remove('hidden');
        $('menuCode').textContent = m.code;
        setPeerUI();
        toast(peer.connected ? `${NAMES[peer.who]} is already here! 💕` : `Room ${m.code} is ready. Share the code with ${NAMES[peer.who]}.`);
      } else {
        toast('Back online ✨');
      }
      game.inGame = true;
      setPeerUI();
      break;
    }
    case 'error':
      if (m.fatal) {
        if (game.inGame) { game.inGame = false; store.del('kiw-session'); leaveToLobby(m.msg); }
        else { setLobbyMsg(m.msg); store.del('kiw-session'); updateResumeBox(); }
      }
      break;
    case 'peer':
      peer.connected = m.connected;
      if (m.state) setPeerState(m.state, true);
      if (peer.avatar) peer.avatar.root.visible = peer.connected && peer.has;
      setPeerUI();
      toast(m.connected ? `${NAMES[m.who]} joined 💕` : `${NAMES[m.who]} went offline. Their spot stays saved.`);
      break;
    case 'state':
      setPeerState(m, false);
      if (peer.avatar && peer.connected) peer.avatar.root.visible = true;
      break;
    case 'chat':
      chatLine(m.who, m.text);
      break;
    case 'emote':
      if (peer.avatar) showEmote(peer.avatar, m.e);
      break;
    case 'collected': {
      const kind = m.id === 'kitten' ? 'kitten' : ITEMS.find((i) => i.id === m.id)?.kind;
      const msgs = { kitten: 'found the kitten! 🐱', apple: 'picked an apple 🍎', flower: 'picked a flower 🌸', snack: 'found a snack 🧁', star: 'caught a star ⭐' };
      if (kind) toast(`${m.who === me.who ? 'You' : NAMES[m.who]} ${msgs[kind]}`);
      break;
    }
    case 'world':
      applyWorld(m.world, false);
      break;
    case 'mission_done': {
      toast(`${MISSIONS[m.key].icon} ${m.title} complete! +${m.reward} ❤️`, true);
      const at = m.key === 'picnic' ? { x: 70, z: -13 } : { x: me.x, z: me.z };
      world.fireworks(at.x, at.z);
      break;
    }
    default: break;
  }
}

function setPeerState(s, snap) {
  peer.tx = s.x; peer.ty = s.y; peer.tz = s.z; peer.try_ = s.ry; peer.anim = s.a || 'idle';
  if (snap || !peer.has) {
    peer.has = true;
    if (peer.avatar) { peer.avatar.root.position.set(s.x, s.y, s.z); peer.avatar.root.rotation.y = s.ry; }
  }
}

// ------------------------------------------------------------------ lobby
let pickedWho = store.get('kiw-who');
function refreshWho() {
  document.querySelectorAll('.whoBtn').forEach((b) => b.classList.toggle('sel', b.dataset.who === pickedWho));
}
document.querySelectorAll('.whoBtn').forEach((b) => b.addEventListener('click', () => { pickedWho = b.dataset.who; refreshWho(); setLobbyMsg(''); }));
refreshWho();

function savedSession() {
  try { const s = JSON.parse(store.get('kiw-session') || 'null'); return s && s.code && s.token && s.who ? s : null; } catch { return null; }
}
function updateResumeBox() {
  const s = savedSession();
  $('resumeBox').classList.toggle('hidden', !s);
  if (s) { $('resumeWho').textContent = NAMES[s.who]; $('resumeCode').textContent = s.code; }
}
updateResumeBox();

$('btnResume').addEventListener('click', () => {
  const s = savedSession(); if (!s) return;
  setLobbyMsg('Connecting…', true);
  net.start({ t: 'resume', code: s.code, token: s.token });
});
$('btnForget').addEventListener('click', () => { store.del('kiw-session'); updateResumeBox(); });
$('btnCreate').addEventListener('click', () => {
  if (!pickedWho) { setLobbyMsg('Please choose Karan or Ishu first.'); return; }
  setLobbyMsg('Creating your room…', true);
  net.start({ t: 'create', who: pickedWho });
});
function doJoin() {
  if (!pickedWho) { setLobbyMsg('Please choose Karan or Ishu first.'); return; }
  const code = $('codeInput').value.trim();
  if (code.length < 4) { setLobbyMsg('Enter the room code your partner shared.'); return; }
  setLobbyMsg('Joining…', true);
  net.start({ t: 'join', code, who: pickedWho });
}
$('btnJoin').addEventListener('click', doJoin);
$('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') doJoin(); });
$('codeInput').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
const urlCode = new URLSearchParams(location.search).get('room');
if (urlCode) $('codeInput').value = urlCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

function leaveToLobby(msg) {
  net.stop();
  game.inGame = false;
  $('hud').classList.add('hidden');
  $('lobby').classList.remove('hidden');
  $('menu').classList.add('hidden');
  uiOpen = false;
  peer.has = false; peer.connected = false;
  if (peer.avatar) peer.avatar.root.visible = false;
  setLobbyMsg(msg || '', false);
  updateResumeBox();
}

// ------------------------------------------------------------------ HUD buttons
$('btnJump').addEventListener('click', () => { input.jump = true; });
$('btnSit').addEventListener('click', () => { if (me.grounded && !me.swimming) me.sitting = !me.sitting; });
$('btnEmote').addEventListener('click', () => { $('emotePop').classList.toggle('hidden'); });
$('emotePop').innerHTML = EMOTES.map((e) => `<button data-e="${e}">${e}</button>`).join('');
$('emotePop').addEventListener('click', (ev) => {
  const e = ev.target.dataset && ev.target.dataset.e;
  if (!e) return;
  net.send({ t: 'emote', e });
  if (me.avatar) showEmote(me.avatar, e);
  $('emotePop').classList.add('hidden');
});
function openChat(open) {
  $('chatForm').classList.toggle('hidden', !open);
  uiOpen = open || !$('menu').classList.contains('hidden');
  if (open) setTimeout(() => $('chatInput').focus(), 30); else $('chatInput').blur();
}
$('btnChat').addEventListener('click', () => openChat($('chatForm').classList.contains('hidden')));
$('chatForm').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const text = $('chatInput').value.trim();
  if (text) { net.send({ t: 'chat', text }); }
  $('chatInput').value = '';
  openChat(false);
});
$('btnMenu').addEventListener('click', () => { $('menu').classList.remove('hidden'); uiOpen = true; });
$('btnCloseMenu').addEventListener('click', () => { $('menu').classList.add('hidden'); uiOpen = !$('chatForm').classList.contains('hidden'); });
$('btnLeave').addEventListener('click', () => { store.del('kiw-session'); leaveToLobby(''); });
$('btnQuality').addEventListener('click', () => { quality = quality === 'high' ? 'low' : 'high'; store.set('kiw-quality', quality); applyQuality(); });
$('btnCopy').addEventListener('click', async () => {
  const link = `${location.origin}/?room=${game.code}`;
  const text = `Come play with me in "Karan & Ishu: Our Little World" 🌸\nRoom code: ${game.code}\n${link}`;
  try {
    if (navigator.share) await navigator.share({ text });
    else { await navigator.clipboard.writeText(text); toast('Invite copied 💌'); }
  } catch { /* cancelled */ }
});

$('btnHint').addEventListener('click', () => {
  const p = progressOf(worldState);
  const hour = hourAt(Date.now() + game.offset, game.clock);
  const mine = { x: me.x, z: me.z };
  const nearest = (list) => list.sort((a, b) => Math.hypot(a.x - mine.x, a.z - mine.z) - Math.hypot(b.x - mine.x, b.z - mine.z))[0];
  if (!p.kitten.done) {
    if (!p.kitten.found) {
      const k = ITEMS.find((i) => i.id === 'kitten');
      world.showBeacon(k.x, k.z); toast('Follow the glow: a kitten is hiding in the flower garden 🐱');
    } else { world.showBeacon(HOME.x, HOME.z + 8); toast('Take the kitten home to the cottage, together 🏡'); }
    return;
  }
  if (!p.picnic.done) {
    if (p.picnic.have < p.picnic.total) {
      const left = ITEMS.filter((i) => i.mission === 'picnic' && !worldState.collected[i.id]);
      const t = nearest(left); world.showBeacon(t.x, t.z); toast('A picnic treat is glowing over there 🧺');
    } else { world.showBeacon(70, -13); toast('Meet at the lake shore to lay out the picnic 🌅'); }
    return;
  }
  if (!p.stars.done) {
    if (!isNight(hour)) { toast('Stars only come out at night 🌙 (about 7 PM to 5:30 AM)'); return; }
    const left = ITEMS.filter((i) => i.mission === 'stars' && !worldState.collected[i.id]);
    const t = nearest(left); world.showBeacon(t.x, t.z); toast('A star is falling over there ⭐');
    return;
  }
  toast('You finished every adventure so far! More are coming 💕');
});

let wantPhoto = false;
$('btnPhoto').addEventListener('click', () => { wantPhoto = true; });
function savePhoto() {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `karan-ishu-memory-${Date.now()}.png`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('Memory saved 📷');
  }, 'image/png');
}

// ------------------------------------------------------------------ touch and keyboard controls
const touchEl = $('touch');
let joyId = null, camId = null, joyCx = 0, joyCy = 0, camLX = 0, camLY = 0;
const joyBase = $('joyBase'), joyKnob = $('joyKnob');
touchEl.addEventListener('pointerdown', (e) => {
  if (!game.inGame || uiOpen) return;
  touchEl.setPointerCapture(e.pointerId);
  const leftSide = e.clientX < window.innerWidth * 0.45;
  if (e.pointerType === 'mouse' || !leftSide || joyId !== null) {
    if (camId === null) { camId = e.pointerId; camLX = e.clientX; camLY = e.clientY; }
  } else {
    joyId = e.pointerId; joyCx = e.clientX; joyCy = e.clientY;
    joyBase.style.left = joyCx + 'px'; joyBase.style.top = joyCy + 'px';
    joyKnob.style.transform = 'translate(0,0)';
    joyBase.classList.remove('hidden');
  }
});
touchEl.addEventListener('pointermove', (e) => {
  if (e.pointerId === joyId) {
    let dx = e.clientX - joyCx, dy = e.clientY - joyCy;
    const R = 55, len = Math.hypot(dx, dy);
    if (len > R) { dx = (dx / len) * R; dy = (dy / len) * R; }
    joyKnob.style.transform = `translate(${dx}px,${dy}px)`;
    input.jx = dx / R; input.jy = dy / R;
  } else if (e.pointerId === camId) {
    cam.yaw -= (e.clientX - camLX) * 0.0055;
    cam.pitch = Math.min(1.25, Math.max(-0.05, cam.pitch + (e.clientY - camLY) * 0.004));
    camLX = e.clientX; camLY = e.clientY;
  }
});
function endPointer(e) {
  if (e.pointerId === joyId) { joyId = null; input.jx = input.jy = 0; joyBase.classList.add('hidden'); }
  if (e.pointerId === camId) camId = null;
}
touchEl.addEventListener('pointerup', endPointer);
touchEl.addEventListener('pointercancel', endPointer);
touchEl.addEventListener('wheel', (e) => { cam.dist = Math.min(14, Math.max(4, cam.dist + e.deltaY * 0.01)); }, { passive: true });
touchEl.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT')) { if (e.key === 'Escape') openChat(false); return; }
  if (!game.inGame) return;
  const k = e.key.toLowerCase();
  if (k === 'enter') { openChat(true); e.preventDefault(); return; }
  if (k === ' ') { input.jump = true; e.preventDefault(); }
  if (k === 'e') $('btnSit').click();
  if (k === 'h') $('btnHint').click();
  if (k === 'p') wantPhoto = true;
  input.keys.add(k);
});
window.addEventListener('keyup', (e) => input.keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => { input.keys.clear(); input.jx = input.jy = 0; });
document.addEventListener('visibilitychange', () => { if (!document.hidden) net.nudge(); });
window.addEventListener('online', () => net.nudge());

// ------------------------------------------------------------------ movement
function collide(x, z) {
  const R = 0.35;
  for (const c of world.colliders) {
    if (c.r !== undefined) {
      const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), min = c.r + R;
      if (d < min && d > 1e-4) { x = c.x + (dx / d) * min; z = c.z + (dz / d) * min; }
    } else {
      const dx = x - c.x, dz = z - c.z;
      if (Math.abs(dx) < c.hw + R && Math.abs(dz) < c.hd + R) {
        const px = c.hw + R - Math.abs(dx), pz = c.hd + R - Math.abs(dz);
        if (px < pz) x = c.x + Math.sign(dx || 1) * (c.hw + R); else z = c.z + Math.sign(dz || 1) * (c.hd + R);
      }
    }
  }
  return [x, z];
}

function stepPlayer(dt) {
  let ix = input.jx, iz = -input.jy;
  if (!uiOpen) {
    const k = input.keys;
    if (k.has('a') || k.has('arrowleft')) ix -= 1;
    if (k.has('d') || k.has('arrowright')) ix += 1;
    if (k.has('w') || k.has('arrowup')) iz += 1;
    if (k.has('s') || k.has('arrowdown')) iz -= 1;
  } else { ix = iz = 0; }
  let mag = Math.hypot(ix, iz);
  if (mag > 1) { ix /= mag; iz /= mag; mag = 1; }
  if (mag < 0.12) { mag = 0; ix = iz = 0; }
  const wantRun = (input.keys.has('shift') && mag > 0) || mag > 0.85;

  const depth = waterDepth(me.x, me.z);
  me.swimming = depth > 0.75;
  if (mag > 0 && me.sitting) me.sitting = false;

  let speed = 0;
  if (mag > 0) speed = me.swimming ? 3.2 : wantRun ? 8.2 : 4.4;
  speed *= Math.min(1, mag * 1.15);

  if (mag > 0) {
    const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw);
    const dx = fx * iz + rx * ix, dz = fz * iz + rz * ix;
    const dl = Math.hypot(dx, dz) || 1;
    const step = speed * dt;
    let nx = me.x + (dx / dl) * step, nz = me.z + (dz / dl) * step;
    [nx, nz] = collide(nx, nz);
    // slope limit: very steep rock faces block you, gentle slopes are fine
    const rise = heightAt(nx, nz) - heightAt(me.x, me.z);
    const run = Math.hypot(nx - me.x, nz - me.z);
    const climbable = !me.grounded || rise <= run * 1.15 + 0.05;
    if (climbable) { me.x = nx; me.z = nz; }
    const lim = WORLD_HALF - 3;
    me.x = Math.max(-lim, Math.min(lim, me.x)); me.z = Math.max(-lim, Math.min(lim, me.z));
    const target = Math.atan2(dx, dz);
    let d = target - me.ry; d = Math.atan2(Math.sin(d), Math.cos(d));
    me.ry += d * Math.min(1, dt * 12);
  }

  const gh = heightAt(me.x, me.z);
  if (me.swimming) {
    const surface = WATER_Y - 0.55;
    me.y += (surface - me.y) * Math.min(1, dt * 8);
    me.vy = 0; me.grounded = false;
    if (input.jump) { me.vy = 5; me.swimming = false; }
  } else {
    if (me.grounded && input.jump && !me.sitting) { me.vy = 7; me.grounded = false; }
    me.vy -= 20 * dt;
    me.y += me.vy * dt;
    if (me.y <= gh) { me.y = gh; me.vy = 0; me.grounded = true; }
    else if (me.grounded && me.y - gh < 0.35 && me.vy <= 0) { me.y = gh; }
    else if (me.y > gh + 0.05) me.grounded = false;
  }
  input.jump = false;

  me.anim = me.sitting ? 'sit' : me.swimming ? 'swim' : !me.grounded ? 'jump' : mag > 0 ? (wantRun ? 'run' : 'walk') : 'idle';
}

// ------------------------------------------------------------------ collecting
function tryCollect(hour) {
  if (!game.inGame) return;
  const now = performance.now();
  const near = [];
  const kit = ITEMS.find((i) => i.id === 'kitten');
  if (!worldState.collected.kitten) near.push({ id: 'kitten', x: kit.x, z: kit.z });
  for (const it of ITEMS) {
    if (it.kind === 'kitten' || worldState.collected[it.id]) continue;
    if (it.kind === 'star' && !isNight(hour)) continue;
    near.push(it);
  }
  for (const it of near) {
    if (Math.hypot(me.x - it.x, me.z - it.z) < COLLECT_RADIUS && (!collectCooldown[it.id] || now - collectCooldown[it.id] > 1200)) {
      collectCooldown[it.id] = now;
      net.send({ t: 'collect', id: it.id });
    }
  }
}

// ------------------------------------------------------------------ main loop
const clockEl = $('clock');
let sendT = 0, lastSent = '', hudT = 0, last = performance.now();
const tmpV = new THREE.Vector3();

function frame(nowMs) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (nowMs - last) / 1000);
  last = nowMs;

  const hour = game.clock ? hourAt(Date.now() + game.offset, game.clock) : 10;

  if (game.inGame && me.avatar) {
    stepPlayer(dt);
    me.avatar.root.position.set(me.x, me.y, me.z);
    me.avatar.root.rotation.y = me.ry;
    animateAvatar(me.avatar, me.anim, dt);
    tryCollect(hour);

    // send our position about 10 times a second
    sendT += dt;
    if (sendT >= 0.1) {
      sendT = 0;
      const msg = { t: 'state', x: +me.x.toFixed(2), y: +me.y.toFixed(2), z: +me.z.toFixed(2), ry: +me.ry.toFixed(2), a: me.anim };
      const sig = `${msg.x},${msg.y},${msg.z},${msg.ry},${msg.a}`;
      if (sig !== lastSent || nowMs - (frame.lastSend || 0) > 1500) { net.send(msg); lastSent = sig; frame.lastSend = nowMs; }
    }
  }

  if (peer.avatar && peer.has) {
    const k = Math.min(1, dt * 9), r = peer.avatar.root;
    r.position.x += (peer.tx - r.position.x) * k;
    r.position.y += (peer.ty - r.position.y) * k;
    r.position.z += (peer.tz - r.position.z) * k;
    let d = peer.try_ - r.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
    r.rotation.y += d * k;
    animateAvatar(peer.avatar, peer.anim, dt);
  }

  // camera follows with a little smoothing and never sinks into the ground
  focus.set(me.x, me.y + 1.3, me.z);
  const cp = Math.cos(cam.pitch);
  tmpV.set(focus.x + Math.sin(cam.yaw) * cp * cam.dist, focus.y + Math.sin(cam.pitch) * cam.dist, focus.z + Math.cos(cam.yaw) * cp * cam.dist);
  const minY = Math.max(heightAt(tmpV.x, tmpV.z) + 0.8, WATER_Y + 0.4);
  if (tmpV.y < minY) tmpV.y = minY;
  if (!cam.ready) { cam.pos.copy(tmpV); cam.ready = true; } else cam.pos.lerp(tmpV, Math.min(1, dt * 9));
  camera.position.copy(cam.pos);
  camera.lookAt(focus);

  const players = {};
  if (me.who) players[me.who] = { x: me.x, z: me.z, ry: me.ry };
  if (peer.who && peer.avatar && peer.avatar.root.visible) players[peer.who] = { x: peer.avatar.root.position.x, z: peer.avatar.root.position.z, ry: peer.avatar.root.rotation.y };
  world.update(dt, hour, focus, players);

  renderer.render(scene, camera);
  if (wantPhoto) { wantPhoto = false; savePhoto(); }

  hudT += dt;
  if (hudT > 0.5) {
    hudT = 0;
    clockEl.textContent = `${isNight(hour) ? '🌙' : '☀️'} ${formatHour(hour)}`;
  }
}
requestAnimationFrame(frame);

// Small hooks so the automatic tests can look at the game from outside.
window.__kiw = { me, peer, game, world, get worldState() { return worldState; }, camera, cam };
