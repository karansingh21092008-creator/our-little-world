// Karan & Ishu: Our Little World - the game client (controls, physics, camera, UI, multiplayer, story).
import * as THREE from 'three';
import {
  NAMES, WHOS, GIRLS, isGirl, EMOTES, COLLECT_RADIUS, WATER_Y, HOME, MISSIONS, ITEMS, KIDNAP_MS, HOMEFLY_MS, KIDNAP_SPOT,
  groundAt, groundFor, poolDepth, POOL, BIKE_STANDS, TRACK, trackPos, MANSION, MFLOOR, TOWN_SPAWN, BIKE_COLORS, inMansion, GAME_SPOT, waterDepthAt, clampToWorld, progressOf, spawnFor, hourAt, isNight, formatHour,
  itemNeedsNight, canCollect, itemActive, stageItems, stageIndex, girlsCaptive, STAGE_GOALS, WILD_PTS, raftAt, inWild, wildWaterDepth,
  GUARD_SPAWNS, FOE_NAMES, CELL, PLAYER_HP,
} from './shared.js';
import { makeAvatar, animateAvatar, showEmote, addGun } from './avatar.js';
import { buildWorld } from './world.js';
import { createStory } from './level1/story.js';
import { LEVELS } from './levels.js';
import { makeBike } from './level2/town.js';
import { createMinigames } from './level2/minigames.js';
import { Net } from './net.js';
import { Voice } from './voice.js';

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
let shadowHook = null;
let quality = store.get('kiw-quality') || (isTouch ? 'low' : 'high');
function applyQuality() {
  const dpr = window.devicePixelRatio || 1;
  renderer.setPixelRatio(quality === 'high' ? Math.min(dpr, 2) : Math.min(dpr, 1.25));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  $('btnQuality').textContent = `Graphics: ${quality === 'high' ? 'High' : 'Battery saver'}`;
}
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 900);
const pipCam = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 900);
function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  applyQuality();
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 250));
onResize();

const world = buildWorld(scene);
const story = createStory(scene);

// ------------------------------------------------------------------ game state
const me = {
  who: null, x: HOME.x, y: 0, z: HOME.z + 11, ry: Math.PI, vy: 0, grounded: true, swimming: false, sitting: false,
  anim: 'idle', avatar: null,
};
const peers = {}; // who -> { avatar, tx, ty, tz, try_, anim, has, connected }
let game = { level: 1, code: null, clock: null, offset: 0, inGame: false, hearts: 0 };
let worldState = { collected: {}, done: {}, hearts: 0, story: { stage: 'flowers', at: 0 } };
const collectCooldown = {};
const cam = { yaw: 0, pitch: 0.38, dist: 7.5, pos: new THREE.Vector3(), ready: false };
const focus = new THREE.Vector3();

const input = { jx: 0, jy: 0, jump: false, keys: new Set(), run: false };
let uiOpen = false; // chat / menu / phone open: don't steer
let cutscene = null; // { mode: 'full' | 'pip', replay }
let lastStage = null;
const nowSync = () => Date.now() + game.offset;
const others = () => WHOS.filter((w) => w !== me.who);
const stageOf = () => (worldState.story && worldState.story.stage) || 'flowers';

