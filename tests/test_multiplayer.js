'use strict';

const assert = require('assert');
const DATA = require('../src/data');
const WORLD = require('../src/world');
const STATE = require('../src/state');
const MP = require('../src/multiplayer');

// Simulador leve em memória do Firebase Realtime Database + Auth Anônimo
function createFakeFirebaseSdk() {
  const store = {};
  const listeners = []; // { path, cb }
  let pushSeq = 1;
  let uidSeq = 1;

  function splitPath(p) {
    return String(p || '').replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  }
  function clone(v) {
    return v === undefined ? null : JSON.parse(JSON.stringify(v));
  }
  function getAt(p) {
    const parts = splitPath(p);
    let cur = store;
    for (const k of parts) {
      if (!cur || typeof cur !== 'object' || !(k in cur)) return null;
      cur = cur[k];
    }
    return clone(cur);
  }
  function setAt(p, val) {
    const parts = splitPath(p);
    if (!parts.length) return;
    let cur = store;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    const last = parts[parts.length - 1];
    if (val === null || val === undefined) delete cur[last];
    else cur[last] = clone(val);
    notify(p);
  }
  function updateAt(p, patch) {
    const cur = getAt(p);
    const next = (cur && typeof cur === 'object') ? Object.assign({}, cur, clone(patch)) : clone(patch);
    setAt(p, next);
  }
  function notify(changedPath) {
    const normChanged = splitPath(changedPath).join('/');
    for (const l of listeners.slice()) {
      const lp = splitPath(l.path).join('/');
      if (
        normChanged === lp ||
        normChanged.startsWith(`${lp}/`) ||
        lp.startsWith(`${normChanged}/`)
      ) {
        const val = getAt(lp);
        l.cb({ exists: () => val !== null, val: () => val });
      }
    }
  }

  return function makeClientSdk(forcedUid) {
    const uid = forcedUid || `user_${uidSeq++}`;
    return {
      appMod: {
        getApps: () => [],
        initializeApp: (cfg) => ({ cfg })
      },
      authMod: {
        getAuth: () => ({ currentUser: null }),
        signInAnonymously: async (authObj) => {
          authObj.currentUser = { uid };
          return { user: { uid } };
        }
      },
      dbMod: {
        getDatabase: () => ({ _fake: true }),
        ref: (_db, path) => ({ path: splitPath(path).join('/') }),
        query: (r) => r,
        limitToLast: () => ({}),
        get: async (r) => {
          const v = getAt(r.path);
          return { exists: () => v !== null, val: () => v };
        },
        set: async (r, v) => setAt(r.path, v),
        update: async (r, patch) => updateAt(r.path, patch),
        remove: async (r) => setAt(r.path, null),
        push: (r) => ({ path: `${r.path}/m${pushSeq++}` }),
        onDisconnect: () => ({ remove: async () => {} }),
        onValue: (r, cb) => {
          const entry = { path: r.path, cb };
          listeners.push(entry);
          const v = getAt(r.path);
          cb({ exists: () => v !== null, val: () => v });
          return () => {
            const idx = listeners.indexOf(entry);
            if (idx >= 0) listeners.splice(idx, 1);
          };
        }
      }
    };
  };
}

