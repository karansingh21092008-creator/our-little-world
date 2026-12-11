// End-to-end test: starts the real server and plays through the whole co-op flow with real
// WebSocket clients (no mocks). Run with: npm test
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import * as S from '../shared.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;
function check(cond, label) {
  if (!cond) { console.error('  FAIL: ' + label); process.exitCode = 1; throw new Error('Test failed: ' + label); }
  passed++; console.log('  ok  : ' + label);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function startServer(port, dataDir, env = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['server.js'], { cwd: root, env: { ...process.env, PORT: String(port), DATA_DIR: dataDir, ...env } });
    const timer = setTimeout(() => reject(new Error('server did not start')), 8000);
    p.stdout.on('data', (d) => { if (String(d).includes('running')) { clearTimeout(timer); resolve(p); } });
    p.stderr.on('data', (d) => process.stderr.write(d));
    p.on('error', reject);
  });
}
const stopServer = (p) => new Promise((resolve) => { p.on('exit', resolve); p.kill('SIGTERM'); });

function client(port) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://localhost:${port}/ws`);
    const c = { ws, msgs: [], bin: [], waiters: [] };
    ws.on('message', (raw, isBinary) => {
      if (isBinary) { c.bin.push(Buffer.from(raw)); return; }
      const m = JSON.parse(raw.toString());
      c.msgs.push(m);
      c.waiters = c.waiters.filter((w) => { if (w.pred(m)) { w.res(m); return false; } return true; });
    });
    c.send = (o) => ws.send(JSON.stringify(o));
    c.wait = (pred, ms = 2500) => new Promise((res, rej) => {
      const hit = c.msgs.find(pred);
      if (hit) return res(hit);
      const w = { pred, res };
      c.waiters.push(w);
      setTimeout(() => { c.waiters = c.waiters.filter((x) => x !== w); rej(new Error('timeout waiting for message')); }, ms);
    });
    c.clear = () => { c.msgs.length = 0; c.bin.length = 0; };
    ws.on('open', () => resolve(c));
    ws.on('error', reject);
  });
}

const pos = (x, z, extra = {}) => ({ t: 'state', x, y: S.groundAt(x, z), z, ry: 0, a: 'walk', ...extra });