// ------------------------------------------------------------------ the car (chapter 2)
const carSt = { has: false, init: false, x: 0, z: 0, ry: 0, speed: 0, seats: [null, null] };
let seat = -1; // my seat in the car: 0 = driver, 1 = passenger, -1 = not in the car
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
function seatPos(i) {
  const lx = i === 0 ? 0.45 : -0.45, lz = 0.25, c = Math.cos(carSt.ry), s = Math.sin(carSt.ry);
  return { x: carSt.x + lx * c + lz * s, z: carSt.z - lx * s + lz * c };
}
function setCar(c) {
  const was = seat;
  if (!c) { carSt.has = false; carSt.init = false; seat = -1; updateCarButton(); return; }
  carSt.has = true;
  carSt.seats = c.seats.slice();
  seat = me.who ? carSt.seats.indexOf(me.who) : -1;
  carSt.tx = c.x; carSt.tz = c.z; carSt.tr = c.ry;
  if (!carSt.init) { carSt.x = c.x; carSt.z = c.z; carSt.ry = c.ry; carSt.speed = 0; }
  carSt.init = true;
  if (was >= 0 && seat < 0) {
    const out = { x: carSt.x + Math.cos(carSt.ry) * 2.6, z: carSt.z - Math.sin(carSt.ry) * 2.6 };
    me.x = out.x; me.z = out.z; me.y = groundAt(out.x, out.z); me.vy = 0; me.grounded = true;
  }
  if (seat >= 0 && was < 0) { me.sitting = false; toast(seat === 0 ? '🚗 You are driving! Joystick up = go, left/right = steer.' : '🚗 You are the passenger. Enjoy the ride!'); }
  updateCarButton();
}
function updateCarButton() {
  const b = $('btnCar');
  if (!carSt.has || isGirl(me.who || 'karan') || !me.who) { b.classList.add('hidden'); return; }
  const near = Math.hypot(me.x - carSt.x, me.z - carSt.z) < 7;
  const show = seat >= 0 || near;
  b.classList.toggle('hidden', !show);
  b.classList.toggle('out', seat >= 0);
  b.textContent = seat >= 0 ? '🚪' : '🚗';
}
$('btnCar').addEventListener('click', () => {
  net.send({ t: seat >= 0 ? 'car_leave' : 'car_enter' });
});
function driveCar(dt) {
  const k = input.keys;
  let throttle = -input.jy + (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0);
  let steer = input.jx + (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
  if (uiOpen) { throttle = 0; steer = 0; }
  throttle = Math.max(-1, Math.min(1, throttle)); steer = Math.max(-1, Math.min(1, steer));
  let sp = carSt.speed;
  if (Math.abs(throttle) > 0.1) sp += throttle * 13 * dt; else sp -= Math.sign(sp) * Math.min(Math.abs(sp), 7 * dt);
  sp = Math.max(-5, Math.min(15, sp));
  carSt.ry -= steer * Math.min(1, Math.abs(sp) / 4) * 1.5 * dt * (sp >= 0 ? 1 : -1);
  let nx = carSt.x + Math.sin(carSt.ry) * sp * dt, nz = carSt.z + Math.cos(carSt.ry) * sp * dt;
  const rise = groundAt(nx, nz) - groundAt(carSt.x, carSt.z), run = Math.hypot(nx - carSt.x, nz - carSt.z) || 1;
  if (rise > run * 0.5 || waterDepthAt(nx, nz) > 0.2) { sp = 0; nx = carSt.x; nz = carSt.z; }
  const [cx, cz] = collide(nx, nz, 1.6);
  if (Math.hypot(cx - nx, cz - nz) > 0.05) sp *= 0.4;
  [nx, nz] = clampToWorld(cx, cz);
  carSt.x = nx; carSt.z = nz; carSt.speed = sp;
}

// ------------------------------------------------------------------ voice
const voice = new Voice((bytes) => net.sendBin(bytes));
window.addEventListener('pointerdown', () => voice.unlock(), { once: false, passive: true });

function updateMicButton() {
  const b = $('btnMic');
  b.classList.remove('mic-on', 'mic-muted', 'mic-wait');
  if (!voice.micOn) { b.textContent = '🎤'; b.title = 'Tap to talk with your friends'; return; }
  if (voice.muted) { b.textContent = '🔇'; b.classList.add('mic-muted'); b.title = 'Microphone is muted. Tap to unmute.'; return; }
  b.textContent = '🎙️'; b.classList.add('mic-on'); b.title = 'Microphone is on. Tap to mute.';
}
$('btnMic').addEventListener('click', async () => {
  voice.unlock();
  if (!voice.micOn) {
    $('btnMic').classList.add('mic-wait');
    const ok = await voice.startMic();
    updateMicButton();
    if (ok) toast('🎙️ Mic is on. Tap again to mute.');
    else if (voice.error === 'NotAllowedError' || voice.error === 'SecurityError') toast('Microphone is blocked. Allow it in your browser settings and try again.');
    else if (voice.error === 'NotFoundError') toast('No microphone found on this device.');
    else toast('Could not start the microphone here.');
  } else {
    voice.setMuted(!voice.muted);
    updateMicButton();
    toast(voice.muted ? '🔇 You are muted' : '🎙️ You are talking');
  }
});
function updateHearButton() {
  $('btnHear').textContent = voice.deaf ? '🔇 Voice of others: off' : '🔊 Hearing everyone';
}
$('btnHear').addEventListener('click', () => { voice.setDeaf(!voice.deaf); updateHearButton(); });
updateMicButton();
updateHearButton();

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
function showChapter(title, text) {
  $('ccTitle').textContent = title;
  $('ccText').textContent = text;
  $('chapterCard').classList.remove('hidden');
  uiOpen = true;
}
$('ccOk').addEventListener('click', () => { $('chapterCard').classList.add('hidden'); uiOpen = !$('menu').classList.contains('hidden') || !$('chatForm').classList.contains('hidden'); });

function renderMissions() {
  const p = progressOf(worldState);
  const girl = isGirl(me.who);
  const st = stageOf();
  const rows = [];
  const bar = (a, b) => `<div class="bar"><i style="width:${Math.round((a / b) * 100)}%"></i></div>`;
  const row = (key, line, barHtml = '') => {
    const m = MISSIONS[key];
    const done = worldState.done[key];
    rows.push(`<div class="mission ${done ? 'done' : ''}"><b>${m.icon} ${m.title}${done ? ' ✓' : ''}</b><span>${done ? 'Completed together 💕' : line}</span>${done ? '' : barHtml}</div>`);
  };
  // the story comes first
  if (st === 'flowers') {
    rows.push(`<div class="mission"><b>🌙 Moonlight Flowers</b><span>${girl
      ? `Pick the glowing moonflowers in the garden at night ${p.moon.have}/${p.moon.total}`
      : 'Ishu and Jay Lakshmi are picking moonflowers in the garden at night. Keep your phone close 📱'}</span>${girl ? bar(p.moon.have, p.moon.total) : ''}</div>`);
  } else if (st === 'kidnap') {
    rows.push('<div class="mission"><b>🚨 Something is happening…</b><span>Watch!</span></div>');
  } else {
    const o = objective(st, p, girl);
    rows.push(`<div class="mission"><b>${o.title}</b><span>${o.text}</span>${o.bar ? bar(o.bar[0], o.bar[1]) : ''}</div>`);
  }
  row('kitten', p.kitten.found ? 'Bring the kitten home, together!' : 'A little meow is coming from the flower garden…');
  row('picnic', p.picnic.have === p.picnic.total ? 'Meet at the lake to set up the picnic!' : `Collect fruits, flowers and snacks ${p.picnic.have}/${p.picnic.total}`, bar(p.picnic.have, p.picnic.total));
  row('stars', `Find glowing stars at night ${p.stars.have}/${p.stars.total}`, bar(p.stars.have, p.stars.total));
  const collapsed = $('missions').dataset.c === '1';
  $('missions').innerHTML = `<h4 id="mHead"><span>Our adventures</span><span>${collapsed ? '▸' : '▾'}</span></h4>${collapsed ? '' : rows.join('')}`;
  $('mHead').onclick = () => { $('missions').dataset.c = collapsed ? '0' : '1'; renderMissions(); };
}

// What the players should do right now (chapter 2).
function objective(st, p, girl) {
  const sp = (s2) => p.stage(s2);
  const boysText = {
    captive: { title: '🎒 Pack your bags', text: 'Find 5 things for the trip, they glow around the village.', bar: sp('captive') },
    car: { title: '🔧 Build the car', text: 'Find 4 car parts (wheels, engine, fuel) around the land.', bar: sp('car') },
    drive: { title: '🚗 Drive to the mountain', text: 'Press the 🚗 button next to the car and drive along the road to the mountain base. At the base a ✅ Complete button appears.' },
    climb: { title: '⛰️ Climb the mountain', text: 'The car cannot go up. Walk to the flag on the top and tap ✅ Complete.' },
    jungle: { title: '🌴 Cross the jungle', text: 'Find 4 fruits for the journey. Watch the animals!', bar: sp('jungle') },
    camp: { title: '🔥 Make a camp', text: 'Collect 4 pieces of firewood.', bar: sp('camp') },
    sleep: { title: '🏕️ Rest by the fire', text: 'Go to the campfire and tap ✅ Complete to rest until morning.' },
    lake: { title: '🛶 Cross the lake', text: sp('lake').have < sp('lake').total ? 'Collect 3 logs to build a raft.' : 'The raft is ready! Go to the raft and tap ✅ Complete.', bar: sp('lake').have < sp('lake').total ? sp('lake') : null },
    ferry: { title: '🛶 Crossing the lake…', text: 'Hold on tight!' },
    island: { title: '🗡️ Sneak past the guards', text: `Creep up behind a guard and tap 🔪 to knock him out silently. Each guard gives you a 🔫. Knocked out ${guardCount().down}/${guardCount().total}.`, bar: [guardCount().down, guardCount().total] },
    boss: { title: '👿 Beat Hemant and Vishal', text: 'They are on top of the mountain. Climb up and use 🔫 and 🔪! Stay together and keep an eye on your health.' },
    rescue: { title: '🔓 Free the girls', text: 'The villains are down! Walk to the cell gate and tap ✅ Complete.' },
    freed: { title: '🎉 Everyone is free!', text: 'You rescued Ishu and Jay Lakshmi! More adventures are coming soon.' },
  };
  if (st === 'freed' && game.level === 2) return { title: '🏘️ Welcome to the town', text: 'Ride the 🚲 bikes around the track (🏁 laps are timed), visit the houses and play games on the 1st floor of the Big House. The roof has a pool! 🏊' };
  if (st === 'freed') return boysText.freed;
  if (!girl) return boysText[st] || boysText.captive;
  const near = boysText[st] || boysText.captive;
  return { title: '🔒 Locked in a cell', text: `You are on Hemant and Vishal's island. Talk to the boys with 🎤! They are coming. Right now: ${near.title.replace(/^\S+\s/, '')}.` };
}

function setHearts(n) {
  if (n !== game.hearts) { $('hearts').classList.remove('bump'); void $('hearts').offsetWidth; $('hearts').classList.add('bump'); }
  game.hearts = n;
  $('heartsN').textContent = n;
}

let peersSig = '';
function renderPeers() {
  const parts = others().map((w) => {
    const p = peers[w];
    const on = !!(p && p.connected);
    const talk = on && voice.isHearing(WHOS.indexOf(w));
    return { w, on, talk };
  });
  const sig = parts.map((x) => `${x.w}${x.on}${x.talk}`).join();
  if (sig === peersSig) return;
  peersSig = sig;
  $('peers').innerHTML = parts.map((x) => `<div class="peerPill ${x.on ? 'on' : 'off'} ${x.talk ? 'talk' : ''}"><span class="dot"></span>${NAMES[x.w]}</div>`).join('');
}

// ------------------------------------------------------------------ avatars
function ensureMyAvatar() {
  if (me.avatar && me.avatar.who === me.who) return;
  if (me.avatar) scene.remove(me.avatar.root);
  me.avatar = makeAvatar(me.who, NAMES[me.who]);
  scene.add(me.avatar.root);
}
function ensurePeer(who) {
  if (!peers[who]) {
    const av = makeAvatar(who, NAMES[who]);
    av.root.visible = false;
    scene.add(av.root);
    peers[who] = { avatar: av, tx: 0, ty: 0, tz: 0, try_: 0, anim: 'idle', has: false, connected: false };
  }
  return peers[who];
}
function refreshVisibility() {
  const hide = (w) => story.active && (story.kind === 'home' || isGirl(w));
  if (me.avatar) me.avatar.root.visible = !hide(me.who);
  for (const w of WHOS) {
    const p = peers[w];
    if (p) p.avatar.root.visible = p.connected && p.has && !hide(w);
  }
}
function setPeerState(who, s, snap) {
  const p = ensurePeer(who);
  p.tx = s.x; p.ty = s.y; p.tz = s.z; p.try_ = s.ry; p.anim = s.a || 'idle';
  if (snap || !p.has) {
    p.has = true;
    p.avatar.root.position.set(s.x, s.y, s.z);
    p.avatar.root.rotation.y = s.ry;
  }
}

// ------------------------------------------------------------------ networking
const net = new Net({
  status(s) {
    $('banner').classList.toggle('hidden', !(game.inGame && s === 'reconnecting'));
    $('banner').textContent = '📶 Reconnecting…';
  },
  message: onMessage,
  binary: (buf) => voice.handle(buf),
});

function applyWorld(w, silent) {
  worldState = w;
  setCar(w.car || null);
  world.applyState(w, silent);
  setHearts(w.hearts || 0);
  renderMissions();
}

function onMessage(m) {
  switch (m.t) {
    case 'joined': {
      const first = !game.inGame || game.code !== m.code;
      game.code = m.code; game.clock = m.clock; game.offset = m.serverNow - Date.now();
      me.who = m.who;
      store.set('kiw-session', JSON.stringify({ code: m.code, token: m.token, who: m.who }));
      store.set('kiw-who', m.who);
      ensureMyAvatar();
      for (const w of others()) {
        const info = m.peers[w] || { connected: false, state: null };
        const p = ensurePeer(w);
        p.connected = info.connected;
        if (info.state) setPeerState(w, info.state, true);
      }
      game.level = m.level || 1;
      applyWorld(m.world, first);
      if (first) {
        const sp = m.spawn || { ...spawnFor(me.who), y: 0, ry: Math.PI };
        me.x = sp.x; me.z = sp.z; me.y = Math.max(sp.y || 0, groundAt(sp.x, sp.z)); me.bike = false; me.ry = sp.ry || 0; me.vy = 0; me.sitting = false;
        cam.yaw = me.ry + Math.PI; cam.ready = false;
        $('lobby').classList.add('hidden');
        $('hud').classList.remove('hidden');
        $('menuCode').textContent = m.code;
        $('btnPhone').classList.toggle('hidden', isGirl(me.who));
        const online = others().filter((w) => peers[w].connected);
        toast(online.length ? `${online.map((w) => NAMES[w]).join(', ')} ${online.length > 1 ? 'are' : 'is'} here 💕` : `Room ${m.code} is ready. Share the code with your friends.`);
        lastStage = null;
        phoneRead = Number(store.get(phoneKey()) || 0);
      }
      game.inGame = true;
      game.joinSilent = first;
      setStory(m.world.story, m.serverNow, { join: true });
      refreshVisibility();
      renderPeers();
      if (!first) toast('Back online ✨');
      break;
    }
    case 'error':
      if (m.fatal) {
        if (game.inGame) { game.inGame = false; store.del('kiw-session'); leaveToLobby(m.msg); }
        else { setLobbyMsg(m.msg); store.del('kiw-session'); updateResumeBox(); }
      }
      break;
    case 'peer': {
      const p = ensurePeer(m.who);
      p.connected = m.connected;
      if (m.state) setPeerState(m.who, m.state, true);
      refreshVisibility();
      renderPeers();
      toast(m.connected ? `${NAMES[m.who]} joined 💕` : `${NAMES[m.who]} went offline. Their spot stays saved.`);
      break;
    }
    case 'state': {
      setPeerState(m.who, m, false);
      const p = peers[m.who];
      if (p && !p.connected) { p.connected = true; renderPeers(); }
      refreshVisibility();
      break;
    }
    case 'teleport':
      me.x = m.x; me.z = m.z; me.y = m.y; me.ry = m.ry || 0; me.vy = 0; me.sitting = false; me.grounded = true;
      cam.yaw = me.ry + Math.PI; cam.ready = false;
      $('fade').classList.remove('on');
      break;
    case 'car':
      setCar(m.car);
      break;
    case 'clock':
      game.clock = m.clock; game.offset = m.serverNow - Date.now();
      if (m.by) toast(`${NAMES[m.by] || 'Someone'} changed the time ${isNight(hourAt(nowSync(), game.clock)) ? '🌙' : '☀️'}`);
      break;
    case 'mini':
      minigames.onState(m.mini);
      break;
    case 'story':
      worldState.story = m.story;
      setStory(m.story, m.serverNow, { reset: !!m.reset });
      break;
    case 'foes':
      onFoes(m.f);
      break;
    case 'shot':
      addTracer(m.from[0], m.from[1], m.to[0], m.to[1], m.hit, !WHOS.includes(m.by));
      break;
    case 'pstat':
      onPstat(m);
      break;
    case 'foeko': {
      const f = foes[m.id];
      const name = m.id.startsWith('g') ? 'a guard' : FOE_NAMES[m.id];
      toast(`${m.by === me.who ? 'You' : NAMES[m.by]} knocked out ${name} ${m.stealth ? 'silently 🤫' : '💫'}`);
      if (f) f.st = 2;
      break;
    }
    case 'swing': {
      const av = m.who === me.who ? me.avatar : peers[m.who] && peers[m.who].avatar;
      if (av) showEmote(av, '🔪');
      break;
    }
    case 'knocked':
      if (m.who !== me.who && peers[m.who]) showEmote(peers[m.who].avatar, '💫');
      break;
    case 'chat':
      chatLine(m.who, m.text);
      break;
    case 'emote': {
      const p = peers[m.who];
      if (p) showEmote(p.avatar, m.e);
      break;
    }
    case 'collected': {
      const itm = ITEMS.find((i) => i.id === m.id);
      const kind = m.id === 'kitten' ? 'kitten' : itm?.kind;
      const msgs = { kitten: 'found the kitten! 🐱', apple: 'picked an apple 🍎', flower: 'picked a flower 🌸', snack: 'found a snack 🧁', star: 'caught a star ⭐', moonflower: 'picked a moonflower 🌙' };
      const what = msgs[kind] || (itm && itm.icon ? `found ${itm.icon}` : null);
      if (what) toast(`${m.who === me.who ? 'You' : NAMES[m.who]} ${what}`);
      break;
    }
    case 'world':
      applyWorld(m.world, false);
      setStory(m.world.story, undefined, {});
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


// ------------------------------------------------------------------ chapter 3: guards, bosses and the fight
const foes = {}; // id -> { av, tx, tz, try_, st (0 patrol, 1 alert, 2 down), hp, mv, kind, starT }
const pst = {}; // who -> { hp, ammo, down }
const tracers = [];
const tracerGeo = new THREE.CylinderGeometry(0.05, 0.05, 1, 5); tracerGeo.rotateX(Math.PI / 2); tracerGeo.translate(0, 0, 0.5);
const flashGeo = new THREE.SphereGeometry(0.3, 8, 6);
let actx = null;
function pew(foe) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain(), t0 = actx.currentTime;
    o.type = 'square';
    o.frequency.setValueAtTime(foe ? 240 : 420, t0); o.frequency.exponentialRampToValueAtTime(70, t0 + 0.1);
    g.gain.setValueAtTime(0.04, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
    o.connect(g); g.connect(actx.destination); o.start(); o.stop(t0 + 0.13);
  } catch { /* no audio */ }
}
function addTracer(fx, fz, tx, tz, hit, byFoe) {
  const fy = groundAt(fx, fz) + 1.25, ty = groundAt(tx, tz) + 1.1;
  const col = byFoe ? 0xff6b6b : 0xffe066;
  const m = new THREE.Mesh(tracerGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true }));
  m.position.set(fx, fy, fz); m.lookAt(tx, ty, tz); m.scale.set(1, 1, Math.max(0.5, Math.hypot(tx - fx, ty - fy, tz - fz)));
  scene.add(m); tracers.push({ m, t: 0.16, max: 0.16 });
  if (hit) {
    const f = new THREE.Mesh(flashGeo, new THREE.MeshBasicMaterial({ color: 0xffa94d, transparent: true }));
    f.position.set(tx, ty, tz); scene.add(f); tracers.push({ m: f, t: 0.22, max: 0.22, grow: true });
  }
  if (Math.hypot(fx - me.x, fz - me.z) < 45) pew(byFoe);
}
function stepTracers(dt) {
  for (let i = tracers.length - 1; i >= 0; i--) {
    const t = tracers[i]; t.t -= dt;
    t.m.material.opacity = Math.max(0, t.t / t.max);
    if (t.grow) t.m.scale.setScalar(1 + (1 - t.t / t.max) * 1.6);
    if (t.t <= 0) { scene.remove(t.m); t.m.material.dispose(); tracers.splice(i, 1); }
  }
}
function guardCount() {
  const g = Object.values(foes).filter((f) => f.kind === 'guard');
  const down = g.filter((f) => f.st === 2).length;
  return { down, total: g.length || GUARD_SPAWNS.length };
}
let lastDown = -1;
function clearFoes() { for (const id in foes) { scene.remove(foes[id].av.root); delete foes[id]; } lastDown = -1; }
function onFoes(list) {
  const seen = new Set();
  for (const [id, x, z, ry, st, hp, mv] of list) {
    seen.add(id);
    let f = foes[id];
    if (!f) {
      const kind = id.startsWith('g') ? 'guard' : id;
      const av = makeAvatar(kind, kind === 'guard' ? 'Guard' : FOE_NAMES[id]);
      if (kind !== 'guard') av.root.scale.setScalar(1.12);
      addGun(av).visible = true;
      av.root.rotation.order = 'YXZ';
      av.root.position.set(x, groundAt(x, z), z);
      scene.add(av.root);
      f = foes[id] = { av, tx: x, tz: z, try_: ry, st, hp, mv, kind: id.startsWith('g') ? 'guard' : 'boss', starT: 0 };
    }
    if (f.st === 0 && st === 1 && f.kind === 'guard') showEmote(f.av, '❗');
    f.tx = x; f.tz = z; f.try_ = ry; f.st = st; f.hp = hp; f.mv = mv;
  }
  for (const id in foes) if (!seen.has(id)) { scene.remove(foes[id].av.root); delete foes[id]; }
  const gc = guardCount().down;
  if (gc !== lastDown) { lastDown = gc; renderMissions(); }
}
function stepFoes(dt) {
  for (const id in foes) {
    const f = foes[id], r = f.av.root, k = Math.min(1, dt * 8);
    r.position.x += (f.tx - r.position.x) * k; r.position.z += (f.tz - r.position.z) * k;
    let d = f.try_ - r.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); r.rotation.y += d * k;
    const gy2 = groundAt(r.position.x, r.position.z);
    if (f.st === 2) {
      r.rotation.x += (-1.4 - r.rotation.x) * k; r.position.y = gy2 + 0.35;
      f.av.gun.visible = false;
      f.starT -= dt; if (f.starT <= 0) { f.starT = 2.4; showEmote(f.av, '💫'); }
      animateAvatar(f.av, 'idle', dt);
    } else {
      r.rotation.x += (0 - r.rotation.x) * k; r.position.y = gy2;
      animateAvatar(f.av, f.mv ? (f.st === 1 ? 'run' : 'walk') : 'idle', dt);
    }
  }
}
function hasCombat() { return !!me.who && !isGirl(me.who) && stageIndex(stageOf()) >= stageIndex('island') && stageOf() !== 'freed' && stageOf() !== 'fly'; }
function updateCombatHud() {
  const on = hasCombat(), mine = pst[me.who] || { hp: PLAYER_HP, ammo: 0, down: false };
  $('combat').classList.toggle('hidden', !on);
  $('btnStab').classList.toggle('hidden', !on);
  $('btnShoot').classList.toggle('hidden', !(on && mine.ammo > 0));
  $('hpBar').firstElementChild.style.width = Math.max(0, mine.hp) + '%';
  $('ammo').textContent = '🔫 ' + mine.ammo;
  $('downed').classList.toggle('hidden', !(on && mine.down));
}
let lastStab = 0, lastShoot = 0;
function doStab() {
  const now = performance.now();
  if (!hasCombat() || now - lastStab < 450 || (pst[me.who] && pst[me.who].down)) return;
  lastStab = now;
  net.send({ t: 'stab' });
}
function doShoot() {
  const now = performance.now(), mine = pst[me.who];
  if (!hasCombat() || !mine || mine.ammo <= 0 || mine.down || now - lastShoot < 300) return;
  lastShoot = now;
  let dx = Math.sin(me.ry), dz = Math.cos(me.ry), best = null, bd = 34;
  for (const id in foes) {
    const f = foes[id]; if (f.st === 2) continue;
    const ex = f.av.root.position.x - me.x, ez = f.av.root.position.z - me.z, d = Math.hypot(ex, ez);
    if (d < bd && (ex * dx + ez * dz) / (d || 1) > 0.5) { bd = d; best = { x: ex, z: ez }; }
  }
  if (best) { dx = best.x; dz = best.z; me.ry = Math.atan2(dx, dz); }
  net.send({ t: 'shoot', dx: +dx.toFixed(3), dz: +dz.toFixed(3) });
}
$('btnStab').addEventListener('click', doStab);
$('btnShoot').addEventListener('click', doShoot);
function onPstat(m) {
  const prev = pst[m.who] || { hp: PLAYER_HP, ammo: 0, down: false };
  pst[m.who] = { hp: m.hp, ammo: m.ammo, down: m.down };
  const av = m.who === me.who ? me.avatar : peers[m.who] && peers[m.who].avatar;
  if (av) addGun(av).visible = m.ammo > 0 && !m.down;
  if (m.who === me.who) {
    if (m.hp < prev.hp - 1) { $('hurt').classList.add('on'); setTimeout(() => $('hurt').classList.remove('on'), 120); try { if (navigator.vibrate) navigator.vibrate(60); } catch { /* ignore */ } }
    if (prev.ammo === 0 && m.ammo > 0) toast('🔫 You took the guard\'s blaster! Tap 🔫 to shoot.', true);
    updateCombatHud();
  }
}