async function runTests() {
  // 1. Normalização e geração de códigos de sala
  assert.strictEqual(MP.normalizeRoomCode('  vale-4829 '), 'VALE-4829');
  assert.strictEqual(MP.normalizeRoomCode('Marco & Ana!'), 'MARCOANA');
  assert.strictEqual(MP.normalizeRoomCode('ab'), '', 'Too short codes rejected');
  assert.ok(/^VALE-\d{4}$/.test(MP.generateRoomCode(() => 0.25)));

  // 2. Eleição determinística de host (jogador online mais antigo)
  const now = Date.now();
  assert.strictEqual(
    MP.electHostUid({
      u2: { uid: 'u2', online: true, joinedAt: 200, lastSeen: now },
      u1: { uid: 'u1', online: true, joinedAt: 100, lastSeen: now },
      u3: { uid: 'u3', online: false, joinedAt: 50, lastSeen: now }
    }, now),
    'u1'
  );

  // 3. Tradução amigável de erros do Firebase
  assert.ok(MP.friendlyFirebaseError({ code: 'auth/operation-not-allowed' }).includes('Anônimo'));
  assert.ok(MP.friendlyFirebaseError({ code: 'PERMISSION_DENIED' }).includes('Regras'));

  // 4. Sincronização de mundo compartilhado preserva posição, energia e mochila individuais
  const sHost = STATE.createNewGameState(() => 0.5);
  sHost.gold = 2450;
  const plotKey = WORLD.tileKey(DATA.VILLAGE_OFFSET_X + 7, DATA.VILLAGE_OFFSET_Y + 12);
  delete sHost.objects[plotKey];
  sHost.tilled[plotKey] = { watered: true, crop: { id: 'parsnip', stageDays: 3, ready: true, lastTick: STATE.worldMinute(sHost) } };
  assert.strictEqual(STATE.hireHelper(sHost, 'ze').ok, true);

  const sGuest = STATE.createNewGameState(() => 0.5);
  sGuest.player.x = 42;
  sGuest.player.y = 33;
  sGuest.energy = 120;
  sGuest.inventory[0] = { id: 'strawberry', qty: 7, quality: 1 };

  const packed = MP.packSharedWorld(sHost);
  const applied = MP.applySharedWorldToState(sGuest, packed, { initialJoin: true });
  assert.strictEqual(applied.ok, true);
  assert.strictEqual(sGuest.gold, sHost.gold, 'Shared gold syncs to guest');
  assert.strictEqual(sGuest.tilled[plotKey].crop.id, 'parsnip', 'Shared crops sync to guest');
  assert.strictEqual(sGuest.helpers.length, 1, 'Shared farmhands sync to guest');
  assert.strictEqual(sGuest.player.x, 42, 'Guest position is preserved');
  assert.strictEqual(sGuest.energy, 120, 'Guest energy is preserved');
  assert.strictEqual(sGuest.inventory[0].id, 'strawberry', 'Guest personal backpack is preserved');

  // 5. Fluxo completo 2 jogadores (Marco cria sala na nuvem, Ana entra, sincroniza ações, chat e troca de host ao sair)
  const makeSdk = createFakeFirebaseSdk();

  let marcoState = STATE.createNewGameState(() => 0.4);
  marcoState.gold = 990;
  let anaState = STATE.createNewGameState(() => 0.4);

  const events = { anaWorldUpdates: 0, anaStatusChanges: 0, anaClockSyncs: 0, marcoChats: [], anaJoined: [], marcoLeft: [] };

  MP.setSdkLoader(() => makeSdk('uid_marco'));
  const marcoMp = MP.createMultiplayerClient({
    getState: () => marcoState,
    onPlayerJoined: (rp) => events.anaJoined.push(rp.name),
    onChatMessage: (msg) => events.marcoChats.push(msg.text)
  });

  const created = await marcoMp.createRoom({ code: 'MARCO-ANA', name: 'Marco', shirtColor: '#3c77b8', state: marcoState });
  assert.strictEqual(created.ok, true);
  assert.strictEqual(created.roomCode, 'MARCO-ANA');
  assert.strictEqual(marcoMp.isOnline(), true);
  assert.strictEqual(marcoMp.isHost(), true);

  MP.setSdkLoader(() => makeSdk('uid_ana'));
  const anaMp = MP.createMultiplayerClient({
    getState: () => anaState,
    onStatusChange: () => { events.anaStatusChanges++; },
    onWorldUpdated: () => { events.anaWorldUpdates++; },
    onClockSync: () => { events.anaClockSyncs++; },
    onPlayerLeft: (rp) => events.marcoLeft.push(rp.name)
  });

  const joined = await anaMp.joinRoom('marco-ana', { name: 'Ana', shirtColor: '#8b57b5', state: anaState });
  assert.strictEqual(joined.ok, true);
  assert.strictEqual(anaState.gold, 990, 'Ana loads Marco cloud farm gold on join');
  assert.strictEqual(anaMp.isOnline(), true);
  assert.strictEqual(anaMp.isHost(), false, 'Marco remains active host while online');
  assert.ok(events.anaJoined.includes('Ana'), 'Marco receives join event for Ana');

  // Ana vê Marco nos jogadores remotos, movimento do Marco NÃO dispara reconstrução de HUD/status!
  const statusCountAfterJoin = events.anaStatusChanges;
  marcoMp.publishPose({ x: 10, y: 12, rotY: 0.5, dir: 'right', moving: true, swingTimer: 0, heldItem: 'hoe', shirtColor: '#3c77b8' });
  assert.strictEqual(events.anaStatusChanges, statusCountAfterJoin, 'Pose movement updates must not trigger HUD status rebuilds');
  const remotesForAna = anaMp.getRemotePlayers();
  assert.strictEqual(remotesForAna.length, 1);
  assert.strictEqual(remotesForAna[0].name, 'Marco');
  const beforeX = remotesForAna[0].x;
  anaMp.stepInterpolation(0.05);
  assert.notStrictEqual(remotesForAna[0].x, beforeX, 'Remote player interpolates smoothly toward new pose');

  // Relógio do host atualiza `timeMinutes` na Ana SEM disparar reload do snapshot `world`!
  const worldUpdatesBeforeClock = events.anaWorldUpdates;
  marcoState.timeMinutes = 420;
  marcoMp.pushClockTick(marcoState);
  assert.strictEqual(anaState.timeMinutes, 420, 'Clock tick syncs timeMinutes to guest');
  assert.strictEqual(events.anaWorldUpdates, worldUpdatesBeforeClock, 'Clock tick must not trigger full world snapshot reload');
  assert.ok(events.anaClockSyncs >= 1);

  // Marco altera o mundo compartilhado e sincroniza -> Ana recebe imediatamente
  marcoState.gold = 1500;
  await marcoMp.flushWorldSync('harvest');
  assert.strictEqual(anaState.gold, 1500, 'Ana receives live world update from Marco');
  assert.ok(events.anaWorldUpdates >= 1);

  // Ana envia mensagem no chat -> Marco recebe
  const sentChat = await anaMp.sendChat('Colhi os morangos!');
  assert.strictEqual(sentChat.ok, true);
  assert.ok(events.marcoChats.includes('Colhi os morangos!'), 'Marco receives chat from Ana');

  // Marco sai -> Ana assume automaticamente como Host (pode continuar jogando na fazenda da nuvem sozinha!)
  await marcoMp.leaveRoom();
  assert.strictEqual(marcoMp.isOnline(), false);
  assert.strictEqual(anaMp.isHost(), true, 'Ana automatically becomes host when Marco goes offline');
  assert.ok(events.marcoLeft.includes('Marco'), 'Ana is notified when Marco leaves');

  // Ana continua jogando offline do Marco e salva na nuvem
  anaState.gold = 1850;
  await anaMp.flushWorldSync('solo_cloud_play');
  await anaMp.leaveRoom();

  // Marco volta mais tarde -> carrega os 1850g que a Ana juntou enquanto ele estava offline!
  MP.setSdkLoader(() => makeSdk('uid_marco'));
  const rejoin = await marcoMp.joinRoom('MARCO-ANA', { name: 'Marco', state: marcoState });
  assert.strictEqual(rejoin.ok, true);
  assert.strictEqual(marcoState.gold, 1850, 'Cloud farm retains progress Ana made while Marco was offline');
  await marcoMp.leaveRoom();

  console.log('Multiplayer Firebase Co-op & Cloud Farm tests OK!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});