async function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiw-test-'));
  const PORT = 4100 + Math.floor(Math.random() * 400);
  let server = await startServer(PORT, dataDir);

  console.log('Rooms and invite codes');
  const karan = await client(PORT);
  karan.send({ t: 'create', who: 'karan' });
  const kJoined = await karan.wait((m) => m.t === 'joined');
  check(/^[A-Z2-9]{5}$/.test(kJoined.code), 'Karan creates a room and gets a 5 character invite code');
  check(kJoined.who === 'karan' && !!kJoined.token, 'Karan receives a private reconnect token');
  check(Object.keys(kJoined.peers).sort().join() === 'hariom,ishu,jaylakshmi', 'The room has seats for the other three players');
  const code = kJoined.code;

  const bad = await client(PORT);
  bad.send({ t: 'join', code: 'ZZZZZ', who: 'ishu' });
  check((await bad.wait((m) => m.t === 'error')).msg.includes('not found'), 'Wrong code is rejected');
  bad.ws.close();

  const dup = await client(PORT);
  dup.send({ t: 'join', code, who: 'karan' });
  check((await dup.wait((m) => m.t === 'error')).msg.includes('already online'), 'A second Karan cannot join while Karan is online');
  dup.ws.close();

  const ishu = await client(PORT);
  ishu.send({ t: 'join', code: code.toLowerCase(), who: 'ishu' });
  const iJoined = await ishu.wait((m) => m.t === 'joined');
  check(iJoined.who === 'ishu' && iJoined.peers.karan.connected === true, 'Ishu joins with the code and sees Karan online');
  check((await karan.wait((m) => m.t === 'peer' && m.who === 'ishu' && m.connected)).connected, 'Karan is told Ishu arrived');

  console.log('All four players in one room');
  const hariom = await client(PORT);
  hariom.send({ t: 'join', code, who: 'hariom' });
  const hJoined = await hariom.wait((m) => m.t === 'joined');
  const jay = await client(PORT);
  jay.send({ t: 'join', code, who: 'jaylakshmi' });
  const jJoined = await jay.wait((m) => m.t === 'joined');
  check(hJoined.peers.karan.connected && hJoined.peers.ishu.connected, 'Hari Om joins and sees Karan and Ishu');
  check(['karan', 'ishu', 'hariom'].every((w) => jJoined.peers[w].connected), 'Jay Lakshmi joins and sees all three others');
  check((await karan.wait((m) => m.t === 'peer' && m.who === 'jaylakshmi')).connected === true, 'Karan is told Jay Lakshmi arrived');

  console.log('Real-time sync, chat and emotes');
  karan.send(pos(10, 20));
  for (const c of [ishu, hariom, jay]) {
    const st = await c.wait((m) => m.t === 'state' && m.who === 'karan');
    check(st.x === 10 && st.z === 20 && st.a === 'walk', 'Karan position and animation reach a teammate');
  }
  ishu.send({ t: 'chat', text: '  hello   my love  ' });
  const chat = await jay.wait((m) => m.t === 'chat');
  check(chat.who === 'ishu' && chat.text === 'hello my love', 'Text chat reaches everyone (whitespace cleaned)');
  hariom.send({ t: 'emote', e: S.EMOTES[0] });
  check((await karan.wait((m) => m.t === 'emote')).e === S.EMOTES[0], 'Emotes are delivered');
  karan.clear();
  ishu.send({ t: 'emote', e: 'not-an-emote' });
  ishu.send({ t: 'state', x: 'abc', y: 0, z: 0, ry: 0 });
  await sleep(150);
  check(karan.msgs.length === 0, 'Invalid emotes and invalid positions are ignored');

  console.log('Voice chat relay');
  for (const c of [karan, ishu, hariom, jay]) c.clear();
  const frame = Buffer.alloc(700, 0x55);
  hariom.ws.send(frame, { binary: true });
  await sleep(250);
  check(karan.bin.length === 1 && ishu.bin.length === 1 && jay.bin.length === 1, 'A voice frame reaches the other three players');
  check(karan.bin[0][0] === S.WHOS.indexOf('hariom') && karan.bin[0].length === 701 && karan.bin[0][1] === 0x55, 'The frame says who is speaking and keeps the audio unchanged');
  check(hariom.bin.length === 0, 'Speakers do not hear themselves');
  hariom.ws.send(Buffer.alloc(3000), { binary: true });
  hariom.ws.send(Buffer.alloc(2), { binary: true });
  await sleep(150);
  check(karan.bin.length === 1, 'Oversized and tiny voice frames are dropped');

  console.log('Mission: The Lost Kitten (needs two players together)');
  const kit = S.ITEM_BY_ID.kitten;
  ishu.send(pos(kit.x + 60, kit.z));
  ishu.send({ t: 'collect', id: 'kitten' });
  await sleep(150);
  check(!ishu.msgs.some((m) => m.t === 'collected'), 'Cannot grab the kitten from far away');
  ishu.send(pos(kit.x + 1, kit.z));
  await sleep(50);
  ishu.send({ t: 'collect', id: 'kitten' });
  const got = await karan.wait((m) => m.t === 'collected' && m.id === 'kitten');
  check(got.who === 'ishu', 'Ishu finds the kitten and Karan sees it');
  for (const c of [hariom, jay]) c.send(pos(200, 200)); // everyone else far away
  karan.send(pos(S.HOME.x, S.HOME.z + 5));
  const done = await karan.wait((m) => m.t === 'mission_done' && m.key === 'kitten');
  check(done.reward === 25, 'One player at home with the kitten is enough to complete the mission');
  const w1 = (await jay.wait((m) => m.t === 'world' && m.world.done.kitten)).world;
  check(w1.hearts >= 25, 'Shared hearts reward is added for everyone');

  console.log('Mission: Sunset Picnic');
  for (const it of S.ITEMS.filter((i) => i.mission === 'picnic')) {
    karan.send(pos(it.x, it.z));
    await sleep(30);
    karan.send({ t: 'collect', id: it.id });
  }
  await karan.wait((m) => m.t === 'world' && S.progressOf(m.world).picnic.have === 9);
  check(true, 'All 9 picnic items collected');
  karan.send(pos(S.PICNIC.x, S.PICNIC.z));
  hariom.send(pos(S.PICNIC.x + 2, S.PICNIC.z + 1));
  check((await karan.wait((m) => m.t === 'mission_done' && m.key === 'picnic')).reward === 30, 'Any two players at the lake finish the picnic');

  console.log('Night-only things during the day');
  const star = S.ITEM_BY_ID.star1;
  karan.send(pos(star.x, star.z));
  await sleep(50);
  karan.send({ t: 'collect', id: 'star1' });
  const moon1 = S.ITEM_BY_ID.moon1;
  ishu.send(pos(moon1.x, moon1.z));
  await sleep(50);
  ishu.send({ t: 'collect', id: 'moon1' });
  await sleep(200);
  check(!karan.msgs.some((m) => m.t === 'collected' && (m.id === 'star1' || m.id === 'moon1')), 'Stars and moonflowers cannot be picked during the day');

  console.log('Changing the time of day');
  karan.send({ t: 'settime', hour: 'nope' });
  await sleep(100);
  check(!ishu.msgs.some((m) => m.t === 'clock'), 'An invalid time is ignored');
  karan.send({ t: 'settime', hour: 21 });
  const clk = await ishu.wait((m) => m.t === 'clock');
  check(S.isNight(S.hourAt(Date.now(), clk.clock)), 'Anyone can make it night and everyone is told');
  ishu.send({ t: 'collect', id: 'moon1' });
  await sleep(150);
  karan.send({ t: 'collect', id: 'star1' });
  const starGot = await jay.wait((m) => m.t === 'collected' && m.id === 'star1');
  check(starGot.who === 'karan', 'Stars can be picked once it is night');
  check((await jay.wait((m) => m.t === 'collected' && m.id === 'moon1')).who === 'ishu', 'Ishu can pick a moonflower at night');

  console.log('Moonflowers are only for the girls');
  const moon2 = S.ITEM_BY_ID.moon2;
  karan.send(pos(moon2.x, moon2.z));
  hariom.send(pos(moon2.x, moon2.z));
  await sleep(50);
  karan.send({ t: 'collect', id: 'moon2' });
  hariom.send({ t: 'collect', id: 'moon2' });
  await sleep(200);
  check(!ishu.msgs.some((m) => m.t === 'collected' && m.id === 'moon2'), 'Karan and Hari Om cannot pick moonflowers');
  jay.send(pos(moon2.x, moon2.z));
  await sleep(50);
  jay.send({ t: 'collect', id: 'moon2' });
  check((await ishu.wait((m) => m.t === 'collected' && m.id === 'moon2')).who === 'jaylakshmi', 'Jay Lakshmi can');

  console.log('Reconnect and saved progress');
  const token = kJoined.token;
  const lastKaranSpot = S.ITEM_BY_ID.moon2;
  karan.ws.close();
  check((await ishu.wait((m) => m.t === 'peer' && m.who === 'karan' && m.connected === false)).connected === false, 'Others are told Karan went offline');
  const karan2 = await client(PORT);
  karan2.send({ t: 'resume', code, token });
  const back = await karan2.wait((m) => m.t === 'joined');
  check(back.who === 'karan' && back.world.done.kitten && back.world.done.picnic, 'Karan resumes with the same token and keeps the shared progress');
  check(back.spawn && Math.abs(back.spawn.x - lastKaranSpot.x) < 0.01 && Math.abs(back.spawn.z - lastKaranSpot.z) < 0.01, 'Karan reappears where he left off');
  const wrong = await client(PORT);
  wrong.send({ t: 'resume', code, token: 'nope' });
  check((await wrong.wait((m) => m.t === 'error')).fatal === true, 'A wrong token cannot take over a character');
  wrong.ws.close();

  console.log('Server restart keeps the room');
  await sleep(2300); // let the debounced save run
  for (const c of [karan2, ishu, hariom, jay]) c.ws.close();
  await stopServer(server);
  check(fs.existsSync(path.join(dataDir, 'rooms.json')), 'Progress was saved to disk');
  server = await startServer(PORT, dataDir);
  const karan3 = await client(PORT);
  karan3.send({ t: 'resume', code, token });
  const again = await karan3.wait((m) => m.t === 'joined');
  check(again.world.done.picnic === true && again.world.hearts >= 55, 'After a restart the same token still works and hearts are kept');
  check(again.world.story.stage === 'flowers', 'The story is still at the flower task');
  karan3.ws.close();
  await stopServer(server);

  console.log('Story: moonflowers, kidnapping, captive girls, reset (night server)');
  const nightDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiw-test-night-'));
  const NPORT = PORT + 1;
  server = await startServer(NPORT, nightDir, { START_HOUR: '22', KIDNAP_MS: '700', SLEEP_MS: '600', FERRY_MS: '700', HOMEFLY_MS: '900' });
  const sK = await client(NPORT); sK.send({ t: 'create', who: 'karan' });
  const sKj = await sK.wait((m) => m.t === 'joined');
  const nightCode = sKj.code;
  const sH = await client(NPORT); sH.send({ t: 'join', code: nightCode, who: 'hariom' }); await sH.wait((m) => m.t === 'joined');
  const sI = await client(NPORT); sI.send({ t: 'join', code: nightCode, who: 'ishu' }); await sI.wait((m) => m.t === 'joined');
  const sJ = await client(NPORT); sJ.send({ t: 'join', code: nightCode, who: 'jaylakshmi' }); const sJj = await sJ.wait((m) => m.t === 'joined');
  const moons = S.ITEMS.filter((i) => i.mission === 'moon');
  for (let i = 0; i < moons.length; i++) {
    const girl = i % 2 === 0 ? sI : sJ;
    girl.send(pos(moons[i].x, moons[i].z));
    await sleep(30);
    girl.send({ t: 'collect', id: moons[i].id });
    if (i < moons.length - 1) await sleep(60);
  }
  const kid = await sK.wait((m) => m.t === 'story' && m.story.stage === 'kidnap');
  check(kid.story.at > 0 && Math.abs(kid.serverNow - Date.now()) < 2000, 'Picking all 6 moonflowers starts the kidnapping for everyone');
  check(!!(await sH.wait((m) => m.t === 'story' && m.story.stage === 'kidnap')), 'Hari Om (at his phone) is told too');
  const tpI = await sI.wait((m) => m.t === 'teleport', 3000);
  const tpJ = await sJ.wait((m) => m.t === 'teleport', 3000);
  check(S.inDen(tpI.x, tpI.z) && S.inDen(tpJ.x, tpJ.z), 'After the cutscene Ishu and Jay Lakshmi are taken to the island');
  check(Math.hypot(tpI.x - S.CELL.x, tpI.z - S.CELL.z) < S.CELL.half && Math.hypot(tpJ.x - S.CELL.x, tpJ.z - S.CELL.z) < S.CELL.half, 'They are inside the cell');
  const cap = await sK.wait((m) => m.t === 'story' && m.story.stage === 'captive');
  check(cap.story.stage === 'captive', 'Everyone is told the story moved on');
  check(!sK.msgs.some((m) => m.t === 'teleport') && !sH.msgs.some((m) => m.t === 'teleport'), 'Karan and Hari Om stay where they are');
  const seen = await sK.wait((m) => m.t === 'state' && m.who === 'ishu' && S.inDen(m.x, m.z));
  check(seen.who === 'ishu', 'Karan sees where Ishu was taken');

  // Ishu loses connection while captive and comes back: she must be inside the cell.
  const iTok = (sI.msgs.find((m) => m.t === 'joined') || {}).token;
  sI.ws.close();
  await sleep(150);
  const sI2 = await client(NPORT); sI2.send({ t: 'resume', code: nightCode, token: iTok });
  const iBack = await sI2.wait((m) => m.t === 'joined');
  check(iBack.spawn && S.inDen(iBack.spawn.x, iBack.spawn.z), 'A captive girl who reconnects is still on the island');
  check(iBack.world.story.stage === 'captive', 'and the story stage is remembered');


  // ---- Chapter 2: the journey (only the boys can do it)
  console.log('Night server: chapter 2');
  const stageItemsDo = async (c1, c2, stage) => {
    let n = 0;
    for (const it of S.stageItems(stage)) {
      const c = n++ % 2 ? c2 : c1;
      c.send(pos(it.x, it.z));
      await sleep(40);
      c.send({ t: 'collect', id: it.id });
      await sleep(50);
    }
  };
  sI2.send(pos(S.ITEM_BY_ID.bag1.x, S.ITEM_BY_ID.bag1.z)); sI2.send({ t: 'collect', id: 'bag1' });
  await sleep(200);
  check(!sK.msgs.some((m) => m.t === 'collected' && m.id === 'bag1'), 'The girls cannot pick up the boys\' bag items');
  await stageItemsDo(sK, sH, 'captive');
  check(!!(await sK.wait((m) => m.t === 'story' && m.story.stage === 'car', 3000)), 'Five bag items move the story to building the car');
  await stageItemsDo(sK, sH, 'car');
  const drv = await sK.wait((m) => m.t === 'story' && m.story.stage === 'drive', 3000);
  check(drv.story.stage === 'drive', 'Four car parts finish the car and start the drive');
  const tpK = await sK.wait((m) => m.t === 'teleport' && S.inWild(m.x, m.z), 2000);
  const tpH = await sH.wait((m) => m.t === 'teleport' && S.inWild(m.x, m.z), 2000);
  check(!!tpK && !!tpH, 'Karan and Hari Om arrive in the wild lands');
  const carMsg = await sK.wait((m) => m.t === 'world' && m.world.car, 2000);
  check(!!carMsg.world.car && carMsg.world.car.seats.every((x) => x === null), 'The car is parked and empty');
  sK.send(pos(S.WILD_PTS.car.x - 3, S.WILD_PTS.car.z)); sH.send(pos(S.WILD_PTS.car.x - 3, S.WILD_PTS.car.z + 2));
  await sleep(100);
  sK.send({ t: 'car_enter' }); await sleep(60); sH.send({ t: 'car_enter' }); await sleep(60);
  sI2.send({ t: 'car_enter' }); await sleep(60);
  const full = await sH.wait((m) => m.t === 'car' && m.car.seats[0] === 'karan' && m.car.seats[1] === 'hariom', 2000);
  check(!!full, 'Karan drives and Hari Om is the passenger');
  sK.send({ t: 'car', x: S.WILD_PTS.base.x, z: S.WILD_PTS.base.z, ry: 1.5 });
  const moved = await sH.wait((m) => m.t === 'car' && Math.abs(m.car.x - S.WILD_PTS.base.x) < 0.1, 2000);
  check(!!moved, 'The driver\'s car position reaches the passenger');
  sK.send(pos(S.WILD_PTS.base.x, S.WILD_PTS.base.z)); sH.send(pos(S.WILD_PTS.base.x + 1, S.WILD_PTS.base.z)); await sleep(120); sK.send({ t: 'complete' });
  check(!!(await sK.wait((m) => m.t === 'story' && m.story.stage === 'climb', 3000)), 'Both boys at the mountain base start the climb');
  sK.send({ t: 'car_leave' }); await sleep(60);
  sK.send(pos(S.WILD_PTS.summit.x, S.WILD_PTS.summit.z)); sH.send(pos(S.WILD_PTS.summit.x + 1, S.WILD_PTS.summit.z)); await sleep(120); sK.send({ t: 'complete' });
  check(!!(await sK.wait((m) => m.t === 'story' && m.story.stage === 'jungle', 3000)), 'Both boys on the summit enter the jungle');
  await stageItemsDo(sK, sH, 'jungle');
  check(!!(await sK.wait((m) => m.t === 'story' && m.story.stage === 'camp', 3000)), 'Four fruits lead to making camp');
  await stageItemsDo(sK, sH, 'camp');
  check(!!(await sK.wait((m) => m.t === 'story' && m.story.stage === 'sleep' && !m.story.sleeping, 3000)), 'Firewood leads to the campfire');
  sK.send(pos(S.WILD_PTS.camp.x, S.WILD_PTS.camp.z)); sH.send(pos(S.WILD_PTS.camp.x + 2, S.WILD_PTS.camp.z)); await sleep(120); sK.send({ t: 'complete' });
  check(!!(await sK.wait((m) => m.t === 'story' && m.story.stage === 'sleep' && m.story.sleeping, 3000)), 'Both boys at the fire go to sleep');
  const night = await sK.wait((m) => m.t === 'clock' && m.clock.startHour === 21, 2000);
  check(!!night, 'The night passes by the fire');
  check(!!(await sK.wait((m) => m.t === 'story' && m.story.stage === 'lake', 3000)), 'Morning comes and the lake is next');
  check(!!(await sK.wait((m) => m.t === 'clock' && m.clock.startHour === 6, 2000)), 'It is morning');
  await stageItemsDo(sK, sH, 'lake');
  sK.send(pos(S.WILD_PTS.raft.x, S.WILD_PTS.raft.z)); sH.send(pos(S.WILD_PTS.raft.x + 1, S.WILD_PTS.raft.z)); await sleep(120); sK.send({ t: 'complete' });
  const fer = await sK.wait((m) => m.t === 'story' && m.story.stage === 'ferry', 3000);
  check(fer.story.stage === 'ferry', 'Three logs and both boys on the raft start the crossing');
  const arr = await sK.wait((m) => m.t === 'teleport' && S.inDen(m.x, m.z), 3000);
  check(!!arr && !!(await sH.wait((m) => m.t === 'story' && m.story.stage === 'island', 2000)), 'The boys land on the villains\' island');

  // ---- Chapter 3 (the boys have just landed on the island)
  console.log('Night server: chapter 3');
  const foesMsg = await sK.wait((m) => m.t === 'foes' && m.f.length === 12, 3000);
  check(!!foesMsg, '12 guards patrol the island');
  const guardOf = (id) => sK.msgs.slice().reverse().find((m) => m.t === 'foes' && m.f.some((f) => f[0] === id)).f.find((f) => f[0] === id);
  const arriveK = S.ARRIVE;
  const stabGuard = async (c, id, behind) => {
    // stand right behind (or right in front of) the guard and stab
    let g = guardOf(id);
    const fx = Math.sin(g[3]), fz = Math.cos(g[3]);
    const k = behind ? -1.3 : 1.3;
    c.send(pos(g[1] + fx * k, g[2] + fz * k));
    await sleep(120);
    g = guardOf(id);
    c.send({ t: 'stab' });
    await sleep(120);
  };
  // 1. a guard that notices you shoots back
  sK.send(pos(S.GUARD_SPAWNS[3].x + 4, S.GUARD_SPAWNS[3].z + 2));
  const shotAtMe = await sK.wait((m) => m.t === 'shot' && String(m.by).startsWith('g'), 6000);
  check(!!shotAtMe, 'A guard that sees a boy starts shooting');
  const hurt = await sK.wait((m) => m.t === 'pstat' && m.who === 'karan' && m.hp < 100, 15000);
  check(!!hurt, 'Karan loses health when he is hit');
  sK.send(pos(arriveK.x, arriveK.z - 2));
  // 2. knock guard 1 out silently from behind (it patrols, so wait until it is calm)
  sH.send(pos(S.GUARD_SPAWNS[0].x - 20, S.GUARD_SPAWNS[0].z));
  await sleep(300);
  for (let i = 0; i < 12; i++) {
    const g = guardOf('g1');
    if (g[4] === 2) break;
    await stabGuard(sH, 'g1', true);
  }
  const ko1 = await sH.wait((m) => m.t === 'foeko' && m.id === 'g1', 4000);
  check(!!ko1 && ko1.by === 'hariom', 'A knife from behind knocks a guard out');
  const gun = await sH.wait((m) => m.t === 'pstat' && m.who === 'hariom' && m.ammo >= S.AMMO_PER_KO, 2000);
  check(!!gun, 'The guard\'s blaster gives Hari Om ammo');
  // 3. shoot another guard from a distance (aim straight at it)
  const g2 = guardOf('g2');
  sH.send(pos(g2[1] - 10, g2[2]));
  await sleep(300);
  let shot = false;
  for (let i = 0; i < 8 && !shot; i++) {
    const t = guardOf('g2');
    if (t[4] === 2) break;
    sH.send(pos(t[1] - 10, t[2]));
    await sleep(80);
    sH.send({ t: 'shoot', dx: 1, dz: 0 });
    await sleep(350);
    shot = !!sH.msgs.find((m) => m.t === 'shot' && m.by === 'hariom' && m.hit);
  }
  check(shot, 'A blaster shot hits a guard');
  // 4. everyone else is knocked out instantly by the test (stab from behind), then the bosses appear
  for (const id of ['g2','g3','g4','g5','g6','g7','g8','g9','g10','g11','g12']) {
    for (let i = 0; i < 25; i++) {
      const g = guardOf(id);
      if (g[4] === 2) break;
      await stabGuard(sH, id, true);
    }
  }
  const bossStage = await sK.wait((m) => m.t === 'story' && m.story.stage === 'boss', 4000);
  check(!!bossStage, 'Knocking out all 12 guards brings the bosses');
  check(!!(await sK.wait((m) => m.t === 'foes' && m.f.some((f) => f[0] === 'hemant') && m.f.some((f) => f[0] === 'vishal'), 2000)), 'Hemant and Vishal appear on the mountain');
  for (const id of ['hemant', 'vishal']) {
    for (let i = 0; i < 40; i++) {
      const g = guardOf(id);
      if (g[4] === 2) break;
      sH.send(pos(g[1] + 1.2, g[2]));
      await sleep(60);
      sH.send({ t: 'stab' });
      await sleep(120);
    }
  }
  check(!!(await sK.wait((m) => m.t === 'story' && m.story.stage === 'rescue', 5000)), 'Beating both bosses opens the rescue');
  sK.send(pos(S.STAGE_GOALS.rescue.pt.x, S.STAGE_GOALS.rescue.pt.z)); await sleep(100); sK.send({ t: 'complete' });
  check(!!(await sK.wait((m) => m.t === 'story' && m.story.stage === 'fly', 4000)), 'Both boys at the gate free the girls and the flight home starts');
  check(!!(await sK.wait((m) => m.t === 'story' && m.story.stage === 'freed', 4000)), 'After the flight the story reaches freed');
  const arrJ = await sJ.wait((m) => m.t === 'teleport' && Math.hypot(m.x - S.homeArrival('jaylakshmi').x, m.z - S.homeArrival('jaylakshmi').z) < 0.5, 2000);
  check(!!arrJ, 'Jay Lakshmi lands in front of the house');
  check(!!(await sK.wait((m) => m.t === 'teleport' && Math.hypot(m.x - S.homeArrival('karan').x, m.z - S.homeArrival('karan').z) < 0.5, 2000)), 'Karan lands in front of the house');
  check(!!(await sK.wait((m) => m.t === 'foes' && m.f.length === 0, 2000)), 'The guards are gone after the rescue');
  sK.send({ t: 'story_ch3' });
  check(!!(await sK.wait((m) => m.t === 'story' && m.story.stage === 'island' && m.serverNow > bossStage.serverNow, 3000)), 'Chapter 3 can be restarted');

  sK.send({ t: 'story_ch2' });
  const ch2again = await sK.wait((m) => m.t === 'story' && m.story.stage === 'captive' && m.serverNow > fer.serverNow, 3000);
  check(!!ch2again, 'Chapter 2 can be restarted');
  const wch = await sK.wait((m) => m.t === 'world' && S.progressOf(m.world).stage('captive').have === 0 && !m.world.car && S.progressOf(m.world).stage('lake').have === 0, 3000);
  check(!!wch, 'Chapter 2 items and the car are reset');

  // Moonflowers cannot be re-collected, reset restores the chapter.
  sK.send({ t: 'story_reset' });
  const rst = await sK.wait((m) => m.t === 'story' && m.reset);
  check(rst.story.stage === 'flowers', 'Restarting the chapter puts the story back to the flower task');
  const tpHome = await sJ.wait((m) => m.t === 'teleport' && !S.inDen(m.x, m.z), 2000);
  check(!!tpHome, 'The girls are brought back home');
  const wr = await sK.wait((m) => m.t === 'world' && S.progressOf(m.world).moon.have === 0);
  check(S.progressOf(wr.world).moon.have === 0, 'The moonflowers grow again');

  // A girl who never played before joins after the kidnapping.
  sJ.ws.close(); sI2.ws.close(); sK.ws.close(); sH.ws.close();
  await sleep(100);

  console.log('Night server: collecting stars');
  const a = await client(NPORT);
  a.send({ t: 'create', who: 'ishu' });
  await a.wait((m) => m.t === 'joined');
  for (const it of S.ITEMS.filter((i) => i.kind === 'star')) {
    a.send(pos(it.x, it.z));
    await sleep(30);
    a.send({ t: 'collect', id: it.id });
  }
  const sd = await a.wait((m) => m.t === 'mission_done' && m.key === 'stars', 3000);
  check(sd.reward === 40, 'All 8 stars collected at night completes Star Collector');
  a.ws.close();

  console.log('Level 2: the town');
  const l2a = await client(NPORT), l2b = await client(NPORT);
  l2a.send({ t: 'create', who: 'karan', level: 2 });
  const j2 = await l2a.wait((m) => m.t === 'joined');
  check(j2.level === 2 && j2.world.story.stage === 'freed', 'A level 2 room starts in the free town');
  check(Math.hypot(j2.spawn.x - S.TOWN_SPAWN.x, j2.spawn.z - S.TOWN_SPAWN.z) < 12, 'Players start by the bike track');
  l2b.send({ t: 'join', code: j2.code, who: 'ishu' });
  await l2b.wait((m) => m.t === 'joined');
  l2a.send({ t: 'mini', g: 'ttt', a: 'sit' }); l2b.send({ t: 'mini', g: 'ttt', a: 'sit' });
  await l2a.wait((m) => m.t === 'mini' && m.mini.ttt.X === 'karan' && m.mini.ttt.O === 'ishu');
  for (const [c, i] of [[l2a, 0], [l2b, 3], [l2a, 1], [l2b, 4], [l2a, 2]]) { c.send({ t: 'mini', g: 'ttt', a: 'move', i }); await sleep(40); }
  check(!!(await l2b.wait((m) => m.t === 'mini' && m.mini.ttt.win === 'X', 1500)), 'Tic-Tac-Toe: three in a row wins');
  l2a.send({ t: 'mini', g: 'dice', a: 'roll' });
  const dm = await l2b.wait((m) => m.t === 'mini' && m.mini.dice.r.karan >= 1 && m.mini.dice.r.karan <= 6, 1500);
  check(!!dm, 'Dice Battle: a roll is shared with everyone');
  check(S.groundFor(S.MANSION.x - 13.5, S.MANSION.z + 6, S.MFLOOR(0) + 2.5) > S.MFLOOR(0) + 1.5, 'The stairs lead up from the ground floor');
  check(S.groundFor(S.MANSION.x + 8, S.MANSION.z + 3, S.MFLOOR(3)) === S.MFLOOR(3), 'The rooftop has a floor');
  check(S.poolDepth(S.POOL.x0 + 2, S.POOL.z0 + 2, S.MFLOOR(3)) > 1, 'The rooftop pool is deep enough to swim');
  l2a.ws.close(); l2b.ws.close();
  await stopServer(server);

  console.log(`\nAll ${passed} checks passed.`);
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