// ------------------------------------------------------------------ the story: cutscene, phone, chapter cards
const phoneKey = () => `kiw-phone-${game.code}-${me.who}`;
let phoneRead = 0;

function phoneMessages() {
  const st = stageOf();
  const out = [];
  const isK = me.who === 'karan';
  if (st === 'kidnap' || st === 'captive') out.push({ from: isK ? 'Ishu 💕' : 'Jay Lakshmi', text: '📹 Video message', video: true });
  if (st === 'captive') {
    out.push(isK
      ? { from: 'Ishu 💕', text: 'Karan!! They took us away in a plane… I do not know where we are. Please come 😭', sos: true }
      : { from: 'Jay Lakshmi', text: 'Hari Om, we are locked in a cage on an island. I can see a big mountain with a red light on top. Please hurry!', sos: true });
    out.push({ from: 'Unknown number', text: 'Want them back? Come and find us. Hemant & Vishal 😈', sos: true });
  }
  return out;
}
function phoneRefresh(announce = false) {
  if (isGirl(me.who)) return;
  const msgs = phoneMessages();
  const unread = Math.max(0, msgs.length - phoneRead);
  $('phoneBadge').textContent = unread;
  $('phoneBadge').classList.toggle('hidden', unread === 0);
  $('btnPhone').classList.toggle('ring', announce && unread > 0);
  if (announce && unread > 0) {
    try { if (navigator.vibrate) navigator.vibrate([200, 100, 200, 100, 400]); } catch { /* ignore */ }
    setTimeout(() => $('btnPhone').classList.remove('ring'), 6000);
  }
}
function openPhone() {
  const msgs = phoneMessages();
  $('phoneBody').innerHTML = msgs.length
    ? msgs.map((m, i) => `<div class="msgBubble ${m.sos ? 'sos' : ''}"><b>${m.from}</b>${m.text}${m.video ? `<br><button data-play="${i}">▶ Play video</button>` : ''}</div>`).join('')
    : '<div class="msgBubble">No new messages.</div>';
  $('phone').classList.remove('hidden');
  uiOpen = true;
  phoneRead = msgs.length;
  store.set(phoneKey(), String(phoneRead));
  phoneRefresh();
}
function closePhone() { $('phone').classList.add('hidden'); uiOpen = !$('menu').classList.contains('hidden') || !$('chatForm').classList.contains('hidden'); }
$('btnPhone').addEventListener('click', openPhone);
$('phoneClose').addEventListener('click', closePhone);
$('phone').addEventListener('click', (e) => {
  if (e.target === $('phone')) closePhone();
  const idx = e.target.dataset && e.target.dataset.play;
  if (idx !== undefined) { closePhone(); beginCutscene(nowSync(), true); }
});

