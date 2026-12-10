// Karan & Ishu: Our Little World - multiplayer server.
// One tiny Node process: serves the game files and runs private rooms (up to 4 players) over WebSocket.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import * as S from './shared.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const ROOMS_FILE = path.join(DATA_DIR, 'rooms.json');
const PUBLIC_DIR = __dirname;
// Only the game files are public (never server.js, data or package files).
const PUBLIC_FILES = new Set(['index.html', 'style.css', 'game.js', 'avatar.js', 'world.js', 'net.js', 'shared.js', 'voice.js', 'story.js', 'wild.js']);
const VENDOR_DIR = path.join(__dirname, 'node_modules', 'three', 'build');

const ROOM_TTL_MS = 30 * 24 * 3600 * 1000;
const FRESH_MS = 6000; // a player position older than this does not count for "players nearby"
const KID_MS = Number(process.env.KIDNAP_MS) || S.KIDNAP_MS;
const SLEEP_MS = Number(process.env.SLEEP_MS) || 9000;
const FERRY_MS = Number(process.env.FERRY_MS) || S.FERRY_MS;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const EMOTE_SET = new Set(S.EMOTES);
const ANIM_SET = new Set(S.ANIMS);
const MAX_VOICE_FRAME = 2600;

// ---------------------------------------------------------------- static files
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function serveFile(res, baseDir, rel, cache) {
  const full = path.resolve(baseDir, '.' + path.sep + rel);
  if (full !== baseDir && !full.startsWith(baseDir + path.sep)) { res.writeHead(403).end('Forbidden'); return; }
  fs.readFile(full, (err, buf) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found'); return; }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': cache,
    });
    res.end(buf);
  });
}

const server = http.createServer((req, res) => {
  let pathname = '/';
  try { pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  if (pathname === '/health') { res.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok'); return; }
  if (pathname.startsWith('/vendor/')) { serveFile(res, VENDOR_DIR, pathname.slice('/vendor/'.length), 'public, max-age=86400'); return; }
  if (pathname === '/') pathname = '/index.html';
  if (!PUBLIC_FILES.has(pathname.slice(1))) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found'); return; }
  serveFile(res, PUBLIC_DIR, pathname.slice(1), 'no-cache');
});

// ---------------------------------------------------------------- rooms
const rooms = new Map();

function newPlayer(p) {
  return { token: p.token, state: p.state || null, ws: null, lastSeen: p.lastSeen || 0 };
}

function emptyPlayers() {
  const o = {};
  for (const w of S.WHOS) o[w] = null;
  return o;
}

function loadRooms() {
  try {
    const data = JSON.parse(fs.readFileSync(ROOMS_FILE, 'utf8'));
    for (const r of data.rooms || []) {
      if (Date.now() - (r.lastActive || 0) > ROOM_TTL_MS) continue;
      const players = emptyPlayers();
      for (const w of S.WHOS) if (r.players?.[w]) players[w] = newPlayer(r.players[w]);
      const room = {
        code: r.code,
        createdAt: r.createdAt,
        lastActive: r.lastActive || Date.now(),
        clock: r.clock,
        world: {
          collected: r.world?.collected || {},
          done: r.world?.done || {},
          hearts: r.world?.hearts || 0,
          story: r.world?.story || S.newStory(),
          car: r.world?.car || null,
        },
        players,
        lastCheck: 0,
      };
      rooms.set(r.code, room);
      if (room.world.story.stage === 'kidnap') scheduleCaptive(room);
      scheduleStageTimer(room);
    }
    console.log(`Loaded ${rooms.size} room(s) from disk`);
  } catch { /* first run */ }
}

let saveTimer = null;
function markDirty() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => { saveTimer = null; saveRooms(); }, 2000);
}
function saveRooms() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const out = [];
    for (const r of rooms.values()) {
      const players = {};
      for (const w of S.WHOS) {
        const p = r.players[w];
        players[w] = p ? { token: p.token, state: p.state, lastSeen: p.lastSeen } : null;
      }
      out.push({ code: r.code, createdAt: r.createdAt, lastActive: r.lastActive, clock: r.clock, world: r.world, players });
    }
    const tmp = ROOMS_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ rooms: out }));
    fs.renameSync(tmp, ROOMS_FILE);
  } catch (e) {
    console.error('Could not save rooms:', e.message);
  }
}

const isConnected = (p) => !!(p && p.ws && p.ws.readyState === 1);
const publicWorld = (room) => ({ collected: room.world.collected, done: room.world.done, hearts: room.world.hearts, story: room.world.story, car: room.world.car || null });
const currentHour = (room) => S.hourAt(Date.now(), room.clock);

