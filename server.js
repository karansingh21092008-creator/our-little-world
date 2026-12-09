// Karan & Ishu: Our Little World - multiplayer server.
// One tiny Node process: serves the game files and runs private two-player rooms over WebSocket.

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
const PUBLIC_FILES = new Set(['index.html', 'style.css', 'game.js', 'avatar.js', 'world.js', 'net.js', 'shared.js']);
const VENDOR_DIR = path.join(__dirname, 'node_modules', 'three', 'build');

const ROOM_TTL_MS = 30 * 24 * 3600 * 1000;
const FRESH_MS = 6000; // a player position older than this does not count for "both players nearby"
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const EMOTE_SET = new Set(S.EMOTES);
const ANIM_SET = new Set(S.ANIMS);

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

function loadRooms() {
  try {
    const data = JSON.parse(fs.readFileSync(ROOMS_FILE, 'utf8'));
    for (const r of data.rooms || []) {
      if (Date.now() - (r.lastActive || 0) > ROOM_TTL_MS) continue;
      rooms.set(r.code, {
        code: r.code,
        createdAt: r.createdAt,
        lastActive: r.lastActive || Date.now(),
        clock: r.clock,
        world: { collected: r.world?.collected || {}, done: r.world?.done || {}, hearts: r.world?.hearts || 0 },
        players: {
          karan: r.players?.karan ? newPlayer(r.players.karan) : null,
          ishu: r.players?.ishu ? newPlayer(r.players.ishu) : null,
        },
        lastCheck: 0,
      });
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
const publicWorld = (room) => ({ collected: room.world.collected, done: room.world.done, hearts: room.world.hearts });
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

  const other = who === 'karan' ? 'ishu' : 'karan';
  const op = room.players[other];
  const mine = room.players[who].state;
  send(ws, {
    t: 'joined',
    code: room.code,
    who,
    token,
    serverNow: Date.now(),
    clock: room.clock,
    world: publicWorld(room),
    spawn: mine ? { x: mine.x, y: mine.y, z: mine.z, ry: mine.ry } : null,
    peer: { who: other, connected: isConnected(op), state: op ? op.state : null },
  });
  toRoom(room, { t: 'peer', who, connected: true, state: mine }, who);
  markDirty();
}

function authError(ws, msg) {
  send(ws, { t: 'error', msg, fatal: true });
}

function handleAuth(ws, m) {
  if (m.t === 'create') {
    if (!S.WHOS.includes(m.who)) return authError(ws, 'Choose Karan or Ishu first.');
    const code = newCode();
    const room = {
      code,
      createdAt: Date.now(),
      lastActive: Date.now(),
      clock: { startMs: Date.now(), startHour: process.env.START_HOUR !== undefined ? Number(process.env.START_HOUR) : 9 },
      world: { collected: {}, done: {}, hearts: 0 },
      players: { karan: null, ishu: null },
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
    if (!S.WHOS.includes(m.who)) return authError(ws, 'Choose Karan or Ishu first.');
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
function bothNear(room, pt, radius) {
  const now = Date.now();
  for (const w of S.WHOS) {
    const p = room.players[w];
    if (!isConnected(p) || !p.state || now - p.state.at > FRESH_MS) return false;
    if (Math.hypot(p.state.x - pt.x, p.state.z - pt.z) > radius) return false;
  }
  return true;
}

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
  if (!w.done.kitten && prog.kitten.found && bothNear(room, S.HOME, 15)) completeMission(room, 'kitten');
  if (!w.done.picnic && prog.picnic.have === prog.picnic.total && bothNear(room, S.PICNIC, 12)) completeMission(room, 'picnic');
  if (!w.done.stars && prog.stars.have === prog.stars.total) completeMission(room, 'stars');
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
  if (item.kind === 'star' && !S.isNight(currentHour(room))) return;
  room.world.collected[id] = who;
  if (item.kind !== 'kitten') room.world.hearts += 1;
  toRoom(room, { t: 'collected', id, who });
  toRoom(room, { t: 'world', world: publicWorld(room) });
  markDirty();
  checkMissions(room);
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
      if (Math.abs(m.x) > 400 || Math.abs(m.z) > 400 || Math.abs(m.y) > 300) return;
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
    case 'ping':
      send(ws, { t: 'pong' });
      break;
    default:
      break;
  }
}

// ---------------------------------------------------------------- websocket
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.ctx = null;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (raw) => {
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