function beginCutscene(startAtServerMs, replay, kind = 'kidnap') {
  if (story.active) story.stop(false);
  const full = kind === 'home' || (isGirl(me.who) && !replay);
  cutscene = { mode: full ? 'full' : 'pip', replay, kind };
  $('pipFrom').textContent = me.who === 'karan' ? 'Ishu' : me.who === 'hariom' ? 'Jay Lakshmi' : 'Ishu';
  story.start(startAtServerMs, nowSync, {
    shake: full ? 0 : 1,
    kind,
    onEnd: () => endCutscene(true),
  });
  $('cine').classList.toggle('hidden', !full);
  $('pip').classList.toggle('hidden', full);
  $('hud').style.visibility = full ? 'hidden' : 'visible';
  me.sitting = false;
  input.jx = input.jy = 0;
  refreshVisibility();
  if (!full && !replay && kind !== 'home') { try { if (navigator.vibrate) navigator.vibrate([120, 80, 120]); } catch { /* ignore */ } }
}
function endCutscene(finished) {
  const wasFull = cutscene && cutscene.mode === 'full';
  const replay = cutscene && cutscene.replay;
  const cutscene0 = cutscene;
  if (story.active) story.stop(false);
  cutscene = null;
  $('cine').classList.add('hidden');
  $('pip').classList.add('hidden');
  $('hud').style.visibility = 'visible';
  refreshVisibility();
  if (finished && wasFull && !replay && !(cutscene0 && cutscene0.kind === 'home')) {
    // the girls fade to black while the plane takes them away; the server then teleports them
    $('fade').classList.remove('hidden');
    void $('fade').offsetWidth;
    $('fade').classList.add('on');
    setTimeout(() => { if (stageOf() !== 'captive') { $('fade').classList.remove('on'); } }, 6000);
  }
}
$('cineSkip').addEventListener('click', () => endCutscene(false));
$('pipClose').addEventListener('click', () => endCutscene(false));

