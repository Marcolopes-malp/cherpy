(function (root) {
  'use strict';

  const FIREBASE_CONFIG = {
    apiKey: 'AIzaSyBGk0yPCWrB1WJ9qeWNfEzRbS-Sp83JGv0',
    authDomain: 'cherpy-db3e4.firebaseapp.com',
    databaseURL: 'https://cherpy-db3e4-default-rtdb.firebaseio.com',
    projectId: 'cherpy-db3e4',
    storageBucket: 'cherpy-db3e4.firebasestorage.app',
    messagingSenderId: '594795033141',
    appId: '1:594795033141:web:b5eb035c5fb4c05af2777c'
  };

  const SDK_VERSION = '10.14.1';
  const PROFILE_KEY = 'cherpy_mp_profile_v1';
  const ROOM_INV_PREFIX = 'cherpy_mp_player_v1_';
  const POSE_INTERVAL_MS = 50; // 20 Hz para movimento bem mais fluido mesmo com ping US
  const HEARTBEAT_MS = 4000;
  const STALE_PLAYER_MS = 22000;
  const WORLD_DEBOUNCE_MS = 180;
  const MAX_CHAT_HISTORY = 24;
  const MAX_LEAD_SEC = 0.16; // Extrapolação leve para absorver jitter/latência sem atravessar paredes

  // Campos do mundo compartilhados entre todos os jogadores da fazenda na nuvem
  const SHARED_WORLD_KEYS = [
    'dayTotal',
    'dayOfSeason',
    'seasonIndex',
    'year',
    'timeMinutes',
    'weather',
    'gold',
    'totalGoldEarned',
    'tilled',
    'objects',
    'storage',
    'shippingBin',
    'upgradesPurchased',
    'ranch',
    'animalStates',
    'helpers',
    'cart',
    'horse',
    'house',
    'market',
    'cave',
    'stats',
    'npcStates',
    'relationships',
    'mailbox',
    'knownRecipes'
  ];

  function getDeps() {
    const vd = (root && root.ValeDourado) || {};
    return {
      DATA: vd.DATA || (typeof require === 'function' ? require('./data') : null),
      WORLD: vd.WORLD || (typeof require === 'function' ? require('./world') : null),
      STATE: vd.STATE || (typeof require === 'function' ? require('./state') : null),
      CART: vd.CART || null,
      HORSE: vd.HORSE || null
    };
  }

  function normalizeRoomCode(raw) {
    const clean = String(raw || '')
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Z0-9-]/g, '')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24);
    return clean.length >= 3 ? clean : '';
  }

  function generateRoomCode(rng = Math.random) {
    const num = Math.floor(1000 + rng() * 9000);
    return `VALE-${num}`;
  }

  function defaultProfile() {
    const { DATA } = getDeps();
    const colors = (DATA && DATA.SHIRT_COLORS) || ['#c94c38', '#3c77b8', '#4d9451', '#8b57b5'];
    return {
      name: '',
      shirtColor: colors[0],
      hairColor: '#5e391b',
      skinColor: '#f5c79e',
      recentRooms: []
    };
  }

  function loadProfile() {
    const base = defaultProfile();
    try {
      const raw = typeof localStorage !== 'undefined' && localStorage.getItem(PROFILE_KEY);
      if (!raw) return base;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (typeof parsed.name === 'string') base.name = parsed.name.trim().slice(0, 18);
        if (typeof parsed.shirtColor === 'string') base.shirtColor = parsed.shirtColor;
        if (typeof parsed.hairColor === 'string') base.hairColor = parsed.hairColor;
        if (typeof parsed.skinColor === 'string') base.skinColor = parsed.skinColor;
        if (Array.isArray(parsed.recentRooms)) {
          base.recentRooms = parsed.recentRooms
            .filter((r) => r && normalizeRoomCode(r.code))
            .slice(0, 6);
        }
      }
    } catch (_) {}
    return base;
  }

  function saveProfile(profile) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
      }
    } catch (_) {}
  }

  function rememberRoom(profile, code, label) {
    const norm = normalizeRoomCode(code);
    if (!norm) return;
    const list = Array.isArray(profile.recentRooms) ? profile.recentRooms.filter((r) => r.code !== norm) : [];
    list.unshift({ code: norm, label: label || norm, lastAt: Date.now() });
    profile.recentRooms = list.slice(0, 6);
    saveProfile(profile);
  }

  function savePersonalRoomBackup(code, state) {
    const norm = normalizeRoomCode(code);
    if (!norm || !state) return;
    try {
      if (typeof localStorage === 'undefined') return;
      const payload = {
        inventory: state.inventory,
        selectedSlot: state.selectedSlot,
        energy: state.energy,
        maxEnergy: state.maxEnergy,
        toolsLevel: state.toolsLevel,
        player: {
          x: state.player && state.player.x,
          y: state.player && state.player.y,
          dir: state.player && state.player.dir,
          shirtColor: state.player && state.player.shirtColor
        },
        savedAt: Date.now()
      };
      localStorage.setItem(ROOM_INV_PREFIX + norm, JSON.stringify(payload));
    } catch (_) {}
  }

  function loadPersonalRoomBackup(code) {
    const norm = normalizeRoomCode(code);
    if (!norm) return null;
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(ROOM_INV_PREFIX + norm);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && Array.isArray(parsed.inventory) ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  // Serializa o mundo compartilhado (reaproveitando o formato compacto sem a grade `tiles`)
  function packSharedWorld(state) {
    const { STATE } = getDeps();
    if (!STATE || !state) return null;
    return STATE.serializeState(state, { compact: true });
  }

  // Aplica um snapshot remoto mantendo a posição, mochila e energia individuais do jogador local
  function applySharedWorldToState(localState, snapshotStr, opts = {}) {
    const { STATE, WORLD, CART, HORSE } = getDeps();
    if (!STATE || !localState || !snapshotStr) return { ok: false, dayChanged: false };
    const remote = STATE.deserializeState(snapshotStr);
    if (!remote) return { ok: false, dayChanged: false };

    const prevDay = localState.dayTotal || 1;
    for (const key of SHARED_WORLD_KEYS) {
      if (remote[key] !== undefined) {
        localState[key] = remote[key];
      }
    }

    // Sincroniza limites de energia se houver upgrade de stamina compartilhado
    if (typeof remote.maxEnergy === 'number' && remote.maxEnergy > (localState.maxEnergy || 0)) {
      const diff = remote.maxEnergy - (localState.maxEnergy || remote.maxEnergy);
      localState.maxEnergy = remote.maxEnergy;
      localState.energy = Math.min(localState.maxEnergy, (localState.energy || 0) + diff);
    }

    const dayChanged = (localState.dayTotal || 1) > prevDay;
    if (dayChanged && !opts.initialJoin) {
      localState.energy = localState.maxEnergy || STATE.BASE_MAX_ENERGY || 250;
    }

    if (STATE.ensureStorage) STATE.ensureStorage(localState);
    if (STATE.ensureHelpers) STATE.ensureHelpers(localState);
    if (STATE.ensureAnimalStates) STATE.ensureAnimalStates(localState);
    if (STATE.ensureRanchState) STATE.ensureRanchState(localState);
    if (WORLD && WORLD.syncPlacedBuildings) WORLD.syncPlacedBuildings(localState);
    if (CART && localState.cart) CART.ensureCart(localState);
    if (HORSE && localState.horse) HORSE.ensureHorse(localState);

    return { ok: true, dayChanged, remote };
  }

  // Elege o host ativo de forma determinística (jogador online mais antigo na sala)
  function electHostUid(playersMap, now = Date.now()) {
    const entries = Object.values(playersMap || {}).filter((p) => {
      if (!p || !p.uid || p.online === false) return false;
      if (Number.isFinite(p.lastSeen) && now - p.lastSeen > STALE_PLAYER_MS) return false;
      return true;
    });
    if (!entries.length) return null;
    entries.sort((a, b) => {
      const ja = Number.isFinite(a.joinedAt) ? a.joinedAt : Number.MAX_SAFE_INTEGER;
      const jb = Number.isFinite(b.joinedAt) ? b.joinedAt : Number.MAX_SAFE_INTEGER;
      if (ja !== jb) return ja - jb;
      return String(a.uid).localeCompare(String(b.uid));
    });
    return entries[0].uid;
  }

  function friendlyFirebaseError(err) {
    const code = (err && err.code) || '';
    const msg = String((err && err.message) || err || '');
    if (code.includes('operation-not-allowed') || msg.includes('ADMIN_ONLY_OPERATION')) {
      return 'Ative o Login Anônimo no Firebase (Authentication → Método de login → Anônimo).';
    }
    if (code.includes('PERMISSION_DENIED') || msg.includes('PERMISSION_DENIED') || msg.includes('permission_denied')) {
      return 'Permissão negada no Firebase Realtime Database. Confira se as Regras foram publicadas.';
    }
    if (code.includes('network-request-failed') || msg.includes('Failed to fetch')) {
      return 'Sem conexão com a internet para acessar o Firebase.';
    }
    return `Erro ao conectar no Firebase: ${msg || 'tente novamente.'}`;
  }

  // Carregador padrão do Firebase SDK modular via CDN oficial do Google (só baixa quando conectar)
  let customSdkLoader = null;
  let sdkPromise = null;

  async function defaultLoadFirebaseSdk() {
    const base = `https://www.gstatic.com/firebasejs/${SDK_VERSION}`;
    const [appMod, authMod, dbMod] = await Promise.all([
      import(`${base}/firebase-app.js`),
      import(`${base}/firebase-auth.js`),
      import(`${base}/firebase-database.js`)
    ]);
    return { appMod, authMod, dbMod };
  }

  function loadFirebaseSdk() {
    if (customSdkLoader) return Promise.resolve(customSdkLoader());
    if (!sdkPromise) sdkPromise = defaultLoadFirebaseSdk().catch((err) => {
      sdkPromise = null;
      throw err;
    });
    return sdkPromise;
  }

  function buildInviteUrl(roomCode) {
    const norm = normalizeRoomCode(roomCode);
    if (!norm) return '';
    try {
      if (typeof window !== 'undefined' && window.location) {
        const host = window.location.hostname || '';
        const isLocal = host === '127.0.0.1' || host === 'localhost' || window.location.protocol === 'file:';
        if (isLocal) {
          const pub = window.CHERPY_PUBLIC_URL || '';
          if (pub) {
            const url = new URL(pub);
            url.searchParams.set('sala', norm);
            return url.toString();
          }
          return norm;
        }
        const url = new URL(window.location.href);
        url.searchParams.set('sala', norm);
        return url.toString();
      }
    } catch (_) {}
    return `?sala=${norm}`;
  }

  function getInviteCodeFromUrl() {
    try {
      if (typeof window !== 'undefined' && window.location && window.location.search) {
        const params = new URLSearchParams(window.location.search);
        return normalizeRoomCode(params.get('sala') || params.get('room') || '');
      }
    } catch (_) {}
    return '';
  }

  function setUrlRoomParam(roomCode) {
    try {
      if (typeof window === 'undefined' || !window.history || !window.location) return;
      const url = new URL(window.location.href);
      if (roomCode) url.searchParams.set('sala', roomCode);
      else url.searchParams.delete('sala');
      window.history.replaceState({}, '', url.toString());
    } catch (_) {}
  }

  function createMultiplayerClient(callbacks = {}) {
    let profile = loadProfile();
    let sdk = null;
    let app = null;
    let auth = null;
    let db = null;
    let myUid = null;
    let myJoinedAt = 0;

    let roomCode = null;
    let roomMeta = null;
    let status = 'offline'; // 'offline' | 'connecting' | 'online' | 'error'
    let lastError = '';
    let worldRev = 0;
    let hostUid = null;

    let unsubscribers = [];
    let rawPlayers = {};
    let remoteInterp = {}; // uid -> interpolated render state
    let chatMessages = [];
    let seenChatIds = new Set();

    let lastPoseSentAt = 0;
    let lastPoseKey = '';
    let lastPoseX = null;
    let lastPoseY = null;
    let lastPoseMoving = false;
    let profileDirty = false;
    let lastRosterSig = '';
    let lastMetaName = '';
    let worldSyncTimer = null;
    let pendingWorldReason = null;
    let currentStateGetter = callbacks.getState || null;
    let applyingRemote = false;

    function emitStatus() {
      if (callbacks.onStatusChange) callbacks.onStatusChange(getStatus());
    }

    function getStatus() {
      const onlinePlayers = getOnlinePlayersList();
      return {
        status,
        roomCode,
        roomName: (roomMeta && roomMeta.name) || roomCode || '',
        uid: myUid,
        hostUid,
        isHost: !!(myUid && hostUid && myUid === hostUid),
        onlineCount: onlinePlayers.length,
        players: onlinePlayers,
        worldRev,
        lastError,
        inviteUrl: roomCode ? buildInviteUrl(roomCode) : ''
      };
    }

    function getOnlinePlayersList() {
      const now = Date.now();
      return Object.values(rawPlayers || {})
        .filter((p) => p && p.uid && p.online !== false && (!Number.isFinite(p.lastSeen) || now - p.lastSeen <= STALE_PLAYER_MS))
        .sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
    }

    function getRemotePlayers() {
      const out = [];
      for (const [uid, rp] of Object.entries(remoteInterp)) {
        if (uid === myUid) continue;
        if (!rawPlayers[uid] || rawPlayers[uid].online === false) continue;
        out.push(rp);
      }
      return out;
    }

    async function ensureFirebaseAuth() {
      if (!sdk) sdk = await loadFirebaseSdk();
      const { appMod, authMod, dbMod } = sdk;
      if (!app) {
        const existing = appMod.getApps ? appMod.getApps() : [];
        app = existing.length ? existing[0] : appMod.initializeApp(FIREBASE_CONFIG);
      }
      if (!auth) auth = authMod.getAuth(app);
      if (!db) db = dbMod.getDatabase(app);
      if (!auth.currentUser) {
        const cred = await authMod.signInAnonymously(auth);
        myUid = cred.user.uid;
      } else {
        myUid = auth.currentUser.uid;
      }
      return { db, dbMod, uid: myUid };
    }

    function cleanupListeners() {
      if (worldSyncTimer) {
        clearTimeout(worldSyncTimer);
        worldSyncTimer = null;
      }
      for (const fn of unsubscribers) {
        try { fn(); } catch (_) {}
      }
      unsubscribers = [];
      rawPlayers = {};
      remoteInterp = {};
      chatMessages = [];
      seenChatIds = new Set();
      hostUid = null;
      worldRev = 0;
      roomMeta = null;
      lastPoseSentAt = 0;
      lastPoseKey = '';
      lastPoseX = null;
      lastPoseY = null;
      lastPoseMoving = false;
      profileDirty = false;
      lastRosterSig = '';
      lastMetaName = '';
    }

    function computeRosterSig(now) {
      const list = Object.values(rawPlayers || {})
        .filter((p) => p && p.uid && p.online !== false && (!Number.isFinite(p.lastSeen) || now - p.lastSeen <= STALE_PLAYER_MS))
        .sort((a, b) => String(a.uid).localeCompare(String(b.uid)));
      return `${hostUid || ''}|${list.map((p) => `${p.uid}:${p.name || ''}:${p.shirtColor || ''}`).join(',')}`;
    }

    function upsertRemotePlayer(uid, p, now, announceJoin) {
      if (!p || uid === myUid || p.online === false) return;
      if (Number.isFinite(p.lastSeen) && now - p.lastSeen > STALE_PLAYER_MS) return;
      const px = Number.isFinite(p.x) ? p.x : 7;
      const py = Number.isFinite(p.y) ? p.y : 9;
      const rot = Number.isFinite(p.rotY) ? p.rotY : 0;
      const vx = Number.isFinite(p.vx) ? Math.max(-12, Math.min(12, p.vx)) : 0;
      const vy = Number.isFinite(p.vy) ? Math.max(-12, Math.min(12, p.vy)) : 0;
      const existing = remoteInterp[uid];
      if (!existing) {
        remoteInterp[uid] = {
          uid,
          name: p.name || 'Fazendeiro',
          shirtColor: p.shirtColor || '#3c77b8',
          hairColor: p.hairColor || '#5e391b',
          skinColor: p.skinColor || '#f5c79e',
          x: px,
          y: py,
          netX: px,
          netY: py,
          targetX: px,
          targetY: py,
          vx,
          vy,
          netAt: now,
          rotY: rot,
          targetRotY: rot,
          dir: p.dir || 'down',
          moving: !!p.moving,
          walkPhase: Number.isFinite(p.walkPhase) ? p.walkPhase : 0,
          swingTimer: Number.isFinite(p.swingTimer) ? p.swingTimer : 0,
          heldItem: p.heldItem || null,
          ridingHorse: !!p.ridingHorse,
          pushingCart: !!p.pushingCart
        };
        if (announceJoin && callbacks.onPlayerJoined) {
          callbacks.onPlayerJoined(remoteInterp[uid]);
        }
      } else {
        // Se o pacote não trouxe vx/vy explícitos, estima a velocidade pela diferença de posição
        const dtSec = Math.max(0.03, Math.min(0.4, (now - (existing.netAt || now)) / 1000));
        const estVx = Number.isFinite(p.vx) ? vx : ((px - existing.netX) / dtSec);
        const estVy = Number.isFinite(p.vy) ? vy : ((py - existing.netY) / dtSec);
        existing.name = p.name || existing.name;
        existing.shirtColor = p.shirtColor || existing.shirtColor;
        existing.hairColor = p.hairColor || existing.hairColor;
        existing.skinColor = p.skinColor || existing.skinColor;
        existing.netX = px;
        existing.netY = py;
        existing.targetX = px;
        existing.targetY = py;
        existing.vx = p.moving ? Math.max(-10, Math.min(10, estVx)) : 0;
        existing.vy = p.moving ? Math.max(-10, Math.min(10, estVy)) : 0;
        existing.netAt = now;
        existing.targetRotY = rot;
        existing.dir = p.dir || existing.dir;
        existing.moving = !!p.moving;
        if (Number.isFinite(p.swingTimer) && p.swingTimer > existing.swingTimer) {
          existing.swingTimer = p.swingTimer;
        }
        existing.heldItem = p.heldItem || null;
        existing.ridingHorse = !!p.ridingHorse;
        existing.pushingCart = !!p.pushingCart;
      }
    }

    function attachRoomListeners(code) {
      const { dbMod } = sdk;
      const roomBase = `rooms/${code}`;

      // 1. Presença de jogadores (usa onChild* quando disponível para processar só o jogador alterado, e só emite status quando lista/host muda)
      const playersRef = dbMod.ref(db, `${roomBase}/players`);
      const syncRosterIfChanged = (now) => {
        hostUid = electHostUid(rawPlayers, now) || myUid;
        const sig = computeRosterSig(now);
        if (sig !== lastRosterSig) {
          lastRosterSig = sig;
          emitStatus();
        }
      };

      if (dbMod.onChildAdded && dbMod.onChildChanged && dbMod.onChildRemoved) {
        const handleChild = (snap, isNew) => {
          const uid = snap.key;
          const p = snap.val();
          if (!uid || !p) return;
          const now = Date.now();
          const wasKnown = !!rawPlayers[uid];
          rawPlayers[uid] = p;
          if (uid !== myUid) {
            if (p.online === false) {
              const left = remoteInterp[uid];
              delete remoteInterp[uid];
              if (left && callbacks.onPlayerLeft) callbacks.onPlayerLeft(left);
            } else {
              upsertRemotePlayer(uid, p, now, isNew && !wasKnown);
            }
          }
          syncRosterIfChanged(now);
        };
        unsubscribers.push(dbMod.onChildAdded(playersRef, (s) => handleChild(s, true)));
        unsubscribers.push(dbMod.onChildChanged(playersRef, (s) => handleChild(s, false)));
        unsubscribers.push(dbMod.onChildRemoved(playersRef, (s) => {
          const uid = s.key;
          if (!uid) return;
          delete rawPlayers[uid];
          const left = remoteInterp[uid];
          if (left) {
            delete remoteInterp[uid];
            if (callbacks.onPlayerLeft) callbacks.onPlayerLeft(left);
          }
          syncRosterIfChanged(Date.now());
        }));
      } else {
        const unsubPlayers = dbMod.onValue(playersRef, (snap) => {
          const val = snap.val() || {};
          const prevUids = new Set(Object.keys(rawPlayers));
          rawPlayers = val;

          const now = Date.now();
          for (const [uid, p] of Object.entries(val)) {
            upsertRemotePlayer(uid, p, now, !prevUids.has(uid));
          }
          for (const uid of Object.keys(remoteInterp)) {
            const cur = val[uid];
            const gone = !cur || cur.online === false || (Number.isFinite(cur.lastSeen) && now - cur.lastSeen > STALE_PLAYER_MS);
            if (gone) {
              const leftPlayer = remoteInterp[uid];
              delete remoteInterp[uid];
              if (callbacks.onPlayerLeft) callbacks.onPlayerLeft(leftPlayer);
            }
          }
          syncRosterIfChanged(now);
        });
        unsubscribers.push(unsubPlayers);
      }

      // 2. Mundo compartilhado na nuvem (só aplica quando `rev` realmente avançar — sem reload desnecessário!)
      const worldRef = dbMod.ref(db, `${roomBase}/world`);
      const unsubWorld = dbMod.onValue(worldRef, (snap) => {
        const data = snap.val();
        if (!data || !data.snapshot) return;
        const rev = Number(data.rev || 0);
        if (rev <= worldRev) return;
        worldRev = rev;
        if (data.updatedBy === myUid) return;

        const st = currentStateGetter ? currentStateGetter() : null;
        if (!st) return;
        applyingRemote = true;
        try {
          const res = applySharedWorldToState(st, data.snapshot, { initialJoin: false });
          if (res.ok && callbacks.onWorldUpdated) {
            callbacks.onWorldUpdated({
              rev,
              updatedBy: data.updatedBy,
              reason: data.reason || 'sync',
              dayChanged: res.dayChanged
            });
          }
        } finally {
          applyingRemote = false;
        }
      });
      unsubscribers.push(unsubWorld);

      // 3. Relógio sincronizado pelo host (em `meta/clock`, separado de `world` para não disparar reload do snapshot!)
      const clockRef = dbMod.ref(db, `${roomBase}/meta/clock`);
      const unsubClock = dbMod.onValue(clockRef, (snap) => {
        const clk = snap.val();
        if (!clk || clk.updatedBy === myUid) return;
        const st = currentStateGetter ? currentStateGetter() : null;
        if (!st) return;
        if (Number.isFinite(clk.timeMinutes) && clk.dayTotal === st.dayTotal) {
          st.timeMinutes = clk.timeMinutes;
          const { STATE } = getDeps();
          if (STATE && STATE.tickCrops) STATE.tickCrops(st);
          if (callbacks.onClockSync) callbacks.onClockSync(clk);
        }
      });
      unsubscribers.push(unsubClock);

      // 4. Metadados da sala (só notifica UI se o nome da sala mudar)
      const metaRef = dbMod.ref(db, `${roomBase}/meta`);
      const unsubMeta = dbMod.onValue(metaRef, (snap) => {
        const m = snap.val();
        if (m) {
          roomMeta = m;
          const nextName = m.name || '';
          if (nextName !== lastMetaName) {
            lastMetaName = nextName;
            emitStatus();
          }
        }
      });
      unsubscribers.push(unsubMeta);

      // 5. Chat rápido da fazenda
      const chatRef = dbMod.ref(db, `${roomBase}/chat`);
      const chatQuery = dbMod.query && dbMod.limitToLast ? dbMod.query(chatRef, dbMod.limitToLast(MAX_CHAT_HISTORY)) : chatRef;
      let chatInitialized = false;
      const unsubChat = dbMod.onValue(chatQuery, (snap) => {
        const val = snap.val() || {};
        const entries = Object.entries(val)
          .map(([id, msg]) => Object.assign({ id }, msg))
          .sort((a, b) => (a.ts || 0) - (b.ts || 0));
        const isInitial = !chatInitialized;
        chatInitialized = true;
        const fresh = [];
        for (const msg of entries) {
          if (!seenChatIds.has(msg.id)) {
            seenChatIds.add(msg.id);
            if (!isInitial) fresh.push(msg);
          }
        }
        chatMessages = entries.slice(-MAX_CHAT_HISTORY);
        for (const msg of fresh) {
          if (callbacks.onChatMessage) callbacks.onChatMessage(msg);
        }
      });
      unsubscribers.push(unsubChat);
    }

    async function registerMyPresence(code, st) {
      const { dbMod } = sdk;
      myJoinedAt = Date.now();
      const myRef = dbMod.ref(db, `rooms/${code}/players/${myUid}`);
      if (dbMod.onDisconnect) {
        try {
          await dbMod.onDisconnect(myRef).remove();
        } catch (_) {}
      }
      const heldSlot = st && st.inventory ? st.inventory[st.selectedSlot] : null;
      const pose = {
        uid: myUid,
        name: profile.name || 'Fazendeiro',
        shirtColor: (st && st.player && st.player.shirtColor) || profile.shirtColor || '#c94c38',
        hairColor: profile.hairColor || '#5e391b',
        skinColor: profile.skinColor || '#f5c79e',
        x: (st && st.player && Number.isFinite(st.player.x)) ? Number(st.player.x.toFixed(2)) : 7,
        y: (st && st.player && Number.isFinite(st.player.y)) ? Number(st.player.y.toFixed(2)) : 9,
        rotY: 0,
        dir: (st && st.player && st.player.dir) || 'down',
        moving: false,
        walkPhase: 0,
        swingTimer: 0,
        heldItem: heldSlot ? heldSlot.id : null,
        ridingHorse: false,
        pushingCart: false,
        online: true,
        joinedAt: myJoinedAt,
        lastSeen: Date.now()
      };
      await dbMod.set(myRef, pose);
      rawPlayers[myUid] = pose;
      hostUid = electHostUid(rawPlayers) || myUid;
    }

    async function createRoom(options = {}) {
      const { STATE } = getDeps();
      const desiredCode = normalizeRoomCode(options.code) || generateRoomCode();
      const playerName = String(options.name || profile.name || 'Fazendeiro').trim().slice(0, 18) || 'Fazendeiro';
      const shirtColor = options.shirtColor || profile.shirtColor;
      profile.name = playerName;
      if (shirtColor) profile.shirtColor = shirtColor;
      saveProfile(profile);

      if (status === 'online') await leaveRoom();
      status = 'connecting';
      lastError = '';
      emitStatus();

      try {
        const { dbMod, uid } = await ensureFirebaseAuth();
        const st = options.state || (currentStateGetter ? currentStateGetter() : null);
        if (!st) throw new Error('Estado do jogo indisponível.');
        if (shirtColor && st.player) st.player.shirtColor = shirtColor;

        const worldSnapRef = dbMod.ref(db, `rooms/${desiredCode}/world`);
        const existingSnap = await dbMod.get(worldSnapRef);
        if (existingSnap && existingSnap.exists() && !options.overwrite) {
          // Sala já existe na nuvem -> entra nela em vez de sobrescrever a fazenda!
          return joinRoom(desiredCode, { name: playerName, shirtColor, state: st });
        }

        const now = Date.now();
        const snapshot = packSharedWorld(st);
        const roomName = String(options.roomName || `Fazenda de ${playerName}`).trim().slice(0, 32);
        const meta = {
          name: roomName,
          createdAt: now,
          updatedAt: now,
          updatedBy: uid,
          hostUid: uid,
          dayTotal: st.dayTotal || 1,
          season: STATE ? STATE.getSeasonName(st) : 'Primavera',
          dayOfSeason: st.dayOfSeason || 1,
          clock: {
            dayTotal: st.dayTotal || 1,
            timeMinutes: st.timeMinutes || 360,
            updatedBy: uid,
            updatedAt: now
          }
        };

        await dbMod.set(dbMod.ref(db, `rooms/${desiredCode}/meta`), meta);
        await dbMod.set(worldSnapRef, {
          snapshot,
          rev: 1,
          updatedBy: uid,
          updatedAt: now,
          reason: 'create'
        });

        roomCode = desiredCode;
        roomMeta = meta;
        worldRev = 1;
        status = 'online';
        savePersonalRoomBackup(roomCode, st);
        rememberRoom(profile, roomCode, roomName);
        setUrlRoomParam(roomCode);

        await registerMyPresence(roomCode, st);
        attachRoomListeners(roomCode);
        emitStatus();
        return { ok: true, roomCode, created: true, inviteUrl: buildInviteUrl(roomCode) };
      } catch (err) {
        status = 'error';
        lastError = friendlyFirebaseError(err);
        emitStatus();
        return { ok: false, message: lastError };
      }
    }

    async function joinRoom(codeInput, options = {}) {
      const { STATE } = getDeps();
      const norm = normalizeRoomCode(codeInput);
      if (!norm) {
        return { ok: false, message: 'Código de sala inválido. Use letras e números (ex.: VALE-4829).' };
      }

      const playerName = String(options.name || profile.name || 'Fazendeiro').trim().slice(0, 18) || 'Fazendeiro';
      const shirtColor = options.shirtColor || profile.shirtColor;
      profile.name = playerName;
      if (shirtColor) profile.shirtColor = shirtColor;
      saveProfile(profile);

      if (status === 'online') await leaveRoom();
      status = 'connecting';
      lastError = '';
      emitStatus();

      try {
        const { dbMod } = await ensureFirebaseAuth();
        const st = options.state || (currentStateGetter ? currentStateGetter() : null);
        if (!st) throw new Error('Estado do jogo indisponível.');

        const worldSnap = await dbMod.get(dbMod.ref(db, `rooms/${norm}/world`));
        if (!worldSnap || !worldSnap.exists()) {
          status = 'offline';
          lastError = `Sala "${norm}" não encontrada na nuvem.`;
          emitStatus();
          return { ok: false, message: lastError };
        }

        const worldData = worldSnap.val();
        const metaSnap = await dbMod.get(dbMod.ref(db, `rooms/${norm}/meta`));
        roomMeta = (metaSnap && metaSnap.val()) || { name: norm };

        // Restaura mochila individual salva para esta sala (ou cria mochila inicial limpa para visitante novo)
        const personal = loadPersonalRoomBackup(norm);
        if (personal) {
          st.inventory = personal.inventory;
          st.selectedSlot = Number.isFinite(personal.selectedSlot) ? personal.selectedSlot : 0;
          if (Number.isFinite(personal.energy)) st.energy = personal.energy;
          if (Number.isFinite(personal.maxEnergy)) st.maxEnergy = personal.maxEnergy;
          if (personal.toolsLevel) st.toolsLevel = personal.toolsLevel;
          if (personal.player && Number.isFinite(personal.player.x) && Number.isFinite(personal.player.y)) {
            st.player.x = personal.player.x;
            st.player.y = personal.player.y;
            st.player.dir = personal.player.dir || 'down';
          }
        } else if (STATE && STATE.createNewGameState) {
          const fresh = STATE.createNewGameState();
          st.inventory = fresh.inventory;
          st.selectedSlot = 0;
          st.energy = fresh.energy;
          st.maxEnergy = fresh.maxEnergy;
          st.toolsLevel = fresh.toolsLevel;
          st.player.x = STATE.PLAYER_SPAWN.x + 1;
          st.player.y = STATE.PLAYER_SPAWN.y + 1;
          st.player.dir = 'down';
        }
        if (shirtColor && st.player) st.player.shirtColor = shirtColor;

        applyingRemote = true;
        try {
          const applied = applySharedWorldToState(st, worldData.snapshot, { initialJoin: true });
          if (!applied.ok) throw new Error('Falha ao carregar os dados da fazenda compartilhada.');
        } finally {
          applyingRemote = false;
        }

        roomCode = norm;
        worldRev = Number(worldData.rev || 1);
        status = 'online';
        savePersonalRoomBackup(roomCode, st);
        rememberRoom(profile, roomCode, roomMeta.name || roomCode);
        setUrlRoomParam(roomCode);

        await registerMyPresence(roomCode, st);
        attachRoomListeners(roomCode);
        if (callbacks.onWorldUpdated) {
          callbacks.onWorldUpdated({ rev: worldRev, updatedBy: worldData.updatedBy, reason: 'join', dayChanged: false });
        }
        emitStatus();
        return { ok: true, roomCode, roomName: roomMeta.name || roomCode, inviteUrl: buildInviteUrl(roomCode) };
      } catch (err) {
        status = 'error';
        lastError = friendlyFirebaseError(err);
        emitStatus();
        return { ok: false, message: lastError };
      }
    }

    async function leaveRoom() {
      const prevCode = roomCode;
      const st = currentStateGetter ? currentStateGetter() : null;
      if (prevCode && st) savePersonalRoomBackup(prevCode, st);

      if (prevCode && db && sdk && myUid) {
        try {
          await flushWorldSync('leave');
        } catch (_) {}
        try {
          await sdk.dbMod.remove(sdk.dbMod.ref(db, `rooms/${prevCode}/players/${myUid}`));
        } catch (_) {}
      }
      cleanupListeners();
      roomCode = null;
      status = 'offline';
      lastError = '';
      setUrlRoomParam(null);
      emitStatus();
      return { ok: true };
    }

    async function flushWorldSync(reason = 'sync') {
      if (status !== 'online' || !roomCode || !db || !sdk || !myUid || applyingRemote) return false;
      const st = currentStateGetter ? currentStateGetter() : null;
      if (!st) return false;

      if (worldSyncTimer) {
        clearTimeout(worldSyncTimer);
        worldSyncTimer = null;
      }
      pendingWorldReason = null;

      savePersonalRoomBackup(roomCode, st);
      const { STATE } = getDeps();
      const { dbMod } = sdk;
      const now = Date.now();
      const nextRev = worldRev + 1;
      worldRev = nextRev;

      const snapshot = packSharedWorld(st);
      if (!snapshot) return false;

      try {
        await dbMod.update(dbMod.ref(db, `rooms/${roomCode}/world`), {
          snapshot,
          rev: nextRev,
          updatedBy: myUid,
          updatedAt: now,
          reason
        });
        await dbMod.update(dbMod.ref(db, `rooms/${roomCode}/meta`), {
          updatedAt: now,
          updatedBy: myUid,
          hostUid: hostUid || myUid,
          dayTotal: st.dayTotal || 1,
          season: STATE ? STATE.getSeasonName(st) : 'Primavera',
          dayOfSeason: st.dayOfSeason || 1
        });
        return true;
      } catch (_) {
        return false;
      }
    }

    function markWorldDirty(reason = 'action', immediate = false) {
      if (status !== 'online' || !roomCode || applyingRemote) return;
      if (immediate) {
        flushWorldSync(reason);
        return;
      }
      pendingWorldReason = reason;
      if (worldSyncTimer) return;
      worldSyncTimer = setTimeout(() => {
        worldSyncTimer = null;
        flushWorldSync(pendingWorldReason || reason);
      }, WORLD_DEBOUNCE_MS);
    }

    function pushClockTick(st) {
      if (status !== 'online' || !roomCode || !db || !sdk || !myUid) return;
      if (hostUid && hostUid !== myUid) return;
      const { dbMod } = sdk;
      try {
        dbMod.set(dbMod.ref(db, `rooms/${roomCode}/meta/clock`), {
          dayTotal: st.dayTotal || 1,
          timeMinutes: st.timeMinutes || 360,
          updatedBy: myUid,
          updatedAt: Date.now()
        });
      } catch (_) {}
    }

    function publishPose(pose) {
      if (status !== 'online' || !roomCode || !db || !sdk || !myUid) return;
      const now = Date.now();
      const movingNow = !!pose.moving;
      const stoppedNow = lastPoseMoving && !movingNow;
      if (!stoppedNow && !profileDirty && now - lastPoseSentAt < POSE_INTERVAL_MS) return;

      const px = Number((pose.x || 0).toFixed(2));
      const py = Number((pose.y || 0).toFixed(2));
      const rot = Number((pose.rotY || 0).toFixed(2));
      const swing = Number((pose.swingTimer || 0).toFixed(2));
      const key = `${px}|${py}|${rot}|${pose.dir}|${movingNow ? 1 : 0}|${swing > 0 ? 1 : 0}|${pose.heldItem || ''}|${pose.shirtColor || ''}|${pose.ridingHorse ? 1 : 0}|${pose.pushingCart ? 1 : 0}`;
      if (!profileDirty && key === lastPoseKey && now - lastPoseSentAt < HEARTBEAT_MS) return;

      const dtSec = lastPoseSentAt > 0 ? Math.max(0.025, Math.min(0.4, (now - lastPoseSentAt) / 1000)) : 0.05;
      const rawVx = lastPoseX !== null && movingNow ? (px - lastPoseX) / dtSec : 0;
      const rawVy = lastPoseY !== null && movingNow ? (py - lastPoseY) / dtSec : 0;
      const vx = Number(Math.max(-10, Math.min(10, rawVx)).toFixed(2));
      const vy = Number(Math.max(-10, Math.min(10, rawVy)).toFixed(2));

      lastPoseKey = key;
      lastPoseSentAt = now;
      lastPoseX = px;
      lastPoseY = py;
      lastPoseMoving = movingNow;

      const { dbMod } = sdk;
      // Pacote enxuto de movimento (só envia nome/cores quando o perfil muda)
      const payload = {
        x: px,
        y: py,
        vx,
        vy,
        rotY: rot,
        dir: pose.dir || 'down',
        moving: movingNow,
        swingTimer: swing,
        heldItem: pose.heldItem || null,
        ridingHorse: !!pose.ridingHorse,
        pushingCart: !!pose.pushingCart,
        lastSeen: now
      };
      if (profileDirty) {
        payload.name = profile.name || 'Fazendeiro';
        payload.shirtColor = pose.shirtColor || profile.shirtColor || '#c94c38';
        payload.hairColor = profile.hairColor || '#5e391b';
        payload.skinColor = profile.skinColor || '#f5c79e';
        profileDirty = false;
      }
      try {
        dbMod.update(dbMod.ref(db, `rooms/${roomCode}/players/${myUid}`), payload);
      } catch (_) {}
    }

    function stepInterpolation(dt) {
      const now = Date.now();
      // Amortecimento exponencial independente do FPS (60–180 Hz igualmente lisos)
      const posAlpha = 1 - Math.exp(-14 * dt);
      const rotAlpha = 1 - Math.exp(-16 * dt);

      for (const rp of Object.values(remoteInterp)) {
        const elapsedSec = Math.max(0, (now - (rp.netAt || now)) / 1000);
        const lead = rp.moving ? Math.min(MAX_LEAD_SEC, elapsedSec) : 0;
        const goalX = (rp.netX !== undefined ? rp.netX : rp.targetX) + (rp.vx || 0) * lead;
        const goalY = (rp.netY !== undefined ? rp.netY : rp.targetY) + (rp.vy || 0) * lead;

        const prevX = rp.x;
        const prevY = rp.y;
        const dx = goalX - rp.x;
        const dy = goalY - rp.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 6) {
          rp.x = goalX;
          rp.y = goalY;
        } else {
          rp.x += dx * posAlpha;
          rp.y += dy * posAlpha;
        }

        let diff = rp.targetRotY - rp.rotY;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        rp.rotY += diff * rotAlpha;

        const visualSpeed = dt > 0 ? Math.hypot(rp.x - prevX, rp.y - prevY) / dt : 0;
        if (rp.moving || visualSpeed > 0.35 || dist > 0.05) {
          const strideRate = Math.max(7, Math.min(18, visualSpeed * 3.0 || 12));
          rp.walkPhase = (rp.walkPhase || 0) + dt * strideRate;
        } else {
          rp.walkPhase = 0;
        }
        if (rp.swingTimer > 0) {
          rp.swingTimer = Math.max(0, rp.swingTimer - dt);
        }
      }
    }

    async function sendChat(text) {
      const clean = String(text || '').trim().slice(0, 140);
      if (!clean || status !== 'online' || !roomCode || !db || !sdk || !myUid) return { ok: false };
      const { dbMod } = sdk;
      const msg = {
        uid: myUid,
        name: profile.name || 'Fazendeiro',
        color: profile.shirtColor || '#c94c38',
        text: clean,
        ts: Date.now()
      };
      try {
        const chatListRef = dbMod.ref(db, `rooms/${roomCode}/chat`);
        const newRef = dbMod.push(chatListRef);
        await dbMod.set(newRef, msg);
        return { ok: true, msg };
      } catch (err) {
        return { ok: false, message: friendlyFirebaseError(err) };
      }
    }

    function updateProfile(patch) {
      if (patch && typeof patch.name === 'string') {
        profile.name = patch.name.trim().slice(0, 18);
      }
      if (patch && typeof patch.shirtColor === 'string') {
        profile.shirtColor = patch.shirtColor;
      }
      saveProfile(profile);
      profileDirty = true;
      lastPoseKey = ''; // força reenvio do perfil na presença
      return Object.assign({}, profile);
    }

    return {
      getProfile: () => Object.assign({}, profile, { recentRooms: (profile.recentRooms || []).slice() }),
      updateProfile,
      getStatus,
      isOnline: () => status === 'online',
      isHost: () => status !== 'online' || !hostUid || !myUid || hostUid === myUid,
      getRemotePlayers,
      getChatMessages: () => chatMessages.slice(),
      createRoom,
      joinRoom,
      leaveRoom,
      markWorldDirty,
      flushWorldSync,
      pushClockTick,
      publishPose,
      stepInterpolation,
      sendChat,
      savePersonalBackup: () => {
        const st = currentStateGetter ? currentStateGetter() : null;
        if (roomCode && st) savePersonalRoomBackup(roomCode, st);
      },
      setStateGetter: (fn) => { currentStateGetter = fn; }
    };
  }

  const exportsObj = {
    FIREBASE_CONFIG,
    SHARED_WORLD_KEYS,
    normalizeRoomCode,
    generateRoomCode,
    packSharedWorld,
    applySharedWorldToState,
    electHostUid,
    buildInviteUrl,
    getInviteCodeFromUrl,
    friendlyFirebaseError,
    createMultiplayerClient,
    setSdkLoader: (fn) => { customSdkLoader = fn; sdkPromise = null; }
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  } else {
    root.ValeDourado = root.ValeDourado || {};
    root.ValeDourado.MULTIPLAYER = exportsObj;
  }
})(typeof window !== 'undefined' ? window : globalThis);