function send(ws, obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}
function toRoom(room, obj, exceptWho = null) {
  for (const w of S.WHOS) {
    const p = room.players[w];
    if (p && w !== exceptWho) send(p.ws, obj);
  }
}

function newCode() {
  for (;;) {
    let code = '';
    const bytes = crypto.randomBytes(5);
    for (let i = 0; i < 5; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    if (!rooms.has(code)) return code;
  }
}

// ---------------------------------------------------------------- story
function stateAt(x, z, ry = 0, a = 'idle') {
  return { x, y: S.groundAt(x, z), z, ry, a, at: Date.now() };
}

// Moves a player (online or offline) somewhere; online players are told to teleport.
function placePlayer(room, who, x, z, ry) {
  const p = room.players[who];
  if (!p) return;
  p.state = stateAt(x, z, ry);
  if (isConnected(p)) {
    send(p.ws, { t: 'teleport', x, y: p.state.y, z, ry });
    toRoom(room, { t: 'state', who, ...p.state }, who);
  }
}

function placeCaptive(room, who) {
  const c = S.cellSpawnFor(who);
  placePlayer(room, who, c.x, c.z, Math.PI);
}

function startKidnap(room) {
  room.world.story = { stage: 'kidnap', at: Date.now() };
  toRoom(room, { t: 'story', story: room.world.story, serverNow: Date.now() });
  scheduleCaptive(room);
  markDirty();
}

function scheduleCaptive(room) {
  clearTimeout(room.storyTimer);
  const wait = Math.max(250, room.world.story.at + KID_MS + 500 - Date.now());
  room.storyTimer = setTimeout(() => toCaptive(room), wait);
}

function toCaptive(room) {
  room.world.story = { stage: 'captive', at: Date.now() };
  for (const w of S.GIRLS) placeCaptive(room, w);
  toRoom(room, { t: 'story', story: room.world.story, serverNow: Date.now() });
  markDirty();
}


// ---------------------------------------------------------------- chapter 2: the journey
function setStage(room, stage, extra = {}) {
  room.world.story = { stage, at: Date.now(), ...extra };
  toRoom(room, { t: 'story', story: room.world.story, serverNow: Date.now() });
  toRoom(room, { t: 'world', world: publicWorld(room) });
  scheduleStageTimer(room);
  markDirty();
}

function setClock(room, hour) {
  room.clock = { startMs: Date.now(), startHour: hour };
  toRoom(room, { t: 'clock', clock: room.clock, serverNow: Date.now(), by: null });
}

function startDrive(room) {
  const car = S.WILD_PTS.car;
  room.world.car = { x: car.x, z: car.z, ry: Math.PI / 2, seats: [null, null] };
  const st = S.WILD_PTS.start;
  placePlayer(room, 'karan', st.x, st.z - 2, Math.PI / 2);
  placePlayer(room, 'hariom', st.x, st.z + 2, Math.PI / 2);
  setStage(room, 'drive');
}

function scheduleStageTimer(room) {
  clearTimeout(room.stageTimer);
  const st = room.world.story;
  if (st.stage === 'sleep' && st.sleeping) {
    room.stageTimer = setTimeout(() => { setClock(room, 6); setStage(room, 'lake'); }, Math.max(250, st.at + SLEEP_MS - Date.now()));
  } else if (st.stage === 'ferry') {
    room.stageTimer = setTimeout(() => {
      placePlayer(room, 'karan', S.ARRIVE.x, S.ARRIVE.z - 2, Math.PI / 2);
      placePlayer(room, 'hariom', S.ARRIVE.x, S.ARRIVE.z + 2, Math.PI / 2);
      setStage(room, 'island');
    }, Math.max(250, st.at + FERRY_MS + 400 - Date.now()));
  }
}

// Called whenever something changes (an item is picked up or a player moves).
function checkStage(room) {
  const w = room.world, st = w.story.stage;
  if (S.ITEM_STAGES.includes(st)) {
    const p = S.progressOf(w).stage(st);
    if (p.total && p.have === p.total) {
      if (st === 'captive') setStage(room, 'car');
      else if (st === 'car') startDrive(room);
      else if (st === 'jungle') setStage(room, 'camp');
      else if (st === 'camp') setStage(room, 'sleep');
      else if (st === 'lake' && twoNearBoys(room, S.STAGE_GOALS.lake)) setStage(room, 'ferry');
    }
    return;
  }
  const g = S.STAGE_GOALS[st];
  if (!g || !twoNearBoys(room, g)) return;
  if (st === 'drive') setStage(room, 'climb');
  else if (st === 'climb') setStage(room, 'jungle');
  else if (st === 'sleep' && !w.story.sleeping) { setClock(room, 21); setStage(room, 'sleep', { sleeping: true }); }
}

function twoNearBoys(room, g) {
  const now = Date.now();
  return S.BOYS.every((b) => {
    const p = room.players[b];
    return isConnected(p) && p.state && now - p.state.at <= FRESH_MS && Math.hypot(p.state.x - g.pt.x, p.state.z - g.pt.z) <= g.r;
  });
}

// Back to the beginning of chapter 2 (bags), everybody at home, girls still in the cell.
function resetChapter2(room) {
  clearTimeout(room.stageTimer);
  for (const it of S.ITEMS) if (it.stage) delete room.world.collected[it.id];
  room.world.car = null;
  for (const b of S.BOYS) {
    const h = S.spawnFor(b);
    placePlayer(room, b, h.x, h.z, Math.PI);
  }
  setClock(room, 20);
  setStage(room, 'captive');
}

function resetStory(room) {
  clearTimeout(room.storyTimer);
  clearTimeout(room.stageTimer);
  room.world.story = S.newStory();
  room.world.car = null;
  for (const it of S.ITEMS) if (it.mission === 'moon' || it.stage) delete room.world.collected[it.id];
  for (const b of S.BOYS) {
    const p = room.players[b];
    if (p && p.state && (S.inWild(p.state.x, p.state.z) || S.inDen(p.state.x, p.state.z))) { const h = S.spawnFor(b); placePlayer(room, b, h.x, h.z, Math.PI); }
  }
  for (const w of S.GIRLS) {
    const p = room.players[w];
    if (p && p.state && S.inDen(p.state.x, p.state.z)) { const h = S.spawnFor(w); placePlayer(room, w, h.x, h.z, Math.PI); }
  }
  toRoom(room, { t: 'world', world: publicWorld(room) });
  toRoom(room, { t: 'story', story: room.world.story, serverNow: Date.now(), reset: true });
  markDirty();
}

// ---------------------------------------------------------------- joining
function attach(ws, room, who, token) {
  const old = room.players[who];
  if (old && old.ws && old.ws !== ws) {
    const oldWs = old.ws;
    oldWs.ctx = null; // so its close handler does nothing
    try { oldWs.close(4000, 'replaced'); } catch { /* ignore */ }
  }
  token = token || crypto.randomBytes(16).toString('hex');
  room.players[who] = { token, state: old ? old.state : null, ws, lastSeen: Date.now() };
  ws.ctx = { room, who };
  room.lastActive = Date.now();

  // A captive girl always comes back inside the cell, never outside it.
  if (S.girlsCaptive(room.world.story.stage) && S.isGirl(who)) {
    const st = room.players[who].state;
    if (!st || !S.inDen(st.x, st.z)) {
      const c = S.cellSpawnFor(who);
      room.players[who].state = stateAt(c.x, c.z, Math.PI);
    }
  }

  const mine = room.players[who].state;
  const peers = {};
  for (const w of S.WHOS) {
    if (w === who) continue;
    const p = room.players[w];
    peers[w] = { connected: isConnected(p), state: p ? p.state : null };
  }
  send(ws, {
    t: 'joined',
    code: room.code,
    who,
    token,
    serverNow: Date.now(),
    clock: room.clock,
    world: publicWorld(room),
    spawn: mine ? { x: mine.x, y: mine.y, z: mine.z, ry: mine.ry } : null,
    peers,
  });
  toRoom(room, { t: 'peer', who, connected: true, state: mine }, who);
  markDirty();
}

function authError(ws, msg) {
  send(ws, { t: 'error', msg, fatal: true });
}

function handleAuth(ws, m) {
  if (m.t === 'create') {
    if (!S.WHOS.includes(m.who)) return authError(ws, 'Choose who you are first.');
    const code = newCode();
    const room = {
      code,
      createdAt: Date.now(),
      lastActive: Date.now(),
      clock: { startMs: Date.now(), startHour: process.env.START_HOUR !== undefined ? Number(process.env.START_HOUR) : 9 },
      world: { collected: {}, done: {}, hearts: 0, story: S.STORY_STAGES.includes(process.env.START_STAGE) ? { stage: process.env.START_STAGE, at: Date.now() } : S.newStory() },
      players: emptyPlayers(),
      lastCheck: 0,
    };
    rooms.set(code, room);
    attach(ws, room, m.who);
    return;
  }
  const code = String(m.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const room = rooms.get(code);
  if (m.t === 'join') {
    if (!room) return authError(ws, 'Room not found. Please check the code.');
    if (!S.WHOS.includes(m.who)) return authError(ws, 'Choose who you are first.');
    if (isConnected(room.players[m.who])) return authError(ws, `${S.NAMES[m.who]} is already online in this room.`);
    attach(ws, room, m.who);
    return;
  }
  if (m.t === 'resume') {
    if (!room) return authError(ws, 'This room no longer exists.');
    const who = S.WHOS.find((w) => room.players[w] && room.players[w].token === m.token);
    if (!who) return authError(ws, 'Your saved session has expired.');
    attach(ws, room, who, m.token);
    return;
  }
  authError(ws, 'Please create or join a room first.');
}

// ---------------------------------------------------------------- missions
// Counts connected players whose latest position is within `radius` of a point.
function playersNear(room, pt, radius) {
  const now = Date.now();
  let n = 0;
  for (const w of S.WHOS) {
    const p = room.players[w];
    if (!isConnected(p) || !p.state || now - p.state.at > FRESH_MS) continue;
    if (Math.hypot(p.state.x - pt.x, p.state.z - pt.z) <= radius) n++;
  }
  return n;
}
const twoNear = (room, pt, radius) => playersNear(room, pt, radius) >= 2;

function completeMission(room, key) {
  const def = S.MISSIONS[key];
  room.world.done[key] = true;
  room.world.hearts += def.reward;
  toRoom(room, { t: 'mission_done', key, title: def.title, reward: def.reward });
  toRoom(room, { t: 'world', world: publicWorld(room) });
  markDirty();
}

function checkMissions(room) {
  const w = room.world;
  const prog = S.progressOf(w);
  if (!w.done.kitten && prog.kitten.found && twoNear(room, S.HOME, 15)) completeMission(room, 'kitten');
  if (!w.done.picnic && prog.picnic.have === prog.picnic.total && twoNear(room, S.PICNIC, 12)) completeMission(room, 'picnic');
  if (!w.done.stars && prog.stars.have === prog.stars.total) completeMission(room, 'stars');
  checkStage(room);
}

// Position updates arrive many times a second; check missions at most every 300 ms, but never miss the last one.
function scheduleCheck(room) {
  const wait = 300 - (Date.now() - room.lastCheck);
  if (wait <= 0) { room.lastCheck = Date.now(); checkMissions(room); return; }
  if (room.checkTimer) return;
  room.checkTimer = setTimeout(() => { room.checkTimer = null; room.lastCheck = Date.now(); checkMissions(room); }, wait + 10);
}

function tryCollect(room, who, id) {
  const item = S.ITEM_BY_ID[id];
  if (!item || room.world.collected[id]) return;
  const p = room.players[who];
  if (!p || !p.state) return;
  if (Math.hypot(p.state.x - item.x, p.state.z - item.z) > S.COLLECT_RADIUS + 5) return;
  if (S.itemNeedsNight(item) && !S.isNight(currentHour(room))) return;
  if (!S.canCollect(item, who)) return;
  if (item.kind === 'moonflower' && room.world.story.stage !== 'flowers') return;
  if (!S.itemActive(item, room.world.story.stage)) return;
  room.world.collected[id] = who;
  if (item.kind !== 'kitten') room.world.hearts += 1;
  toRoom(room, { t: 'collected', id, who });
  toRoom(room, { t: 'world', world: publicWorld(room) });
  markDirty();
  checkMissions(room);
  checkStage(room);
  if (item.mission === 'moon' && S.progressOf(room.world).moon.have === S.progressOf(room.world).moon.total) startKidnap(room);
}

// ---------------------------------------------------------------- game messages
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

function handleGame(ws, m) {
  const { room, who } = ws.ctx;
  const p = room.players[who];
  if (!p) return;

  switch (m.t) {
    case 'state': {
      if (![m.x, m.y, m.z, m.ry].every(finite)) return;
      if (Math.abs(m.x) > 1400 || Math.abs(m.z) > 1400 || Math.abs(m.y) > 300) return;
      p.state = { x: m.x, y: m.y, z: m.z, ry: m.ry, a: ANIM_SET.has(m.a) ? m.a : 'idle', at: Date.now() };
      p.lastSeen = Date.now();
      room.lastActive = p.lastSeen;
      toRoom(room, { t: 'state', who, ...p.state }, who);
      scheduleCheck(room);
      markDirty();
      break;
    }
    case 'chat': {
      const text = String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
      if (!text) return;
      toRoom(room, { t: 'chat', who, text, ts: Date.now() });
      break;
    }
    case 'emote': {
      if (!EMOTE_SET.has(m.e)) return;
      toRoom(room, { t: 'emote', who, e: m.e }, who);
      break;
    }
    case 'collect':
      tryCollect(room, who, String(m.id));
      break;
    case 'settime': {
      if (!finite(m.hour) || m.hour < 0 || m.hour >= 24) return;
      room.clock = { startMs: Date.now(), startHour: m.hour };
      toRoom(room, { t: 'clock', clock: room.clock, serverNow: Date.now(), by: who });
      markDirty();
      break;
    }
    case 'story_reset':
      resetStory(room);
      break;
    case 'story_ch2':
      if (S.stageIndex(room.world.story.stage) >= 2) resetChapter2(room);
      break;
    case 'car_enter': {
      const car = room.world.car;
      if (!car || S.isGirl(who) || car.seats.includes(who)) return;
      const pst = p.state;
      if (!pst || Math.hypot(pst.x - car.x, pst.z - car.z) > 12) return;
      const i = car.seats[0] === null ? 0 : car.seats[1] === null ? 1 : -1;
      if (i < 0) return;
      car.seats[i] = who;
      toRoom(room, { t: 'car', car });
      break;
    }
    case 'car_leave': {
      const car = room.world.car;
      if (!car) return;
      const i = car.seats.indexOf(who);
      if (i < 0) return;
      car.seats[i] = null;
      // the passenger becomes the driver if the driver gets out
      if (i === 0 && car.seats[1]) { car.seats[0] = car.seats[1]; car.seats[1] = null; }
      toRoom(room, { t: 'car', car });
      break;
    }
    case 'car': {
      const car = room.world.car;
      if (!car || car.seats[0] !== who || ![m.x, m.z, m.ry].every(finite)) return;
      if (Math.abs(m.x) > 1400 || Math.abs(m.z) > 1400) return;
      car.x = m.x; car.z = m.z; car.ry = m.ry;
      toRoom(room, { t: 'car', car }, who);
      break;
    }
    case 'ping':
      send(ws, { t: 'pong' });
      break;
    default:
      break;
  }
}

// Voice: tiny audio frames are relayed as-is to the other players of the room, prefixed with the speaker's number.
function relayVoice(ws, raw) {
  const { room, who } = ws.ctx;
  if (raw.length < 8 || raw.length > MAX_VOICE_FRAME) return;
  const out = Buffer.allocUnsafe(raw.length + 1);
  out[0] = S.WHOS.indexOf(who);
  raw.copy(out, 1);
  for (const w of S.WHOS) {
    const p = room.players[w];
    if (p && w !== who && isConnected(p)) p.ws.send(out, { binary: true });
  }
}

// ---------------------------------------------------------------- websocket
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.ctx = null;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (raw, isBinary) => {
    if (isBinary) { if (ws.ctx) relayVoice(ws, Buffer.isBuffer(raw) ? raw : Buffer.concat(raw)); return; }
    let m;
    try { m = JSON.parse(raw.toString()); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    if (!ws.ctx) { handleAuth(ws, m); return; }
    try { handleGame(ws, m); } catch (e) { console.error('handleGame error', e); }
  });
  ws.on('close', () => {
    if (!ws.ctx) return;
    const { room, who } = ws.ctx;
    const p = room.players[who];
    if (p && p.ws === ws) {
      p.ws = null;
      p.lastSeen = Date.now();
      const car = room.world.car;
      if (car && car.seats.includes(who)) {
        car.seats = car.seats.map((x) => (x === who ? null : x));
        if (!car.seats[0] && car.seats[1]) { car.seats[0] = car.seats[1]; car.seats[1] = null; }
        toRoom(room, { t: 'car', car });
      }
      toRoom(room, { t: 'peer', who, connected: false }, who);
      markDirty();
    }
  });
  ws.on('error', () => {});
});

// Drop dead connections and keep idle ones alive through proxies.
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch { /* ignore */ }
  }
}, 25000);

// Forget rooms nobody has touched for a month.
setInterval(() => {
  const now = Date.now();
  for (const [code, r] of rooms) {
    const anyOnline = S.WHOS.some((w) => isConnected(r.players[w]));
    if (!anyOnline && now - r.lastActive > ROOM_TTL_MS) rooms.delete(code);
  }
}, 3600 * 1000);

function shutdown() {
  saveRooms();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

loadRooms();
server.listen(PORT, () => console.log(`Karan & Ishu: Our Little World is running on http://localhost:${PORT}`));