// called when the story stage may have changed
const STAGE_TOAST = {
  car: ['🎒 Bags are packed! Now find the car parts 🔧', 'The boys packed their bags. They are building a car!'],
  jungle: ['⛰️ You crossed the mountain! Find fruits in the jungle 🌴', 'The boys crossed the mountain!'],
  camp: ['🌙 It is getting dark. Collect firewood for the camp 🔥', 'The boys are in the jungle…'],
  sleep: ['🔥 Camp is ready. Go to the campfire and tap ✅ Complete 🏕️', 'The boys are making a camp.'],
  lake: ['☀️ Good morning! Build a raft at the lake 🛶', 'A new morning. The boys reached the lake.'],
  ferry: ['🛶 The raft is moving!', 'The boys are crossing the lake on a raft!'],
  boss: ['👿 All guards are down! Hemant and Vishal wait on top of the mountain!', 'The boys beat the guards! Hemant and Vishal are next.'],
  rescue: ['🔑 The villains are beaten! Go to the cell gate and tap ✅ Complete.', 'The villains are beaten! The boys are coming for you!'],
};
function chapter2Stage(next, join, prev) {
  const st = next.stage, girl = isGirl(me.who);
  if (st === 'drive') {
    if (!join) {
      showChapter('Chapter 2: The Journey', girl
        ? 'The car is ready! Karan and Hari Om are driving towards the mountains to find you. Cheer for them with 🎤!'
        : 'The car is ready!\n\nBoth of you tap the 🚗 button next to the car. The first one drives (joystick up = go, left/right = steer), the other is the passenger.\n\nDrive to the mountain base and tap ✅ Complete.');
    } else toast(girl ? 'The boys are driving to the mountain 🚗' : '🚗 Drive the car to the mountain base');
    return;
  }
  if (st === 'climb') { toast(girl ? 'The boys parked at the mountain and are climbing ⛰️' : '⛰️ The car cannot climb. Walk together up to the flag!'); return; }
  if (st === 'sleep' && next.sleeping) {
    toast('💤 Resting by the fire…', true);
    if (!girl) { $('fade').classList.remove('hidden'); void $('fade').offsetWidth; $('fade').classList.add('on'); setTimeout(() => $('fade').classList.remove('on'), 5500); }
    return;
  }
  if (st === 'freed' && game.level === 2) { toast('🏘️ Welcome to Our Town! Take a 🚲 bike from the stand', true); return; }
  if (st === 'freed') {
    endCutscene(false);
    showChapter('Chapter 4 complete: Home sweet home!', 'Karan, Ishu, Hari Om and Jay Lakshmi are back home, safe and together! 🎉\n\nHemant and Vishal are beaten. Enjoy the world, pick flowers and chat with 🎤.\n\nMore adventures are coming soon.');
    world.fireworks(HOME.x, HOME.z + 10);
    return;
  }
  if (st === 'island') {
    $('fade').classList.remove('on');
    if (!join) showChapter('Chapter 2 complete!', girl
      ? 'The boys crossed the lake and landed on the island! Stay quiet and keep talking to them with 🎤.\n\nThe guards are everywhere. Warn the boys when you see one!'
      : 'You crossed the lake and landed on Hemant and Vishal\'s island!\n\n12 guards patrol the island. Sneak up behind one and tap 🔪 to knock him out silently. Every guard you knock out gives you a 🔫 blaster. If a guard sees you he will shoot, so keep moving!\n\nKnock out all the guards, beat Hemant and Vishal on the mountain, and free the girls.');
    else toast('🏝️ The boys are on the villains\' island');
    return;
  }
  const t = STAGE_TOAST[st];
  if (t) toast(girl ? t[1] : t[0], !girl);
}

function setStory(next, serverNow, opts) {
  if (!next) return;
  if (opts.reset) {
    endCutscene(false);
    $('fade').classList.remove('on');
    lastStage = 'flowers';
    phoneRead = 0; store.set(phoneKey(), '0');
    phoneRefresh();
    renderMissions();
    toast('↺ Chapter 1 restarted. The moonflowers bloom again 🌙');
    return;
  }
  const key = next.stage + (next.sleeping ? '*' : '');
  if (key === lastStage) return;
  if (stageIndex(next.stage) < stageIndex('island')) { clearFoes(); for (const w in pst) delete pst[w]; for (const av of [me.avatar, ...Object.values(peers).map((p) => p.avatar)]) if (av && av.gun) av.gun.visible = false; }
  const prev = lastStage;
  lastStage = key;
  const join = !!opts.join;
  if (next.stage === 'kidnap') {
    const now = serverNow !== undefined ? serverNow : nowSync();
    const elapsed = now - next.at;
    if (elapsed < KIDNAP_MS - 1500) beginCutscene(next.at, false);
    phoneRefresh(true);
    if (!isGirl(me.who)) toast('📱 New video message from ' + (me.who === 'karan' ? 'Ishu' : 'Jay Lakshmi') + '!');
  } else if (next.stage === 'captive') {
    phoneRefresh(!join);
    if (!join && prev === 'kidnap') {
      const girl = isGirl(me.who);
      showChapter(girl ? 'Chapter 1: The Moonflower Night' : 'Chapter 1: The Moonflower Night',
        girl
          ? 'Hemant and Vishal flew you to their island and locked you in a cell.\n\nTap 🎤 and talk to Karan and Hari Om. They are coming to rescue you!'
          : 'Hemant and Vishal took Ishu and Jay Lakshmi to their island far away.\n\nCheck your phone 📱 and keep 🎤 on. Talk to the girls, they are locked in a cell!\n\nChapter 2 begins: find 5 things for your bags 🎒, build a car, cross the mountain, the jungle and the lake!');
    } else if (join) {
      toast(isGirl(me.who) ? '🔒 You are locked in the cell. Talk to your friends with 🎤' : '🚨 Ishu and Jay Lakshmi are captives. Check your phone 📱');
      phoneRefresh(false);
    }
  } else if (next.stage === 'fly') {
    const now = serverNow !== undefined ? serverNow : nowSync();
    if (now - next.at < HOMEFLY_MS - 1500) beginCutscene(next.at, false, 'home');
    else toast('✈️ The plane is landing at home…');
  } else if (stageIndex(next.stage) > stageIndex('captive')) {
    chapter2Stage(next, join, prev);
  } else if (next.stage === 'flowers') {
    phoneRefresh();
    if (join && isGirl(me.who)) toast('🌙 Moonflowers bloom at night in the garden');
  }
  renderMissions();
}

// ------------------------------------------------------------------ full screen (hides the browser's address bar)
const isAppMode = () => matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function inFullscreen() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
async function goFullscreen() {
  if (isAppMode() || inFullscreen()) return;
  const el = document.documentElement;
  try {
    if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
    else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
  } catch { return; }
  try { if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape'); } catch { /* not allowed here */ }
}
function leaveFullscreen() {
  try { if (document.exitFullscreen) document.exitFullscreen(); else if (document.webkitExitFullscreen) document.webkitExitFullscreen(); } catch { /* ignore */ }
}
$('btnFull').addEventListener('click', () => {
  if (isAppMode()) { toast('Already full screen 👍'); return; }
  if (inFullscreen()) leaveFullscreen(); else goFullscreen();
  $('menu').classList.add('hidden'); uiOpen = anyUiOpen();
});
const updateFullBtn = () => { $('btnFull').textContent = inFullscreen() ? '⛶ Exit full screen' : '⛶ Full screen'; setTimeout(onResize, 200); };
document.addEventListener('fullscreenchange', updateFullBtn);
document.addEventListener('webkitfullscreenchange', updateFullBtn);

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
  goFullscreen();
  const s = savedSession(); if (!s) return;
  setLobbyMsg('Connecting…', true);
  net.start({ t: 'resume', code: s.code, token: s.token });
});
$('btnForget').addEventListener('click', () => { store.del('kiw-session'); updateResumeBox(); });
$('btnCreate').addEventListener('click', () => {
  goFullscreen();
  if (!pickedWho) { setLobbyMsg('Please choose who you are first.'); return; }
  // the level folders: pick which level this room will play
  const list = $('levelList');
  list.textContent = '';
  for (const L of LEVELS) {
    const b = document.createElement('button');
    b.className = 'levelBtn' + (L.ready ? '' : ' locked');
    b.innerHTML = `<b>${L.icon} ${L.title}</b><span>${L.text}</span>`;
    if (L.ready) b.addEventListener('click', () => {
      $('levelPick').classList.add('hidden');
      goFullscreen();
      setLobbyMsg('Creating your room…', true);
      net.start({ t: 'create', who: pickedWho, level: L.id });
    });
    list.appendChild(b);
  }
  $('levelPick').classList.remove('hidden');
});
$('levelBack').addEventListener('click', () => $('levelPick').classList.add('hidden'));
function doJoin() {
  goFullscreen();
  if (!pickedWho) { setLobbyMsg('Please choose who you are first.'); return; }
  const code = $('codeInput').value.trim();
  if (code.length < 4) { setLobbyMsg('Enter the room code your friend shared.'); return; }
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
  voice.stopMic(); updateMicButton();
  endCutscene(false);
  game.inGame = false;
  $('hud').classList.add('hidden');
  $('lobby').classList.remove('hidden');
  $('menu').classList.add('hidden');
  $('chapterCard').classList.add('hidden');
  $('phone').classList.add('hidden');
  $('fade').classList.remove('on');
  uiOpen = false;
  clearFoes();
  for (const w of WHOS) if (peers[w]) { peers[w].has = false; peers[w].connected = false; peers[w].avatar.root.visible = false; }
  lastStage = null;
  setLobbyMsg(msg || '', false);
  updateResumeBox();
}


// ------------------------------------------------------------------ level 2: bikes, laps, the action button, games
const minigames = createMinigames({ $, send: (m) => net.send(m), getWho: () => me.who });
function showBike(av, who, on, dt) {
  if (!av) return;
  if (on && !av.bike) { av.bike = makeBike(BIKE_COLORS[who] || 0x3b82c4); av.bike.group.position.y = 0.0; av.root.add(av.bike.group); }
  if (!av.bike) return;
  av.bike.group.visible = on;
  if (!on) { av._bp = null; return; }
  const p = av.root.position;
  const sp = av._bp ? Math.hypot(p.x - av._bp.x, p.z - av._bp.z) / Math.max(dt, 0.001) : 0;
  av._bp = { x: p.x, z: p.z };
  for (const w of av.bike.wheels) w.rotation.x += Math.min(sp, 14) * dt / 0.33;
}
function nearStand() { return BIKE_STANDS.some((s) => Math.hypot(me.x - s.x, me.z - s.z) < 6.5); }
function currentAction() {
  if (!game.inGame || !me.who || (cutscene && cutscene.mode === 'full') || uiOpen) return null;
  const st = stageOf(), goal = STAGE_GOALS[st];
  if (goal && !isGirl(me.who) && Math.hypot(me.x - goal.pt.x, me.z - goal.pt.z) <= goal.r) {
    const lakeReady = st !== 'lake' || (() => { const l = progressOf(worldState).stage('lake'); return l.total && l.have >= l.total; })();
    const sleeping = st === 'sleep' && worldState.story.sleeping;
    if (lakeReady && !sleeping) return { label: '✅ Complete', cls: 'complete', fn: () => net.send({ t: 'complete' }) };
  }
  if (seat >= 0 || me.swimming) return null;
  if (me.bike) return { label: '🚲 Get off', fn: () => { me.bike = false; } };
  if (nearStand()) return { label: '🚲 Take my bike', fn: () => { me.bike = true; me.sitting = false; toast('🚲 Joystick to ride! Try a lap on the 🏁 track'); } };
  if (inMansion(me.x, me.z) && Math.abs(me.y - MFLOOR(1)) < 2 && Math.hypot(me.x - GAME_SPOT.x, me.z - GAME_SPOT.z) < 5) return { label: '🎮 Games', fn: () => minigames.open() };
  return null;
}
let actNow = null;
function updateAction() {
  actNow = currentAction();
  const b = $('btnAct');
  b.classList.toggle('hidden', !actNow);
  if (actNow) { b.textContent = actNow.label; b.classList.toggle('complete', actNow.cls === 'complete'); }
}
$('btnAct').addEventListener('click', () => { updateAction(); if (actNow) actNow.fn(); updateAction(); });

// timed laps around the oval track (checkpoints 1, 2, 3 then the finish line)
const lap = { on: false, next: 0, t0: 0, n: 0, best: Number(store.get('kiw-best-lap') || 0) };
const LAP_SEQ = [Math.PI, Math.PI * 1.5, 0, Math.PI / 2];
const angD = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const fmtT = (ms) => { const s = ms / 1000; return Math.floor(s / 60) + ':' + (s % 60).toFixed(1).padStart(4, '0'); };
function updateLap() {
  const hud = $('lapHud');
  if (!me.bike) { lap.on = false; hud.classList.add('hidden'); return; }
  const tp = trackPos(me.x, me.z), onTrack = tp.off < 0.3;
  const now = performance.now();
  if (!onTrack && tp.off > 0.7) lap.on = false;
  if (!lap.on) {
    if (onTrack && angD(tp.th, Math.PI / 2) < 0.12) { lap.on = true; lap.next = 0; lap.t0 = now; toast('🏁 Go! Ride around the track'); }
  } else if (onTrack && angD(tp.th, LAP_SEQ[lap.next]) < 0.2) {
    lap.next++;
    if (lap.next >= LAP_SEQ.length) {
      const t = now - lap.t0; lap.n++; lap.next = 0; lap.t0 = now;
      const rec = !lap.best || t < lap.best;
      if (rec) { lap.best = t; store.set('kiw-best-lap', String(Math.round(t))); }
      toast(`🏁 Lap ${lap.n}: ${fmtT(t)}${rec ? ' · new best! 🏆' : ''}`, true);
    }
  }
  hud.classList.remove('hidden');
  hud.textContent = lap.on ? `🏁 Lap ${lap.n + 1} · ${fmtT(now - lap.t0)}${lap.best ? ' · best ' + fmtT(lap.best) : ''}` : '🏁 Ride through the START gate to begin a lap' + (lap.best ? ' · best ' + fmtT(lap.best) : '');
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
function anyUiOpen() {
  return !$('menu').classList.contains('hidden') || !$('chatForm').classList.contains('hidden') || !$('phone').classList.contains('hidden') || !$('chapterCard').classList.contains('hidden');
}
function openChat(open) {
  $('chatForm').classList.toggle('hidden', !open);
  uiOpen = anyUiOpen();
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
$('btnCloseMenu').addEventListener('click', () => { $('menu').classList.add('hidden'); uiOpen = anyUiOpen(); });
$('btnLeave').addEventListener('click', () => { store.del('kiw-session'); leaveToLobby(''); });
$('btnQuality').addEventListener('click', () => { quality = quality === 'high' ? 'low' : 'high'; store.set('kiw-quality', quality); fpsT = 0; applyQuality(); });
$('btnTime').addEventListener('click', () => {
  const night = isNight(hourAt(nowSync(), game.clock));
  net.send({ t: 'settime', hour: night ? 9 : 21 });
  $('menu').classList.add('hidden'); uiOpen = anyUiOpen();
});
let ch3Armed = 0;
$('btnCh3').addEventListener('click', () => {
  if (stageIndex(stageOf()) < stageIndex('island')) { toast('Chapter 3 starts when you land on the island'); return; }
  if (!ch3Armed) {
    $('btnCh3').textContent = 'Tap again to restart chapter 3';
    ch3Armed = setTimeout(() => { ch3Armed = 0; $('btnCh3').textContent = '🏝️ Restart chapter 3 (island)'; }, 3500);
    return;
  }
  clearTimeout(ch3Armed); ch3Armed = 0;
  $('btnCh3').textContent = '🏝️ Restart chapter 3 (island)';
  net.send({ t: 'story_ch3' });
  $('menu').classList.add('hidden'); uiOpen = anyUiOpen();
});
let ch2Armed = 0;
$('btnCh2').addEventListener('click', () => {
  if (stageIndex(stageOf()) < 2) { toast('Chapter 2 starts after the kidnapping'); return; }
  if (!ch2Armed) {
    $('btnCh2').textContent = 'Tap again to restart chapter 2';
    ch2Armed = setTimeout(() => { ch2Armed = 0; $('btnCh2').textContent = '🎒 Restart chapter 2 (bags)'; }, 3500);
    return;
  }
  clearTimeout(ch2Armed); ch2Armed = 0;
  $('btnCh2').textContent = '🎒 Restart chapter 2 (bags)';
  net.send({ t: 'story_ch2' });
  $('menu').classList.add('hidden'); uiOpen = anyUiOpen();
});
let resetArmed = 0;
$('btnStoryReset').addEventListener('click', () => {
  if (!resetArmed) {
    $('btnStoryReset').textContent = 'Tap again to restart chapter 1';
    resetArmed = setTimeout(() => { resetArmed = 0; $('btnStoryReset').textContent = '↺ Restart story chapter 1'; }, 3500);
    return;
  }
  clearTimeout(resetArmed); resetArmed = 0;
  $('btnStoryReset').textContent = '↺ Restart story chapter 1';
  net.send({ t: 'story_reset' });
  $('menu').classList.add('hidden'); uiOpen = anyUiOpen();
});
$('btnCopy').addEventListener('click', async () => {
  const link = `${location.origin}/?room=${game.code}`;
  const text = `Come play with us in "Karan & Ishu: Our Little World" 🌸\nRoom code: ${game.code}\n${link}`;
  try {
    if (navigator.share) await navigator.share({ text });
    else { await navigator.clipboard.writeText(text); toast('Invite copied 💌'); }
  } catch { /* cancelled */ }
});

$('btnHint').addEventListener('click', () => {
  const p = progressOf(worldState);
  const hour = hourAt(nowSync(), game.clock);
  const mine = { x: me.x, z: me.z };
  const nearest = (list) => list.sort((a, b) => Math.hypot(a.x - mine.x, a.z - mine.z) - Math.hypot(b.x - mine.x, b.z - mine.z))[0];
  const st = stageOf();
  if (st === 'flowers' && isGirl(me.who) && p.moon.have < p.moon.total) {
    if (!isNight(hour)) { toast('Moonflowers bloom only at night 🌙 Open ☰ and tap "Make it night".'); return; }
    const left = ITEMS.filter((i) => i.mission === 'moon' && !worldState.collected[i.id]);
    const t = nearest(left); world.showBeacon(t.x, t.z); toast('A moonflower is glowing over there 🌙');
    return;
  }
  if (st === 'fly') { toast('✈️ The plane is flying everybody home…'); return; }
  if (st === 'freed') { toast('Everyone is safe! More adventures are coming 💕'); return; }
  if (girlsCaptive(st)) {
    if (isGirl(me.who)) { toast('🔒 Talk to Karan and Hari Om with 🎤. They are coming!'); return; }
    if (st === 'island') {
      const up = Object.values(foes).filter((f) => f.kind === 'guard' && f.st !== 2).map((f) => ({ x: f.av.root.position.x, z: f.av.root.position.z }));
      if (up.length) { const t = nearest(up); world.showBeacon(t.x, t.z); toast('A guard is there. Sneak up from behind 🔪'); return; }
    }
    if (st === 'boss') { world.showBeacon(900, 880); toast('Hemant and Vishal are on the mountain top 👿'); return; }
    const left = stageItems(st).filter((i) => !worldState.collected[i.id]);
    if (left.length) { const t = nearest(left); world.showBeacon(t.x, t.z); toast('Follow the glow ✨'); return; }
    const goal = STAGE_GOALS[st];
    if (goal) { world.showBeacon(goal.pt.x, goal.pt.z); toast('Go there together ✨'); return; }
    toast('Keep going, you are doing great 💪');
    return;
  }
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
  if (!game.inGame || uiOpen || (cutscene && cutscene.mode === 'full')) return;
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
  if (k === 'm') $('btnMic').click();
  if (k === 'f') doStab();
  if (k === 'g') doShoot();
  input.keys.add(k);
});
window.addEventListener('keyup', (e) => input.keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => { input.keys.clear(); input.jx = input.jy = 0; });
document.addEventListener('visibilitychange', () => { if (!document.hidden) net.nudge(); });
window.addEventListener('online', () => net.nudge());

// ------------------------------------------------------------------ movement
function collide(x, z, R = 0.35, y = -1e9) {
  for (const c of world.colliders) {
    if (c.y0 !== undefined && !(y < c.y1 - 0.1 && y + 1.5 > c.y0 + 0.1)) continue;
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
  if (pst[me.who] && pst[me.who].down) { me.anim = 'sit'; input.jump = false; input.jx = input.jy = 0; return; }
  if (seat >= 0) {
    if (seat === 0) driveCar(dt);
    const sp = seatPos(seat);
    me.x = sp.x; me.z = sp.z; me.y = groundAt(carSt.x, carSt.z) + 0.3; me.ry = carSt.ry; me.vy = 0; me.grounded = true; me.swimming = false;
    me.anim = 'sit';
    input.jump = false;
    return;
  }
  if (stageOf() === 'ferry' && !isGirl(me.who)) {
    const r = raftAt(worldState.story, nowSync());
    me.x = r.x + (me.who === 'karan' ? -0.6 : 0.6); me.z = r.z + (me.who === 'karan' ? -0.9 : 0.9); me.y = WATER_Y + 0.55; me.ry = Math.PI / 2; me.vy = 0; me.grounded = true; me.swimming = false;
    me.anim = 'sit';
    input.jump = false;
    return;
  }
  const frozen = !!(cutscene && cutscene.mode === 'full');
  let ix = input.jx, iz = -input.jy;
  if (!uiOpen && !frozen) {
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

  const pd = poolDepth(me.x, me.z, me.y);
  const depth = Math.max(waterDepthAt(me.x, me.z), pd);
  me.swimming = depth > 0.75;
  if (me.swimming && me.bike) { me.bike = false; toast('🚲 You got off the bike'); }
  if (me.bike && inMansion(me.x, me.z)) { me.bike = false; toast('🚲 No bikes inside the house'); }
  if (me.bike) me.sitting = false;
  if (mag > 0 && me.sitting) me.sitting = false;

  let speed = 0;
  if (mag > 0) speed = me.swimming ? 3.2 : me.bike ? 11 : wantRun ? 8.2 : 4.4;
  speed *= Math.min(1, mag * 1.15);

  if (mag > 0) {
    const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw);
    const dx = fx * iz + rx * ix, dz = fz * iz + rz * ix;
    const dl = Math.hypot(dx, dz) || 1;
    const step = speed * dt;
    let nx = me.x + (dx / dl) * step, nz = me.z + (dz / dl) * step;
    [nx, nz] = collide(nx, nz, 0.35, me.y);
    // slope limit: very steep rock faces block you, gentle slopes are fine
    const rise = groundFor(nx, nz, me.y) - groundFor(me.x, me.z, me.y);
    const run = Math.hypot(nx - me.x, nz - me.z);
    const deepWild = inWild(nx, nz) && wildWaterDepth(nx, nz) > 1.2;
    const climbable = (!me.grounded || rise <= run * 1.15 + 0.05) && !deepWild;
    if (climbable) { me.x = nx; me.z = nz; }
    [me.x, me.z] = clampToWorld(me.x, me.z);
    const target = Math.atan2(dx, dz);
    let d = target - me.ry; d = Math.atan2(Math.sin(d), Math.cos(d));
    me.ry += d * Math.min(1, dt * 12);
  }

  const gh = groundFor(me.x, me.z, me.y);
  if (me.swimming) {
    const surface = (pd > 0.75 ? POOL.waterY : WATER_Y) - 0.55;
    me.y += (surface - me.y) * Math.min(1, dt * 8);
    me.vy = 0; me.grounded = false;
    if (input.jump) { me.vy = 5; me.swimming = false; }
  } else {
    if (me.grounded && input.jump && !me.sitting && !me.bike) { me.vy = 7; me.grounded = false; }
    me.vy -= 20 * dt;
    me.y += me.vy * dt;
    if (me.y <= gh) { me.y = gh; me.vy = 0; me.grounded = true; }
    else if (me.grounded && me.y - gh < 0.35 && me.vy <= 0) { me.y = gh; }
    else if (me.y > gh + 0.05) me.grounded = false;
  }
  input.jump = false;

  me.anim = me.bike ? 'bike' : me.sitting ? 'sit' : me.swimming ? 'swim' : !me.grounded ? 'jump' : mag > 0 ? (wantRun ? 'run' : 'walk') : 'idle';
}

// ------------------------------------------------------------------ collecting
function tryCollect(hour) {
  if (!game.inGame || (cutscene && cutscene.mode === 'full')) return;
  const now = performance.now();
  const near = [];
  const kit = ITEMS.find((i) => i.id === 'kitten');
  if (!worldState.collected.kitten) near.push({ id: 'kitten', x: kit.x, z: kit.z });
  for (const it of ITEMS) {
    if (it.kind === 'kitten' || worldState.collected[it.id]) continue;
    if (itemNeedsNight(it) && !isNight(hour)) continue;
    if (!canCollect(it, me.who)) continue;
    if (!itemActive(it, stageOf())) continue;
    if (it.kind === 'moonflower' && stageOf() !== 'flowers') continue;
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
let carSendT = 0, sendT = 0, lastSent = '', hudT = 0, peerT = 0, last = performance.now();
const tmpV = new THREE.Vector3();
const lookV = new THREE.Vector3();
const pipView = $('pipView');

// If the phone cannot keep up on High graphics, switch to Battery saver by itself.
let fpsT = 0, fpsN = 0;
function watchFps(rawDt) {
  if (quality !== 'high' || document.hidden) { fpsT = 0; fpsN = 0; return; }
  fpsT += rawDt; fpsN++;
  if (fpsT >= 6) {
    const fps = fpsN / fpsT;
    fpsT = 0; fpsN = 0;
    if (fps < 22 && game.inGame) {
      quality = 'low'; store.set('kiw-quality', 'low'); applyQuality();
      toast('Switched to Battery saver graphics so the game stays smooth. You can change it in the menu.', true);
    }
  }
}

function frame(nowMs) {
  requestAnimationFrame(frame);
  watchFps(Math.min(1, (nowMs - last) / 1000));
  const dt = Math.min(0.05, (nowMs - last) / 1000);
  last = nowMs;

  const hour = game.clock ? hourAt(nowSync(), game.clock) : 10;
  if (story.active) story.update(dt);
  const fullCut = !!(cutscene && cutscene.mode === 'full' && story.active);

  if (game.inGame && me.avatar) {
    stepPlayer(dt);
    me.avatar.root.position.set(me.x, me.y, me.z);
    me.avatar.root.rotation.y = me.ry;
    showBike(me.avatar, me.who, me.anim === 'bike', dt);
    animateAvatar(me.avatar, me.anim === 'bike' ? 'sit' : me.anim, dt);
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

  if (seat === 0) {
    carSendT += dt;
    if (carSendT > 0.1) { carSendT = 0; net.send({ t: 'car', x: +carSt.x.toFixed(2), z: +carSt.z.toFixed(2), ry: +carSt.ry.toFixed(3) }); }
  }
  {
    const cs = world.wild.carState;
    if (carSt.has && seat !== 0 && carSt.init) {
      const k2 = Math.min(1, dt * 10), ox = carSt.x, oz = carSt.z;
      if (Math.hypot(carSt.tx - carSt.x, carSt.tz - carSt.z) > 40) { carSt.x = carSt.tx; carSt.z = carSt.tz; }
      carSt.x += (carSt.tx - carSt.x) * k2; carSt.z += (carSt.tz - carSt.z) * k2;
      carSt.ry += angDiff(carSt.tr, carSt.ry) * k2;
      carSt.speed = Math.hypot(carSt.x - ox, carSt.z - oz) / Math.max(dt, 0.001);
    }
    cs.x = carSt.x; cs.z = carSt.z; cs.ry = carSt.ry; cs.speed = carSt.speed;
    if (seat >= 0 && camId === null) cam.yaw += angDiff(carSt.ry + Math.PI, cam.yaw) * Math.min(1, dt * 1.8);
  }
  for (const w of WHOS) {
    const p = peers[w];
    if (!p || !p.has) continue;
    const k = Math.min(1, dt * 9), r = p.avatar.root;
    const pseat = carSt.has ? carSt.seats.indexOf(w) : -1;
    if (pseat >= 0) {
      const sp = seatPos(pseat);
      r.position.set(sp.x, groundAt(carSt.x, carSt.z) + 0.3, sp.z); r.rotation.y = carSt.ry;
      animateAvatar(p.avatar, 'sit', dt);
      continue;
    }
    r.position.x += (p.tx - r.position.x) * k;
    r.position.y += (p.ty - r.position.y) * k;
    r.position.z += (p.tz - r.position.z) * k;
    let d = p.try_ - r.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
    r.rotation.y += d * k;
    showBike(p.avatar, w, p.anim === 'bike', dt);
    animateAvatar(p.avatar, p.anim === 'bike' ? 'sit' : p.anim, dt);
  }

  stepFoes(dt);
  stepTracers(dt);

  // camera: follows us (smoothly, never under the ground), or the cutscene director
  if (fullCut) {
    camera.position.copy(story.camera.pos);
    camera.lookAt(story.camera.look);
    focus.copy(story.camera.look);
    cam.ready = false;
  } else {
    focus.set(me.x, me.y + 1.3, me.z);
    const cp = Math.cos(cam.pitch);
    tmpV.set(focus.x + Math.sin(cam.yaw) * cp * cam.dist, focus.y + Math.sin(cam.pitch) * cam.dist, focus.z + Math.cos(cam.yaw) * cp * cam.dist);
    const minY = Math.max(groundAt(tmpV.x, tmpV.z) + 0.8, WATER_Y + 0.4);
    if (tmpV.y < minY) tmpV.y = minY;
    if (!cam.ready) { cam.pos.copy(tmpV); cam.ready = true; } else cam.pos.lerp(tmpV, Math.min(1, dt * 9));
    camera.position.copy(cam.pos);
    camera.lookAt(focus);
  }

  const players = {};
  if (me.who) players[me.who] = { x: me.x, z: me.z, ry: me.ry };
  for (const w of WHOS) { const p = peers[w]; if (p && p.avatar.root.visible) players[w] = { x: p.avatar.root.position.x, z: p.avatar.root.position.z, ry: p.avatar.root.rotation.y }; }
  world.update(dt, hour, focus, players, nowSync());
  if (world.town) {
    world.town.update(me, performance.now() / 1000);
    for (const w of WHOS) world.town.setRiding(w, w === me.who ? me.anim === 'bike' : !!(peers[w] && peers[w].connected && peers[w].anim === 'bike'));
  }

  renderer.render(scene, camera);

  // the "phone video": the same scene seen by another camera inside the phone frame
  if (cutscene && cutscene.mode === 'pip' && story.active) {
    const r = pipView.getBoundingClientRect();
    const bx = 8; // the frame border
    const w = r.width - bx * 2, h = r.height;
    if (w > 20 && h > 20) {
      pipCam.aspect = w / h;
      pipCam.updateProjectionMatrix();
      pipCam.position.copy(story.camera.pos);
      lookV.copy(story.camera.look);
      pipCam.lookAt(lookV);
      const vx = r.left + bx, vy = window.innerHeight - r.bottom;
      renderer.setScissorTest(true);
      renderer.setViewport(vx, vy, w, h);
      renderer.setScissor(vx, vy, w, h);
      renderer.render(scene, pipCam);
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
    }
  }
  if (wantPhoto) { wantPhoto = false; savePhoto(); }

  if (story.active) {
    const cap = story.caption;
    if (cutscene && cutscene.mode === 'full') { if ($('cineCap').textContent !== cap) $('cineCap').textContent = cap; }
    else if ($('pipCap').textContent !== cap) $('pipCap').textContent = cap;
  }

  peerT += dt;
  if (peerT > 0.2) { peerT = 0; renderPeers(); }
  hudT += dt;
  if (hudT > 0.3) {
    hudT = 0;
    updateCarButton();
    updateCombatHud();
    updateAction();
    updateLap();
    const night = isNight(hour);
    clockEl.textContent = `${night ? '🌙' : '☀️'} ${formatHour(hour)}`;
    $('btnTime').textContent = night ? '☀️ Make it day' : '🌙 Make it night';
  }
}
requestAnimationFrame(frame);

// Small hooks so the automatic tests can look at the game from outside.
window.__kiw = {
  me, peers, game, world, story, voice, cam, camera, scene, carSt, input, foes, pst, carSeat: () => seat,
  get worldState() { return worldState; },
  get cutscene() { return cutscene; },
  beginCutscene,
  endCutscene,
};
