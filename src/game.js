(function (root) {
  'use strict';

  const { DATA, WORLD, STATE, AUDIO, SPRITES } = root.ValeDourado;
  const RANCH = root.ValeDourado.RANCH;
  const CART = root.ValeDourado.CART;
  const HORSE = root.ValeDourado.HORSE;
  const MULTIPLAYER = root.ValeDourado.MULTIPLAYER || null;
  const {
    TILE_SIZE,
    RENDER_SCALE,
    MAP_WIDTH,
    MAP_HEIGHT,
    DAYS_PER_SEASON,
    HOTBAR_SIZE,
    INVENTORY_SIZE,
    TILES,
    ITEMS,
    CROPS,
    CRAFTING_RECIPES,
    COOKING_RECIPES,
    SHIRT_COLORS,
    BOOK_TIPS,
    FURNITURE_TILES,
    SHOP_UPGRADES,
    NPCS,
    ANIMALS,
    RANCH_BUILDINGS,
    SHOP_STOCK,
    SILO_CAPACITY,
    FARM_HELPERS,
    getShopSeedIdsForSeason
  } = DATA;

  const { tileKey, inBounds, getLocationName } = WORLD;
  // Deslocamento da vila clássica dentro do mundo aberto ampliado
  const VX = DATA.VILLAGE_OFFSET_X || 0;
  const VY = DATA.VILLAGE_OFFSET_Y || 0;

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const glCanvas = document.getElementById('gl-canvas');
  const renderer3d = (glCanvas && root.ValeDourado.RENDERER3D)
    ? root.ValeDourado.RENDERER3D.createRenderer3D(glCanvas)
    : null;

  // Elementos da interface
  const elLocation = document.getElementById('hud-location');
  const elWeatherIcon = document.getElementById('hud-weather-icon');
  const elSeasonDay = document.getElementById('hud-season-day');
  const elWeekday = document.getElementById('hud-weekday');
  const elGold = document.getElementById('hud-gold');
  const elEnergyFill = document.getElementById('hud-energy-fill');
  const elEnergyText = document.getElementById('hud-energy-text');
  const elHotbar = document.getElementById('hotbar');
  const elItemBanner = document.getElementById('selected-item-banner');
  const elToastContainer = document.getElementById('toast-container');

  const elDialogueBox = document.getElementById('dialogue-box');
  const elDialoguePortrait = document.getElementById('dialogue-portrait');
  const elDialogueSpeaker = document.getElementById('dialogue-speaker');
  const elDialogueHearts = document.getElementById('dialogue-hearts');
  const elDialogueText = document.getElementById('dialogue-text');
  const elDialogueActions = document.getElementById('dialogue-actions');

  const elFishingModal = document.getElementById('fishing-modal');
  const elFishingBar = document.getElementById('fishing-bar');
  const elFishingFish = document.getElementById('fishing-fish');
  const elFishingProgress = document.getElementById('fishing-progress-fill');

  const elModalOverlay = document.getElementById('modal-overlay');
  const elModalTitle = document.getElementById('modal-title');
  const elModalContent = document.getElementById('modal-content');
  const elModalFooter = document.getElementById('modal-footer');
  const btnModalClose = document.getElementById('modal-close');

  const btnBag = document.getElementById('btn-bag');
  const btnCraft = document.getElementById('btn-craft');
  const btnMapInfo = document.getElementById('btn-map-info');
  const btnMultiplayer = document.getElementById('btn-multiplayer');
  const btnPause = document.getElementById('btn-pause');
  const elCompass = document.getElementById('hud-compass');
  const elMpPill = document.getElementById('hud-mp-pill');
  const elMpChatBox = document.getElementById('mp-chat-box');
  const elMpChatFeed = document.getElementById('mp-chat-feed');
  const elMpChatForm = document.getElementById('mp-chat-form');
  const elMpChatInput = document.getElementById('mp-chat-input');
  const btnStudio = document.getElementById('btn-studio');
  const elNews = document.getElementById('hud-news');
  const elMail = document.getElementById('hud-mail');

  // Elementos da Tela Inicial animada (Singleplayer / Multijogador)
  const elTitleScreen = document.getElementById('title-screen');
  const elTitleInviteBanner = document.getElementById('title-invite-banner');
  const elTitleSoloMeta = document.getElementById('title-solo-meta');
  const btnTitleSolo = document.getElementById('title-btn-solo');
  const btnTitleNewSolo = document.getElementById('title-btn-new-solo');
  const btnTitleImportSolo = document.getElementById('title-btn-import-solo');
  const elTitleMpName = document.getElementById('title-mp-name');
  const elTitleMpColors = document.getElementById('title-mp-colors');
  const elTitleMpCode = document.getElementById('title-mp-code');
  const btnTitleMpJoin = document.getElementById('title-btn-mp-join');
  const btnTitleMpCreate = document.getElementById('title-btn-mp-create');
  const elTitleMpRecent = document.getElementById('title-mp-recent');
  const elTitleMpStatus = document.getElementById('title-mp-status');
  const btnTitleSettings = document.getElementById('title-btn-settings');

  // Limites de FPS disponíveis (o navegador nunca passa da taxa de atualização do monitor)
  const FPS_LIMITS = [30, 60, 120, 144, 165, 180];
  const DEFAULT_FPS_LIMIT = 180;
  // Escala da resolução do mundo 3D (HUD continua nítido); menor = mais FPS em telas Retina/4K
  const RENDER_SCALES = [1, 0.75, 0.5];
  // Distância de renderização (até onde o mundo é desenhado antes da névoa): menor = mais FPS
  const RENDER_DISTANCES = [
    { value: 45, label: 'Curta' },
    { value: 65, label: 'Média' },
    { value: 85, label: 'Longa' },
    { value: 104, label: 'Máxima' }
  ];
  const DEFAULT_RENDER_DISTANCE = 104;
  // Alcance da mira 3D: distância máxima do olho do jogador até o ponto exato acertado no modelo
  const INTERACT_REACH = 3.5;

  const SETTINGS_KEY = 'vale_dourado_settings_v1';
  const elHudTip = document.getElementById('hud-tip');

  function getDefaultSettings() {
    return {
      mouseSensitivity: 1.0,
      invertY: false,
      fpsLimit: DEFAULT_FPS_LIMIT,
      showFps: true,
      showHudTip: true,
      renderScale: 1,
      renderDistance: DEFAULT_RENDER_DISTANCE,
      masterVolume: 1.0,
      sfxVolume: 1.0,
      ambienceVolume: 0.85
    };
  }

  const settings = loadSettings();

  function loadSettings() {
    const defaults = getDefaultSettings();
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.mouseSensitivity === 'number') {
        defaults.mouseSensitivity = Math.max(0.15, Math.min(2.5, parsed.mouseSensitivity));
      }
      if (parsed && typeof parsed.invertY === 'boolean') defaults.invertY = parsed.invertY;
      if (parsed && FPS_LIMITS.includes(parsed.fpsLimit)) defaults.fpsLimit = parsed.fpsLimit;
      if (parsed && typeof parsed.showFps === 'boolean') defaults.showFps = parsed.showFps;
      if (parsed && typeof parsed.showHudTip === 'boolean') defaults.showHudTip = parsed.showHudTip;
      if (parsed && RENDER_SCALES.includes(parsed.renderScale)) defaults.renderScale = parsed.renderScale;
      if (parsed && RENDER_DISTANCES.some((d) => d.value === parsed.renderDistance)) defaults.renderDistance = parsed.renderDistance;
      if (parsed && typeof parsed.masterVolume === 'number') defaults.masterVolume = Math.max(0, Math.min(1, parsed.masterVolume));
      if (parsed && typeof parsed.sfxVolume === 'number') defaults.sfxVolume = Math.max(0, Math.min(1, parsed.sfxVolume));
      if (parsed && typeof parsed.ambienceVolume === 'number') defaults.ambienceVolume = Math.max(0, Math.min(1, parsed.ambienceVolume));
    } catch (_) {}
    return defaults;
  }

  function applyAudioAndHudSettings() {
    if (AUDIO && typeof AUDIO.setVolumes === 'function') {
      AUDIO.setVolumes({
        master: settings.masterVolume,
        sfx: settings.sfxVolume,
        ambience: settings.ambienceVolume
      });
    }
    if (elHudTip) {
      elHudTip.classList.toggle('hidden', !settings.showHudTip);
    }
  }
  applyAudioAndHudSettings();

  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (_) {}
  }

  let state = loadOrInitState();

  const runtime = {
    animTick: 0,
    renderDistance: settings.renderDistance,
    timeAccumulator: 0,
    stepDustTimer: 0,
    wasInWater: false,
    dpr: 1,
    viewW: 960,
    viewH: 600,
    keys: new Set(),
    touchDir: { x: 0, y: 0 },
    mouse: { screenX: 0, screenY: 0, active: false, tileX: 7, tileY: 8 },
    camera: { x: 0, y: 0 },
    cam: {
      mode: renderer3d ? 'first' : '2d',
      yaw: 2.68,
      pitch: -0.10,
      dist: 10.6,
      smoothX: state.player.x,
      smoothZ: state.player.y,
      smoothYaw: 2.68,
      smoothPitch: -0.10,
      smoothDist: 10.6,
      fovBoost: 0,
      jumpY: 0,
      landDip: 0,
      swayX: 0,
      swayY: 0,
      dragging: false,
      dragMoved: false,
      downX: 0,
      downY: 0,
      lastX: 0,
      lastY: 0
    },
    jumpVy: 0,
    onGround: true,
    equipDip: 0,
    mouseHeldLeft: false,
    holdActionCooldown: 0,
    gameplayEngaged: false,
    pointerLockBlockedByHost: false,
    lastFallbackMouseX: null,
    lastFallbackMouseY: null,
    unlockingForMenu: false,
    lockAcquiredAt: 0,
    targetTile3D: null,
    walkPhase: 0,
    swingTimer: 0,
    swingTool: null,
    particles: [],
    particles3D: [],
    floatingTexts: [],
    ambientFlakes: [],
    activeModal: null, // null | 'pause' | 'bag' | 'shop' | 'craft' | 'journal' | 'shipping' | 'cart' | 'helper' | 'sleep' | 'summary' | 'help' | 'studio'
    pauseTab: 'geral',
    shopTab: 'buy',
    shopCategory: 'all',
    bagSelectedIdx: null,
    activeNpcId: null,
    fishing: null,
    passingOut: false,
    npcTimers: { pedro: 2, marina: 3, luna: 1.5 },
    helperNav: {},
    // Carroça de mão (o renderer lê cartHeld / cartLift / cartHandBob / cartEffort)
    cartHeld: false,
    cartLift: 0,        // 0 = varais no chão, 1 = nas mãos
    cartHandBob: 0,
    cartEffort: 0,      // força do empurrão (mãos avançam na 1ª pessoa)
    cartStepped: false, // a física da carroça já rodou neste quadro
    cartGlide: null,    // jogador deslizando até os varais ao pegar
    cartAlign: 0,       // segundos alinhando o olhar com a carroça ao pegar
    cartRamp: 1,        // arranque: começa pesado e embala
    cartBumpCd: 0,
    cartRattle: 0,
    cartDropPending: false,
    cartSettleTimer: 0,
    cartSteerYaw: 0,    // direção da carroça no modo 2D (sem mouse)
    // Cavalo (montaria + atrelagem da carroça)
    horseMounted: false,
    horseStepped: false,
    horseHoofAcc: 0,
    horseSettleTimer: 0,
    // Multijogador Firebase (jogadores remotos interpolados + chat rápido)
    remotePlayers: [],
    mpChatOpen: false,
    mpPendingInviteCode: '',
    // Tela inicial animada (câmera cinematográfica orbitando a fazenda 3D ao vivo)
    titleScreen: Boolean(elTitleScreen),
    titleAngle: 2.35
  };

  function loadOrInitState() {
    let loaded = null;
    try {
      const saved = localStorage.getItem(STATE.SAVE_KEY);
      loaded = STATE.deserializeState(saved);
    } catch (_) {}
    return withCart(loaded || STATE.createNewGameState());
  }

  // Todo jogo tem a carroça de mão e o cavalo (saves antigos ganham ambos perto da casa)
  function withCart(st) {
    if (STATE.ensureHelpers) STATE.ensureHelpers(st);
    if (CART) {
      CART.ensureCart(st);
      CART.settleCart(st, st.cart);
    }
    if (HORSE) {
      HORSE.ensureHorse(st);
      if (st.horse.hitched && (!CART || !st.cart)) st.horse.hitched = false;
      HORSE.settleHorse(st, st.horse);
      if (st.horse.hitched && CART && st.cart) {
        HORSE.stepHitchedCart(st, st.horse, st.cart, 0);
      }
    }
    return st;
  }

  function serializeCurrentState(opts) {
    const previewTime = runtime && runtime.photo ? state.timeMinutes : null;
    if (previewTime !== null) state.timeMinutes = runtime.photo.realTime;
    const raw = STATE.serializeState(state, opts);
    if (previewTime !== null) state.timeMinutes = previewTime;
    return raw;
  }

  function saveGame(silent = true) {
    if (mp && mp.isOnline()) mp.savePersonalBackup();
    try {
      const compact = serializeCurrentState({ compact: true });
      localStorage.setItem(STATE.SAVE_KEY, compact);
      if (!silent) showToast('Progresso salvo no navegador!');
      return { ok: true };
    } catch (err) {
      try {
        localStorage.removeItem(STATE.SAVE_KEY);
        localStorage.setItem(STATE.SAVE_KEY, serializeCurrentState({ compact: true }));
        if (!silent) showToast('Progresso salvo no navegador!');
        return { ok: true };
      } catch (err2) {
        const reason = (err2 && err2.name) || (err && err.name) || 'Erro';
        if (typeof console !== 'undefined' && console.warn) console.warn('Falha ao salvar no localStorage:', err2 || err);
        if (!silent) showToast(`Não foi possível salvar no navegador (${reason}). Use "Exportar Save".`);
        return { ok: false, reason };
      }
    }
  }

  function exportSaveToFile() {
    try {
      const raw = serializeCurrentState({ compact: true });
      const blob = new Blob([raw], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cherpy-save-ano${state.year || 1}-dia${state.dayTotal || 1}.json`;
      a.style.display = 'none';
      if (document.body) document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        if (a.parentNode) a.parentNode.removeChild(a);
        URL.revokeObjectURL(url);
      }, 1500);
      AUDIO.playCoin();
      showToast('💾 Save exportado (.json)!');
      return true;
    } catch (_) {
      showToast('Não foi possível exportar o arquivo de save.');
      return false;
    }
  }

  function applyImportedSave(raw) {
    const text = typeof raw === 'string' ? raw.replace(/^\uFEFF/, '').trim() : '';
    const loaded = STATE.deserializeState(text);
    if (!loaded) {
      return { ok: false, message: 'Arquivo de save inválido ou formato não reconhecido.' };
    }
    dismountHorse(true);
    releaseCart(true);
    state = withCart(loaded);
    if (WORLD.syncPlacedBuildings) WORLD.syncPlacedBuildings(state);
    runtime.npcNav = {};
    runtime.helperNav = {};
    runtime.fishing = null;
    runtime.buildPreview = null;
    runtime.targetTile3D = null;
    runtime.cam.smoothX = state.player.x;
    runtime.cam.smoothZ = state.player.y;
    const saved = saveGame(true);
    renderHud();
    renderHotbar();
    AUDIO.playHarvest();
    const season = STATE.getSeasonName(state);
    if (saved.ok) {
      showToast(`📂 Save importado e salvo! ${season}, Dia ${state.dayOfSeason} (Ano ${state.year}) • ${state.gold}g`);
    } else {
      showToast(`📂 Save carregado (${season}, Dia ${state.dayOfSeason}), mas o navegador bloqueou o armazenamento local (${saved.reason}).`);
    }
    if (Array.isArray(state.migrationNotes) && state.migrationNotes.length) {
      for (const note of state.migrationNotes) showToast(note);
      delete state.migrationNotes;
    }
    return { ok: true, persisted: saved.ok, reason: saved.reason };
  }

  function promptImportSaveFile(onDone) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,.txt,application/json,text/plain';
    input.style.display = 'none';
    const cleanup = () => {
      if (input.parentNode) input.parentNode.removeChild(input);
    };
    input.addEventListener('cancel', cleanup);
    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      cleanup();
      if (!file) return;
      const finish = (text) => {
        const res = applyImportedSave(text);
        if (!res.ok) {
          showToast(`✖ ${res.message}`);
          if (onDone) onDone(res);
          return;
        }
        if (onDone) onDone(res);
      };
      if (typeof file.text === 'function') {
        file.text().then(finish).catch(() => {
          const errRes = { ok: false, message: 'Não foi possível ler o arquivo selecionado.' };
          showToast(`✖ ${errRes.message}`);
          if (onDone) onDone(errRes);
        });
      } else if (typeof FileReader !== 'undefined') {
        const reader = new FileReader();
        reader.onload = () => finish(String(reader.result || ''));
        reader.onerror = () => {
          const errRes = { ok: false, message: 'Não foi possível ler o arquivo selecionado.' };
          showToast(`✖ ${errRes.message}`);
          if (onDone) onDone(errRes);
        };
        reader.readAsText(file);
      }
    });
    if (document.body) document.body.appendChild(input);
    input.click();
  }

  root.ValeDourado.GAME_SAVE = {
    saveGame,
    exportSave: exportSaveToFile,
    importSaveText: applyImportedSave
  };

  function showToast(msg) {
    const div = document.createElement('div');
    div.className = 'toast';
    div.textContent = msg;
    elToastContainer.appendChild(div);
    setTimeout(() => {
      div.remove();
    }, 2600);
  }

  function hexColorToVec3(hex) {
    if (!hex || hex[0] !== '#') return [1, 0.95, 0.75];
    const h = hex.length === 4
      ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
      : hex;
    return [
      parseInt(h.slice(1, 3), 16) / 255,
      parseInt(h.slice(3, 5), 16) / 255,
      parseInt(h.slice(5, 7), 16) / 255
    ];
  }

  // Altura do chão no mundo 3D (morros, ponte, píer, casa): partículas e textos nascem em cima do relevo
  function groundY(wx, wz) {
    return renderer3d && renderer3d.groundHeightAt ? Math.max(0, renderer3d.groundHeightAt(state, wx, wz)) : 0;
  }

  function spawnParticles(tx, ty, color, count = 7, spread = 36) {
    const baseY = groundY(tx + 0.5, ty + 0.5);
    const cx = tx * TILE_SIZE + TILE_SIZE / 2;
    const cy = ty * TILE_SIZE + TILE_SIZE / 2;
    const c3 = hexColorToVec3(color);
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 24 + Math.random() * spread;
      runtime.particles.push({
        x: cx + (Math.random() - 0.5) * 14,
        y: cy + (Math.random() - 0.5) * 14,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        life: 0.42 + Math.random() * 0.25,
        maxLife: 0.67,
        color,
        size: 3 + Math.random() * 2.5
      });
      runtime.particles3D.push({
        x: tx + 0.5 + (Math.random() - 0.5) * 0.3,
        y: baseY + 0.25,
        z: ty + 0.5 + (Math.random() - 0.5) * 0.3,
        vx: Math.cos(angle) * 1.4,
        vy: 1.5 + Math.random() * 1.5,
        vz: Math.sin(angle) * 1.4,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
        color: c3,
        size: 0.05 + Math.random() * 0.03
      });
    }
  }

  function spawnFloatingText(tx, ty, text, color = '#fff6cf') {
    runtime.floatingTexts.push({
      tx,
      ty,
      rise3d: 0,
      baseY: groundY((tx ?? state.player.x) + 0.5, (ty ?? state.player.y) + 0.5),
      x: tx * TILE_SIZE + TILE_SIZE / 2,
      y: ty * TILE_SIZE + 8,
      text,
      color,
      life: 1.2
    });
  }

  function resizeCanvas() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = Math.max(320, Math.floor(window.innerWidth));
    const cssH = Math.max(240, Math.floor(window.innerHeight));
    canvas.width = Math.floor(cssW * dpr);
    canvas.height = Math.floor(cssH * dpr);
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    if (glCanvas) {
      const glScale = dpr * (settings.renderScale || 1);
      glCanvas.width = Math.max(160, Math.floor(cssW * glScale));
      glCanvas.height = Math.max(120, Math.floor(cssH * glScale));
      glCanvas.style.width = `${cssW}px`;
      glCanvas.style.height = `${cssH}px`;
    }
    runtime.dpr = dpr;
    runtime.viewW = cssW;
    runtime.viewH = cssH;
    ctx.imageSmoothingEnabled = true;
  }

  function isPointerLocked() {
    if (typeof document === 'undefined') return false;
    const el = document.pointerLockElement || document.webkitPointerLockElement || document.mozPointerLockElement;
    return el === canvas || Boolean(el);
  }

  function isUiBlocked() {
    return Boolean(runtime.titleScreen || runtime.activeModal || runtime.activeNpcId || runtime.fishing || runtime.passingOut || runtime.photo || runtime.mpChatOpen);
  }

  function isGameplayActive() {
    if (isUiBlocked()) return false;
    return isPointerLocked() || (runtime.gameplayEngaged && runtime.pointerLockBlockedByHost);
  }

  function clearControlInputs() {
    runtime.keys.clear();
    runtime.touchDir.x = 0;
    runtime.touchDir.y = 0;
    runtime.mouseHeldLeft = false;
    runtime.walkPhase = 0;
    runtime.lastFallbackMouseX = null;
    runtime.lastFallbackMouseY = null;
  }

  function syncCameraAngles() {
    runtime.cam.smoothYaw = runtime.cam.yaw;
    runtime.cam.smoothPitch = runtime.cam.pitch;
    runtime.cam.swayX = 0;
    runtime.cam.swayY = 0;
    runtime.lastFallbackMouseX = null;
    runtime.lastFallbackMouseY = null;
  }

  function syncPlayerDirFromYaw() {
    const lx = Math.sin(runtime.cam.yaw);
    const ly = -Math.cos(runtime.cam.yaw);
    if (Math.abs(lx) > Math.abs(ly)) {
      state.player.dir = lx > 0 ? 'right' : 'left';
    } else {
      state.player.dir = ly > 0 ? 'down' : 'up';
    }
  }

  function releasePointerLock() {
    runtime.gameplayEngaged = false;
    clearControlInputs();
    syncCameraAngles();
    if (isPointerLocked()) {
      const exitFn = document.exitPointerLock || document.webkitExitPointerLock || document.mozExitPointerLock;
      if (exitFn) {
        runtime.unlockingForMenu = true;
        exitFn.call(document);
      }
    }
  }

  function requestGameplayPointerLock() {
    if (!renderer3d || runtime.cam.mode === '2d' || isUiBlocked()) return;
    if (typeof document !== 'undefined' && document.activeElement && document.activeElement !== canvas && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    if (canvas && typeof canvas.focus === 'function') {
      try { canvas.focus({ preventScroll: true }); } catch (_) {}
    }
    runtime.gameplayEngaged = true;
    runtime.lastFallbackMouseX = null;
    runtime.lastFallbackMouseY = null;
    if (isPointerLocked()) return;

    const reqFn = canvas && (canvas.requestPointerLock || canvas.webkitRequestPointerLock || canvas.mozRequestPointerLock);
    if (!reqFn) {
      runtime.pointerLockBlockedByHost = true;
      return;
    }

    // Importante no macOS: chamar requestPointerLock() padrão sem { unadjustedMovement: true }
    // (macOS rejeita unadjustedMovement com NotSupportedError e consome o gesto do usuário!)
    runtime.lockAcquiredAt = performance.now();
    syncCameraAngles();
    try {
      const req = reqFn.call(canvas);
      if (req && typeof req.catch === 'function') {
        req.catch(() => {
          runtime.pointerLockBlockedByHost = true;
        });
      }
    } catch (_) {
      runtime.pointerLockBlockedByHost = true;
    }
    setTimeout(() => {
      if (runtime.gameplayEngaged && !isUiBlocked() && !isPointerLocked()) {
        runtime.pointerLockBlockedByHost = true;
      }
    }, 180);
  }

  // -------------------- HUD & UI RENDERING --------------------

  function renderHud() {
    const season = STATE.getSeasonName(state);
    const weekday = STATE.getWeekdayName(state);
    const timeStr = STATE.formatTime(state.timeMinutes);
    const px = Math.round(state.player.x);
    const py = Math.round(state.player.y);

    elLocation.textContent = getLocationName(px, py);
    elSeasonDay.textContent = `${season}, Dia ${state.dayOfSeason}`;
    elWeekday.textContent = `${weekday} • ${timeStr}`;
    elGold.textContent = `${state.gold}g`;
    if (elNews) {
      const ev = STATE.getActiveMarketEvent(state);
      const hot = ev && ev.multiplier > 1;
      elNews.textContent = hot ? `📰 ${ev.bonusText}` : '📰 Jornal: mercado estável';
      elNews.classList.toggle('hot', !!hot);
    }
    if (elMail) {
      const unread = STATE.getUnreadMailCount(state);
      elMail.classList.toggle('hidden', unread === 0);
      if (unread) elMail.textContent = unread > 1 ? `📬 ${unread} cartas novas!` : '📬 Carta nova!';
    }

    if (state.weather === 'rainy') {
      elWeatherIcon.textContent = '🌧️';
      elWeatherIcon.title = 'Dia Chuvoso (cultivos regados!)';
    } else if (season === 'Inverno') {
      elWeatherIcon.textContent = '❄️';
      elWeatherIcon.title = 'Frio de Inverno';
    } else {
      elWeatherIcon.textContent = '☀️';
      elWeatherIcon.title = 'Dia Ensolarado';
    }

    const ratio = Math.max(0, Math.min(1, state.energy / state.maxEnergy));
    elEnergyFill.style.height = `${Math.round(ratio * 100)}%`;
    elEnergyFill.style.background = ratio < 0.25
      ? 'linear-gradient(180deg, #f26c4f 0%, #c93829 100%)'
      : ratio < 0.55
        ? 'linear-gradient(180deg, #f5d242 0%, #c9921c 100%)'
        : 'linear-gradient(180deg, #98ee4c 0%, #44a82a 100%)';
    elEnergyText.textContent = `${Math.round(state.energy)}/${state.maxEnergy}`;
    updateCameraHud();
  }

  function updateCameraHud() {
    if (elCompass) {
      if (runtime.cam.mode === '2d') {
        elCompass.textContent = 'N • 2D';
      } else {
        const deg = Math.round((((runtime.cam.yaw * 180) / Math.PI) % 360 + 360) % 360);
        const dirs = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
        const label = dirs[Math.round(deg / 45) % 8];
        elCompass.textContent = `${label} • ${deg}°`;
      }
    }
    if (glCanvas) {
      glCanvas.style.display = runtime.cam.mode === '2d' ? 'none' : 'block';
    }
  }

  function setCameraMode(mode) {
    if (mode !== '2d' && !renderer3d) return;
    runtime.cam.mode = mode;
    if (mode === 'first') {
      runtime.cam.pitch = Math.max(-1.52, Math.min(1.52, runtime.cam.pitch));
    } else if (mode === 'orbit') {
      runtime.cam.pitch = -0.46;
    }
    syncCameraAngles();
    updateCameraHud();
  }

  function cycleCameraMode() {
    if (!renderer3d) return;
    setCameraMode(runtime.cam.mode === 'first' ? 'orbit' : 'first');
    showToast(runtime.cam.mode === 'first' ? 'Perspectiva: 1ª Pessoa' : 'Perspectiva: 3ª Pessoa (F5)');
  }

  function resetCamera360() {
    runtime.cam.yaw = 2.68;
    runtime.cam.pitch = runtime.cam.mode === 'first' ? -0.10 : -0.46;
    runtime.cam.dist = 10.6;
    syncCameraAngles();
    updateCameraHud();
  }

  function togglePointerLook() {
    if (isPointerLocked()) {
      releasePointerLock();
      openPauseMenu();
    } else {
      requestGameplayPointerLock();
    }
  }

  function renderHotbar() {
    elHotbar.innerHTML = '';
    for (let i = 0; i < HOTBAR_SIZE; i++) {
      const slot = state.inventory[i];
      const div = document.createElement('button');
      div.type = 'button';
      div.className = `hotbar-slot${state.selectedSlot === i ? ' active' : ''}`;
      const keyLabel = i < 9 ? String(i + 1) : i === 9 ? '0' : i === 10 ? '-' : '=';

      const keySpan = document.createElement('span');
      keySpan.className = 'slot-key';
      keySpan.textContent = keyLabel;
      div.appendChild(keySpan);

      if (slot) {
        const iconWrap = document.createElement('div');
        SPRITES.renderItemToElement(slot.id, iconWrap, 34);
        div.appendChild(iconWrap);

        if (slot.quality > 0) {
          const q = document.createElement('span');
          q.className = 'slot-quality';
          q.textContent = '★';
          div.appendChild(q);
        }

        if (slot.id === 'watering_can') {
          const maxW = slot.maxWater || 20;
          const curW = typeof slot.water === 'number' ? slot.water : maxW;
          const track = document.createElement('div');
          track.className = 'slot-water-bar';
          const fill = document.createElement('div');
          fill.className = 'slot-water-fill';
          fill.style.width = `${Math.round((curW / maxW) * 100)}%`;
          track.appendChild(fill);
          div.appendChild(track);
        } else if (slot.qty > 1) {
          const qtySpan = document.createElement('span');
          qtySpan.className = 'slot-qty';
          qtySpan.textContent = String(slot.qty);
          div.appendChild(qtySpan);
        }
      }

      div.addEventListener('click', () => {
        AUDIO.playClick();
        selectSlot(i);
      });

      elHotbar.appendChild(div);
    }

    const activeSlot = state.inventory[state.selectedSlot];
    if (activeSlot && ITEMS[activeSlot.id]) {
      const def = ITEMS[activeSlot.id];
      let extra = '';
      if (activeSlot.id === 'watering_can') {
        extra = ` (${activeSlot.water ?? 20}/${activeSlot.maxWater ?? 20} água)`;
      } else if (def.sellPrice && def.category !== 'tool') {
        const val = STATE.getEffectiveSellPrice(state, activeSlot.id, activeSlot.quality || 0);
        extra = ` • Vende por ${val}g`;
      }
      elItemBanner.textContent = `${def.name}${activeSlot.quality > 0 ? ' ★' : ''}${extra}`;
      elItemBanner.classList.remove('hidden');
    } else {
      elItemBanner.classList.add('hidden');
    }
  }

  function selectSlot(idx) {
    if (idx < 0 || idx >= HOTBAR_SIZE) return;
    if (state.selectedSlot !== idx) {
      runtime.equipDip = 1.0;
    }
    state.selectedSlot = idx;
    renderHotbar();
  }

  // -------------------- PLANTAS: AVISO DE COLHEITA E STATUS NA MIRA --------------------

  function formatGameDuration(min) {
    if (min <= 0) return 'agora';
    const h = Math.floor(min / 60), m = Math.round((min % 60) / 10) * 10;
    if (!h) return `${Math.max(10, m)} min`;
    return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
  }
  function cropStatusText(plot) {
    const def = CROPS[plot.crop.id];
    if (!def) return '';
    if (plot.crop.ready) return `${def.name} • ✅ pronta! [E] colher`;
    const need = Math.max(1, plot.crop.isRegrow ? def.regrowDays : def.days);
    const pct = Math.floor((STATE.getCropStageDaysAt(plot, STATE.worldMinute(state)) / need) * 100);
    if (!STATE.isPlotWet(state, plot)) return `${def.name} ${pct}% • 💧 seca: regue para crescer`;
    return `${def.name} ${pct}% • pronta em ~${formatGameDuration(STATE.getCropMinutesLeft(state, plot))}`;
  }
  // Brilho nos canteiros que ficaram prontos + um aviso (no máximo 1 a cada 20 s)
  function announceReadyCrops(keys) {
    const names = {};
    for (const k of keys) {
      const plot = state.tilled[k];
      if (!plot || !plot.crop) continue;
      const [x, y] = k.split(',').map(Number);
      if (Math.hypot(x - state.player.x, y - state.player.y) < 28) spawnParticles(x, y, '#ffe27a', 5);
      const n = CROPS[plot.crop.id] ? CROPS[plot.crop.id].name : plot.crop.id;
      names[n] = (names[n] || 0) + 1;
    }
    const now = performance.now();
    if (now - (runtime.lastReadyToast || 0) < 20000) return;
    runtime.lastReadyToast = now;
    const list = Object.entries(names).map(([n, q]) => (q > 1 ? `${q}x ${n}` : n)).join(', ');
    if (list) showToast(`🌾 Pronto para colher: ${list}!`);
  }

  // -------------------- MODO FOTO / CARTÃO-POSTAL 3D --------------------
  // P abre: o tempo para, o HUD some, a câmera gira livre (arrastar), aproxima (roda) e passeia (WASD).
  // Dá para escolher filtro, hora do dia (só na foto), moldura de cartão-postal e esconder o personagem.
  const PHOTO_FILTERS = [
    { id: 'natural', label: 'Natural', css: 'none' },
    { id: 'golden', label: 'Dourado', css: 'saturate(1.25) sepia(0.18) brightness(1.05) contrast(1.05)' },
    { id: 'dream', label: 'Sonho', css: 'saturate(1.45) brightness(1.08) contrast(0.94)' },
    { id: 'sepia', label: 'Sépia', css: 'sepia(0.78) contrast(1.06) brightness(1.02)' },
    { id: 'bw', label: 'P&B', css: 'grayscale(1) contrast(1.14)' }
  ];
  let elPhotoBar = null;

  function enterPhotoMode() {
    releasePointerLock();
    clearControlInputs();
    runtime.photo = {
      offX: 0, offZ: 0,
      filter: 0,
      frame: true,
      hidePlayer: false,
      capture: false,
      keys: new Set(),
      drag: null,
      realTime: state.timeMinutes,
      prevMode: runtime.cam.mode,
      prevDist: runtime.cam.dist,
      prevPitch: runtime.cam.pitch
    };
    if (runtime.cam.mode === 'first') {
      runtime.cam.mode = 'orbit';
      runtime.cam.pitch = -0.32;
      runtime.cam.dist = 8.5;
    }
    document.body.classList.add('photo-mode');
    buildPhotoBar();
    applyPhotoFilter();
    AUDIO.playClick();
  }

  function exitPhotoMode() {
    const ph = runtime.photo;
    if (!ph) return;
    state.timeMinutes = ph.realTime;
    runtime.cam.mode = ph.prevMode;
    runtime.cam.dist = ph.prevDist;
    runtime.cam.pitch = ph.prevPitch;
    runtime.cam.hidePlayer = false;
    runtime.photo = null;
    syncCameraAngles();
    document.body.classList.remove('photo-mode');
    if (glCanvas) glCanvas.style.filter = '';
    if (elPhotoBar) elPhotoBar.classList.add('hidden');
    updateCameraHud();
    renderHud();
  }

  function applyPhotoFilter() {
    if (!runtime.photo || !glCanvas) return;
    glCanvas.style.filter = PHOTO_FILTERS[runtime.photo.filter].css === 'none' ? '' : PHOTO_FILTERS[runtime.photo.filter].css;
    runtime.cam.hidePlayer = runtime.photo.hidePlayer;
  }

  function buildPhotoBar() {
    if (!elPhotoBar) {
      elPhotoBar = document.createElement('div');
      elPhotoBar.id = 'photo-bar';
      elPhotoBar.className = 'photo-bar wood-panel';
      document.getElementById('game-shell').appendChild(elPhotoBar);
      // Arrastar com o mouse gira a câmera; a roda aproxima
      canvas.addEventListener('pointerdown', (e) => {
        if (!runtime.photo) return;
        runtime.photo.drag = { x: e.clientX, y: e.clientY };
      });
      window.addEventListener('pointermove', (e) => {
        const ph = runtime.photo;
        if (!ph || !ph.drag) return;
        const dx = e.clientX - ph.drag.x, dy = e.clientY - ph.drag.y;
        ph.drag = { x: e.clientX, y: e.clientY };
        runtime.cam.yaw += dx * 0.006;
        runtime.cam.pitch = Math.max(-1.45, Math.min(-0.04, runtime.cam.pitch - dy * 0.005));
      });
      window.addEventListener('pointerup', () => { if (runtime.photo) runtime.photo.drag = null; });
      canvas.addEventListener('wheel', (e) => {
        if (!runtime.photo) return;
        runtime.cam.dist = Math.max(2.4, Math.min(34, runtime.cam.dist * (e.deltaY > 0 ? 1.1 : 0.9)));
      }, { passive: true });
    }
    const ph = runtime.photo;
    const hh = Math.floor(state.timeMinutes / 60), mm = state.timeMinutes % 60;
    elPhotoBar.classList.remove('hidden');
    elPhotoBar.innerHTML = `
      <div class="photo-title">📷 Modo Foto <span>arraste = girar • roda = zoom • WASD = passear</span></div>
      <div class="photo-row">
        <span class="photo-label">Filtro</span>
        ${PHOTO_FILTERS.map((f, i) => `<button type="button" class="game-btn secondary photo-filter${i === ph.filter ? ' active' : ''}" data-filter="${i}">${f.label}</button>`).join('')}
      </div>
      <div class="photo-row">
        <span class="photo-label">Hora</span>
        <input type="range" class="photo-time" min="360" max="1560" step="10" value="${state.timeMinutes}">
        <span class="photo-time-text">${String(hh % 24).padStart(2, '0')}:${String(mm).padStart(2, '0')}</span>
      </div>
      <div class="photo-row">
        <label class="photo-check"><input type="checkbox" class="photo-frame" ${ph.frame ? 'checked' : ''}> Moldura de cartão-postal</label>
        <label class="photo-check"><input type="checkbox" class="photo-hide" ${ph.hidePlayer ? 'checked' : ''}> Esconder personagem</label>
      </div>
      <div class="photo-row photo-actions">
        <button type="button" class="game-btn green photo-shoot">📸 Tirar foto (Espaço)</button>
        <button type="button" class="game-btn photo-exit">Sair (P / Esc)</button>
      </div>`;
    elPhotoBar.querySelectorAll('.photo-filter').forEach((b) => b.addEventListener('click', () => {
      ph.filter = Number(b.dataset.filter);
      applyPhotoFilter();
      buildPhotoBar();
    }));
    const range = elPhotoBar.querySelector('.photo-time');
    range.addEventListener('input', () => {
      state.timeMinutes = Number(range.value);
      const h = Math.floor(state.timeMinutes / 60) % 24, m = state.timeMinutes % 60;
      elPhotoBar.querySelector('.photo-time-text').textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    });
    elPhotoBar.querySelector('.photo-frame').addEventListener('change', (e) => { ph.frame = e.target.checked; });
    elPhotoBar.querySelector('.photo-hide').addEventListener('change', (e) => { ph.hidePlayer = e.target.checked; applyPhotoFilter(); });
    elPhotoBar.querySelector('.photo-shoot').addEventListener('click', () => { ph.capture = true; });
    elPhotoBar.querySelector('.photo-exit').addEventListener('click', () => exitPhotoMode());
  }

  function handlePhotoKey(e, down) {
    const ph = runtime.photo;
    if (!ph || !down) return;
    if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); exitPhotoMode(); return; }
    if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); ph.capture = true; return; }
    if (e.code === 'KeyF') { ph.filter = (ph.filter + 1) % PHOTO_FILTERS.length; applyPhotoFilter(); buildPhotoBar(); return; }
    if (e.code === 'KeyH') { ph.hidePlayer = !ph.hidePlayer; applyPhotoFilter(); buildPhotoBar(); return; }
    if (e.code === 'KeyQ') { runtime.cam.yaw -= 0.12; return; }
    if (e.code === 'KeyE') { runtime.cam.yaw += 0.12; return; }
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
      ph.keys.add(e.code);
    }
  }

  // WASD passeia com o foco da câmera (até 14 blocos do personagem), no sentido para onde ela olha
  function updatePhotoCamera(dt) {
    const ph = runtime.photo;
    let f = 0, r = 0;
    if (ph.keys.has('KeyW') || ph.keys.has('ArrowUp')) f += 1;
    if (ph.keys.has('KeyS') || ph.keys.has('ArrowDown')) f -= 1;
    if (ph.keys.has('KeyD') || ph.keys.has('ArrowRight')) r += 1;
    if (ph.keys.has('KeyA') || ph.keys.has('ArrowLeft')) r -= 1;
    if (!f && !r) return;
    const yaw = runtime.cam.yaw, sp = 5.5 * dt;
    const fx = Math.sin(yaw), fz = -Math.cos(yaw);
    ph.offX += (fx * f - fz * r) * sp;
    ph.offZ += (fz * f + fx * r) * sp;
    const d = Math.hypot(ph.offX, ph.offZ);
    if (d > 14) { ph.offX *= 14 / d; ph.offZ *= 14 / d; }
  }

  // Monta o cartão-postal: cena 3D (+ brilho e vinheta) com filtro, moldura, legenda e selo
  function capturePhoto() {
    const ph = runtime.photo;
    if (!glCanvas) return;
    const W = glCanvas.width, H = glCanvas.height;
    const pad = ph && ph.frame ? Math.round(Math.min(W, H) * 0.045) : 0;
    const capH = ph && ph.frame ? Math.round(Math.min(W, H) * 0.09) : 0;
    const out = document.createElement('canvas');
    out.width = W + pad * 2;
    out.height = H + pad * 2 + capH;
    const c2 = out.getContext('2d');
    c2.fillStyle = '#fbf3df';
    c2.fillRect(0, 0, out.width, out.height);
    const filt = ph ? PHOTO_FILTERS[ph.filter].css : 'none';
    if ('filter' in c2) c2.filter = filt;
    c2.drawImage(glCanvas, pad, pad, W, H);
    c2.drawImage(canvas, pad, pad, W, H); // brilho do sol e vinheta do overlay
    if ('filter' in c2) c2.filter = 'none';
    if (ph && ph.frame) {
      c2.strokeStyle = '#8a6a3c';
      c2.lineWidth = Math.max(2, pad * 0.08);
      c2.strokeRect(pad - c2.lineWidth, pad - c2.lineWidth, W + c2.lineWidth * 2, H + c2.lineWidth * 2);
      const season = STATE.getSeasonName(state);
      const h = Math.floor(state.timeMinutes / 60) % 24, m = state.timeMinutes % 60;
      const place = getLocationName(Math.round(state.player.x), Math.round(state.player.y));
      c2.fillStyle = '#3a2614';
      c2.textBaseline = 'middle';
      c2.font = `italic 700 ${Math.round(capH * 0.42)}px Georgia, serif`;
      c2.fillText(`Lembranças do Vale Dourado — ${place}`, pad, H + pad + capH * 0.5);
      c2.textAlign = 'right';
      c2.font = `${Math.round(capH * 0.3)}px Georgia, serif`;
      c2.fillText(`${season}, Dia ${state.dayOfSeason} • ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`, pad + W, H + pad + capH * 0.5);
      // Selo no canto
      const sw = Math.round(Math.min(W, H) * 0.12), sx = pad + W - sw - pad * 0.6, sy = pad + pad * 0.6;
      c2.save();
      c2.setLineDash([sw * 0.06, sw * 0.05]);
      c2.fillStyle = 'rgba(251, 243, 223, 0.92)';
      c2.fillRect(sx, sy, sw, sw * 1.2);
      c2.strokeStyle = '#b5462f';
      c2.lineWidth = Math.max(1.5, sw * 0.03);
      c2.strokeRect(sx, sy, sw, sw * 1.2);
      c2.setLineDash([]);
      c2.textAlign = 'center';
      c2.fillStyle = '#b5462f';
      c2.font = `${Math.round(sw * 0.42)}px serif`;
      c2.fillText('🌾', sx + sw / 2, sy + sw * 0.5);
      c2.font = `700 ${Math.round(sw * 0.13)}px Georgia, serif`;
      c2.fillText('VALE DOURADO', sx + sw / 2, sy + sw * 0.98);
      c2.restore();
    }
    const stamp = `${state.year || 1}-${state.seasonIndex + 1}-${state.dayOfSeason}-${String(state.timeMinutes).padStart(4, '0')}`;
    const done = (blob) => {
      if (!blob) { showToast('Não foi possível salvar a foto.'); return; }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `vale-dourado-cartao-postal-${stamp}.png`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      showToast('📸 Cartão-postal salvo nos seus downloads!');
    };
    if (out.toBlob) out.toBlob(done, 'image/png');
    // Flash de câmera
    const flash = document.createElement('div');
    flash.className = 'photo-flash';
    document.getElementById('game-shell').appendChild(flash);
    setTimeout(() => flash.remove(), 600);
    AUDIO.playClick();
  }

  // -------------------- JORNAL DO VALE (ECONOMIA VIVA) --------------------

  // Item com bônus no mercado de hoje?
  function marketBoost(itemId) {
    const def = ITEMS[itemId];
    const ev = STATE.getActiveMarketEvent(state);
    if (!def || !ev || !(ev.multiplier > 1)) return 1;
    const hit = (ev.items || []).includes(itemId) || (ev.categories || []).includes(def.category);
    return hit ? ev.multiplier : 1;
  }
  function marketBoostTag(itemId) {
    const m = marketBoost(itemId);
    return m > 1 ? ` <span class="market-tag">🔥 +${Math.round((m - 1) * 100)}% hoje</span>` : '';
  }
  function sellPriceText(itemId, quality) {
    return `${STATE.getEffectiveSellPrice(state, itemId, quality)}g${marketBoostTag(itemId)}`;
  }

  // Itens que o evento de hoje valoriza (lista explícita + categorias)
  function marketEventItemIds(ev) {
    const ids = new Set(ev.items || []);
    for (const cat of ev.categories || []) {
      for (const def of Object.values(ITEMS)) if (def.category === cat && def.sellPrice) ids.add(def.id);
    }
    return [...ids].filter((id) => ITEMS[id] && ITEMS[id].sellPrice);
  }

  function newsCard(ev, compact = false) {
    const card = document.createElement('div');
    card.className = 'news-card';
    const date = `${STATE.getSeasonName(state)}, Dia ${state.dayOfSeason} • Ano ${state.year || 1}`;
    card.innerHTML = `<div class="news-masthead">📰 Jornal do Vale <span>${date}</span></div>` +
      `<div class="news-title">${ev.title}</div><div class="news-headline">${ev.headline}</div>` +
      (ev.multiplier > 1 ? `<div class="news-bonus">🔥 ${ev.bonusText} — só hoje (venda na loja ou na caixa de entregas)</div>` : '');
    if (!compact && ev.multiplier > 1) {
      const ids = marketEventItemIds(ev);
      const owned = (id) => STATE.getItemCount(state, id) + (state.storage || []).reduce((a, st) => a + (st && st.id === id ? st.qty : 0), 0);
      ids.sort((a, b) => owned(b) - owned(a));
      const grid = document.createElement('div');
      grid.className = 'news-items';
      for (const id of ids.slice(0, 18)) {
        const def = ITEMS[id];
        const cell = document.createElement('div');
        cell.className = `news-item${owned(id) ? ' owned' : ''}`;
        const icon = document.createElement('div');
        icon.className = 'shop-icon-box';
        SPRITES.renderItemToElement(id, icon, 26);
        cell.appendChild(icon);
        const txt = document.createElement('div');
        txt.innerHTML = `<b>${def.name}</b><br><s>${def.sellPrice}g</s> → <b>${STATE.getEffectiveSellPrice(state, id, 0)}g</b>${owned(id) ? ` <span class="news-owned">(você tem ${owned(id)})</span>` : ''}`;
        cell.appendChild(txt);
        grid.appendChild(cell);
      }
      card.appendChild(grid);
    }
    return card;
  }

  function openNewsModal() {
    openModal('news', '📰 Jornal do Vale');
    elModalContent.appendChild(newsCard(STATE.getActiveMarketEvent(state)));
    const tip = document.createElement('p');
    tip.className = 'news-tip';
    tip.textContent = 'Uma notícia nova chega toda manhã. Guarde no baú o que pode valer mais amanhã e venda hoje o que está em alta!';
    elModalContent.appendChild(tip);
  }

  // -------------------- CAIXA DE CORREIO --------------------

  function openMailboxModal() {
    openModal('mailbox', '📬 Caixa de Correio');
    STATE.ensureMailboxAndCave(state);
    elModalContent.appendChild(newsCard(STATE.getActiveMarketEvent(state), true));
    if (!state.mailbox.length) {
      const p = document.createElement('p');
      p.textContent = 'Nenhuma carta por enquanto. Converse com os moradores e dê presentes: quem gosta de você escreve!';
      elModalContent.appendChild(p);
    }
    for (const mail of state.mailbox) {
      const card = document.createElement('div');
      card.className = `mail-card${mail.read ? '' : ' unread'}`;
      const head = document.createElement('div');
      head.className = 'mail-head';
      head.innerHTML = `<span class="mail-seal">${mail.read ? '📄' : '✉️'}</span><div><div class="mail-title">${mail.title}</div><div class="mail-from">De: ${mail.sender} • Dia ${mail.day}</div></div>`;
      card.appendChild(head);
      const body = document.createElement('div');
      body.className = 'mail-body';
      body.textContent = mail.body;
      card.appendChild(body);
      const recipe = mail.recipeId ? COOKING_RECIPES.find((r) => r.id === mail.recipeId) : null;
      if (recipe && ITEMS[recipe.outputId]) {
        const rec = document.createElement('div');
        rec.className = 'mail-recipe';
        rec.innerHTML = `📜 <b>Receita secreta:</b> ${ITEMS[recipe.outputId].name} — ${materialsText(recipe.ingredients)}${mail.read ? ' <i>(já no seu fogão)</i>' : ''}`;
        card.appendChild(rec);
      }
      const foot = document.createElement('div');
      foot.className = 'mail-foot';
      if (mail.attachment && ITEMS[mail.attachment.id]) {
        const gift = document.createElement('div');
        gift.className = 'mail-gift';
        const icon = document.createElement('div');
        icon.className = 'shop-icon-box';
        SPRITES.renderItemToElement(mail.attachment.id, icon, 26);
        gift.appendChild(icon);
        const label = document.createElement('span');
        label.textContent = `${mail.attachment.qty}x ${ITEMS[mail.attachment.id].name}`;
        gift.appendChild(label);
        foot.appendChild(gift);
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      if (mail.attachment && !mail.claimed) {
        btn.className = 'game-btn green';
        btn.textContent = '🎁 Pegar presente';
      } else if (!mail.read) {
        btn.className = 'game-btn';
        btn.textContent = 'Marcar como lida';
      } else {
        btn.className = 'game-btn secondary';
        btn.textContent = mail.attachment ? '✔ Presente recebido' : '✔ Lida';
        btn.disabled = true;
      }
      btn.addEventListener('click', () => {
        const res = STATE.claimMailAttachment(state, mail.id);
        if (!res.ok) { showToast(res.message); return; }
        AUDIO.playClick();
        if (res.itemId) showToast(`🎁 Você recebeu ${res.qty}x ${ITEMS[res.itemId].name}!`);
        if (res.learnedRecipe) {
          const r = COOKING_RECIPES.find((x) => x.id === res.learnedRecipe);
          if (r) showToast(`📜 Receita secreta aprendida: ${ITEMS[r.outputId].name}! Use o fogão de casa.`);
        }
        renderHotbar();
        renderHud();
        openMailboxModal();
      });
      foot.appendChild(btn);
      card.appendChild(foot);
      elModalContent.appendChild(card);
    }
  }

  // -------------------- MODAIS & MENU DE PAUSA --------------------

  function openModal(type, title) {
    releasePointerLock();
    runtime.activeModal = type;
    elModalTitle.textContent = title;
    elModalContent.innerHTML = '';
    elModalFooter.innerHTML = '';
    elModalFooter.classList.add('hidden');
    elModalOverlay.classList.toggle('modal-fullscreen-menu', type === 'pause' || type === 'shop');
    elModalOverlay.classList.remove('hidden');
  }

  function closeModal(resumeGameplay = false) {
    runtime.activeModal = null;
    runtime.bagSelectedIdx = null;
    runtime.studioState = null;
    elModalOverlay.classList.remove('modal-fullscreen-menu');
    elModalOverlay.classList.add('hidden');
    if (resumeGameplay && !runtime.titleScreen) {
      requestGameplayPointerLock();
    }
  }

  const PAUSE_TABS = [
    { id: 'geral',       icon: '⚙️', label: 'Geral',            desc: 'Câmera, interface e atalhos rápidos do jogo' },
    { id: 'controles',   icon: '🎮', label: 'Controles',        desc: 'Sensibilidade do mouse, eixo vertical e mapa de teclas' },
    { id: 'som',         icon: '🔊', label: 'Som',              desc: 'Volume geral, efeitos sonoros e ambiente do vale' },
    { id: 'graficos',    icon: '🖥️', label: 'Gráficos',         desc: 'Taxa de quadros, resolução 3D e distância de visão' },
    { id: 'save',        icon: '💾', label: 'Save & Progresso', desc: 'Salvar no navegador, exportar/importar backup .json' },
    { id: 'multiplayer', icon: '🌐', label: 'Multijogador',     desc: 'Fazenda compartilhada na nuvem em tempo real (Firebase)' }
  ];

  // -------------------- MULTIJOGADOR ONLINE (FIREBASE REALTIME DB) --------------------
  const mp = MULTIPLAYER
    ? MULTIPLAYER.createMultiplayerClient({
        getState: () => state,
        onStatusChange: (info) => {
          renderMpHud(info);
          if (runtime.activeModal === 'pause' && runtime.pauseTab === 'multiplayer' && runtime.refreshMpPanel) {
            runtime.refreshMpPanel();
          }
        },
        onWorldUpdated: (ev) => {
          if (ev.dayChanged) {
            runtime.helperNav = {};
            AUDIO.playMorning();
            showToast(`🌅 Amanheceu na fazenda compartilhada! ${STATE.getSeasonName(state)}, Dia ${state.dayOfSeason}`);
          }
          renderHud();
          renderHotbar();
        },
        onClockSync: () => {
          renderHud();
        },
        onPlayerJoined: (rp) => {
          AUDIO.playCoin();
          showToast(`🌐 ${rp.name} entrou na fazenda!`);
        },
        onPlayerLeft: (rp) => {
          showToast(`👋 ${rp.name} saiu da fazenda.`);
        },
        onChatMessage: (msg) => {
          renderMpChatFeed();
          if (msg.uid !== (mp && mp.getStatus().uid)) {
            AUDIO.playClick();
          }
        }
      })
    : null;

  root.ValeDourado.GAME_MP = mp;

  function markMpDirty(reason = 'action', immediate = false) {
    if (mp && mp.isOnline()) mp.markWorldDirty(reason, immediate);
  }

  function renderMpHud(info = mp ? mp.getStatus() : null) {
    if (!elMpPill) return;
    if (!info || (info.status !== 'online' && info.status !== 'connecting')) {
      elMpPill.classList.add('hidden');
      elMpPill.classList.remove('connecting');
      if (elMpChatBox) elMpChatBox.classList.add('hidden');
      return;
    }
    elMpPill.classList.remove('hidden');
    if (info.status === 'connecting') {
      elMpPill.classList.add('connecting');
      elMpPill.textContent = '🌐 Conectando...';
    } else {
      elMpPill.classList.remove('connecting');
      const n = Math.max(1, info.onlineCount || 1);
      elMpPill.textContent = `🌐 ${info.roomCode} • ${n} online`;
      elMpPill.title = `Fazenda compartilhada (${info.roomName}) • Aperte T para conversar ou clique para gerenciar`;
      if (elMpChatBox) elMpChatBox.classList.remove('hidden');
      renderMpChatFeed();
    }
  }

  function renderMpChatFeed() {
    if (!elMpChatFeed || !mp) return;
    const msgs = mp.getChatMessages().slice(-5);
    elMpChatFeed.innerHTML = '';
    for (const m of msgs) {
      const line = document.createElement('div');
      line.className = 'mp-chat-line';
      const author = document.createElement('span');
      author.className = 'mp-chat-author';
      author.style.color = m.color || '#ffe394';
      author.textContent = `${m.name || 'Fazendeiro'}:`;
      const body = document.createElement('span');
      body.textContent = m.text || '';
      line.appendChild(author);
      line.appendChild(body);
      elMpChatFeed.appendChild(line);
    }
  }

  function openMpChat() {
    if (!mp || !mp.isOnline() || !elMpChatForm || !elMpChatInput) return;
    releasePointerLock();
    runtime.mpChatOpen = true;
    elMpChatForm.classList.remove('hidden');
    elMpChatInput.value = '';
    elMpChatInput.focus();
  }

  function closeMpChat(resumeLock = true) {
    runtime.mpChatOpen = false;
    if (elMpChatForm) elMpChatForm.classList.add('hidden');
    if (elMpChatInput) elMpChatInput.blur();
    if (resumeLock && !runtime.activeModal) requestGameplayPointerLock();
  }

  async function copyTextToClipboard(text, okMsg) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        showToast(okMsg || 'Copiado!');
        return true;
      }
    } catch (_) {}
    showToast(`Link da sala: ${text}`);
    return false;
  }

  function openPauseMenu(tabId) {
    const activeTab = PAUSE_TABS.some((t) => t.id === tabId)
      ? tabId
      : (PAUSE_TABS.some((t) => t.id === runtime.pauseTab) ? runtime.pauseTab : 'geral');
    runtime.pauseTab = activeTab;
    openModal('pause', '⏸️ Jogo Pausado — Configurações');

    const shell = document.createElement('div');
    shell.className = 'vg-menu-shell';

    // -------- BARRA LATERAL (MENU DE VIDEOGAME) --------
    const sidebar = document.createElement('aside');
    sidebar.className = 'vg-sidebar';

    const brand = document.createElement('div');
    brand.className = 'vg-brand';
    brand.innerHTML = `
      <div class="vg-brand-title">🌾 CHERPY</div>
      <div class="vg-brand-sub">Vale Dourado • Menu Principal</div>
    `;
    sidebar.appendChild(brand);

    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'game-btn green vg-resume-btn';
    resumeBtn.textContent = '▶ Continuar Jogo';
    resumeBtn.addEventListener('click', () => {
      AUDIO.playClick();
      closeModal(true);
    });
    sidebar.appendChild(resumeBtn);

    const navLabel = document.createElement('div');
    navLabel.className = 'vg-section-eyebrow';
    navLabel.textContent = 'CONFIGURAÇÕES';
    sidebar.appendChild(navLabel);

    const navList = document.createElement('nav');
    navList.className = 'vg-nav-list';
    const navButtons = {};
    for (let i = 0; i < PAUSE_TABS.length; i++) {
      const tab = PAUSE_TABS[i];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `vg-nav-item${tab.id === activeTab ? ' active' : ''}`;
      btn.innerHTML = `<span class="vg-nav-icon">${tab.icon}</span><span class="vg-nav-text">${tab.label}</span><span class="vg-nav-key">${i + 1}</span>`;
      btn.addEventListener('click', () => {
        AUDIO.playClick();
        if (runtime.pauseTab !== tab.id) {
          runtime.pauseTab = tab.id;
          renderStage(tab.id);
        }
      });
      navButtons[tab.id] = btn;
      navList.appendChild(btn);
    }
    sidebar.appendChild(navList);

    const statusCard = document.createElement('div');
    statusCard.className = 'vg-status-card';
    const updateStatusCard = () => {
      const loc = getLocationName(Math.round(state.player.x), Math.round(state.player.y));
      statusCard.innerHTML = `
        <div class="vg-status-loc">📍 ${loc}</div>
        <div class="vg-status-meta">${STATE.getSeasonName(state)}, Dia ${state.dayOfSeason} • Ano ${state.year}</div>
        <div class="vg-status-stats">
          <span>🪙 ${state.gold}g</span>
          <span>⚡ ${Math.round(state.player.energy)}/${state.player.maxEnergy}</span>
        </div>
      `;
    };
    updateStatusCard();
    sidebar.appendChild(statusCard);

    const sideFooter = document.createElement('div');
    sideFooter.className = 'vg-side-hint';
    sideFooter.textContent = 'ESC voltar ao jogo • 1–6 trocar aba';
    sidebar.appendChild(sideFooter);

    // -------- ÁREA PRINCIPAL (CONTEÚDO DA ABA) --------
    const stage = document.createElement('section');
    stage.className = 'vg-stage';

    // Helpers de linha de configuração estilo videogame
    function makeSettingRow(title, desc, controlEl) {
      const row = document.createElement('div');
      row.className = 'vg-setting-row';
      const info = document.createElement('div');
      info.className = 'vg-setting-info';
      const t = document.createElement('div');
      t.className = 'vg-setting-title';
      t.textContent = title;
      info.appendChild(t);
      if (desc) {
        const d = document.createElement('div');
        d.className = 'vg-setting-desc';
        d.textContent = desc;
        info.appendChild(d);
      }
      const ctrl = document.createElement('div');
      ctrl.className = 'vg-setting-control';
      ctrl.appendChild(controlEl);
      row.appendChild(info);
      row.appendChild(ctrl);
      return row;
    }

    function makeToggleControl(isOn, onLabel, offLabel, onToggle) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const sync = (val) => {
        btn.className = `vg-toggle-btn${val ? ' on' : ''}`;
        btn.textContent = val ? onLabel : offLabel;
      };
      let current = !!isOn;
      sync(current);
      btn.addEventListener('click', () => {
        AUDIO.playClick();
        current = !current;
        sync(current);
        onToggle(current, btn, sync);
      });
      return { el: btn, sync };
    }

    function makeSliderControl({ min, max, step, value, format, onInput, resetValue, resetLabel }) {
      const box = document.createElement('div');
      box.className = 'vg-slider-box';
      const range = document.createElement('input');
      range.type = 'range';
      range.min = String(min);
      range.max = String(max);
      range.step = String(step);
      range.value = String(value);
      const badge = document.createElement('span');
      badge.className = 'vg-value-badge';
      badge.textContent = format(value);
      range.addEventListener('input', () => {
        const v = Number(range.value);
        badge.textContent = format(v);
        onInput(v);
      });
      box.appendChild(range);
      box.appendChild(badge);
      if (resetValue !== undefined) {
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'vg-mini-reset';
        resetBtn.textContent = resetLabel || 'Padrão';
        resetBtn.addEventListener('click', () => {
          AUDIO.playClick();
          range.value = String(resetValue);
          badge.textContent = format(resetValue);
          onInput(resetValue);
        });
        box.appendChild(resetBtn);
      }
      return { el: box, range, badge };
    }

    function makeSegmentedControl(options, currentVal, onChange) {
      const group = document.createElement('div');
      group.className = 'vg-segment-group';
      const btns = [];
      for (const opt of options) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `vg-segment-btn${opt.value === currentVal ? ' active' : ''}`;
        b.textContent = opt.label;
        if (opt.title) b.title = opt.title;
        if (opt.disabled) b.disabled = true;
        b.addEventListener('click', () => {
          AUDIO.playClick();
          for (const other of btns) other.classList.toggle('active', other === b);
          onChange(opt.value);
        });
        btns.push(b);
        group.appendChild(b);
      }
      return group;
    }

    function renderStage(id) {
      for (const [key, b] of Object.entries(navButtons)) {
        b.classList.toggle('active', key === id);
      }
      const tabDef = PAUSE_TABS.find((t) => t.id === id) || PAUSE_TABS[0];
      stage.innerHTML = '';

      const header = document.createElement('div');
      header.className = 'vg-stage-header';
      header.innerHTML = `
        <div class="vg-stage-title">${tabDef.icon} ${tabDef.label}</div>
        <div class="vg-stage-desc">${tabDef.desc}</div>
      `;
      stage.appendChild(header);

      const body = document.createElement('div');
      body.className = 'vg-stage-body';
      stage.appendChild(body);

      // ==================== ABA: GERAL ====================
      if (id === 'geral') {
        const camModes = [
          { value: 'first', label: '1ª Pessoa', disabled: !renderer3d },
          { value: 'orbit', label: '3ª Pessoa', disabled: !renderer3d },
          { value: '2d',    label: 'Mapa 2D' }
        ];
        body.appendChild(makeSettingRow(
          '🎥 Perspectiva da Câmera',
          'Alterne entre imersão em 1ª pessoa, câmera orbital em 3ª pessoa ou visão clássica 2D (atalho F5).',
          makeSegmentedControl(camModes, runtime.cam.mode, (mode) => {
            setCameraMode(mode);
          })
        ));

        const tipToggle = makeToggleControl(settings.showHudTip, 'Visível', 'Oculto', (on) => {
          settings.showHudTip = on;
          applyAudioAndHudSettings();
          saveSettings();
        });
        body.appendChild(makeSettingRow(
          '💡 Barra de Dicas na HUD',
          'Exibe os controles básicos no canto superior esquerdo durante o jogo.',
          tipToggle.el
        ));

        const fpsHudToggle = makeToggleControl(settings.showFps, 'Visível', 'Oculto', () => {
          toggleFpsCounter();
        });
        body.appendChild(makeSettingRow(
          '📊 Contador de FPS (F3)',
          'Mostra a taxa de quadros em tempo real no topo da tela.',
          fpsHudToggle.el
        ));

        const quickTitle = document.createElement('div');
        quickTitle.className = 'vg-group-label';
        quickTitle.textContent = 'ATALHOS RÁPIDOS DO JOGO';
        body.appendChild(quickTitle);

        const quickGrid = document.createElement('div');
        quickGrid.className = 'vg-quick-grid';
        const quickActions = [
          ['🎒', 'Mochila', 'Tecla I', () => openBagModal()],
          ['🔨', 'Fabricação', 'Tecla C', () => openCraftModal()],
          ['📖', 'Diário & Relações', 'Tecla Tab', () => openJournalModal()],
          ['📰', 'Jornal do Vale', 'Tecla J', () => openNewsModal()],
          ['🎲', 'Estúdio 3D', 'Tecla G', () => openStudioModal()],
          ['❓', 'Guia Rápido', 'Tecla H', () => openHelpModal()],
          ['🏠', 'Tela Inicial', 'Solo / Online', () => returnToTitleScreen()]
        ];
        for (const [ic, name, keyHint, fn] of quickActions) {
          const card = document.createElement('button');
          card.type = 'button';
          card.className = 'vg-quick-card';
          card.innerHTML = `<span class="vg-quick-icon">${ic}</span><span class="vg-quick-name">${name}</span><span class="vg-quick-key">${keyHint}</span>`;
          card.addEventListener('click', () => {
            AUDIO.playClick();
            fn();
          });
          quickGrid.appendChild(card);
        }
        body.appendChild(quickGrid);

        const resetDefaultsBtn = document.createElement('button');
        resetDefaultsBtn.type = 'button';
        resetDefaultsBtn.className = 'game-btn secondary';
        resetDefaultsBtn.textContent = '↺ Restaurar Padrões';
        resetDefaultsBtn.addEventListener('click', () => {
          AUDIO.playClick();
          Object.assign(settings, getDefaultSettings());
          runtime.renderDistance = settings.renderDistance;
          applyAudioAndHudSettings();
          applyFpsCounterVisibility();
          saveSettings();
          resizeCanvas();
          showToast('Configurações restauradas para o padrão.');
          renderStage('geral');
        });
        body.appendChild(makeSettingRow(
          '↺ Redefinir Configurações',
          'Volta sensibilidade, áudio, gráficos e interface para os valores recomendados.',
          resetDefaultsBtn
        ));
        return;
      }

      // ==================== ABA: CONTROLES ====================
      if (id === 'controles') {
        const sensCtrl = makeSliderControl({
          min: 15,
          max: 250,
          step: 5,
          value: Math.round(settings.mouseSensitivity * 100),
          format: (v) => `${v}%`,
          resetValue: 100,
          resetLabel: '100%',
          onInput: (v) => {
            settings.mouseSensitivity = v / 100;
            saveSettings();
          }
        });
        body.appendChild(makeSettingRow(
          '🎯 Sensibilidade do Mouse',
          'Velocidade de giro da câmera em 1ª e 3ª pessoa.',
          sensCtrl.el
        ));

        const invToggle = makeToggleControl(settings.invertY, 'Invertido', 'Normal', (on) => {
          settings.invertY = on;
          saveSettings();
        });
        body.appendChild(makeSettingRow(
          '↕️ Inverter Eixo Vertical (Y)',
          'Inverte o movimento de olhar para cima e para baixo com o mouse.',
          invToggle.el
        ));

        const mapTitle = document.createElement('div');
        mapTitle.className = 'vg-group-label';
        mapTitle.textContent = 'MAPA DE COMANDOS';
        body.appendChild(mapTitle);

        const keybindGroups = [
          {
            title: '🏃 Movimentação',
            rows: [
              ['W A S D / Setas', 'Andar ou cavalgar'],
              ['Shift', 'Correr / Galopar no cavalo'],
              ['Espaço', 'Pular'],
              ['Mouse', 'Olhar livre 360°']
            ]
          },
          {
            title: '🪓 Fazenda & Ações',
            rows: [
              ['Clique Esquerdo', 'Usar ferramenta / Cortar / Minerar'],
              ['Clique Direito / E', 'Interagir / Colher / Plantar / Falar'],
              ['1–0 / Scroll', 'Selecionar item na barra inferior'],
              ['P', 'Modo Foto (cartão-postal)']
            ]
          },
          {
            title: '🐎 Cavalo & 🛒 Carroça',
            rows: [
              ['E (no cavalo)', 'Montar / Desmontar do Alazão'],
              ['R', 'Atrelar / Desatrelar carroça ao cavalo'],
              ['E (nos varais)', 'Segurar / Soltar carroça a pé'],
              ['F', 'Abrir caçamba / Descarregar na Caixa']
            ]
          },
          {
            title: '🧭 Câmera & Menus',
            rows: [
              ['F5 / V', 'Alternar 1ª e 3ª pessoa'],
              ['I / C / Tab', 'Mochila / Fabricar / Diário'],
              ['J / G / H', 'Jornal / Estúdio 3D / Guia'],
              ['M / F3 / ESC', 'Silenciar / FPS / Pausa']
            ]
          }
        ];

        const kbGrid = document.createElement('div');
        kbGrid.className = 'vg-keybind-grid';
        for (const grp of keybindGroups) {
          const card = document.createElement('div');
          card.className = 'vg-keybind-card';
          const h = document.createElement('div');
          h.className = 'vg-keybind-title';
          h.textContent = grp.title;
          card.appendChild(h);
          for (const [keyTxt, descTxt] of grp.rows) {
            const line = document.createElement('div');
            line.className = 'vg-keybind-line';
            line.innerHTML = `<span class="vg-keycap">${keyTxt}</span><span class="vg-keydesc">${descTxt}</span>`;
            card.appendChild(line);
          }
          kbGrid.appendChild(card);
        }
        body.appendChild(kbGrid);
        return;
      }

      // ==================== ABA: SOM ====================
      if (id === 'som') {
        const audioToggle = makeToggleControl(!AUDIO.muted, '🔊 Ativado', '🔇 Silenciado', (on) => {
          if (typeof AUDIO.setMuted === 'function') AUDIO.setMuted(!on);
          else AUDIO.toggleMute();
          renderHud();
        });
        body.appendChild(makeSettingRow(
          '🔊 Áudio Geral (Tecla M)',
          'Ativa ou silencia imediatamente todos os sons do jogo.',
          audioToggle.el
        ));

        const masterCtrl = makeSliderControl({
          min: 0,
          max: 100,
          step: 5,
          value: Math.round(settings.masterVolume * 100),
          format: (v) => `${v}%`,
          resetValue: 100,
          resetLabel: '100%',
          onInput: (v) => {
            settings.masterVolume = v / 100;
            applyAudioAndHudSettings();
            saveSettings();
          }
        });
        body.appendChild(makeSettingRow(
          '🎚️ Volume Geral',
          'Controla o volume mestre de toda a saída de áudio.',
          masterCtrl.el
        ));

        const sfxCtrl = makeSliderControl({
          min: 0,
          max: 100,
          step: 5,
          value: Math.round(settings.sfxVolume * 100),
          format: (v) => `${v}%`,
          resetValue: 100,
          resetLabel: '100%',
          onInput: (v) => {
            settings.sfxVolume = v / 100;
            applyAudioAndHudSettings();
            saveSettings();
          }
        });
        body.appendChild(makeSettingRow(
          '⚒️ Efeitos Sonoros (SFX)',
          'Ferramentas, colheita, animais, cascos do cavalo, carroça e interface.',
          sfxCtrl.el
        ));

        const ambCtrl = makeSliderControl({
          min: 0,
          max: 100,
          step: 5,
          value: Math.round(settings.ambienceVolume * 100),
          format: (v) => `${v}%`,
          resetValue: 85,
          resetLabel: '85%',
          onInput: (v) => {
            settings.ambienceVolume = v / 100;
            applyAudioAndHudSettings();
            saveSettings();
          }
        });
        body.appendChild(makeSettingRow(
          '🍃 Ambiente & Natureza',
          'Canto dos passarinhos e brisa suave nas árvores do vale.',
          ambCtrl.el
        ));

        const testWrap = document.createElement('div');
        testWrap.className = 'vg-inline-actions';
        const btnCoin = document.createElement('button');
        btnCoin.type = 'button';
        btnCoin.className = 'game-btn secondary';
        btnCoin.textContent = '🔔 Testar Efeito';
        btnCoin.addEventListener('click', () => {
          AUDIO.ensureContext();
          AUDIO.playCoin();
        });
        const btnHorse = document.createElement('button');
        btnHorse.type = 'button';
        btnHorse.className = 'game-btn secondary';
        btnHorse.textContent = '🐎 Relincho';
        btnHorse.addEventListener('click', () => {
          AUDIO.ensureContext();
          if (AUDIO.playHorseNeigh) AUDIO.playHorseNeigh();
        });
        const btnBird = document.createElement('button');
        btnBird.type = 'button';
        btnBird.className = 'game-btn secondary';
        btnBird.textContent = '🐦 Ambiente';
        btnBird.addEventListener('click', () => {
          AUDIO.ensureContext();
          if (AUDIO.playBirdChirp) AUDIO.playBirdChirp();
        });
        testWrap.appendChild(btnCoin);
        testWrap.appendChild(btnHorse);
        testWrap.appendChild(btnBird);
        body.appendChild(makeSettingRow(
          '🎧 Teste de Áudio',
          'Ouça os canais de áudio em tempo real após ajustar os volumes.',
          testWrap
        ));
        return;
      }

      // ==================== ABA: GRÁFICOS ====================
      if (id === 'graficos') {
        const presetWrap = document.createElement('div');
        presetWrap.className = 'vg-inline-actions';
        const presets = [
          { label: '⚡ Desempenho', scale: 0.5, dist: 45, fps: 60 },
          { label: '⚖️ Equilibrado', scale: 0.75, dist: 65, fps: 120 },
          { label: '✨ Qualidade Máxima', scale: 1, dist: 104, fps: 180 }
        ];
        for (const p of presets) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'game-btn secondary';
          b.textContent = p.label;
          b.addEventListener('click', () => {
            AUDIO.playClick();
            settings.renderScale = p.scale;
            settings.renderDistance = p.dist;
            runtime.renderDistance = p.dist;
            settings.fpsLimit = p.fps;
            saveSettings();
            resizeCanvas();
            showToast(`Preset gráfico aplicado: ${p.label}`);
            renderStage('graficos');
          });
          presetWrap.appendChild(b);
        }
        body.appendChild(makeSettingRow(
          '🎛️ Predefinições Rápidas',
          'Aplica um perfil completo de resolução, alcance visual e taxa de quadros.',
          presetWrap
        ));

        body.appendChild(makeSettingRow(
          '⚡ Limite de FPS',
          'O navegador respeita o teto de atualização do seu monitor (ex.: 60Hz = 60 FPS).',
          makeSegmentedControl(
            FPS_LIMITS.map((limit) => ({ value: limit, label: `${limit}` })),
            settings.fpsLimit,
            (limit) => {
              settings.fpsLimit = limit;
              saveSettings();
            }
          )
        ));

        body.appendChild(makeSettingRow(
          '🖥️ Escala de Resolução 3D',
          'Reduz a resolução interna do WebGL mantendo a interface 100% nítida (ótimo em telas Retina/4K).',
          makeSegmentedControl(
            RENDER_SCALES.map((scale) => ({ value: scale, label: `${Math.round(scale * 100)}%` })),
            settings.renderScale,
            (scale) => {
              settings.renderScale = scale;
              saveSettings();
              resizeCanvas();
            }
          )
        ));

        body.appendChild(makeSettingRow(
          '🌲 Distância de Renderização',
          'Define até onde árvores, construções e relevo são desenhados antes da névoa do horizonte.',
          makeSegmentedControl(
            RENDER_DISTANCES.map((d) => ({ value: d.value, label: d.label, title: `${d.value} blocos` })),
            settings.renderDistance,
            (dist) => {
              settings.renderDistance = dist;
              runtime.renderDistance = dist;
              saveSettings();
            }
          )
        ));

        const fpsToggle = makeToggleControl(settings.showFps, 'Ligado', 'Desligado', () => {
          toggleFpsCounter();
        });
        body.appendChild(makeSettingRow(
          '👁️ Contador de FPS na Tela (F3)',
          'Exibe os quadros por segundo e tempo de CPU no canto superior esquerdo.',
          fpsToggle.el
        ));
        return;
      }

      // ==================== ABA: SAVE & PROGRESSO ====================
      if (id === 'save') {
        const saveStatus = document.createElement('div');
        saveStatus.className = 'vg-save-status';
        saveStatus.textContent = 'Seu progresso também é salvo automaticamente ao dormir ou fechar a aba.';

        const saveNowBtn = document.createElement('button');
        saveNowBtn.type = 'button';
        saveNowBtn.className = 'game-btn green';
        saveNowBtn.textContent = '💾 Salvar Agora';
        saveNowBtn.addEventListener('click', () => {
          const res = saveGame(false);
          if (res.ok) {
            AUDIO.playCoin();
            saveNowBtn.textContent = '✔ Salvo!';
            saveStatus.textContent = `✔ Progresso salvo no navegador (${state.gold}g • ${STATE.getSeasonName(state)}, Dia ${state.dayOfSeason}).`;
            updateStatusCard();
          } else {
            saveNowBtn.textContent = '✖ Erro ao salvar';
            saveStatus.textContent = `✖ Navegador bloqueou o salvamento local (${res.reason}). Use "Exportar Save".`;
          }
        });
        body.appendChild(makeSettingRow(
          '💾 Salvar no Navegador',
          'Grava imediatamente o estado atual da fazenda, carroça e cavalo no armazenamento local.',
          saveNowBtn
        ));

        const backupActions = document.createElement('div');
        backupActions.className = 'vg-inline-actions';

        const exportBtn = document.createElement('button');
        exportBtn.type = 'button';
        exportBtn.className = 'game-btn secondary';
        exportBtn.textContent = '⬇️ Exportar Save (.json)';
        exportBtn.addEventListener('click', () => {
          AUDIO.playClick();
          const ok = exportSaveToFile();
          saveStatus.textContent = ok
            ? '✔ Arquivo .json baixado com o estado atual.'
            : '✖ Falha ao baixar o arquivo .json.';
        });

        const importBtn = document.createElement('button');
        importBtn.type = 'button';
        importBtn.className = 'game-btn secondary';
        importBtn.textContent = '📂 Importar Save (.json)';
        importBtn.addEventListener('click', () => {
          AUDIO.playClick();
          promptImportSaveFile((res) => {
            if (!res.ok) {
              saveStatus.textContent = `✖ ${res.message}`;
              return;
            }
            updateStatusCard();
            if (res.persisted) {
              closeModal(false);
            } else {
              saveStatus.textContent = `⚠️ Save carregado (${state.gold}g), mas o navegador bloqueou o salvamento local (${res.reason}).`;
            }
          });
        });

        const pasteToggleBtn = document.createElement('button');
        pasteToggleBtn.type = 'button';
        pasteToggleBtn.className = 'game-btn secondary';
        pasteToggleBtn.textContent = '📋 Colar JSON';

        backupActions.appendChild(exportBtn);
        backupActions.appendChild(importBtn);
        backupActions.appendChild(pasteToggleBtn);

        body.appendChild(makeSettingRow(
          '📦 Backup em Arquivo (.json)',
          'Exporte seu progresso para levar a outro computador ou importe um arquivo salvo.',
          backupActions
        ));

        const pasteBox = document.createElement('div');
        pasteBox.className = 'vg-paste-box';
        pasteBox.style.display = 'none';

        const pasteArea = document.createElement('textarea');
        pasteArea.rows = 4;
        pasteArea.className = 'vg-paste-area';
        pasteArea.placeholder = 'Cole aqui o conteúdo JSON do save...';

        const pasteApplyBtn = document.createElement('button');
        pasteApplyBtn.type = 'button';
        pasteApplyBtn.className = 'game-btn green';
        pasteApplyBtn.textContent = 'Carregar JSON colado';
        pasteApplyBtn.addEventListener('click', () => {
          const res = applyImportedSave(pasteArea.value);
          if (!res.ok) {
            saveStatus.textContent = `✖ ${res.message}`;
            showToast(`✖ ${res.message}`);
            return;
          }
          updateStatusCard();
          if (res.persisted) closeModal(false);
          else saveStatus.textContent = `⚠️ Save carregado (${state.gold}g), mas o navegador bloqueou o salvamento local (${res.reason}).`;
        });

        pasteToggleBtn.addEventListener('click', () => {
          AUDIO.playClick();
          pasteBox.style.display = pasteBox.style.display === 'none' ? 'flex' : 'none';
        });

        pasteBox.appendChild(pasteArea);
        pasteBox.appendChild(pasteApplyBtn);
        body.appendChild(pasteBox);
        body.appendChild(saveStatus);

        const resetFarmBtn = document.createElement('button');
        resetFarmBtn.type = 'button';
        resetFarmBtn.className = 'game-btn danger';
        resetFarmBtn.textContent = '🗑️ Reiniciar Fazenda';
        resetFarmBtn.addEventListener('click', () => {
          AUDIO.playClick();
          if (resetFarmBtn.dataset.confirm !== '1') {
            resetFarmBtn.dataset.confirm = '1';
            resetFarmBtn.textContent = '⚠️ Confirmar Novo Jogo?';
            return;
          }
          dismountHorse(true);
          releaseCart(true);
          state = withCart(STATE.createNewGameState());
          runtime.helperNav = {};
          saveGame(true);
          closeModal(false);
          renderHud();
          renderHotbar();
          showToast('Nova jornada iniciada em Vale Dourado!');
        });
        body.appendChild(makeSettingRow(
          '⚠️ Novo Jogo (Reiniciar Fazenda)',
          'Apaga o progresso atual e começa novamente no Dia 1 da Primavera (pede confirmação).',
          resetFarmBtn
        ));
      }

      // ==================== ABA: MULTIJOGADOR (FIREBASE NUVEM) ====================
      else if (tabId === 'multiplayer') {
        runtime.refreshMpPanel = () => {
          if (runtime.activeModal === 'pause' && runtime.pauseTab === 'multiplayer') {
            renderStage('multiplayer');
          }
        };

        if (!mp) {
          const msg = document.createElement('div');
          msg.className = 'mp-status-error';
          msg.textContent = 'Módulo de multijogador indisponível.';
          body.appendChild(msg);
        } else {
          const info = mp.getStatus();
          const prof = mp.getProfile();

          if (info.lastError) {
            const errBox = document.createElement('div');
            errBox.className = 'mp-status-error';
            errBox.textContent = `⚠️ ${info.lastError}`;
            body.appendChild(errBox);
          }

          // Perfil do jogador (nome + cor da camisa)
          const gProf = document.createElement('div');
          gProf.className = 'vg-group-label';
          gProf.textContent = 'SEU PERFIL NA FAZENDA';
          body.appendChild(gProf);

          const nameInput = document.createElement('input');
          nameInput.type = 'text';
          nameInput.maxLength = 18;
          nameInput.className = 'mp-input';
          nameInput.placeholder = 'Seu nome (ex.: Marco, Ana)';
          nameInput.value = prof.name || '';
          nameInput.addEventListener('change', () => {
            mp.updateProfile({ name: nameInput.value });
          });
          body.appendChild(makeSettingRow(
            '🪪 Nome do Jogador',
            'Aparece acima do seu personagem em 3D e nas mensagens do chat (tecla T).',
            nameInput
          ));

          const colorRow = document.createElement('div');
          colorRow.className = 'mp-color-row';
          const currentShirt = (state.player && state.player.shirtColor) || prof.shirtColor || SHIRT_COLORS[0];
          for (const col of SHIRT_COLORS) {
            const sw = document.createElement('button');
            sw.type = 'button';
            sw.className = `mp-color-swatch${currentShirt === col ? ' active' : ''}`;
            sw.style.background = col;
            sw.title = 'Escolher cor da camisa';
            sw.addEventListener('click', () => {
              AUDIO.playClick();
              STATE.setShirtColor(state, col);
              mp.updateProfile({ shirtColor: col });
              renderStage('multiplayer');
            });
            colorRow.appendChild(sw);
          }
          body.appendChild(makeSettingRow(
            '👕 Cor da Camisa',
            'Diferencia você e seus amigos andando pela fazenda.',
            colorRow
          ));

          if (info.status === 'online') {
            const gRoom = document.createElement('div');
            gRoom.className = 'vg-group-label';
            gRoom.textContent = 'FAZENDA COMPARTILHADA ATIVA (NUVEM)';
            body.appendChild(gRoom);

            const codeCard = document.createElement('div');
            codeCard.className = 'mp-code-card';
            codeCard.innerHTML = `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
                <div>
                  <div class="vg-setting-desc">CÓDIGO DA SALA • ${info.roomName}</div>
                  <div class="mp-code-big">${info.roomCode}</div>
                </div>
                <span class="shop-vac-pill ok">🟢 ${info.onlineCount} online ${info.isHost ? '• 👑 Anfitrião do relógio' : ''}</span>
              </div>
              <div class="vg-setting-desc">Envie o link de convite no WhatsApp — a fazenda fica salva na nuvem, então sua namorada ou amigos podem entrar e cuidar da fazenda mesmo quando você estiver offline!</div>
            `;

            const roomActions = document.createElement('div');
            roomActions.className = 'vg-inline-actions';
            roomActions.style.justifyContent = 'flex-start';

            const copyLinkBtn = document.createElement('button');
            copyLinkBtn.type = 'button';
            copyLinkBtn.className = 'game-btn green';
            copyLinkBtn.textContent = '🔗 Copiar Link de Convite';
            copyLinkBtn.addEventListener('click', () => {
              AUDIO.playClick();
              copyTextToClipboard(info.inviteUrl, `🔗 Link copiado! Mande para entrar em ${info.roomCode}`);
            });

            const copyCodeBtn = document.createElement('button');
            copyCodeBtn.type = 'button';
            copyCodeBtn.className = 'game-btn secondary';
            copyCodeBtn.textContent = `📋 Copiar Código (${info.roomCode})`;
            copyCodeBtn.addEventListener('click', () => {
              AUDIO.playClick();
              copyTextToClipboard(info.roomCode, `📋 Código ${info.roomCode} copiado!`);
            });

            const syncNowBtn = document.createElement('button');
            syncNowBtn.type = 'button';
            syncNowBtn.className = 'game-btn secondary';
            syncNowBtn.textContent = '☁️ Salvar na Nuvem';
            syncNowBtn.addEventListener('click', async () => {
              AUDIO.playClick();
              const ok = await mp.flushWorldSync('manual');
              showToast(ok ? '☁️ Fazenda salva na nuvem!' : 'Não foi possível sincronizar agora.');
            });

            const leaveBtn = document.createElement('button');
            leaveBtn.type = 'button';
            leaveBtn.className = 'game-btn danger';
            leaveBtn.textContent = '🚪 Sair da Sala';
            leaveBtn.addEventListener('click', async () => {
              AUDIO.playClick();
              await mp.leaveRoom();
              runtime.remotePlayers = [];
              showToast('Você saiu da fazenda compartilhada.');
              renderStage('multiplayer');
            });

            roomActions.appendChild(copyLinkBtn);
            roomActions.appendChild(copyCodeBtn);
            roomActions.appendChild(syncNowBtn);
            roomActions.appendChild(leaveBtn);
            codeCard.appendChild(roomActions);
            body.appendChild(codeCard);

            const gPlayers = document.createElement('div');
            gPlayers.className = 'vg-group-label';
            gPlayers.textContent = `JOGADORES ONLINE (${info.onlineCount})`;
            body.appendChild(gPlayers);

            const plist = document.createElement('div');
            plist.className = 'mp-player-list';
            for (const p of info.players) {
              const row = document.createElement('div');
              row.className = 'mp-player-row';
              const isMe = p.uid === info.uid;
              const isHostP = p.uid === info.hostUid;
              row.innerHTML = `
                <div class="mp-player-left">
                  <span class="mp-dot" style="background:${p.shirtColor || '#c94c38'}"></span>
                  <span>${p.name || 'Fazendeiro'}${isMe ? ' (Você)' : ''}</span>
                </div>
                <span class="vg-setting-desc">${isHostP ? '👑 Anfitrião' : '🌾 Online'}</span>
              `;
              plist.appendChild(row);
            }
            body.appendChild(plist);

            const tipChat = document.createElement('div');
            tipChat.className = 'vg-setting-desc';
            tipChat.textContent = '💬 Dica: Aperte a tecla T durante o jogo para abrir o chat rápido da fazenda. Itens podem ser compartilhados pelo Baú da Casa ou pela Carroça!';
            body.appendChild(tipChat);
          } else {
            const gCreate = document.createElement('div');
            gCreate.className = 'vg-group-label';
            gCreate.textContent = 'CRIAR OU ENTRAR EM UMA FAZENDA NA NUVEM';
            body.appendChild(gCreate);

            const createWrap = document.createElement('div');
            createWrap.className = 'vg-inline-actions';
            const customCodeInput = document.createElement('input');
            customCodeInput.type = 'text';
            customCodeInput.maxLength = 24;
            customCodeInput.className = 'mp-input';
            customCodeInput.placeholder = 'Código opcional (ex.: MARCO-ANA)';
            const createBtn = document.createElement('button');
            createBtn.type = 'button';
            createBtn.className = 'game-btn green';
            createBtn.textContent = info.status === 'connecting' ? '⏳ Conectando...' : '🌱 Criar Fazenda na Nuvem';
            createBtn.disabled = info.status === 'connecting';
            createBtn.addEventListener('click', async () => {
              AUDIO.playClick();
              const nm = nameInput.value.trim() || 'Fazendeiro';
              const res = await mp.createRoom({
                code: customCodeInput.value.trim(),
                name: nm,
                shirtColor: (state.player && state.player.shirtColor) || prof.shirtColor,
                state
              });
              if (res.ok) {
                AUDIO.playFishCatch();
                showToast(`🌐 Fazenda ${res.roomCode} pronta na nuvem! Copie o link para convidar.`);
                renderStage('multiplayer');
              } else {
                showToast(res.message || 'Erro ao criar sala.');
                renderStage('multiplayer');
              }
            });
            createWrap.appendChild(customCodeInput);
            createWrap.appendChild(createBtn);
            body.appendChild(makeSettingRow(
              '🌱 Compartilhar Minha Fazenda Atual',
              'Envia sua fazenda atual para o Firebase e gera um código/link para jogar junto.',
              createWrap
            ));

            const joinWrap = document.createElement('div');
            joinWrap.className = 'vg-inline-actions';
            const joinCodeInput = document.createElement('input');
            joinCodeInput.type = 'text';
            joinCodeInput.maxLength = 24;
            joinCodeInput.className = 'mp-input';
            joinCodeInput.placeholder = 'Código da sala (ex.: VALE-4829)';
            if (runtime.mpPendingInviteCode) {
              joinCodeInput.value = runtime.mpPendingInviteCode;
            }
            const joinBtn = document.createElement('button');
            joinBtn.type = 'button';
            joinBtn.className = 'game-btn green';
            joinBtn.textContent = info.status === 'connecting' ? '⏳ Entrando...' : '🤝 Entrar na Fazenda';
            joinBtn.disabled = info.status === 'connecting';
            joinBtn.addEventListener('click', async () => {
              AUDIO.playClick();
              const nm = nameInput.value.trim() || 'Fazendeiro';
              const res = await mp.joinRoom(joinCodeInput.value.trim(), {
                name: nm,
                shirtColor: (state.player && state.player.shirtColor) || prof.shirtColor,
                state
              });
              if (res.ok) {
                runtime.mpPendingInviteCode = '';
                AUDIO.playFishCatch();
                renderHud();
                renderHotbar();
                showToast(`🌾 Conectado à fazenda ${res.roomCode}!`);
                closeModal(true);
              } else {
                showToast(res.message || 'Não foi possível entrar na sala.');
                renderStage('multiplayer');
              }
            });
            joinWrap.appendChild(joinCodeInput);
            joinWrap.appendChild(joinBtn);
            body.appendChild(makeSettingRow(
              '🤝 Entrar com Código de Convite',
              'Você entra com sua própria mochila e compartilha a fazenda, animais, ouro e plantações.',
              joinWrap
            ));

            if (prof.recentRooms && prof.recentRooms.length) {
              const gRec = document.createElement('div');
              gRec.className = 'vg-group-label';
              gRec.textContent = 'FAZENDAS RECENTES (1 CLIQUE)';
              body.appendChild(gRec);

              const recRow = document.createElement('div');
              recRow.className = 'mp-recent-list';
              for (const r of prof.recentRooms) {
                const rb = document.createElement('button');
                rb.type = 'button';
                rb.className = 'game-btn secondary';
                rb.textContent = `🌾 ${r.code}${r.label && r.label !== r.code ? ` (${r.label})` : ''}`;
                rb.addEventListener('click', async () => {
                  AUDIO.playClick();
                  const nm = nameInput.value.trim() || 'Fazendeiro';
                  const res = await mp.joinRoom(r.code, {
                    name: nm,
                    shirtColor: (state.player && state.player.shirtColor) || prof.shirtColor,
                    state
                  });
                  if (res.ok) {
                    AUDIO.playFishCatch();
                    renderHud();
                    renderHotbar();
                    showToast(`🌾 De volta à fazenda ${res.roomCode}!`);
                    closeModal(true);
                  } else {
                    showToast(res.message || 'Sala não encontrada.');
                    renderStage('multiplayer');
                  }
                });
                recRow.appendChild(rb);
              }
              body.appendChild(recRow);
            }
          }
        }
      }
    }

    renderStage(activeTab);

    shell.appendChild(sidebar);
    shell.appendChild(stage);
    elModalContent.appendChild(shell);
  }

  function openBagModal() {
    openModal('bag', 'Mochila e Inventário');
    const info = document.createElement('p');
    info.style.margin = '0';
    info.style.fontSize = '13px';
    info.textContent = 'Clique em dois espaços para trocar itens entre a mochila e a barra inferior (1–12).';
    elModalContent.appendChild(info);

    const grid = document.createElement('div');
    grid.style.display = 'grid';
    grid.style.gridTemplateColumns = 'repeat(6, 56px)';
    grid.style.gap = '8px';
    grid.style.justifyContent = 'center';

    for (let i = 0; i < INVENTORY_SIZE; i++) {
      const slot = state.inventory[i];
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = `hotbar-slot${runtime.bagSelectedIdx === i ? ' active' : ''}`;
      cell.style.width = '56px';
      cell.style.height = '56px';
      if (i < HOTBAR_SIZE) {
        const num = document.createElement('span');
        num.className = 'slot-key';
        num.textContent = String(i + 1);
        cell.appendChild(num);
      }
      if (slot) {
        const iconWrap = document.createElement('div');
        SPRITES.renderItemToElement(slot.id, iconWrap, 36);
        cell.appendChild(iconWrap);
        if (slot.qty > 1) {
          const qtySpan = document.createElement('span');
          qtySpan.className = 'slot-qty';
          qtySpan.textContent = String(slot.qty);
          cell.appendChild(qtySpan);
        }
        cell.title = `${ITEMS[slot.id].name} — ${ITEMS[slot.id].description}`;
      }
      cell.addEventListener('click', () => {
        AUDIO.playClick();
        if (runtime.bagSelectedIdx === null) {
          runtime.bagSelectedIdx = i;
          openBagModal();
        } else {
          STATE.swapSlots(state, runtime.bagSelectedIdx, i);
          runtime.bagSelectedIdx = null;
          renderHotbar();
          openBagModal();
        }
      });
      grid.appendChild(cell);
    }

    elModalContent.appendChild(grid);

    if (runtime.bagSelectedIdx !== null && state.inventory[runtime.bagSelectedIdx]) {
      const selSlot = state.inventory[runtime.bagSelectedIdx];
      const def = ITEMS[selSlot.id];
      const desc = document.createElement('div');
      desc.className = 'shop-row';
      desc.innerHTML = `<div><div class="shop-name">${def.name}</div><div class="shop-desc">${def.description}</div></div>`;
      if (def.energyRestore) {
        const eatBtn = document.createElement('button');
        eatBtn.className = 'game-btn green';
        eatBtn.textContent = `Comer (+${def.energyRestore} ⚡)`;
        eatBtn.addEventListener('click', () => {
          const prev = state.selectedSlot;
          state.selectedSlot = runtime.bagSelectedIdx;
          const res = STATE.eatSelectedItem(state);
          state.selectedSlot = prev;
          if (res.ok) {
            AUDIO.playEat();
            if (res.speedBoostMs) state.player.speedBoostUntil = performance.now() + res.speedBoostMs;
            showToast(`Energia +${res.energyGain}!`);
            runtime.bagSelectedIdx = null;
            renderHotbar();
            renderHud();
            openBagModal();
          } else if (res.message) {
            showToast(res.message);
          }
        });
        desc.appendChild(eatBtn);
      }
      elModalContent.appendChild(desc);
    }
  }

  function makeTabs(tabsDef, current, onPick) {
    const tabs = document.createElement('div');
    tabs.className = 'shop-tabs';
    for (const [id, label] of tabsDef) {
      const b = document.createElement('button');
      b.className = `game-btn${current === id ? '' : ' secondary'}`;
      b.textContent = label;
      b.addEventListener('click', () => {
        AUDIO.playClick();
        onPick(id);
      });
      tabs.appendChild(b);
    }
    return tabs;
  }

  function makeSectionTitle(text) {
    const h = document.createElement('div');
    h.className = 'shop-section-title';
    h.textContent = text;
    return h;
  }

  function ownsTool(itemId) {
    return state.inventory.some((s) => s && s.id === itemId) || (state.storage || []).some((s) => s && s.id === itemId);
  }

  // Quantos de uma vez nos botões extras (feno vem em fardos de 10)
  function bulkQtyFor(def) {
    if (def.id === 'hay') return 10;
    if (['seed', 'fertilizer', 'ingredient'].includes(def.category) || def.id === 'wood_fence') return 5;
    return 0;
  }

  function makeShopBuyCard(itemId) {
    const def = ITEMS[itemId];
    const card = document.createElement('div');
    card.className = 'shop-product-card';

    const top = document.createElement('div');
    top.className = 'shop-card-top';

    const iconBox = document.createElement('div');
    iconBox.className = 'shop-card-icon';
    SPRITES.renderItemToElement(itemId, iconBox, 36);
    top.appendChild(iconBox);

    const head = document.createElement('div');
    head.className = 'shop-card-head';
    const have = STATE.getItemCount(state, itemId);
    const titleRow = document.createElement('div');
    titleRow.className = 'shop-card-title-row';
    titleRow.innerHTML = `<span class="shop-card-name">${def.name}</span>${have > 0 ? `<span class="shop-owned-pill">Tem ${have}</span>` : ''}`;
    head.appendChild(titleRow);

    const descEl = document.createElement('div');
    descEl.className = 'shop-card-desc';
    descEl.textContent = def.description;
    head.appendChild(descEl);

    top.appendChild(head);
    card.appendChild(top);

    const foot = document.createElement('div');
    foot.className = 'shop-card-foot';

    const priceTag = document.createElement('div');
    priceTag.className = 'shop-price-pill';
    priceTag.innerHTML = `🪙 <span>${def.buyPrice}g</span>`;
    foot.appendChild(priceTag);

    const actions = document.createElement('div');
    actions.className = 'shop-card-actions';

    const buy = (qty) => {
      const res = STATE.buyItem(state, itemId, qty);
      if (res.ok) {
        AUDIO.playCoin();
        markMpDirty('buy');
        renderHud();
        renderHotbar();
        openShopModal('buy');
      } else {
        showToast(res.message);
      }
    };

    if (def.category === 'tool' && ownsTool(itemId)) {
      const owned = document.createElement('span');
      owned.className = 'shop-done-badge';
      owned.textContent = '✔ Já possui';
      actions.appendChild(owned);
    } else {
      const btn1 = document.createElement('button');
      btn1.type = 'button';
      btn1.className = 'game-btn green shop-buy-btn';
      btn1.textContent = 'Comprar';
      btn1.disabled = state.gold < def.buyPrice;
      btn1.addEventListener('click', () => buy(1));
      actions.appendChild(btn1);

      const bulk = bulkQtyFor(def);
      if (bulk > 1) {
        const btnN = document.createElement('button');
        btnN.type = 'button';
        btnN.className = 'game-btn secondary shop-buy-btn';
        btnN.textContent = `${bulk}x (${def.buyPrice * bulk}g)`;
        btnN.disabled = state.gold < def.buyPrice * bulk;
        btnN.title = `Comprar ${bulk} unidades por ${def.buyPrice * bulk}g`;
        btnN.addEventListener('click', () => buy(bulk));
        actions.appendChild(btnN);
      }
    }

    foot.appendChild(actions);
    card.appendChild(foot);
    return card;
  }

  // Vagas livres para a espécie em todos os abrigos do jogador
  function ranchVacancy(species) {
    const def = ANIMALS[species];
    let free = 0;
    let houses = 0;
    for (const b of (state.ranch && state.ranch.buildings) || []) {
      const bDef = RANCH_BUILDINGS[b.type];
      if (!bDef || bDef.houses !== def.house) continue;
      houses++;
      free += bDef.capacity - RANCH.getBuildingAnimals(state, b.uid).length;
    }
    return { free, houses };
  }

  const SHOP_TABS = [
    { id: 'buy',      icon: '🛒', label: 'Comprar',    desc: 'Sementes da estação, ferramentas, insumos do rancho e presentes' },
    { id: 'animals',  icon: '🐄', label: 'Animais',    desc: 'Aves e gado para os seus abrigos construídos na fazenda' },
    { id: 'upgrades', icon: '⚒️', label: 'Melhorias',  desc: 'Aprimore suas ferramentas e amplie a capacidade da fazenda' },
    { id: 'sell',     icon: '💰', label: 'Vender',     desc: 'Venda colheitas, peixes e produtos na hora com ouro imediato' },
    { id: 'helpers',  icon: '🧑‍🌾', label: 'Fazendeiros', desc: 'Contrate ajudantes para colher plantas prontas e replantar em ritmo calmo' }
  ];

  function countSeasonalSeeds() {
    const season = STATE.getSeasonName(state);
    let storageQty = 0;
    let bagQty = 0;
    const isSeasonSeed = (slot) => {
      if (!slot || slot.qty <= 0) return false;
      const def = ITEMS[slot.id];
      if (!def || def.category !== 'seed') return false;
      if (def.cropId === 'mixed') return season !== 'Inverno';
      const crop = CROPS[def.cropId];
      return !!(crop && crop.seasons.includes(season));
    };
    const storage = Array.isArray(state.storage) ? state.storage : [];
    for (let i = 0; i < storage.length; i++) {
      if (isSeasonSeed(storage[i])) storageQty += storage[i].qty;
    }
    for (let i = 0; i < state.inventory.length; i++) {
      if (isSeasonSeed(state.inventory[i])) bagQty += state.inventory[i].qty;
    }
    return { season, storageQty, bagQty, total: storageQty + bagQty };
  }

  function countSellableSlots() {
    let slots = 0;
    let totalGold = 0;
    for (let i = 0; i < state.inventory.length; i++) {
      const slot = state.inventory[i];
      if (!slot) continue;
      const def = ITEMS[slot.id];
      if (!def || !def.sellPrice || def.category === 'tool') continue;
      slots++;
      totalGold += STATE.getEffectiveSellPrice(state, slot.id, slot.quality || 0) * slot.qty;
    }
    return { slots, totalGold };
  }

  function openShopModal(tab = runtime.shopTab || 'buy') {
    const activeTab = SHOP_TABS.some((t) => t.id === tab) ? tab : 'buy';
    runtime.shopTab = activeTab;
    const season = STATE.getSeasonName(state);
    openModal('shop', `🏪 Vendinha do Pedro — ${season}`);

    const freeBagSlots = state.inventory.filter((s) => !s).length;
    const sellSummary = countSellableSlots();
    const marketEv = STATE.getActiveMarketEvent ? STATE.getActiveMarketEvent(state) : null;

    const shell = document.createElement('div');
    shell.className = 'vg-menu-shell';

    // -------- BARRA LATERAL DA VENDINHA --------
    const sidebar = document.createElement('aside');
    sidebar.className = 'vg-sidebar';

    const brand = document.createElement('div');
    brand.className = 'vg-brand';
    brand.innerHTML = `
      <div class="vg-brand-title">🏪 VENDINHA</div>
      <div class="vg-brand-sub">Armazém do Pedro • ${season}, Dia ${state.dayOfSeason}</div>
    `;
    sidebar.appendChild(brand);

    // Carteira em destaque
    const wallet = document.createElement('div');
    wallet.className = 'shop-wallet-card';
    wallet.innerHTML = `
      <div class="shop-wallet-label">SEU OURO</div>
      <div class="shop-wallet-gold">🪙 ${state.gold}g</div>
      <div class="shop-wallet-sub">🎒 Espaços livres na mochila: <b>${freeBagSlots}/${INVENTORY_SIZE}</b></div>
    `;
    sidebar.appendChild(wallet);

    const navLabel = document.createElement('div');
    navLabel.className = 'vg-section-eyebrow';
    navLabel.textContent = 'SEÇÕES DA LOJA';
    sidebar.appendChild(navLabel);

    const navList = document.createElement('nav');
    navList.className = 'vg-nav-list';
    for (let i = 0; i < SHOP_TABS.length; i++) {
      const t = SHOP_TABS[i];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `vg-nav-item${t.id === activeTab ? ' active' : ''}`;
      const hiredCount = (state.helpers || []).length;
      const badge = t.id === 'sell' && sellSummary.slots > 0
        ? `<span class="shop-nav-badge">${sellSummary.slots}</span>`
        : (t.id === 'helpers' && hiredCount > 0 ? `<span class="shop-nav-badge">${hiredCount}</span>` : '');
      btn.innerHTML = `<span class="vg-nav-icon">${t.icon}</span><span class="vg-nav-text">${t.label}</span>${badge}<span class="vg-nav-key">${i + 1}</span>`;
      btn.addEventListener('click', () => {
        AUDIO.playClick();
        if (runtime.shopTab !== t.id) openShopModal(t.id);
      });
      navList.appendChild(btn);
    }
    sidebar.appendChild(navList);

    // Recado do Pedro + dica do Jornal do Vale
    const pedroCard = document.createElement('div');
    pedroCard.className = 'vg-status-card shop-pedro-note';
    const marketTip = marketEv && marketEv.headline
      ? `📰 <b>Hoje no Vale:</b> ${marketEv.headline}`
      : '🌾 Sementes fresquinhas da estação e compra na hora no balcão!';
    pedroCard.innerHTML = `
      <div class="vg-status-loc">🧑‍🌾 Pedro, o Comerciante</div>
      <div class="vg-status-meta">${marketTip}</div>
    `;
    sidebar.appendChild(pedroCard);

    const closeShopBtn = document.createElement('button');
    closeShopBtn.type = 'button';
    closeShopBtn.className = 'game-btn secondary vg-resume-btn';
    closeShopBtn.textContent = '← Voltar à Vendinha (ESC)';
    closeShopBtn.addEventListener('click', () => {
      AUDIO.playClick();
      closeModal(true);
    });
    sidebar.appendChild(closeShopBtn);

    const sideHint = document.createElement('div');
    sideHint.className = 'vg-side-hint';
    sideHint.textContent = 'ESC sair • 1–5 trocar seção';
    sidebar.appendChild(sideHint);

    // -------- ÁREA PRINCIPAL DA VENDINHA --------
    const stage = document.createElement('section');
    stage.className = 'vg-stage';

    const tabDef = SHOP_TABS.find((t) => t.id === activeTab) || SHOP_TABS[0];
    const header = document.createElement('div');
    header.className = 'vg-stage-header';
    header.innerHTML = `
      <div class="vg-stage-title">${tabDef.icon} ${tabDef.label}</div>
      <div class="vg-stage-desc">${tabDef.desc}</div>
    `;
    stage.appendChild(header);

    const body = document.createElement('div');
    body.className = 'vg-stage-body';
    stage.appendChild(body);

    // ==================== ABA: COMPRAR ====================
    if (activeTab === 'buy') {
      const icons = { Rancho: '🐄', Despensa: '🧺', Fazenda: '🧑‍🌾', Presentes: '🎁' };
      const allSections = [
        { id: 'seeds', icon: '🌱', short: `Sementes (${season})`, title: `🌱 Sementes de ${season}`, items: getShopSeedIdsForSeason(season) }
      ];
      for (const sec of SHOP_STOCK || []) {
        const items = sec.items.filter((id) => ITEMS[id] && ITEMS[id].buyPrice);
        if (!items.length) continue;
        const ic = icons[sec.title] || '📦';
        allSections.push({ id: sec.title.toLowerCase(), icon: ic, short: sec.title, title: `${ic} ${sec.title}`, items });
      }

      const validCat = runtime.shopCategory === 'all' || allSections.some((s) => s.id === runtime.shopCategory);
      const selectedCat = validCat ? runtime.shopCategory : 'all';
      runtime.shopCategory = selectedCat;

      const filterBar = document.createElement('div');
      filterBar.className = 'vg-segment-group shop-filter-bar';
      const filterOpts = [{ id: 'all', label: '✨ Todos' }].concat(allSections.map((s) => ({ id: s.id, label: `${s.icon} ${s.short}` })));
      for (const opt of filterOpts) {
        const fb = document.createElement('button');
        fb.type = 'button';
        fb.className = `vg-segment-btn${selectedCat === opt.id ? ' active' : ''}`;
        fb.textContent = opt.label;
        fb.addEventListener('click', () => {
          AUDIO.playClick();
          runtime.shopCategory = opt.id;
          openShopModal('buy');
        });
        filterBar.appendChild(fb);
      }
      body.appendChild(filterBar);

      const visibleSections = selectedCat === 'all' ? allSections : allSections.filter((s) => s.id === selectedCat);
      for (const sec of visibleSections) {
        const items = sec.items.filter((id) => ITEMS[id] && ITEMS[id].buyPrice);
        if (!items.length) continue;
        const secLabel = document.createElement('div');
        secLabel.className = 'vg-group-label shop-cat-heading';
        secLabel.textContent = sec.title.toUpperCase();
        body.appendChild(secLabel);

        const grid = document.createElement('div');
        grid.className = 'shop-card-grid';
        for (const itemId of items) grid.appendChild(makeShopBuyCard(itemId));
        body.appendChild(grid);
      }
    }

    // ==================== ABA: ANIMAIS ====================
    else if (activeTab === 'animals') {
      const coop = ranchVacancy('chicken');
      const barn = ranchVacancy('cow');
      const banner = document.createElement('div');
      banner.className = 'shop-info-banner';
      banner.innerHTML = `
        <div class="shop-banner-pills">
          <span class="shop-vac-pill${coop.free > 0 ? ' ok' : ' warn'}">🐔 Galinheiro: <b>${coop.free} vaga${coop.free === 1 ? '' : 's'}</b></span>
          <span class="shop-vac-pill${barn.free > 0 ? ' ok' : ' warn'}">🐄 Estábulo / Celeiro: <b>${barn.free} vaga${barn.free === 1 ? '' : 's'}</b></span>
        </div>
        <div class="shop-banner-tip">
          Construa abrigos na <b>Mesa de Fabricação (C) → Construções</b>. 💞 Casal (macho + fêmea) no mesmo abrigo com <b>3 corações</b> gera filhotes!
        </div>
      `;
      body.appendChild(banner);

      const grid = document.createElement('div');
      grid.className = 'shop-animal-grid';
      for (const species of ['chicken', 'duck', 'cow', 'sheep', 'pig']) {
        const def = ANIMALS[species];
        if (!def || !def.buyPrice) continue;
        const vac = ranchVacancy(species);
        const houseName = def.house === 'coop' ? 'Galinheiro' : 'Estábulo / Celeiro';

        const card = document.createElement('div');
        card.className = 'shop-product-card shop-animal-card';

        const top = document.createElement('div');
        top.className = 'shop-card-top';
        const iconBox = document.createElement('div');
        iconBox.className = 'shop-card-icon shop-animal-emoji';
        iconBox.textContent = def.emoji || '🐾';
        top.appendChild(iconBox);

        const head = document.createElement('div');
        head.className = 'shop-card-head';
        head.innerHTML = `
          <div class="shop-card-title-row">
            <span class="shop-card-name">${def.femaleLabel} / ${def.maleLabel}</span>
            <span class="shop-price-pill">🪙 <span>${def.buyPrice}g</span></span>
          </div>
          <div class="shop-card-desc">${def.shopDesc}</div>
          <div class="shop-meta-chips">
            <span class="shop-meta-chip">📦 Produz: <b>${ITEMS[def.product].name}</b></span>
            <span class="shop-meta-chip${vac.free > 0 ? ' ok' : ' warn'}">${vac.houses ? `🏠 ${houseName}: ${vac.free} vaga${vac.free === 1 ? '' : 's'}` : `⚠️ Construa ${houseName}`}</span>
          </div>
        `;
        top.appendChild(head);
        card.appendChild(top);

        const foot = document.createElement('div');
        foot.className = 'shop-animal-actions';
        for (const [sex, label] of [['F', `♀ Comprar ${def.femaleLabel}`], ['M', `♂ Comprar ${def.maleLabel}`]]) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = `game-btn${sex === 'F' ? ' green' : ' secondary'} shop-buy-btn`;
          b.textContent = `${label} (${def.buyPrice}g)`;
          b.disabled = state.gold < def.buyPrice || vac.free <= 0;
          b.addEventListener('click', () => {
            const res = RANCH.buyAnimal(state, species, sex);
            if (res.ok) {
              AUDIO.playCoin();
              AUDIO.playAnimalSound(species);
              markMpDirty('buy_animal');
              showToast(`${def.emoji} ${res.animal.name} (${RANCH.sexLabel(res.animal)}) foi para o seu abrigo!`);
              renderHud();
              openShopModal('animals');
            } else {
              showToast(res.message);
            }
          });
          foot.appendChild(b);
        }
        card.appendChild(foot);
        grid.appendChild(card);
      }
      body.appendChild(grid);
    }

    // ==================== ABA: MELHORIAS ====================
    else if (activeTab === 'upgrades') {
      const grid = document.createElement('div');
      grid.className = 'shop-upgrade-grid';
      for (const upg of SHOP_UPGRADES) {
        const check = STATE.canPurchaseUpgrade(state, upg.id);
        const owned = check.reason === 'already_owned' || check.reason === 'max_reached';

        const card = document.createElement('div');
        card.className = `shop-product-card shop-upgrade-card${owned ? ' owned' : ''}`;

        const top = document.createElement('div');
        top.className = 'shop-card-top';
        const iconBox = document.createElement('div');
        iconBox.className = 'shop-card-icon shop-animal-emoji';
        iconBox.textContent = upg.id.includes('water') ? '🚿' : upg.id.includes('hoe') ? '⛏️' : upg.id.includes('axe') ? '🪓' : upg.id.includes('pick') ? '⛏️' : '✨';
        top.appendChild(iconBox);

        const head = document.createElement('div');
        head.className = 'shop-card-head';
        const goldOk = state.gold >= upg.costGold;
        const reqChips = [`<span class="shop-meta-chip${goldOk ? ' ok' : ' warn'}">🪙 ${upg.costGold}g</span>`];
        for (const r of upg.costItems) {
          const have = STATE.getItemCount(state, r.id);
          const ok = have >= r.qty;
          reqChips.push(`<span class="shop-meta-chip${ok ? ' ok' : ' warn'}">${ITEMS[r.id].name}: ${have}/${r.qty}</span>`);
        }
        head.innerHTML = `
          <div class="shop-card-title-row">
            <span class="shop-card-name">${upg.name}</span>
          </div>
          <div class="shop-card-desc">${upg.description}</div>
          <div class="shop-meta-chips">${reqChips.join('')}</div>
        `;
        top.appendChild(head);
        card.appendChild(top);

        const foot = document.createElement('div');
        foot.className = 'shop-card-foot';
        const statusTxt = document.createElement('span');
        statusTxt.className = 'shop-card-desc';
        statusTxt.textContent = owned ? 'Melhoria permanente ativa' : (check.ok ? 'Requisitos atendidos!' : 'Faltam ouro ou materiais');
        foot.appendChild(statusTxt);

        if (owned) {
          const done = document.createElement('span');
          done.className = 'shop-done-badge';
          done.textContent = '✔ Adquirido';
          foot.appendChild(done);
        } else {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'game-btn green shop-buy-btn';
          btn.textContent = '⚒️ Melhorar';
          btn.disabled = !check.ok;
          btn.addEventListener('click', () => {
            const res = STATE.purchaseUpgrade(state, upg.id);
            if (res.ok) {
              AUDIO.playFishCatch();
              markMpDirty('upgrade');
              showToast(`${upg.name} adquirido!`);
              renderHud();
              renderHotbar();
              openShopModal('upgrades');
            }
          });
          foot.appendChild(btn);
        }
        card.appendChild(foot);
        grid.appendChild(card);
      }
      body.appendChild(grid);
    }

    // ==================== ABA: VENDER ====================
    else if (activeTab === 'sell') {
      const sellableIndices = [];
      for (let i = 0; i < state.inventory.length; i++) {
        const slot = state.inventory[i];
        if (!slot) continue;
        const def = ITEMS[slot.id];
        if (!def || !def.sellPrice || def.category === 'tool') continue;
        sellableIndices.push(i);
      }

      if (!sellableIndices.length) {
        const empty = document.createElement('div');
        empty.className = 'shop-empty-state';
        empty.innerHTML = `
          <div class="shop-empty-icon">🧺</div>
          <div class="shop-empty-title">Nenhum item vendável na mochila</div>
          <div class="shop-empty-desc">Traga colheitas, ovos, leite, lã, peixes ou cristais na mochila para vender na hora ao Pedro.</div>
        `;
        body.appendChild(empty);
      } else {
        const bar = document.createElement('div');
        bar.className = 'shop-sell-bar';
        const infoTxt = document.createElement('div');
        infoTxt.innerHTML = `<div class="vg-setting-title">💰 ${sellSummary.slots} lote${sellSummary.slots === 1 ? '' : 's'} pronto${sellSummary.slots === 1 ? '' : 's'} para venda</div><div class="vg-setting-desc">Valor total imediato no balcão: <b>${sellSummary.totalGold}g</b></div>`;
        const sellAllBtn = document.createElement('button');
        sellAllBtn.type = 'button';
        sellAllBtn.className = 'game-btn green';
        sellAllBtn.textContent = `💰 Vender Tudo (+${sellSummary.totalGold}g)`;
        sellAllBtn.addEventListener('click', () => {
          let earned = 0;
          let soldCount = 0;
          for (let i = 0; i < state.inventory.length; i++) {
            const sl = state.inventory[i];
            if (!sl) continue;
            const d = ITEMS[sl.id];
            if (!d || !d.sellPrice || d.category === 'tool') continue;
            const res = STATE.sellSlotDirect(state, i, sl.qty);
            if (res.ok) {
              earned += res.total || 0;
              soldCount++;
            }
          }
          if (soldCount > 0) {
            AUDIO.playCoin();
            showToast(`💰 Vendidos ${soldCount} lote(s) por +${earned}g!`);
            renderHud();
            renderHotbar();
            openShopModal('sell');
          }
        });
        bar.appendChild(infoTxt);
        bar.appendChild(sellAllBtn);
        body.appendChild(bar);

        const grid = document.createElement('div');
        grid.className = 'shop-card-grid';
        for (const i of sellableIndices) {
          const slot = state.inventory[i];
          const def = ITEMS[slot.id];
          const unitPrice = STATE.getEffectiveSellPrice(state, slot.id, slot.quality || 0);
          const totalPrice = unitPrice * slot.qty;

          const card = document.createElement('div');
          card.className = 'shop-product-card';

          const top = document.createElement('div');
          top.className = 'shop-card-top';
          const iconBox = document.createElement('div');
          iconBox.className = 'shop-card-icon';
          SPRITES.renderItemToElement(slot.id, iconBox, 36);
          top.appendChild(iconBox);

          const head = document.createElement('div');
          head.className = 'shop-card-head';
          head.innerHTML = `
            <div class="shop-card-title-row">
              <span class="shop-card-name">${def.name}${slot.quality > 0 ? ' ★' : ''}</span>
              <span class="shop-owned-pill">x${slot.qty}</span>
            </div>
            <div class="shop-card-desc">${unitPrice}g por unidade${marketBoostTag(slot.id)}</div>
          `;
          top.appendChild(head);
          card.appendChild(top);

          const foot = document.createElement('div');
          foot.className = 'shop-card-foot';
          const priceTag = document.createElement('div');
          priceTag.className = 'shop-price-pill';
          priceTag.innerHTML = `🪙 <span>+${totalPrice}g</span>`;
          foot.appendChild(priceTag);

          const actions = document.createElement('div');
          actions.className = 'shop-card-actions';

          if (slot.qty > 1) {
            const btnOne = document.createElement('button');
            btnOne.type = 'button';
            btnOne.className = 'game-btn secondary shop-buy-btn';
            btnOne.textContent = `1x (${unitPrice}g)`;
            btnOne.addEventListener('click', () => {
              const res = STATE.sellSlotDirect(state, i, 1);
              if (res.ok) {
                AUDIO.playCoin();
                renderHud();
                renderHotbar();
                openShopModal('sell');
              }
            });
            actions.appendChild(btnOne);
          }

          const btnAll = document.createElement('button');
          btnAll.type = 'button';
          btnAll.className = 'game-btn green shop-buy-btn';
          btnAll.textContent = slot.qty > 1 ? `Tudo (${totalPrice}g)` : `Vender (${totalPrice}g)`;
          btnAll.addEventListener('click', () => {
            const res = STATE.sellSlotDirect(state, i, slot.qty);
            if (res.ok) {
              AUDIO.playCoin();
              renderHud();
              renderHotbar();
              openShopModal('sell');
            }
          });
          actions.appendChild(btnAll);

          foot.appendChild(actions);
          card.appendChild(foot);
          grid.appendChild(card);
        }
        body.appendChild(grid);
      }
    }

    // ==================== ABA: FAZENDEIROS ====================
    else if (activeTab === 'helpers') {
      const helpersList = STATE.ensureHelpers ? STATE.ensureHelpers(state) : (state.helpers || []);
      const seedsInfo = countSeasonalSeeds();
      const banner = document.createElement('div');
      banner.className = 'shop-info-banner';
      banner.innerHTML = `
        <div class="shop-banner-pills">
          <span class="shop-vac-pill ok">🧑‍🌾 Equipe ativa: <b>${helpersList.length}/${(FARM_HELPERS || []).length}</b></span>
          <span class="shop-vac-pill${seedsInfo.total > 0 ? ' ok' : ' warn'}">🌱 Sementes de ${seedsInfo.season}: <b>${seedsInfo.total}</b> (Baú: ${seedsInfo.storageQty} • Mochila: ${seedsInfo.bagQty})</span>
        </div>
        <div class="shop-banner-tip">
          Fazendeiros caminham pela lavoura em <b>ritmo calmo</b>: colhem automaticamente plantas prontas e plantam sementes da estação nos canteiros vazios (buscam primeiro no <b>Baú da Casa</b>, depois na <b>Mochila</b>). Fale com eles na fazenda com <b>E</b> para pausar ou trocar o destino da colheita!
        </div>
      `;
      body.appendChild(banner);

      const grid = document.createElement('div');
      grid.className = 'shop-upgrade-grid';
      for (const def of (FARM_HELPERS || [])) {
        const hired = helpersList.find((h) => h.id === def.id);
        const card = document.createElement('div');
        card.className = `shop-product-card shop-upgrade-card${hired ? ' owned' : ''}`;

        const top = document.createElement('div');
        top.className = 'shop-card-top';
        const iconBox = document.createElement('div');
        iconBox.className = 'shop-card-icon shop-animal-emoji';
        iconBox.textContent = '🧑‍🌾';
        iconBox.style.borderColor = def.shirtColor;
        top.appendChild(iconBox);

        const head = document.createElement('div');
        head.className = 'shop-card-head';
        const paceLabel = def.harvestTime >= 3.3 ? 'Ritmo bem calmo' : def.harvestTime >= 2.9 ? 'Ritmo tranquilo' : 'Ritmo firme';
        const chips = hired
          ? [
              `<span class="shop-meta-chip ok">${hired.active ? '🟢 Trabalhando' : '⏸️ Pausado'}</span>`,
              `<span class="shop-meta-chip">🌾 Colheu hoje: <b>${hired.harvestedToday || 0}</b></span>`,
              `<span class="shop-meta-chip">🌱 Plantou hoje: <b>${hired.plantedToday || 0}</b></span>`,
              `<span class="shop-meta-chip">${hired.delivery === 'storage' ? '🏠 Entrega: Baú' : '📦 Entrega: Caixa'}</span>`
            ]
          : [
              `<span class="shop-meta-chip${state.gold >= def.cost ? ' ok' : ' warn'}">🪙 ${def.cost}g (pagamento único)</span>`,
              `<span class="shop-meta-chip">🚶 ${paceLabel}</span>`,
              `<span class="shop-meta-chip">🌾 Colhe e 🌱 Planta</span>`
            ];
        head.innerHTML = `
          <div class="shop-card-title-row">
            <span class="shop-card-name">${def.name}</span>
            ${hired ? '<span class="shop-done-badge">✔ Contratado</span>' : `<span class="shop-price-pill">🪙 <span>${def.cost}g</span></span>`}
          </div>
          <div class="shop-card-desc">${def.bio}</div>
          <div class="shop-meta-chips">${chips.join('')}</div>
        `;
        top.appendChild(head);
        card.appendChild(top);

        const foot = document.createElement('div');
        foot.className = 'shop-card-foot';
        if (!hired) {
          const statusTxt = document.createElement('span');
          statusTxt.className = 'shop-card-desc';
          statusTxt.textContent = state.gold >= def.cost ? 'Pronto para começar hoje!' : `Faltam ${def.cost - state.gold}g`;
          foot.appendChild(statusTxt);

          const hireBtn = document.createElement('button');
          hireBtn.type = 'button';
          hireBtn.className = 'game-btn green shop-buy-btn';
          hireBtn.textContent = `🤝 Contratar (${def.cost}g)`;
          hireBtn.disabled = state.gold < def.cost;
          hireBtn.addEventListener('click', () => {
            const res = STATE.hireHelper(state, def.id);
            if (res.ok) {
              AUDIO.playFishCatch();
              showToast(`🧑‍🌾 ${def.name} foi contratado e já está indo para a lavoura!`);
              saveGame(true);
              markMpDirty('hire_helper');
              renderHud();
              openShopModal('helpers');
            } else {
              showToast(res.message || 'Não foi possível contratar.');
            }
          });
          foot.appendChild(hireBtn);
        } else {
          const actions = document.createElement('div');
          actions.className = 'shop-card-actions';

          const pauseBtn = document.createElement('button');
          pauseBtn.type = 'button';
          pauseBtn.className = `game-btn ${hired.active ? 'secondary' : 'green'} shop-buy-btn`;
          pauseBtn.textContent = hired.active ? '⏸️ Pausar' : '▶️ Trabalhar';
          pauseBtn.addEventListener('click', () => {
            AUDIO.playClick();
            STATE.toggleHelperActive(state, hired.id);
            if (runtime.helperNav) delete runtime.helperNav[hired.id];
            openShopModal('helpers');
          });
          actions.appendChild(pauseBtn);

          const delivBtn = document.createElement('button');
          delivBtn.type = 'button';
          delivBtn.className = 'game-btn secondary shop-buy-btn';
          delivBtn.textContent = hired.delivery === 'storage' ? '🏠 Entrega: Baú' : '📦 Entrega: Caixa';
          delivBtn.addEventListener('click', () => {
            AUDIO.playClick();
            STATE.setHelperDelivery(state, hired.id, hired.delivery === 'storage' ? 'shipping' : 'storage');
            openShopModal('helpers');
          });
          actions.appendChild(delivBtn);

          foot.appendChild(actions);
        }
        card.appendChild(foot);
        grid.appendChild(card);
      }
      body.appendChild(grid);
    }

    shell.appendChild(sidebar);
    shell.appendChild(stage);
    elModalContent.appendChild(shell);
  }

  function openHelperModal(helperId) {
    const list = STATE.ensureHelpers ? STATE.ensureHelpers(state) : (state.helpers || []);
    const h = list.find((it) => it.id === helperId);
    if (!h) return;
    const def = (FARM_HELPERS || []).find((d) => d.id === h.id) || { role: 'Ajudante de Lavoura', bio: '' };
    const seedsInfo = countSeasonalSeeds();

    openModal('helper', `🧑‍🌾 ${h.name} — ${def.role}`);

    const card = document.createElement('div');
    card.className = 'shop-info-banner';
    card.innerHTML = `
      <div class="shop-banner-pills">
        <span class="shop-vac-pill${h.active ? ' ok' : ' warn'}">${h.active ? '🟢 Trabalhando' : '⏸️ Pausado'}</span>
        <span class="shop-vac-pill ok">📋 ${h.activity || 'Aguardando lavoura'}</span>
        <span class="shop-vac-pill${seedsInfo.total > 0 ? ' ok' : ' warn'}">🌱 Sementes (${seedsInfo.season}): <b>${seedsInfo.total}</b></span>
      </div>
      <div class="shop-banner-tip">${def.bio}</div>
    `;
    elModalContent.appendChild(card);

    const stats = document.createElement('div');
    stats.className = 'help-card';
    stats.innerHTML = `
      <h3>📊 Produção de ${h.name}</h3>
      • <b>Colheita hoje:</b> ${h.harvestedToday || 0} item(ns) (total: ${h.totalHarvested || 0})<br>
      • <b>Plantio hoje:</b> ${h.plantedToday || 0} semente(s) (total: ${h.totalPlanted || 0})<br>
      • <b>Destino das colheitas:</b> ${h.delivery === 'storage' ? '🏠 Baú da Casa (se encher, vai para a Caixa de Entregas)' : '📦 Caixa de Entregas (vende ao amanhecer)'}<br>
      • <b>Sementes para plantar:</b> busca automaticamente no <b>Baú da Casa</b> (${seedsInfo.storageQty}) e depois na <b>Mochila</b> (${seedsInfo.bagQty}).
    `;
    elModalContent.appendChild(stats);

    const controls = document.createElement('div');
    controls.className = 'shop-card-actions';
    controls.style.marginTop = '12px';

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = `game-btn ${h.active ? 'secondary' : 'green'}`;
    toggleBtn.textContent = h.active ? '⏸️ Pausar Trabalho' : '▶️ Retomar Trabalho';
    toggleBtn.addEventListener('click', () => {
      AUDIO.playClick();
      STATE.toggleHelperActive(state, h.id);
      if (runtime.helperNav) delete runtime.helperNav[h.id];
      showToast(h.active ? `🧑‍🌾 ${h.name} voltou para a lavoura!` : `🧑‍🌾 ${h.name} está descansando.`);
      openHelperModal(h.id);
    });
    controls.appendChild(toggleBtn);

    const deliveryBtn = document.createElement('button');
    deliveryBtn.type = 'button';
    deliveryBtn.className = 'game-btn secondary';
    deliveryBtn.textContent = h.delivery === 'storage' ? '📦 Mudar entrega para Caixa de Entregas' : '🏠 Mudar entrega para Baú da Casa';
    deliveryBtn.addEventListener('click', () => {
      AUDIO.playClick();
      const nextMode = h.delivery === 'storage' ? 'shipping' : 'storage';
      STATE.setHelperDelivery(state, h.id, nextMode);
      showToast(nextMode === 'storage'
        ? `🏠 ${h.name} agora guarda as colheitas no Baú da Casa.`
        : `📦 ${h.name} agora leva as colheitas para a Caixa de Entregas.`);
      openHelperModal(h.id);
    });
    controls.appendChild(deliveryBtn);

    elModalContent.appendChild(controls);

    elModalFooter.classList.remove('hidden');
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'game-btn green';
    closeBtn.textContent = 'Fechar';
    closeBtn.addEventListener('click', () => closeModal(true));
    elModalFooter.appendChild(closeBtn);
  }

  function materialsText(items) {
    return items
      .map((ing) => {
        const have = STATE.getIngredientCount(state, ing.id);
        const ok = have >= ing.qty;
        const anyOf = DATA.INGREDIENT_GROUPS && DATA.INGREDIENT_GROUPS[ing.id] && DATA.INGREDIENT_GROUPS[ing.id].length > 1;
        return `<span class="${ok ? 'mat-ok' : 'mat-missing'}">${ITEMS[ing.id].name}${anyOf ? ' (qualquer)' : ''}: ${have}/${ing.qty}</span>`;
      })
      .join(' • ');
  }

  function openCraftModal(tab = runtime.craftTab || 'items') {
    runtime.craftTab = tab;
    openModal('craft', 'Mesa de Fabricação');
    elModalContent.appendChild(makeTabs([
      ['items', 'Itens'],
      ['buildings', '🏠 Construções']
    ], tab, (id) => openCraftModal(id)));

    const list = document.createElement('div');
    list.className = 'shop-list';

    if (tab === 'buildings') {
      const intro = document.createElement('div');
      intro.className = 'help-card';
      intro.innerHTML = `Junte <b>madeira</b> (machado nas árvores), <b>pedra</b> e <b>fibra</b>, pague a obra e receba o <b>kit</b>.<br>
        Selecione o kit na barra, mire no chão da fazenda e clique com o <b>botão direito</b>: verde = cabe, vermelho = bloqueado. A porta fica virada para você.`;
      elModalContent.appendChild(intro);
      for (const def of Object.values(RANCH_BUILDINGS)) {
        const check = RANCH.canAffordConstruction(state, def.id);
        const built = ((state.ranch && state.ranch.buildings) || []).filter((b) => b.type === def.id).length;
        const kits = STATE.getItemCount(state, def.kitId);
        const row = document.createElement('div');
        row.className = 'shop-row';
        const info = document.createElement('div');
        info.className = 'shop-row-info';
        const iconBox = document.createElement('div');
        iconBox.className = 'shop-icon-box';
        SPRITES.renderItemToElement(def.kitId, iconBox, 30);
        info.appendChild(iconBox);
        const goldOk = state.gold >= def.cost.gold;
        const textWrap = document.createElement('div');
        textWrap.innerHTML = `<div class="shop-name">${def.name} <span class="shop-have">(${def.size[0]}x${def.size[1]} • ${def.capacity} animais${built ? ` • construídos: ${built}` : ''}${kits ? ` • kits: ${kits}` : ''})</span></div>
          <div class="shop-desc">${def.desc}<br><b>Custo:</b> <span class="${goldOk ? 'mat-ok' : 'mat-missing'}">${def.cost.gold}g</span> • ${materialsText(def.cost.items)}</div>`;
        info.appendChild(textWrap);
        row.appendChild(info);
        const btn = document.createElement('button');
        btn.className = 'game-btn green';
        btn.textContent = 'Fazer kit';
        btn.disabled = !check.ok;
        btn.title = check.ok ? '' : check.message;
        btn.addEventListener('click', () => {
          const res = RANCH.craftBuildingKit(state, def.id);
          if (res.ok) {
            AUDIO.playFishCatch();
            showToast(`🔨 Kit ${res.name} pronto! Selecione na barra e mire no chão para construir.`);
            renderHud();
            renderHotbar();
            openCraftModal('buildings');
          } else {
            showToast(res.message);
          }
        });
        row.appendChild(btn);
        list.appendChild(row);
      }
      elModalContent.appendChild(list);
      return;
    }

    for (const recipe of CRAFTING_RECIPES) {
      const outDef = ITEMS[recipe.outputId];
      const canCraft = recipe.ingredients.every((ing) => STATE.getItemCount(state, ing.id) >= ing.qty);

      const row = document.createElement('div');
      row.className = 'shop-row';

      const info = document.createElement('div');
      info.className = 'shop-row-info';
      const iconBox = document.createElement('div');
      iconBox.className = 'shop-icon-box';
      SPRITES.renderItemToElement(recipe.outputId, iconBox, 30);
      info.appendChild(iconBox);

      const textWrap = document.createElement('div');
      textWrap.innerHTML = `<div class="shop-name">${outDef.name} (x${recipe.outputQty})</div><div class="shop-desc">${outDef.description}<br><b>Materiais:</b> ${materialsText(recipe.ingredients)}</div>`;
      info.appendChild(textWrap);
      row.appendChild(info);

      const btn = document.createElement('button');
      btn.className = 'game-btn green';
      btn.textContent = 'Fabricar';
      btn.disabled = !canCraft;
      btn.addEventListener('click', () => {
        const res = STATE.craftRecipe(state, recipe.id);
        if (res.ok) {
          AUDIO.playHarvest();
          showToast(`Fabricado: ${res.qty}x ${outDef.name}!`);
          renderHotbar();
          openCraftModal('items');
        } else {
          showToast(res.message);
        }
      });
      row.appendChild(btn);
      list.appendChild(row);
    }

    elModalContent.appendChild(list);
  }

  function openShippingModal() {
    openModal('shipping', 'Caixa de Entregas (Venda Noturna)');
    const intro = document.createElement('p');
    intro.style.margin = '0';
    intro.style.fontSize = '13px';
    intro.textContent = 'Itens colocados aqui são vendidos automaticamente ao dormir e rendem ouro na manhã seguinte.';
    elModalContent.appendChild(intro);

    if (CART && state.cart) {
      const cStats = CART.getCargoStats(state);
      if (cStats.totalQty > 0) {
        const nearBin = CART.isCartNearShippingBin(state);
        const cartRow = document.createElement('div');
        cartRow.className = 'shop-row';
        const info = document.createElement('div');
        info.className = 'shop-row-info';
        const icon = document.createElement('div');
        icon.className = 'shop-icon-box shop-emoji';
        icon.textContent = '🛒';
        info.appendChild(icon);
        const textWrap = document.createElement('div');
        const valueNote = cStats.shippableQty > 0 ? `${cStats.shippableQty} vendável(is) (${cStats.totalGold}g ao amanhecer)` : 'nenhum item vendável';
        textWrap.innerHTML = `<div class="shop-name">Carga na Carroça (${cStats.slotsUsed}/${CART.CARGO_SLOTS} espaços)</div>
          <div class="shop-desc">${cStats.totalQty} item(ns) na caçamba • ${valueNote}${nearBin ? '' : '<br>Leve a carroça para perto da Caixa de Entregas para descarregar.'}</div>`;
        info.appendChild(textWrap);
        cartRow.appendChild(info);
        if (cStats.shippableQty > 0) {
          const shipBtn = document.createElement('button');
          shipBtn.className = 'game-btn green';
          shipBtn.textContent = `Descarregar (+${cStats.totalGold}g)`;
          shipBtn.disabled = !nearBin;
          shipBtn.title = nearBin ? '' : 'Aproxime a carroça da Caixa de Entregas';
          shipBtn.addEventListener('click', () => {
            const res = deliverCartToShippingBin(VX + 10, VY + 7);
            if (res.ok) openShippingModal();
            else if (res.message) showToast(res.message);
          });
          cartRow.appendChild(shipBtn);
        }
        elModalContent.appendChild(cartRow);
      }
    }

    if (state.shippingBin.length > 0) {
      let total = 0;
      const box = document.createElement('div');
      box.className = 'help-card';
      const lines = state.shippingBin.map((e) => {
        const sub = e.qty * e.unitPrice;
        total += sub;
        return `${e.qty}x ${ITEMS[e.id].name}${e.quality > 0 ? ' ★' : ''} (${sub}g)`;
      });
      box.innerHTML = `<h3>Na caixa hoje (${total}g previstos):</h3>${lines.join(' • ')}`;
      elModalContent.appendChild(box);
    }

    const list = document.createElement('div');
    list.className = 'shop-list';
    for (let i = 0; i < state.inventory.length; i++) {
      const slot = state.inventory[i];
      if (!slot) continue;
      const def = ITEMS[slot.id];
      if (!def || !def.sellPrice || def.category === 'tool') continue;
      const unitPrice = STATE.getEffectiveSellPrice(state, slot.id, slot.quality || 0);

      const row = document.createElement('div');
      row.className = 'shop-row';
      const info = document.createElement('div');
      info.className = 'shop-row-info';
      const iconBox = document.createElement('div');
      iconBox.className = 'shop-icon-box';
      SPRITES.renderItemToElement(slot.id, iconBox, 28);
      info.appendChild(iconBox);
      const textWrap = document.createElement('div');
      textWrap.innerHTML = `<div class="shop-name">${def.name}${slot.quality > 0 ? ' ★' : ''} (x${slot.qty})</div><div class="shop-desc">${unitPrice * slot.qty}g ao amanhecer${marketBoostTag(slot.id)}</div>`;
      info.appendChild(textWrap);
      row.appendChild(info);

      const btn = document.createElement('button');
      btn.className = 'game-btn';
      btn.textContent = 'Enviar';
      btn.addEventListener('click', () => {
        const res = STATE.shipSlot(state, i);
        if (res.ok) {
          AUDIO.playCoin();
          markMpDirty('ship');
          renderHotbar();
          openShippingModal();
        }
      });
      row.appendChild(btn);
      list.appendChild(row);
    }
    elModalContent.appendChild(list);
  }

  function openJournalModal() {
    openModal('journal', 'Diário do Fazendeiro');
    const season = STATE.getSeasonName(state);

    const statsCard = document.createElement('div');
    statsCard.className = 'help-card';
    statsCard.innerHTML = `
      <h3>Resumo da Fazenda</h3>
      <b>Ano ${state.year} — ${season}, Dia ${state.dayOfSeason} de ${DAYS_PER_SEASON}</b><br>
      Dias jogados: <b>${state.stats.daysPlayed}</b> • Colheitas: <b>${state.stats.cropsHarvested}</b> • Peixes pescados: <b>${state.stats.fishCaught}</b><br>
      Ouro acumulado na vida: <b>${state.totalGoldEarned}g</b>
    `;
    elModalContent.appendChild(statsCard);

    const npcTitle = document.createElement('h3');
    npcTitle.style.margin = '4px 0 0';
    npcTitle.textContent = 'Moradores do Vale';
    elModalContent.appendChild(npcTitle);

    const npcList = document.createElement('div');
    npcList.className = 'shop-list';
    for (const npc of Object.values(NPCS)) {
      const rel = state.relationships[npc.id] || { points: 0 };
      const hearts = Math.floor(rel.points / 100);
      const heartStr = '❤️'.repeat(hearts) + '🤍'.repeat(5 - hearts);
      const loved = npc.lovedGifts.map((id) => ITEMS[id].name).join(', ');

      const row = document.createElement('div');
      row.className = 'shop-row';
      row.innerHTML = `<div><div class="shop-name">${npc.name} — ${npc.role}</div><div class="shop-desc">${heartStr}<br>Adora: ${loved}</div></div>`;
      npcList.appendChild(row);
    }
    elModalContent.appendChild(npcList);

    elModalFooter.classList.remove('hidden');
    const saveHint = document.createElement('div');
    saveHint.className = 'shop-desc';
    saveHint.style.flex = '1';
    saveHint.textContent = '💾 Para salvar, use a escrivaninha ou durma na cama, dentro de casa.';

    const resetBtn = document.createElement('button');
    resetBtn.className = 'game-btn danger';
    resetBtn.textContent = 'Reiniciar Fazenda';
    resetBtn.addEventListener('click', () => {
      if (resetBtn.dataset.confirm !== '1') {
        resetBtn.dataset.confirm = '1';
        resetBtn.textContent = 'Confirmar Novo Jogo?';
        return;
      }
      dismountHorse(true);
      releaseCart(true);
      state = withCart(STATE.createNewGameState());
      runtime.helperNav = {};
      saveGame(true);
      closeModal();
      renderHud();
      renderHotbar();
      showToast('Nova jornada iniciada em Vale Dourado!');
    });

    elModalFooter.appendChild(saveHint);
    elModalFooter.appendChild(resetBtn);
  }

  function openStudioModal(initialId = 'farmer') {
    const ASSETS3D = root.ValeDourado.ASSETS3D;
    const R3D = root.ValeDourado.RENDERER3D;
    if (!ASSETS3D || !R3D) return;

    openModal('studio', '🎲 Estúdio 3D 360° — Metodologia V2Fun');
    const specs = ASSETS3D.ASSET_SPECS;
    let currentSpec = specs.find((s) => s.id === initialId) || specs[0];
    const editableBlocks = { ...currentSpec.blocks };

    const topRow = document.createElement('div');
    topRow.style.display = 'flex';
    topRow.style.gap = '8px';
    topRow.style.alignItems = 'center';

    const assetSel = document.createElement('select');
    assetSel.className = 'studio-select';
    for (const sp of specs) {
      const opt = document.createElement('option');
      opt.value = sp.id;
      opt.textContent = `[${sp.category}] ${sp.name}`;
      if (sp.id === currentSpec.id) opt.selected = true;
      assetSel.appendChild(opt);
    }
    assetSel.addEventListener('change', () => openStudioModal(assetSel.value));
    topRow.appendChild(assetSel);
    elModalContent.appendChild(topRow);

    const layout = document.createElement('div');
    layout.className = 'studio-layout';

    // Coluna esquerda: Mesa Giratória 360° Isolada + Iteração Controlada de 1 Variável
    const vpBox = document.createElement('div');
    vpBox.className = 'studio-viewport-box';
    const stCanvas = document.createElement('canvas');
    stCanvas.width = 480;
    stCanvas.height = 400;
    stCanvas.className = 'studio-canvas';
    vpBox.appendChild(stCanvas);

    const ctrls = document.createElement('div');
    ctrls.className = 'studio-controls';
    ctrls.innerHTML = `
      <div><b>Inspeção 360° Isolada</b> (arraste para girar • scroll zoom)</div>
      <label>Teste Controlado PBR (1 variável por vez):
        <select id="studio-mat-override" class="studio-select" style="margin-top:3px;">
          <option value="default">PBR Original do Ativo</option>
          <option value="matte">Cerâmica / Plástico Fosco (Rough 0.86)</option>
          <option value="steel">Aço Escovado Metálico (Metal 0.88)</option>
          <option value="copper">Cobre Polido (Metal 0.90 / Rough 0.22)</option>
        </select>
      </label>
      <label style="display:flex;align-items:center;gap:6px;">
        Luz Solar 360°: <input id="studio-sun-slider" type="range" min="0" max="628" value="85" style="flex:1;" />
      </label>
    `;
    vpBox.appendChild(ctrls);
    layout.appendChild(vpBox);

    // Coluna direita: Fórmula de 5 Blocos V2Fun
    const specCol = document.createElement('div');
    specCol.className = 'studio-spec-list';
    const blockLabels = [
      ['subject', '1. Objeto Único Isolado (Primary Subject)'],
      ['geometry', '2. Geometria Definidora & Silhueta / A-Pose'],
      ['proportions', '3. Vocabulário de Proporções & Escala'],
      ['materials', '4. Materiais PBR & Acabamento de Superfície'],
      ['style', '5. Direção de Estilo & Exclusões']
    ];
    for (const [key, title] of blockLabels) {
      const row = document.createElement('div');
      row.className = 'studio-block-row';
      const lbl = document.createElement('label');
      lbl.textContent = title;
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.value = editableBlocks[key];
      inp.addEventListener('input', () => { editableBlocks[key] = inp.value; });
      row.appendChild(lbl);
      row.appendChild(inp);
      specCol.appendChild(row);
    }
    layout.appendChild(specCol);
    elModalContent.appendChild(layout);

    const turntable = R3D.createStudioTurntableRenderer ? R3D.createStudioTurntableRenderer(stCanvas) : null;
    runtime.studioState = {
      turntable,
      assetId: currentSpec.id,
      yaw: 0.45,
      pitch: -0.32,
      dist: 2.8,
      autoSpin: true,
      sunAzimuth: 0.85,
      matOverride: null
    };

    // Eventos de rotação 360° na mesa giratória
    let dragging = false, lx = 0, ly = 0;
    stCanvas.addEventListener('mousedown', (e) => {
      dragging = true; lx = e.clientX; ly = e.clientY;
      if (runtime.studioState) runtime.studioState.autoSpin = false;
    });
    window.addEventListener('mousemove', (e) => {
      if (!dragging || !runtime.studioState) return;
      runtime.studioState.yaw += (e.clientX - lx) * 0.012;
      runtime.studioState.pitch = Math.max(-1.1, Math.min(0.4, runtime.studioState.pitch - (e.clientY - ly) * 0.01));
      lx = e.clientX; ly = e.clientY;
    });
    window.addEventListener('mouseup', () => { dragging = false; });
    stCanvas.addEventListener('wheel', (e) => {
      if (!runtime.studioState) return;
      e.preventDefault();
      runtime.studioState.dist = Math.max(1.5, Math.min(5.5, runtime.studioState.dist + (e.deltaY > 0 ? 0.25 : -0.25)));
    }, { passive: false });

    const matSel = ctrls.querySelector('#studio-mat-override');
    const sunSl = ctrls.querySelector('#studio-sun-slider');
    if (matSel) {
      matSel.addEventListener('change', () => {
        if (!runtime.studioState) return;
        const map = {
          default: null,
          matte: { roughness: 0.86, metallic: 0.0 },
          steel: { roughness: 0.26, metallic: 0.88 },
          copper: { roughness: 0.22, metallic: 0.90 }
        };
        runtime.studioState.matOverride = map[matSel.value] || null;
      });
    }
    if (sunSl) {
      sunSl.addEventListener('input', () => {
        if (runtime.studioState) runtime.studioState.sunAzimuth = Number(sunSl.value) / 100;
      });
    }

    elModalFooter.classList.remove('hidden');
    const copyBtn = document.createElement('button');
    copyBtn.className = 'game-btn secondary';
    copyBtn.textContent = '📋 Copiar Prompt 5 Blocos';
    copyBtn.addEventListener('click', () => {
      const txt = ASSETS3D.composeV2FunPrompt({ blocks: editableBlocks });
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(() => showToast('Prompt estruturado V2Fun copiado!'));
      } else {
        showToast(txt);
      }
    });

    const glbBtn = document.createElement('button');
    glbBtn.className = 'game-btn green';
    glbBtn.textContent = '⬇️ Exportar Modelo .GLB';
    glbBtn.addEventListener('click', () => {
      const verts = R3D.getIsolatedAssetVerts(currentSpec.id);
      const glbBuf = ASSETS3D.exportMeshToGLB(
        verts,
        currentSpec.id,
        runtime.studioState ? runtime.studioState.matOverride : null
      );
      if (!glbBuf) return;
      const blob = new Blob([glbBuf], { type: 'model/gltf-binary' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${currentSpec.id}.glb`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      AUDIO.playHarvest();
      showToast(`Arquivo ${currentSpec.id}.glb exportado com materiais PBR!`);
    });

    elModalFooter.appendChild(copyBtn);
    elModalFooter.appendChild(glbBtn);
  }

  function openHelpModal() {
    openModal('help', 'Guia Rápido — Modo 1ª Pessoa (Estilo Minecraft)');
    elModalContent.innerHTML = `
      <div class="help-grid">
        <div class="help-card">
          <h3>Controles em 1ª Pessoa</h3>
          <kbd>Mouse</kbd>: Olhar livre <b>360°</b> (cursor capturado em jogo)<br>
          <kbd>ESC</kbd>: Liberar cursor e abrir <b>Menu de Pausa / Sensibilidade</b><br>
          <kbd>W A S D</kbd>: Andar • <kbd>Shift</kbd>: Correr • <kbd>Espaço</kbd>: Pular<br>
          🌊 Rios e lagos: entre na água e atravesse nadando (mais devagar)<br>
          <kbd>Clique Esquerdo</kbd>: Usar ferramenta / quebrar árvore ou pedra (segure p/ repetir)<br>
          <kbd>Clique Direito</kbd> ou <kbd>E</kbd>: Interagir, colher, plantar semente, comer ou conversar<br>
          <kbd>Scroll</kbd> ou <kbd>1</kbd>–<kbd>9</kbd>, <kbd>0</kbd>: Trocar item na mão • <kbd>F5</kbd>: Alternar visão<br>
          <kbd>I</kbd>: Mochila • <kbd>C</kbd>: Fabricar • <kbd>Tab</kbd>: Diário • <kbd>G</kbd>: Estúdio 3D<br>
          <kbd>J</kbd>: Jornal do Vale • <kbd>P</kbd>: Modo Foto (cartão-postal)
        </div>
        <div class="help-card">
          <h3>🛒 Carroça de Mão &amp; Carga</h3>
          Fica na frente da casa, ao lado da <b>Caixa de Entregas</b>.<br>
          <kbd>E</kbd> nos <b>varais</b> (frente): Segurar / soltar • <kbd>W</kbd>/<kbd>S</kbd>: Empurrar/Puxar • <kbd>Mouse</kbd>: Virar.<br>
          <kbd>Clique Esquerdo</kbd> com item na mão na carroça: Guardar direto na caçamba.<br>
          <kbd>F</kbd> (ou <kbd>E</kbd> na lateral/traseira): Abrir <b>Caçamba (6 espaços)</b>.<br>
          Leve a carroça carregada até a <b>Caixa de Entregas</b> e aperte <kbd>F</kbd> ou <kbd>E</kbd> para descarregar tudo de uma vez!
        </div>
        <div class="help-card">
          <h3>🐎 Cavalo (Alazão)</h3>
          Fica esperando na fazenda, pronto para cavalgar e puxar a carroça!<br>
          <kbd>E</kbd> perto do cavalo: <b>Montar / Desmontar</b>.<br>
          <kbd>W A S D</kbd>: Cavalgar • <kbd>Shift</kbd>: <b>Galopar</b> • <kbd>Espaço</kbd>: Pular.<br>
          <kbd>R</kbd> (ou <kbd>E</kbd> na carroça montado): <b>Atrelar / Desatrelar</b> a carroça ao cavalo.<br>
          Com a carroça atrelada, encoste na <b>Caixa de Entregas</b> e aperte <kbd>F</kbd> para descarregar sem descer!
        </div>
        <div class="help-card">
          <h3>Como Começar</h3>
          1. Equipe a <b>Enxada (1)</b>, mire na terra marrom e clique com o <b>Botão Esquerdo</b>.<br>
          2. Selecione as <b>Sementes (7)</b> e plante na terra arada.<br>
          3. Regue todos os dias com o <b>Regador (2)</b> (encha mirando no poço ou lagoa).<br>
          4. Colha com <b>Botão Direito / E</b> e envie na <b>Caixa de Entregas</b> ao lado da casa!<br>
          5. Mire na <b>porta da casa</b> e interaja para dormir e avançar o dia.
        </div>
        <div class="help-card">
          <h3>Dicas do Vale</h3>
          • Atravesse a ponte a leste para visitar o <b>Armazém do Pedro</b>.<br>
          • Pesque mirando na água com a <b>Vara de Pesca (6)</b>.<br>
          • Cada estação dura <b>10 dias</b> — fique atento às sementes da estação!<br>
          • <b>Aspersores</b> regam automaticamente a área 3x3 em volta (8 blocos) toda manhã.<br>
          • 🧑‍🌾 Contrate <b>Fazendeiros</b> na Vendinha do Pedro (aba <b>Fazendeiros</b>) para colher plantas prontas e replantar sementes do Baú/Mochila em ritmo calmo.<br>
          • 📰 O <b>Jornal do Vale</b> chega toda manhã: alguns produtos valem bem mais naquele dia.<br>
          • 📬 A <b>caixa de correio</b> ao lado da porta recebe cartas dos moradores (presentes e receitas secretas).<br>
          • ✨ Dizem que existe uma <b>caverna de cristais</b> atrás da Cachoeira do Vale, ao norte...
        </div>
        <div class="help-card">
          <h3>Rancho</h3>
          1. Junte madeira e pedra e faça o kit na <b>Mesa de Fabricação (C) → Construções</b>.<br>
          2. Com o kit na mão, mire no chão (verde = cabe) e clique com o <b>Botão Direito</b>.<br>
          3. Compre os animais no <b>Armazém do Pedro → Animais</b> (macho ou fêmea).<br>
          4. Todo dia: carinho 💕, recolha os ovos 🥚, tire o leite com o <b>Balde</b> e tosquie com a <b>Tesoura</b>.<br>
          5. Na chuva e no inverno eles comem o feno do <b>Silo & Paiol</b> (a foice no mato enche o silo).<br>
          6. Casal feliz no mesmo abrigo tem <b>filhotes</b>, que crescem dia a dia!
        </div>
      </div>
    `;
  }

  // -------------------- CASA: MÓVEIS INTERATIVOS --------------------

  const FURNITURE_LABELS = {
    [TILES.BED]: ['[E] Dormir e salvar', 1.05],
    [TILES.DESK]: ['[E] Salvar jogo', 1.35],
    [TILES.STORAGE]: ['[E] Baú', 1.15],
    [TILES.STOVE]: ['[E] Cozinhar', 1.4],
    [TILES.FIREPLACE]: ['[E] Lareira', 1.75],
    [TILES.BOOKSHELF]: ['[E] Estante', 2.05],
    [TILES.WARDROBE]: ['[E] Guarda-roupa', 2.15],
    [TILES.TABLE]: ['Mesa', 1.15]
  };
  let houseFurnitureCache = null;
  function getNearbyFurniture(maxDist) {
    if (!houseFurnitureCache) {
      houseFurnitureCache = [];
      for (const [lx, ly, t] of WORLD.HOUSE_FURNITURE) {
        if (!FURNITURE_LABELS[t] || (t === TILES.BED && lx !== 3)) continue; // uma etiqueta por cama
        houseFurnitureCache.push({ x: lx + VX, y: ly + VY, label: FURNITURE_LABELS[t][0], h: FURNITURE_LABELS[t][1] });
      }
    }
    if (!WORLD.isInsideHouse(state.player.x, state.player.y)) return [];
    return houseFurnitureCache.filter((f) => Math.hypot(f.x - state.player.x, f.y - state.player.y) <= maxDist);
  }

  function openBuildingModal(building) {
    if (!building) return;
    AUDIO.playClick();
    if (building.placed && RANCH) {
      openRanchBuildingModal(building.uid);
      return;
    }
    if (building.id === 'silo_house' && RANCH) {
      openSiloModal(building);
      return;
    }
    openModal('building', building.name);

    let storedCount = 0;
    for (const s of [...(state.inventory || []), ...(state.storage || [])]) {
      if (!s) continue;
      const d = ITEMS[s.id];
      if (d && (d.category === 'crop' || d.category === 'seed')) storedCount += s.qty;
    }

    const extraByKind = {
      barn: 'Os animais da vila descansam aqui. Quer os seus? Compre no Armazém do Pedro (aba Animais).',
      coop: 'Poleiros limpos e rampa pronta para galinhas e patos do vale.',
      silo: `Grãos e sementes em estoque (mochila + baú): <b>${storedCount}</b> unidades.`,
      open_barn: 'Área coberta protegida da chuva para ferramentas e feno.',
      water_tower: 'Reservatório elevado ativo abastecendo os canais do pasto.',
      windmill: `Pás girando com a brisa do vale (${STATE.getSeasonName(state)}).`
    };
    const statusLine = extraByKind[building.kind] || 'Estrutura rural integrada ao vale.';
    elModalContent.innerHTML = `
      <div class="help-card" style="margin-bottom:10px;">
        <h3>${building.name}</h3>
        <p style="margin:6px 0 8px 0;">${building.desc || ''}</p>
        <p style="margin:0;color:#ffe394;">${statusLine}</p>
      </div>
    `;
    if (building.kind === 'barn' && RANCH) {
      const btn = document.createElement('button');
      btn.className = 'game-btn green';
      btn.textContent = '🐮 Ver animais à venda';
      btn.addEventListener('click', () => openShopModal('animals'));
      elModalContent.appendChild(btn);
    }
  }

  function heartsText(hearts) {
    const h = Math.max(0, Math.min(10, hearts || 0));
    return `<span class="hearts">${'♥'.repeat(h)}<span class="hearts-off">${'♥'.repeat(10 - h)}</span></span>`;
  }

  function ranchButton(label, cls, onClick, disabled = false, title = '') {
    const b = document.createElement('button');
    b.className = `game-btn small${cls ? ` ${cls}` : ''}`;
    b.textContent = label;
    b.disabled = disabled;
    if (title) b.title = title;
    b.addEventListener('click', onClick);
    return b;
  }

  // Painel do abrigo do jogador: animais, ninho, filhotes, vender e desmontar
  function openRanchBuildingModal(uid) {
    const entry = RANCH.getBuildingEntry(state, uid);
    if (!entry) return;
    const def = RANCH_BUILDINGS[entry.type];
    const animals = RANCH.getBuildingAnimals(state, uid);
    openModal('ranch', `${def.kind === 'coop' ? '🐔' : '🐄'} ${def.name}`);

    const head = document.createElement('div');
    head.className = 'help-card';
    const hay = state.ranch ? state.ranch.hay : 0;
    head.innerHTML = `<b>${animals.length}/${def.capacity}</b> animais • 🌾 Feno no silo: <b>${hay}/${SILO_CAPACITY}</b><br>
      No sol eles pastam sozinhos; na chuva e no inverno comem 1 feno do silo por noite.`;
    const headBtns = document.createElement('div');
    headBtns.className = 'ranch-actions';
    headBtns.appendChild(ranchButton(entry.breeding === false ? '💤 Filhotes: desligado' : '💞 Filhotes: ligado', entry.breeding === false ? 'secondary' : '', () => {
      RANCH.setBreeding(state, uid, entry.breeding === false);
      openRanchBuildingModal(uid);
    }, false, 'Liga/desliga o namoro dos casais deste abrigo'));
    headBtns.appendChild(ranchButton('🛒 Comprar animais', 'green', () => openShopModal('animals')));
    head.appendChild(headBtns);
    elModalContent.appendChild(head);

    if (entry.nest && entry.nest.length) {
      const nest = document.createElement('div');
      nest.className = 'shop-row';
      const txt = entry.nest.map((n) => `${n.qty}x ${ITEMS[n.id].name}${n.quality ? ' ★' : ''}`).join(', ');
      nest.innerHTML = `<div class="shop-row-info"><div class="shop-icon-box shop-emoji">🪺</div><div><div class="shop-name">Ninho</div><div class="shop-desc">${txt}</div></div></div>`;
      nest.appendChild(ranchButton('Recolher', 'green', () => {
        const res = RANCH.collectNest(state, uid);
        if (res.ok) {
          AUDIO.playHarvest();
          showToast(`🥚 Recolhido: ${res.items.map((n) => `${n.qty}x ${ITEMS[n.id].name}`).join(', ')}${res.full ? ' (mochila cheia!)' : ''}`);
          renderHotbar();
        } else showToast(res.message);
        openRanchBuildingModal(uid);
      }));
      elModalContent.appendChild(nest);
    }

    const list = document.createElement('div');
    list.className = 'shop-list';
    if (!animals.length) {
      const p = document.createElement('p');
      p.innerHTML = 'Ainda vazio! Compre animais no <b>Armazém do Pedro</b>, aba <b>Animais</b>.';
      list.appendChild(p);
    }
    const hasPail = STATE.getItemCount(state, 'milk_pail') > 0;
    const hasShears = STATE.getItemCount(state, 'shears') > 0;
    const hasHay = STATE.getItemCount(state, 'hay') > 0;
    for (const ani of animals) {
      const aDef = ANIMALS[ani.species];
      const row = document.createElement('div');
      row.className = 'shop-row ranch-row';
      const info = document.createElement('div');
      info.className = 'shop-row-info';
      const icon = document.createElement('div');
      icon.className = `shop-icon-box shop-emoji${RANCH.isAdult(ani) ? '' : ' baby'}`;
      icon.textContent = aDef.emoji;
      info.appendChild(icon);
      const chips = RANCH.getAnimalStatus(state, ani)
        .map((c) => `<span class="chip chip-${c.kind}">${c.text}</span>`)
        .join(' ');
      const where = ani.inside ? 'no abrigo' : 'lá fora';
      const text = document.createElement('div');
      text.innerHTML = `<div class="shop-name">${ani.name} <span class="shop-have">${ani.sex === 'M' ? '♂' : '♀'} ${RANCH.sexLabel(ani)} • ${where}</span></div>
        <div class="shop-desc">${heartsText(ani.hearts)} ${chips}</div>`;
      info.appendChild(text);
      row.appendChild(info);

      const actions = document.createElement('div');
      actions.className = 'ranch-actions';
      actions.appendChild(ranchButton('💕', '', () => {
        const res = STATE.petAnimal(state, ani.id);
        if (res.ok) {
          AUDIO.playAnimalSound(res.species);
          showToast(`${res.name}: ${res.soundText}${res.firstPetToday ? ' 💕' : ''}`);
          renderHud();
        }
        openRanchBuildingModal(uid);
      }, ani.pettedToday, 'Fazer carinho (1x por dia)'));
      actions.appendChild(ranchButton('🌾', '', () => {
        const res = RANCH.feedAnimalByHand(state, ani.id);
        if (res.ok) {
          AUDIO.playEat();
          showToast(`🌾 ${res.name} comeu feno.`);
          renderHotbar();
        } else showToast(res.message);
        openRanchBuildingModal(uid);
      }, ani.fedToday || !hasHay, hasHay ? 'Dar 1 feno da mochila' : 'Sem feno na mochila'));
      if (aDef.productMode === 'tool' && RANCH.canProduce(ani)) {
        const toolId = aDef.tool;
        const hasTool = toolId === 'milk_pail' ? hasPail : hasShears;
        const label = toolId === 'milk_pail' ? '🪣 Ordenhar' : '✂️ Tosquiar';
        actions.appendChild(ranchButton(label, 'green', () => {
          const res = RANCH.collectWithTool(state, ani.id, toolId);
          if (res.ok) {
            AUDIO.playAnimalSound(ani.species);
            AUDIO.playHarvest();
            showToast(`+1 ${ITEMS[res.itemId].name}${res.quality ? ' ★' : ''} de ${res.name}!`);
            renderHotbar();
          } else showToast(res.message);
          openRanchBuildingModal(uid);
        }, !hasTool || ani.produceReady !== aDef.product, hasTool ? '' : `Compre ${ITEMS[toolId].name} no Armazém`));
      }
      const price = RANCH.getAnimalSellPrice(ani);
      const sellBtn = ranchButton(`Vender ${price}g`, 'secondary', () => {
        if (!sellBtn.dataset.confirm) {
          sellBtn.dataset.confirm = '1';
          sellBtn.textContent = `Confirmar? ${price}g`;
          return;
        }
        const res = RANCH.sellAnimal(state, ani.id);
        if (res.ok) {
          AUDIO.playCoin();
          showToast(`${res.name} foi vendido por ${res.earned}g. Tchau, ${res.name}!`);
          renderHud();
        }
        openRanchBuildingModal(uid);
      });
      actions.appendChild(sellBtn);
      row.appendChild(actions);
      list.appendChild(row);
    }
    elModalContent.appendChild(list);

    if (!animals.length) {
      elModalFooter.classList.remove('hidden');
      elModalFooter.appendChild(ranchButton('🔧 Desmontar (devolve o kit)', 'secondary', () => {
        const res = RANCH.demolishBuilding(state, uid);
        if (res.ok) {
          AUDIO.playChop();
          showToast(`${res.name} desmontado: o kit voltou para a mochila.`);
          renderHotbar();
          closeModal(true);
        } else showToast(res.message);
      }));
    }
  }

  // Silo & Paiol da fazenda: estoque de feno para a chuva e o inverno
  function openSiloModal(building) {
    openModal('silo', `🌾 ${building.name}`);
    const r = STATE.ensureRanchState(state);
    const haveHay = STATE.getItemCount(state, 'hay');
    const pct = Math.round((r.hay / SILO_CAPACITY) * 100);
    const owned = RANCH.getOwnedAnimals(state).length;
    elModalContent.innerHTML = `
      <div class="help-card">
        <b>Feno guardado: ${r.hay}/${SILO_CAPACITY}</b>
        <div class="silo-bar"><div class="silo-fill" style="width:${pct}%"></div></div>
        Seus animais (${owned}) comem 1 feno cada por noite quando chove ou no inverno.<br>
        ✂️ Cortar mato com a <b>Foice</b> guarda feno aqui sozinho. O Armazém também vende fardos.
      </div>`;
    const actions = document.createElement('div');
    actions.className = 'ranch-actions';
    actions.appendChild(ranchButton(`Guardar feno da mochila (${haveHay})`, 'green', () => {
      const res = RANCH.depositHay(state);
      if (res.ok) {
        AUDIO.playHarvest();
        showToast(`🌾 ${res.qty} feno guardado no silo (${res.hay}/${SILO_CAPACITY}).`);
        renderHotbar();
      } else showToast(res.message);
      openSiloModal(building);
    }, haveHay <= 0 || r.hay >= SILO_CAPACITY));
    actions.appendChild(ranchButton('Pegar 10 feno', '', () => {
      const res = RANCH.withdrawHay(state, 10);
      if (res.ok) {
        AUDIO.playClick();
        showToast(`Você pegou ${res.qty} feno do silo.`);
        renderHotbar();
      } else showToast(res.message);
      openSiloModal(building);
    }, r.hay <= 0));
    elModalContent.appendChild(actions);
  }

  function getNearbyBuilding(maxDist = 2.1) {
    const all = WORLD.getFarmBuildings ? WORLD.getFarmBuildings() : (WORLD.FARM_BUILDINGS || []);
    if (runtime.targetTile3D && runtime.targetTile3D.buildingId && isWithinReach(runtime.targetTile3D.x, runtime.targetTile3D.y, 4.2)) {
      const b = all.find((it) => it.id === runtime.targetTile3D.buildingId);
      if (b) return { building: b, x: runtime.targetTile3D.x + 0.5, y: runtime.targetTile3D.y + 0.5 };
    }
    let best = null;
    let bestDist = maxDist;
    for (const b of all) {
      const fp = b.footprint;
      const cx = Math.max(fp.x0, Math.min(fp.x1, state.player.x));
      const cy = Math.max(fp.y0, Math.min(fp.y1, state.player.y));
      const d = Math.hypot(state.player.x - cx, state.player.y - cy);
      if (d <= bestDist) {
        bestDist = d;
        best = b.door
          ? { building: b, x: (b.x + b.door.x + 0.5) / 2, y: (b.z + b.door.y + 0.5) / 2 }
          : { building: b, x: b.x, y: fp.y1 + 0.85 };
      }
    }
    return best;
  }

  function openFurniture(tile) {
    AUDIO.playClick();
    if (tile === TILES.BED) openSleepPrompt();
    else if (tile === TILES.DESK) openDeskModal();
    else if (tile === TILES.STORAGE) openStorageModal();
    else if (tile === TILES.STOVE || tile === TILES.KITCHEN) openCookingModal();
    else if (tile === TILES.BOOKSHELF) openBookshelfModal();
    else if (tile === TILES.WARDROBE) openWardrobeModal();
    else if (tile === TILES.FIREPLACE) {
      const res = STATE.toggleFireplace(state);
      if (res.fireOn) {
        showToast(res.energyGain > 0 ? `🔥 A lareira crepita. Você se aquece (+${res.energyGain} energia).` : '🔥 A lareira está acesa.');
      } else {
        showToast('A lareira foi apagada.');
      }
      renderHud();
    } else if (tile === TILES.TABLE) {
      showToast('Uma mesa aconchegante. Que tal cozinhar algo no fogão?');
    }
  }

  function openDeskModal() {
    openModal('desk', '✍️ Escrivaninha');
    const p = document.createElement('div');
    p.className = 'shop-desc';
    p.style.fontSize = '13px';
    const season = STATE.getSeasonName(state);
    p.innerHTML = `<b>Fazenda Sol Nascente</b> — ${season}, dia ${state.dayOfSeason} (ano ${state.year})<br>` +
      `💰 Ouro: <b>${state.gold}g</b> • Total ganho: <b>${state.totalGoldEarned}g</b><br>` +
      `🌾 Colheitas: <b>${state.stats.cropsHarvested}</b> • 🐟 Peixes: <b>${state.stats.fishCaught}</b> • 📅 Dias jogados: <b>${state.stats.daysPlayed}</b>`;
    elModalContent.appendChild(p);

    elModalFooter.classList.remove('hidden');
    const journalBtn = document.createElement('button');
    journalBtn.className = 'game-btn secondary';
    journalBtn.textContent = '📖 Abrir Diário';
    journalBtn.addEventListener('click', () => openJournalModal());
    const exportDeskBtn = document.createElement('button');
    exportDeskBtn.className = 'game-btn secondary';
    exportDeskBtn.textContent = '⬇️ Exportar (.json)';
    exportDeskBtn.addEventListener('click', () => {
      AUDIO.playClick();
      exportSaveToFile();
    });
    const importDeskBtn = document.createElement('button');
    importDeskBtn.className = 'game-btn secondary';
    importDeskBtn.textContent = '📂 Importar (.json)';
    importDeskBtn.addEventListener('click', () => {
      AUDIO.playClick();
      promptImportSaveFile((res) => {
        if (res && res.ok) closeModal(false);
      });
    });
    const saveBtn = document.createElement('button');
    saveBtn.className = 'game-btn green';
    saveBtn.textContent = '💾 Salvar o Jogo';
    saveBtn.addEventListener('click', () => {
      const res = saveGame(false);
      if (res.ok) {
        AUDIO.playCoin();
        saveBtn.textContent = '✔ Jogo salvo!';
      } else {
        saveBtn.textContent = '✖ Erro ao salvar';
      }
    });
    elModalFooter.appendChild(journalBtn);
    elModalFooter.appendChild(exportDeskBtn);
    elModalFooter.appendChild(importDeskBtn);
    elModalFooter.appendChild(saveBtn);
  }

  function makeSlotCell(slot, onClick, title) {
    const cell = document.createElement('div');
    cell.className = 'hotbar-slot';
    if (slot) {
      const iconWrap = document.createElement('div');
      SPRITES.renderItemToElement(slot.id, iconWrap, 36);
      cell.appendChild(iconWrap);
      if (slot.quality > 0) {
        const q = document.createElement('span');
        q.className = 'slot-quality';
        q.textContent = '★';
        cell.appendChild(q);
      }
      if (slot.qty > 1) {
        const qtySpan = document.createElement('span');
        qtySpan.className = 'slot-qty';
        qtySpan.textContent = String(slot.qty);
        cell.appendChild(qtySpan);
      }
      cell.title = title || `${ITEMS[slot.id].name}`;
    }
    cell.addEventListener('click', onClick);
    return cell;
  }

  function makeSlotGrid(cols) {
    const g = document.createElement('div');
    g.style.display = 'grid';
    g.style.gridTemplateColumns = `repeat(${cols}, 56px)`;
    g.style.gap = '6px';
    g.style.justifyContent = 'center';
    return g;
  }

  function openStorageModal() {
    openModal('storage', '📦 Baú da Casa');
    const info = document.createElement('p');
    info.style.margin = '0 0 6px';
    info.style.fontSize = '13px';
    info.textContent = 'Clique num item da mochila para guardar, ou num item do baú para pegar de volta.';
    elModalContent.appendChild(info);

    const t1 = document.createElement('div');
    t1.className = 'shop-name';
    t1.textContent = 'Baú';
    elModalContent.appendChild(t1);
    const chestGrid = makeSlotGrid(9);
    const storage = state.storage || [];
    storage.forEach((slot, i) => {
      chestGrid.appendChild(makeSlotCell(slot, () => {
        if (!slot) return;
        const res = STATE.moveFromStorage(state, i);
        if (res.ok) markMpDirty('storage');
        else if (res.message) showToast(res.message);
        renderHotbar();
        openStorageModal();
      }, slot ? `${ITEMS[slot.id].name} — clique para pegar` : ''));
    });
    elModalContent.appendChild(chestGrid);

    const t2 = document.createElement('div');
    t2.className = 'shop-name';
    t2.style.marginTop = '8px';
    t2.textContent = 'Mochila';
    elModalContent.appendChild(t2);
    const invGrid = makeSlotGrid(12);
    state.inventory.forEach((slot, i) => {
      invGrid.appendChild(makeSlotCell(slot, () => {
        if (!slot) return;
        const res = STATE.moveToStorage(state, i);
        if (res.ok) markMpDirty('storage');
        else if (res.message) showToast(res.message);
        renderHotbar();
        openStorageModal();
      }, slot ? `${ITEMS[slot.id].name} — clique para guardar` : ''));
    });
    elModalContent.appendChild(invGrid);
  }

  function openCartModal() {
    if (!CART) return;
    const cart = CART.ensureCart(state);
    const stats = CART.getCargoStats(state, cart);
    const nearBin = CART.isCartNearShippingBin(state, cart);
    openModal('cart', '🛒 Caçamba da Carroça');

    const summary = document.createElement('div');
    summary.className = 'help-card';
    const priceText = stats.shippableQty > 0 ? ` • Venda prevista: <b>${stats.totalGold}g</b>` : '';
    summary.innerHTML = `<b>${stats.slotsUsed}/${CART.CARGO_SLOTS}</b> espaços • <b>${stats.totalQty}</b> item(ns)${priceText}<br>
      Clique na <b>mochila</b> para carregar a caçamba, ou na <b>caçamba</b> para pegar de volta.`;

    const actions = document.createElement('div');
    actions.className = 'ranch-actions';
    if (stats.shippableQty > 0) {
      actions.appendChild(ranchButton(
        nearBin ? `📦 Descarregar na Caixa de Entregas (+${stats.totalGold}g)` : '📦 Descarregar (leve até a Caixa)',
        'green',
        () => {
          const res = deliverCartToShippingBin(VX + 10, VY + 7);
          if (res.ok) openCartModal();
          else if (res.message) showToast(res.message);
        },
        !nearBin,
        nearBin ? 'Envia todos os itens vendáveis da caçamba para a Caixa de Entregas' : 'Empurre a carroça para perto da Caixa de Entregas'
      ));
    }
    if (stats.totalQty > 0) {
      actions.appendChild(ranchButton('🎒 Recolher tudo', 'secondary', () => {
        const res = CART.unloadAllCargo(state);
        if (res.ok) {
          AUDIO.playCartLoad();
          showToast(res.partial ? '🎒 Mochila ficou cheia antes de esvaziar tudo.' : '🎒 Tudo recolhido para a mochila!');
          renderHotbar();
          openCartModal();
        } else if (res.message) {
          showToast(res.message);
        }
      }));
    }
    if (actions.children.length > 0) summary.appendChild(actions);
    elModalContent.appendChild(summary);

    const t1 = document.createElement('div');
    t1.className = 'shop-name';
    t1.textContent = 'Caçamba (6 espaços)';
    elModalContent.appendChild(t1);
    const cargoGrid = makeSlotGrid(6);
    cart.cargo.forEach((slot, i) => {
      const tip = slot
        ? `${ITEMS[slot.id].name}${slot.quality > 0 ? ' ★' : ''} (x${slot.qty}) — clique para recolher`
        : 'Espaço livre na caçamba';
      cargoGrid.appendChild(makeSlotCell(slot, () => {
        if (!slot) return;
        const res = CART.unloadToInventorySlot(state, i);
        if (res.ok) {
          AUDIO.playCartLoad();
          renderHotbar();
          openCartModal();
        } else if (res.message) {
          showToast(res.message);
        }
      }, tip));
    });
    elModalContent.appendChild(cargoGrid);

    const t2 = document.createElement('div');
    t2.className = 'shop-name';
    t2.style.marginTop = '8px';
    t2.textContent = 'Mochila';
    elModalContent.appendChild(t2);
    const invGrid = makeSlotGrid(12);
    state.inventory.forEach((slot, i) => {
      const tip = slot
        ? (CART.canCarryItem(slot.id)
            ? `${ITEMS[slot.id].name}${slot.quality > 0 ? ' ★' : ''} (x${slot.qty}) — clique para carregar`
            : `${ITEMS[slot.id].name} — ferramentas ficam com você`)
        : '';
      invGrid.appendChild(makeSlotCell(slot, () => {
        if (!slot) return;
        const res = CART.loadFromInventorySlot(state, i);
        if (res.ok) {
          AUDIO.playCartLoad();
          renderHotbar();
          openCartModal();
        } else if (res.message) {
          showToast(res.message);
        }
      }, tip));
    });
    elModalContent.appendChild(invGrid);
  }

  function openCookingModal() {
    openModal('cooking', '🍳 Fogão da Casa');
    const list = document.createElement('div');
    list.className = 'shop-list';
    let lockedSecrets = 0;
    for (const recipe of COOKING_RECIPES) {
      if (!STATE.isRecipeKnown(state, recipe)) { lockedSecrets++; continue; }
      const outDef = ITEMS[recipe.outputId];
      const canCook = recipe.ingredients.every((ing) => STATE.getIngredientCount(state, ing.id) >= ing.qty);
      const row = document.createElement('div');
      row.className = 'shop-row';
      const info = document.createElement('div');
      info.className = 'shop-row-info';
      const iconBox = document.createElement('div');
      iconBox.className = 'shop-icon-box';
      SPRITES.renderItemToElement(recipe.outputId, iconBox, 30);
      info.appendChild(iconBox);
      const textWrap = document.createElement('div');
      textWrap.innerHTML = `<div class="shop-name">${outDef.name}${recipe.secret ? ' <span class="secret-tag">✉️ Receita secreta</span>' : ''}</div><div class="shop-desc">${outDef.description}<br><b>Ingredientes:</b> ${materialsText(recipe.ingredients)} • Vende por ${sellPriceText(recipe.outputId, 0)}</div>`;
      info.appendChild(textWrap);
      row.appendChild(info);
      const btn = document.createElement('button');
      btn.className = 'game-btn green';
      btn.textContent = 'Cozinhar';
      btn.disabled = !canCook;
      btn.addEventListener('click', () => {
        const res = STATE.cookRecipe(state, recipe.id);
        if (res.ok) {
          AUDIO.playHarvest();
          showToast(`🍲 Você cozinhou: ${outDef.name}!`);
          renderHotbar();
          openCookingModal();
        } else {
          showToast(res.message);
        }
      });
      row.appendChild(btn);
      list.appendChild(row);
    }
    elModalContent.appendChild(list);
    if (lockedSecrets > 0) {
      const tease = document.createElement('div');
      tease.className = 'help-card';
      tease.innerHTML = `🔒 <b>${lockedSecrets} receita${lockedSecrets > 1 ? 's' : ''} secreta${lockedSecrets > 1 ? 's' : ''}</b> ainda escondida${lockedSecrets > 1 ? 's' : ''}. Os moradores ensinam por carta (📬 caixa de correio) quando a amizade cresce!`;
      elModalContent.appendChild(tease);
    }
  }

  function openBookshelfModal() {
    openModal('bookshelf', '📚 Estante');
    const p = document.createElement('p');
    p.style.margin = '0';
    p.style.fontSize = '14px';
    p.style.lineHeight = '1.5';
    const pick = () => BOOK_TIPS[Math.floor(Math.random() * BOOK_TIPS.length)];
    p.textContent = pick();
    elModalContent.appendChild(p);
    elModalFooter.classList.remove('hidden');
    const nextBtn = document.createElement('button');
    nextBtn.className = 'game-btn secondary';
    nextBtn.textContent = '📖 Ler outro livro';
    nextBtn.addEventListener('click', () => {
      AUDIO.playClick();
      p.textContent = pick();
    });
    elModalFooter.appendChild(nextBtn);
  }

  function openWardrobeModal() {
    openModal('wardrobe', '👕 Guarda-roupa');
    const p = document.createElement('p');
    p.style.margin = '0 0 8px';
    p.style.fontSize = '13px';
    p.textContent = 'Escolha a cor da sua camisa (aparece na câmera de 3ª pessoa):';
    elModalContent.appendChild(p);
    const row = document.createElement('div');
    row.className = 'fps-option-row';
    for (const color of SHIRT_COLORS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `game-btn secondary${state.player.shirtColor === color ? ' active' : ''}`;
      b.style.width = '42px';
      b.style.height = '34px';
      b.style.background = color;
      b.title = color;
      b.addEventListener('click', () => {
        STATE.setShirtColor(state, color);
        AUDIO.playClick();
        openWardrobeModal();
      });
      row.appendChild(b);
    }
    elModalContent.appendChild(row);
  }

  function openSleepPrompt() {
    openModal('sleep', '🛏️ Cama');
    const binCount = state.shippingBin.reduce((acc, e) => acc + e.qty, 0);
    const p = document.createElement('p');
    p.style.margin = '0';
    p.innerHTML = `Deseja encerrar o dia e dormir até as <b>06:00</b> de amanhã?<br><br>💾 Seu progresso será salvo ao dormir.${binCount > 0 ? `<br>Itens na Caixa de Entregas para vender esta noite: <b>${binCount}</b>.` : ''}`;
    elModalContent.appendChild(p);

    elModalFooter.classList.remove('hidden');
    const cancelBtn = document.createElement('button');
    cancelBtn.className = 'game-btn secondary';
    cancelBtn.textContent = 'Continuar Acordado';
    cancelBtn.addEventListener('click', () => closeModal(true));

    const sleepBtn = document.createElement('button');
    sleepBtn.className = 'game-btn green';
    sleepBtn.textContent = 'Dormir e Avançar Dia';
    sleepBtn.addEventListener('click', () => {
      performNewDay(false);
    });

    elModalFooter.appendChild(cancelBtn);
    elModalFooter.appendChild(sleepBtn);
  }

  function performNewDay(passedOut) {
    dismountHorse(true);
    releaseCart(true);
    const summary = STATE.advanceToNextDay(state, { passedOut });
    runtime.helperNav = {};
    runtime.cam.yaw = 2.68;
    runtime.cam.pitch = -0.10;
    syncCameraAngles();
    saveGame(true);
    markMpDirty('new_day', true);
    AUDIO.playMorning();
    renderHud();
    renderHotbar();
    openDaySummaryModal(summary);
  }

  function openDaySummaryModal(summary) {
    openModal('summary', `Amanheceu! ${summary.season}, Dia ${summary.dayOfSeason}`);
    // Jornal do Vale da manhã: o que está valendo mais hoje
    elModalContent.appendChild(newsCard(summary.marketEvent || STATE.getActiveMarketEvent(state), true));
    const notices = [];
    if (summary.unreadMailCount > 0) {
      notices.push(`📬 Chegou carta na caixa de correio ao lado da porta de casa! (${summary.unreadMailCount} nova${summary.unreadMailCount > 1 ? 's' : ''})`);
    }
    if (summary.passedOut) {
      notices.push('Você ficou acordado até tarde demais e desmaiou! Acordou com energia reduzida.');
    }
    if (summary.seasonChanged) {
      notices.push(`Nova estação chegou: Bem-vindo ao ${summary.season}!`);
    }
    if (summary.weather === 'rainy') {
      notices.push('🌧️ Hoje está chovendo! Todas as suas plantações já foram regadas.');
    }
    if (summary.cropsWithered > 0) {
      notices.push(`${summary.cropsWithered} planta(s) da estação anterior secaram.`);
    }

    if (notices.length > 0) {
      const card = document.createElement('div');
      card.className = 'help-card';
      card.innerHTML = notices.join('<br>');
      elModalContent.appendChild(card);
    }

    // Rancho: o que os animais produziram, nasceram, cresceram ou passaram fome
    const ranch = summary.ranch;
    if (ranch && (ranch.events.length || Object.keys(ranch.products).length)) {
      const card = document.createElement('div');
      card.className = 'help-card';
      const prods = Object.entries(ranch.products)
        .map(([id, n]) => `${n}x ${ITEMS[id] ? ITEMS[id].name : id}`)
        .join(' • ');
      const lines = [];
      if (prods) lines.push(`<b>Produção da noite:</b> ${prods}`);
      if (ranch.onGround) lines.push('🥚 Ovos e trufas estão no chão perto dos abrigos: é só recolher.');
      if (ranch.nested) lines.push(`🪺 ${ranch.nested} ovo${ranch.nested > 1 ? 's ficaram' : ' ficou'} no ninho (chuva/frio): abra o Galinheiro para recolher.`);
      for (const ev of ranch.events) lines.push(ev);
      card.innerHTML = `<h3 style="margin:0 0 4px 0;">🐾 Rancho</h3>${lines.join('<br>')}`;
      elModalContent.appendChild(card);
    }

    if (summary.itemsSold.length > 0) {
      const table = document.createElement('table');
      table.className = 'summary-table';
      table.innerHTML = '<thead><tr><th>Item Vendido</th><th>Qtd</th><th>Ouro</th></tr></thead>';
      const tbody = document.createElement('tbody');
      for (const row of summary.itemsSold) {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td>${ITEMS[row.id].name}${row.quality > 0 ? ' ★' : ''}</td><td>${row.qty}</td><td>+${row.gold}g</td>`;
        tbody.appendChild(tr);
      }
      const totalTr = document.createElement('tr');
      totalTr.innerHTML = `<td colspan="2"><b>Total Recebido</b></td><td><b>+${summary.shippingTotal}g</b></td>`;
      tbody.appendChild(totalTr);
      table.appendChild(tbody);
      elModalContent.appendChild(table);
    } else {
      const p = document.createElement('p');
      p.textContent = 'Nenhum item foi enviado na Caixa de Entregas ontem. Bom trabalho hoje!';
      elModalContent.appendChild(p);
    }

    elModalFooter.classList.remove('hidden');
    const okBtn = document.createElement('button');
    okBtn.className = 'game-btn green';
    okBtn.textContent = 'Começar o Dia!';
    okBtn.addEventListener('click', () => closeModal(true));
    elModalFooter.appendChild(okBtn);
  }

  // -------------------- DIÁLOGO COM NPC --------------------

  function openNpcDialogue(npcId) {
    const res = STATE.talkToNpc(state, npcId);
    if (!res) return;
    releasePointerLock();
    runtime.activeNpcId = npcId;
    const { npc, line, hearts } = res;

    SPRITES.renderNpcPortrait(npc, elDialoguePortrait);
    elDialogueSpeaker.textContent = `${npc.name} (${npc.role})`;
    elDialogueHearts.textContent = '❤️'.repeat(hearts) + '🤍'.repeat(5 - hearts);
    elDialogueText.textContent = line;
    elDialogueActions.innerHTML = '';

    if (npc.id === 'pedro') {
      const shopBtn = document.createElement('button');
      shopBtn.className = 'game-btn green';
      shopBtn.textContent = 'Abrir Loja';
      shopBtn.addEventListener('click', () => {
        closeDialogue();
        openShopModal('buy');
      });
      elDialogueActions.appendChild(shopBtn);
    }

    const activeSlot = state.inventory[state.selectedSlot];
    if (activeSlot && ITEMS[activeSlot.id] && ITEMS[activeSlot.id].category !== 'tool') {
      const giftBtn = document.createElement('button');
      giftBtn.className = 'game-btn';
      giftBtn.textContent = `Presentear ${ITEMS[activeSlot.id].name}`;
      giftBtn.addEventListener('click', () => {
        const gRes = STATE.giveGiftToNpc(state, npcId, state.selectedSlot);
        if (!gRes.ok) {
          showToast(gRes.message);
          return;
        }
        AUDIO.playHarvest();
        renderHotbar();
        elDialogueHearts.textContent = '❤️'.repeat(gRes.hearts) + '🤍'.repeat(5 - gRes.hearts);
        if (gRes.reaction === 'love') {
          elDialogueText.textContent = 'Nossa! Isso é exatamente o que eu mais adoro! Muito obrigado!';
        } else if (gRes.reaction === 'like') {
          elDialogueText.textContent = 'Que gentileza sua, eu gosto muito disso!';
        } else {
          elDialogueText.textContent = 'Obrigado pelo presente!';
        }
        giftBtn.remove();
      });
      elDialogueActions.appendChild(giftBtn);
    }

    const closeBtn = document.createElement('button');
    closeBtn.className = 'game-btn secondary';
    closeBtn.textContent = 'Até logo';
    closeBtn.addEventListener('click', () => closeDialogue(true));
    elDialogueActions.appendChild(closeBtn);

    elDialogueBox.classList.remove('hidden');
  }

  function closeDialogue(resumeGameplay = false) {
    runtime.activeNpcId = null;
    elDialogueBox.classList.add('hidden');
    if (resumeGameplay && !runtime.titleScreen) {
      requestGameplayPointerLock();
    }
  }

  // -------------------- MINIGAME DE PESCA --------------------

  function startFishing(fishId, tx, ty) {
    releasePointerLock();
    AUDIO.playFishCast();
    runtime.fishing = {
      phase: 'waiting',
      waitMs: 1000 + Math.random() * 1200,
      fishId,
      tileX: tx,
      tileY: ty,
      barY: 0.65,
      barVel: 0,
      barHeight: 0.28,
      fishY: 0.5,
      fishTarget: 0.35,
      fishTimer: 0.5,
      progress: 0.32,
      holding: false
    };
    showToast('Aguardando fisgada...');
  }

  function updateFishing(dt) {
    const f = runtime.fishing;
    if (!f) return;

    if (f.phase === 'waiting') {
      f.waitMs -= dt * 1000;
      if (f.waitMs <= 0) {
        f.phase = 'catching';
        AUDIO.playFishBite();
        spawnFloatingText(Math.round(state.player.x), Math.round(state.player.y) - 1, 'Fisgou!', '#ffe047');
        elFishingModal.classList.remove('hidden');
      }
      return;
    }

    // Física da barra verde (0 = topo, 1 = fundo)
    const accel = f.holding ? -2.4 : 2.1;
    f.barVel += accel * dt;
    // Amortecimento independente do FPS (0.94 por quadro a 60 FPS)
    f.barVel *= Math.pow(0.94, dt * 60);
    f.barY += f.barVel * dt;

    const maxBarY = 1 - f.barHeight;
    if (f.barY < 0) {
      f.barY = 0;
      f.barVel = Math.max(0, f.barVel * -0.3);
    } else if (f.barY > maxBarY) {
      f.barY = maxBarY;
      f.barVel = Math.min(0, f.barVel * -0.45);
    }

    // Movimento do peixe
    const diff = ITEMS[f.fishId].difficulty || 0.35;
    f.fishTimer -= dt;
    if (f.fishTimer <= 0) {
      f.fishTimer = 0.45 + (1 - diff) * 0.8;
      f.fishTarget = 0.08 + Math.random() * 0.84;
    }
    const fishSpeed = 0.5 + diff * 1.1;
    f.fishY += (f.fishTarget - f.fishY) * Math.min(1, dt * fishSpeed * 2.5);

    const inside = f.fishY >= f.barY - 0.03 && f.fishY <= f.barY + f.barHeight + 0.03;
    f.progress += (inside ? 0.34 : -0.22) * dt;

    // Atualiza DOM do minigame
    elFishingBar.style.top = `${Math.round(f.barY * 100)}%`;
    elFishingBar.style.height = `${Math.round(f.barHeight * 100)}%`;
    elFishingFish.style.top = `${Math.round(f.fishY * 100)}%`;
    elFishingProgress.style.height = `${Math.max(0, Math.min(100, Math.round(f.progress * 100)))}%`;

    if (f.progress >= 1) {
      const caughtId = f.fishId;
      endFishing();
      if (STATE.addItem(state, caughtId, 1, 0)) {
        state.stats.fishCaught += 1;
        AUDIO.playFishCatch();
        spawnFloatingText(Math.round(state.player.x), Math.round(state.player.y) - 1, `+1 ${ITEMS[caughtId].name}!`, '#7bf263');
        showToast(`Você pescou: ${ITEMS[caughtId].name}!`);
        renderHotbar();
      } else {
        showToast('Mochila cheia! O peixe escapou.');
      }
    } else if (f.progress <= 0) {
      endFishing();
      showToast('O peixe escapou da linha!');
    }
  }

  function endFishing() {
    runtime.fishing = null;
    elFishingModal.classList.add('hidden');
  }

  // -------------------- AÇÕES E INTERAÇÕES --------------------

  function getFacingTile() {
    const px = Math.round(state.player.x);
    const py = Math.round(state.player.y);
    const deltas = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
    const [dx, dy] = deltas[state.player.dir] || [0, 1];
    return { x: px + dx, y: py + dy };
  }

  function faceTowards(tx, ty) {
    const dx = tx - Math.round(state.player.x);
    const dy = ty - Math.round(state.player.y);
    if (Math.abs(dx) > Math.abs(dy)) {
      state.player.dir = dx > 0 ? 'right' : 'left';
    } else if (dy !== 0) {
      state.player.dir = dy > 0 ? 'down' : 'up';
    }
  }

  function isWithinReach(tx, ty, maxDist = 4.2) {
    const dx = tx - state.player.x;
    const dy = ty - state.player.y;
    return Math.hypot(dx, dy) <= maxDist;
  }

  function findNpcNearTile(tx, ty) {
    for (const [id, npcPos] of Object.entries(state.npcStates)) {
      if (Math.hypot(npcPos.x - tx, npcPos.y - ty) <= 0.95) {
        return id;
      }
    }
    return null;
  }

  function findHelperNearTile(tx, ty) {
    let bestId = null;
    let bestD = 1.05;
    for (const h of (state.helpers || [])) {
      const d = Math.hypot(h.x - tx, h.y - ty);
      if (d <= bestD) {
        bestD = d;
        bestId = h.id;
      }
    }
    return bestId;
  }

  function findAnimalNearTile(tx, ty) {
    let bestId = null;
    let bestD = 1.05;
    for (const [id, ani] of Object.entries(state.animalStates || {})) {
      const d = Math.hypot(ani.x - tx, ani.y - ty);
      if (d <= bestD) {
        bestD = d;
        bestId = id;
      }
    }
    return bestId;
  }

  // `hit` é o alvo da mira 3D: com ele, NPC e bichinho só respondem se foram eles que a mira acertou
  function tryInteractAt(tx, ty, hit = null) {
    if (!inBounds(tx, ty)) return false;
    const exact = !!(hit && hit.kind);

    // 0a. Cavalo: [E] monta quando a pé
    if (HORSE && state.horse && !runtime.horseMounted && (exact ? hit.kind === 'horse' : HORSE.isPointInHorse(state.horse, tx, ty, 0.45))) {
      return mountHorse();
    }

    // 0. Carroça de mão: montado atrela/desatrela; a pé pelos varais segura; pela lateral/traseira abre a caçamba
    if (CART && state.cart && (exact ? hit.kind === 'cart' : CART.isPointInCart(state.cart, tx, ty, 0.35))) {
      if (runtime.horseMounted) {
        toggleHitchCart();
        return true;
      }
      if (CART.canGrab(state.cart, state.player.x, state.player.y)) return grabCart();
      openCartModal();
      return true;
    }

    // 1. NPC
    const npcId = exact ? (hit.kind === 'npc' ? hit.npcId : null) : findNpcNearTile(tx, ty);
    if (npcId && state.npcStates[npcId] && isWithinReach(state.npcStates[npcId].x, state.npcStates[npcId].y, 4.2)) {
      faceTowards(tx, ty);
      openNpcDialogue(npcId);
      return true;
    }

    // 1a. Fazendeiro contratado
    const helperId = exact ? (hit.kind === 'helper' ? hit.helperId : null) : findHelperNearTile(tx, ty);
    if (helperId) {
      const helper = (state.helpers || []).find((it) => it.id === helperId);
      if (helper && isWithinReach(helper.x, helper.y, 4.4)) {
        faceTowards(helper.x, helper.y);
        openHelperModal(helper.id);
        return true;
      }
    }

    // 1b. Bichinho da fazenda (fazer carinho!)
    const hitAnimalId = exact
      ? (hit.kind === 'animal' ? hit.animalId : null)
      : ((runtime.targetTile3D && runtime.targetTile3D.animalId) || findAnimalNearTile(tx, ty));
    if (hitAnimalId && state.animalStates && state.animalStates[hitAnimalId]) {
      const ani = state.animalStates[hitAnimalId];
      if (!ani.inside && isWithinReach(ani.x, ani.y, 4.2)) {
        faceTowards(ani.x, ani.y);
        // Balde, tesoura ou feno na mão: usa no bicho em vez de fazer carinho
        const heldSlot = state.inventory[state.selectedSlot];
        const heldDef = heldSlot ? ITEMS[heldSlot.id] : null;
        if (heldDef && (heldDef.toolType === 'milk_pail' || heldDef.toolType === 'shears' || heldDef.id === 'hay')) {
          triggerUseAction(Math.round(ani.x), Math.round(ani.y), false, { kind: 'animal', animalId: hitAnimalId });
          return true;
        }
        const res = STATE.petAnimal(state, hitAnimalId);
        if (res.ok) {
          AUDIO.playAnimalSound(res.species);
          spawnParticles(ani.x, ani.y, '#ff73a8', 7);
          const heartTag = res.firstPetToday ? ' 💕 +1' : '';
          spawnFloatingText(ani.x, ani.y, `${res.name}: ${res.soundText}${heartTag}`, '#ffb3d1');
          markMpDirty('pet');
          if (res.energyGain > 0) renderHud();
          return true;
        }
      }
    }

    const tile = state.tiles[ty][tx];

    // 2. Móveis da casa (cama, escrivaninha, baú, fogão, lareira, estante, guarda-roupa, mesa)
    if (FURNITURE_TILES.has(tile) && isWithinReach(tx, ty, 4.2)) {
      faceTowards(tx, ty);
      openFurniture(tile);
      return true;
    }

    // 3. Balcão da loja -> Armazém
    if (tile === TILES.SHOP_COUNTER && isWithinReach(tx, ty, 4.2)) {
      openShopModal('buy');
      return true;
    }

    // 3b. Caixa de Correio (cartas dos moradores + Jornal do Vale)
    if (tile === TILES.MAILBOX && isWithinReach(tx, ty, 4.2)) {
      faceTowards(tx, ty);
      openMailboxModal();
      return true;
    }

    // 4. Caixa de Entregas
    if (tile === TILES.SHIPPING_BIN && isWithinReach(tx, ty, 4.2)) {
      const slot = state.inventory[state.selectedSlot];
      const def = slot ? ITEMS[slot.id] : null;
      if (def && def.sellPrice && def.category !== 'tool') {
        runtime.swingTimer = 0.22;
        const res = STATE.shipSlot(state, state.selectedSlot);
        if (res.ok) {
          AUDIO.playCoin();
          spawnFloatingText(tx, ty, `+${res.total}g (noite)`, '#ffd85c');
          showToast(`Enviado ${res.qty}x ${ITEMS[res.itemId].name} para venda noturna!`);
          renderHotbar();
          return true;
        }
      }
      if (CART && state.cart && CART.isCartNearShippingBin(state) && CART.getCargoStats(state).shippableQty > 0) {
        const res = deliverCartToShippingBin(tx, ty);
        if (res.ok) return true;
      }
      openShippingModal();
      return true;
    }

    // 4b. Construções rurais (Celeiro, Galinheiro, Silo, Moinho, Poço do Pasto...)
    const building = WORLD.getBuildingAtTile ? WORLD.getBuildingAtTile(tx, ty) : null;
    if (building && isWithinReach(tx, ty, 4.2)) {
      faceTowards(tx, ty);
      if (building.kind === 'well') {
        const can = state.inventory.find((s) => s && s.id === 'watering_can');
        if (can) {
          const maxW = state.toolsLevel.watering_can >= 2 ? 40 : 20;
          can.maxWater = maxW;
          can.water = maxW;
          AUDIO.playWater();
          spawnParticles(tx, ty, '#7cd8ff', 8);
          spawnFloatingText(tx, ty, 'Regador cheio!', '#8ae0ff');
          renderHotbar();
        } else {
          showToast('💧 Água fresca no Poço do Pasto!');
        }
        return true;
      }
      openBuildingModal(building);
      return true;
    }

    // 5. Coleta selvagem
    const obj = state.objects[tileKey(tx, ty)];
    if (obj && obj.type === 'forage' && isWithinReach(tx, ty, 4.2)) {
      const res = STATE.collectForageAt(state, tx, ty);
      if (res && res.ok) {
        runtime.swingTimer = 0.22;
        AUDIO.playHarvest();
        spawnParticles(tx, ty, res.product ? '#fff3d6' : '#ffe47a', 6);
        spawnFloatingText(tx, ty, `+1 ${ITEMS[res.itemId].name}${res.quality > 0 ? ' ★' : ''}`, '#d9ff8f');
        markMpDirty('forage');
        renderHotbar();
        return true;
      } else if (res && res.reason === 'inventory_full') {
        showToast('Mochila cheia!');
        return true;
      }
    }

    // 6. Colheita madura
    const plot = state.tilled[tileKey(tx, ty)];
    if (plot && plot.crop && plot.crop.ready && isWithinReach(tx, ty, 4.2)) {
      const res = STATE.harvestCropAt(state, tx, ty);
      if (res && res.ok) {
        runtime.swingTimer = 0.22;
        AUDIO.playHarvest();
        spawnParticles(tx, ty, CROPS[res.itemId].color, 8);
        spawnFloatingText(tx, ty, `+${res.qty} ${ITEMS[res.itemId].name}${res.quality > 0 ? ' ★' : ''}`, '#b4ff7a');
        markMpDirty('harvest');
        renderHotbar();
        return true;
      } else if (res && res.reason === 'inventory_full') {
        showToast('Mochila cheia!');
        return true;
      }
    }

    return false;
  }

  // hit: alvo exato da mira 3D (balde/tesoura/feno usam o animal acertado)
  function triggerUseAction(tx, ty, allowEatFallback = true, hit = null) {
    if (isUiBlocked()) return;
    if (!inBounds(tx, ty)) return;

    faceTowards(tx, ty);
    const slot = state.inventory[state.selectedSlot];
    const def = slot ? ITEMS[slot.id] : null;

    runtime.swingTimer = 0.22;
    if (def && def.category === 'tool') {
      runtime.swingTool = def.toolType;
    }

    const useOpts = hit && hit.kind === 'animal' ? { animalId: hit.animalId } : null;
    const res = STATE.useSelectedItemAt(state, tx, ty, undefined, useOpts);
    if (!res.ok) {
      if (allowEatFallback && def && def.energyRestore && def.category !== 'tool') {
        const eatRes = STATE.eatSelectedItem(state);
        if (eatRes.ok) {
          AUDIO.playEat();
          if (eatRes.speedBoostMs) state.player.speedBoostUntil = performance.now() + eatRes.speedBoostMs;
          spawnFloatingText(Math.round(state.player.x), Math.round(state.player.y) - 1, `+${eatRes.energyGain} ⚡`, '#98ee4c');
          renderHud();
          renderHotbar();
          return;
        } else if (eatRes.message) {
          showToast(eatRes.message);
          return;
        }
      }
      if (res.message) showToast(res.message);
      return;
    }

    if (res.action === 'till') {
      AUDIO.playTill();
      for (const pos of res.positions) spawnParticles(pos.x, pos.y, '#8c572b', 5);
    } else if (res.action === 'water') {
      AUDIO.playWater();
      const many = res.positions.length > 1;
      for (const pos of res.positions) spawnParticles(pos.x, pos.y, '#4ec1ff', many ? 4 : 7);
      if (many) spawnFloatingText(tx, ty, `${res.positions.length} regados`, '#8ae0ff');
    } else if (res.action === 'refill') {
      AUDIO.playWater();
      spawnParticles(tx, ty, '#7cd8ff', 8);
      spawnFloatingText(tx, ty, 'Regador cheio!', '#8ae0ff');
    } else if (res.action === 'plant') {
      AUDIO.playPlant();
      spawnParticles(tx, ty, '#e8d08e', 4);
    } else if (res.action === 'cut_weed') {
      AUDIO.playTill();
      spawnParticles(tx, ty, '#5eb848', 6);
      if (res.drops.includes('mixed_seed')) {
        spawnFloatingText(tx, ty, '+1 Semente Mista!', '#fff078');
      } else if (res.drops.includes('hay_silo')) {
        spawnFloatingText(tx, ty, '+1 Feno (silo)', '#f0d77a');
      }
    } else if (res.action === 'chop_hit' || res.action === 'chop_down') {
      AUDIO.playChop();
      spawnParticles(tx, ty, res.action === 'chop_down' ? '#5cb043' : '#9c6231', 7);
      if (res.action === 'chop_down') {
        spawnFloatingText(tx, ty, `+${res.qty} Madeira`, '#f0c584');
      }
    } else if (res.action === 'mine_crystal') {
      AUDIO.playMine();
      spawnParticles(tx, ty, '#c48bff', 12);
      spawnFloatingText(tx, ty, res.drops.map((d) => `+${d.qty} ${ITEMS[d.id].name}`).join(' • '), '#e3c8ff');
    } else if (res.action === 'mine_hit' || res.action === 'mine_break') {
      AUDIO.playMine();
      spawnParticles(tx, ty, res.crystal ? '#c48bff' : '#aeb7c2', 6);
      if (res.action === 'mine_break') {
        const extra = res.bonus.length > 0 ? ` + ${ITEMS[res.bonus[0]].name}` : '';
        spawnFloatingText(tx, ty, `+${res.stoneQty} Pedra${extra}`, '#d7e1eb');
      }
    } else if (res.action === 'build') {
      AUDIO.playFishCatch();
      const fp = res.footprint;
      for (let k = 0; k < 10; k++) {
        spawnParticles(fp.x0 + Math.random() * (fp.x1 - fp.x0), fp.y0 + Math.random() * (fp.y1 - fp.y0), k % 2 ? '#d9b98a' : '#b98b5a', 5);
      }
      spawnFloatingText(res.x, res.y, `🏠 ${res.name} construído!`, '#ffe9a8');
      showToast(`${res.name} pronto! Compre animais no Armazém do Pedro (aba Animais).`);
    } else if (res.action === 'fertilize') {
      AUDIO.playPlant();
      spawnParticles(tx, ty, res.fertilizer === 'speed' ? '#6cc4ff' : '#ffd25a', 7);
      spawnFloatingText(tx, ty, res.fertilizer === 'speed' ? 'Adubo Rápido!' : 'Adubo de Qualidade!', '#f3e6a0');
    } else if (res.action === 'milk' || res.action === 'shear') {
      const ani = state.animalStates[res.animalId];
      if (ani) AUDIO.playAnimalSound(ani.species);
      AUDIO.playHarvest();
      const ax = ani ? ani.x : tx, ay = ani ? ani.y : ty;
      spawnParticles(ax, ay, res.action === 'milk' ? '#ffffff' : '#f4f0e4', 8);
      spawnFloatingText(ax, ay, `+1 ${ITEMS[res.itemId].name}${res.quality > 0 ? ' ★' : ''}`, '#e9f6ff');
    } else if (res.action === 'feed_animal') {
      const ani = state.animalStates[res.animalId];
      AUDIO.playEat();
      if (ani) {
        spawnParticles(ani.x, ani.y, '#e3c65a', 6);
        spawnFloatingText(ani.x, ani.y, `${res.name} comeu feno 🌾`, '#f0d77a');
      }
    } else if (res.action === 'place' || res.action === 'pickup_placeable') {
      AUDIO.playTill();
    } else if (res.action === 'eat') {
      AUDIO.playEat();
      if (res.speedBoostMs) state.player.speedBoostUntil = performance.now() + res.speedBoostMs;
      spawnFloatingText(Math.round(state.player.x), Math.round(state.player.y) - 1, `+${res.energyGain} ⚡`, '#98ee4c');
    } else if (res.action === 'start_fishing') {
      startFishing(res.fishId, tx, ty);
    } else if (res.itemId) {
      // Colheita via foice
      AUDIO.playHarvest();
      spawnParticles(tx, ty, '#9ff26b', 7);
      spawnFloatingText(tx, ty, `+${res.qty} ${ITEMS[res.itemId].name}`, '#b4ff7a');
    }

    if (res.action !== 'eat' && res.action !== 'start_fishing') {
      markMpDirty(res.action || 'use');
    }
    renderHud();
    renderHotbar();
  }

  // getTargetTileForHighlight já devolve só alvos dentro do alcance (exato na 3D, tile vizinho na 2D)
  function performPrimaryAction() {
    if (!isGameplayActive()) return;
    // Mãos ocupadas nos varais ou nas rédeas do cavalo: nada de ferramenta
    if (runtime.cartHeld || runtime.horseMounted) return;
    const hit = getTargetTileForHighlight();
    if (hit && hit.kind === 'horse') {
      mountHorse();
      return;
    }
    // Carroça: com item carregável coloca direto na caçamba; ferramenta balança sem cavar embaixo; mão vazia abre/segura
    if (hit && hit.kind === 'cart') {
      const slot = state.inventory[state.selectedSlot];
      if (slot && CART && CART.canCarryItem(slot.id)) {
        loadSelectedItemToCart();
      } else if (!slot) {
        runtime.swingTimer = 0.22;
        tryInteractAt(hit.x, hit.y, hit);
      } else {
        runtime.swingTimer = 0.22;
      }
      return;
    }
    if (hit) {
      const slot = state.inventory[state.selectedSlot];
      const def = slot ? ITEMS[slot.id] : null;
      if (!def || (!['tool', 'seed', 'placeable'].includes(def.category) && tryInteractAt(hit.x, hit.y, hit))) {
        if (!def) {
          runtime.swingTimer = 0.22;
          tryInteractAt(hit.x, hit.y, hit);
        }
        return;
      }
      triggerUseAction(hit.x, hit.y, false, hit);
    } else {
      runtime.swingTimer = 0.22;
    }
  }

  function performSecondaryAction() {
    if (!isGameplayActive()) return;
    if (runtime.horseMounted) {
      const hit = getTargetTileForHighlight();
      if (hit && hit.kind === 'cart') {
        toggleHitchCart();
        return;
      }
      dismountHorse();
      return;
    }
    if (runtime.cartHeld) {
      releaseCart();
      return;
    }
    const hit = getTargetTileForHighlight();
    if (hit) {
      if (tryInteractAt(hit.x, hit.y, hit)) return;
      const slot = state.inventory[state.selectedSlot];
      const def = slot ? ITEMS[slot.id] : null;
      if (def && (def.category === 'seed' || def.category === 'placeable' || def.category === 'fertilizer' || def.energyRestore)) {
        triggerUseAction(hit.x, hit.y, true, hit);
        return;
      }
    }
    triggerInteractKey();
  }

  function triggerInteractKey() {
    if (isUiBlocked()) return;
    if (runtime.horseMounted) {
      const hit = getTargetTileForHighlight();
      if (hit && hit.kind === 'cart') {
        toggleHitchCart();
        return;
      }
      dismountHorse();
      return;
    }
    if (runtime.cartHeld) {
      releaseCart();
      return;
    }
    const hit = getTargetTileForHighlight();
    if (hit && tryInteractAt(hit.x, hit.y, hit)) return;
    // Dentro de uma construção rural (celeiro, galinheiro, moinho, silo...): [E] abre a gestão dela
    const insideBld = WORLD.getInsideBuilding && WORLD.getInsideBuilding(state.player.x, state.player.y);
    if (insideBld) {
      AUDIO.playClick();
      openBuildingModal(insideBld);
      return;
    }
    // Na 3D só vale o que a mira acerta; procurar em volta do jogador é coisa do modo 2D (sem mira)
    if (is3DView()) return;
    if (HORSE && state.horse && HORSE.canMount(state.horse, state.player.x, state.player.y)) {
      mountHorse();
      return;
    }
    const facing = getFacingTile();
    if (tryInteractAt(facing.x, facing.y)) return;
    const px = Math.round(state.player.x);
    const py = Math.round(state.player.y);
    for (const [dx, dy] of [[0, 0], [0, -1], [0, 1], [-1, 0], [1, 0]]) {
      if (tryInteractAt(px + dx, py + dy)) return;
    }
  }

  function triggerCargoKey() {
    if (isUiBlocked() || !CART || !state.cart) return;
    const stats = CART.getCargoStats(state);
    const nearBin = CART.isCartNearShippingBin(state);
    const hit = getTargetTileForHighlight();
    const aimedBin = hit && state.tiles[hit.y] && state.tiles[hit.y][hit.x] === TILES.SHIPPING_BIN;
    const playerNearBin = nearBin && Math.hypot(state.player.x - nearBin.tx, state.player.y - nearBin.ty) < 4.4;
    const hitchedMounted = !!(runtime.horseMounted && state.horse && state.horse.hitched);

    if (nearBin && stats.shippableQty > 0 && (aimedBin || runtime.cartHeld || hitchedMounted || playerNearBin)) {
      const res = deliverCartToShippingBin(nearBin.tx, nearBin.ty);
      if (res.ok) return;
    }
    if (runtime.horseMounted) {
      if (state.horse && state.horse.hitched) openCartModal();
      return;
    }
    if (runtime.cartHeld) {
      releaseCart(true);
      openCartModal();
      return;
    }
    if ((hit && hit.kind === 'cart') || isPlayerNearCart(3.0)) {
      openCartModal();
    }
  }

  // -------------------- ATUALIZAÇÃO PRINCIPAL --------------------

  function movePlayer(dt) {
    let mx = runtime.touchDir.x;
    let my = runtime.touchDir.y;

    if (runtime.keys.has('KeyW') || runtime.keys.has('ArrowUp')) my -= 1;
    if (runtime.keys.has('KeyS') || runtime.keys.has('ArrowDown')) my += 1;
    if (runtime.keys.has('KeyA') || runtime.keys.has('ArrowLeft')) mx -= 1;
    if (runtime.keys.has('KeyD') || runtime.keys.has('ArrowRight')) mx += 1;

    const holdingCart = !!(runtime.cartHeld && CART && state.cart);
    const ridingHorse = !!(runtime.horseMounted && HORSE && state.horse);

    // Montado no cavalo: galope com Shift, puxa a carroça se estiver atrelada
    if (ridingHorse) {
      let wx = 0;
      let wy = 0;
      if (mx !== 0 || my !== 0) {
        const len = Math.hypot(mx, my);
        mx /= len;
        my /= len;
        wx = mx;
        wy = my;
        if (runtime.cam.mode !== '2d') {
          const yaw = runtime.cam.yaw;
          const fwdX = Math.sin(yaw);
          const fwdY = -Math.cos(yaw);
          const rightX = Math.cos(yaw);
          const rightY = Math.sin(yaw);
          wx = rightX * mx + fwdX * (-my);
          wy = rightY * mx + fwdY * (-my);
        }
      }
      const sprinting = (runtime.keys.has('ShiftLeft') || runtime.keys.has('ShiftRight')) && my < 0;
      const reverse = my > 0 && Math.abs(mx) < 0.55;
      const res = HORSE.stepMounted(state, state.horse, { wx, wy, gallop: sprinting, reverse }, dt);
      runtime.horseStepped = true;
      state.player.x = state.horse.x;
      state.player.y = state.horse.y;
      if (runtime.cam.mode === 'first') {
        syncPlayerDirFromYaw();
      } else {
        const [fx, fy] = HORSE.forward(state.horse.rot);
        if (Math.abs(fx) > Math.abs(fy)) state.player.dir = fx > 0 ? 'right' : 'left';
        else state.player.dir = fy > 0 ? 'down' : 'up';
      }
      if (res.speed > 0.25) {
        runtime.walkPhase += dt * res.speed * 3.2;
        runtime.horseHoofAcc += res.dist;
        const hoofStep = res.galloping ? 0.92 : 1.24;
        if (runtime.horseHoofAcc >= hoofStep) {
          runtime.horseHoofAcc = 0;
          if (AUDIO.playHorseHoof) AUDIO.playHorseHoof(res.galloping);
          spawnCartDust(state.horse.x + 0.5, state.horse.y + 0.5, res.galloping ? 2 : 1, res.galloping ? 1.0 : 0.6);
        }
      } else {
        runtime.walkPhase = 0;
      }
      if (res.cartRes) {
        runtime.cartStepped = true;
        onCartMotion(res.cartRes, dt);
        if (res.cartRes.impact > 1.2) cartBump(res.cartRes.impact);
      }
      return;
    }

    // Indo até os varais (logo depois de pegar): o corpo ainda não responde
    if (holdingCart && runtime.cartGlide) {
      runtime.walkPhase = 0;
      return;
    }

    if (mx === 0 && my === 0) {
      runtime.walkPhase = 0;
      // Parou com a carroça: o próximo arranque volta a ser pesado
      if (holdingCart) runtime.cartRamp = Math.max(0.45, runtime.cartRamp - dt * 3);
      return;
    }

    const len = Math.hypot(mx, my);
    mx /= len;
    my /= len;

    let wx = mx;
    let wy = my;
    if (runtime.cam.mode !== '2d') {
      const yaw = runtime.cam.yaw;
      const fwdX = Math.sin(yaw);
      const fwdY = -Math.cos(yaw);
      const rightX = Math.cos(yaw);
      const rightY = Math.sin(yaw);
      wx = rightX * mx + fwdX * (-my);
      wy = rightY * mx + fwdY * (-my);
    }

    // No 2D (sem mouse) a carroça segue para onde o jogador anda
    if (holdingCart && runtime.cam.mode === '2d') runtime.cartSteerYaw = Math.atan2(wx, -wy);
    if (runtime.cam.mode === 'first' || (holdingCart && runtime.cam.mode !== '2d')) {
      syncPlayerDirFromYaw();
    } else if (Math.abs(wx) > Math.abs(wy)) {
      state.player.dir = wx > 0 ? 'right' : 'left';
    } else {
      state.player.dir = wy > 0 ? 'down' : 'up';
    }

    const sprinting = (runtime.keys.has('ShiftLeft') || runtime.keys.has('ShiftRight')) && my < 0;
    const foodBoost = performance.now() < (state.player.speedBoostUntil || 0) ? 1.35 : 1.0;
    const sprintBoost = sprinting ? 1.30 : 1.0;
    // Dentro do rio/lago o jogador nada mais devagar
    const swimming = isPlayerInWater();
    const waterDrag = swimming ? 0.58 : 1.0;
    const totalBoost = foodBoost * sprintBoost * waterDrag;
    // Com a carroça: mais devagar (ainda mais carregada) e com arranque (começa pesado e embala em ~0,3 s)
    let cartMul = 1;
    if (holdingCart) {
      runtime.cartRamp = Math.min(1, runtime.cartRamp + dt * 1.8);
      cartMul = CART.getHeldSpeedMul(state.cart) * (0.55 + 0.45 * runtime.cartRamp);
    }
    const speed = 4.6 * totalBoost * cartMul;
    const mdx = wx * speed * dt, mdy = wy * speed * dt;
    if (holdingCart) {
      // O corpo anda e a carroça vai junto (se ela travar, segura o jogador)
      const p = STATE.moveCircle(state, state.player.x, state.player.y, mdx, mdy, STATE.PLAYER_RADIUS, { npcs: true });
      heldCartStep(dt, p.x, p.y);
    } else {
      // Esbarrar na carroça solta empurra ela no ponto em que encostou; o corpo não atravessa
      const cart = CART && state.cart;
      if (cart) {
        CART.pushByBody(state, cart, state.player.x, state.player.y, STATE.PLAYER_RADIUS, mdx, mdy, dt);
        freeCartStep(dt);
      }
      // Colisão no tamanho real (tronco, saia do pinheiro, pedra, poste, carroça e cavalo): desliza em volta
      const extraShapes = [];
      if (cart) extraShapes.push(...CART.getBlockShapes(cart));
      if (HORSE && state.horse) extraShapes.push(...HORSE.getBlockShapes(state.horse));
      const moved = STATE.moveCircle(state, state.player.x, state.player.y, mdx, mdy, STATE.PLAYER_RADIUS, {
        npcs: true,
        extraShapes: extraShapes.length ? extraShapes : null
      });
      state.player.x = moved.x;
      state.player.y = moved.y;
    }

    runtime.walkPhase += dt * 21 * totalBoost * (holdingCart ? 0.8 : 1);
    // Entrou ou saiu da água: respingo + som
    const nowInWater = isPlayerInWater();
    if (nowInWater !== runtime.wasInWater) {
      runtime.wasInWater = nowInWater;
      spawnWaterSplash(nowInWater ? 10 : 6);
      if (nowInWater) AUDIO.playSplash();
    }
    runtime.stepDustTimer -= dt;
    if (runtime.stepDustTimer <= 0) {
      runtime.stepDustTimer = 0.2 / totalBoost;
      const underX = Math.round(state.player.x);
      const underY = Math.round(state.player.y);
      if (nowInWater) spawnWaterSplash(3);
      if (inBounds(underX, underY)) {
        const tUnder = state.tiles[underY][underX];
        const col = tUnder === TILES.WATER
          ? 'rgba(210, 236, 255, 0.55)'
          : tUnder === TILES.DIRT || tUnder === TILES.PATH
            ? 'rgba(195, 165, 122, 0.42)'
            : 'rgba(130, 185, 95, 0.35)';
        runtime.particles.push({
          x: (state.player.x + 0.5) * TILE_SIZE + (Math.random() - 0.5) * 10,
          y: (state.player.y + 0.88) * TILE_SIZE,
          vx: -wx * 14 + (Math.random() - 0.5) * 8,
          vy: -10 - Math.random() * 8,
          life: 0.32,
          maxLife: 0.32,
          color: col,
          size: 2.5 + Math.random() * 1.5
        });
      }
    }
  }

  function isPlayerInWater() {
    const tx = Math.round(state.player.x);
    const ty = Math.round(state.player.y);
    if (!inBounds(tx, ty)) return false;
    const t = state.tiles[ty][tx];
    if (t === TILES.BRIDGE || t === TILES.PIER) return false;
    // Rio, poço e lago: segue a margem desenhada (curva suave), não a grade de blocos
    const sdf = WORLD.getWaterSdf(state.player.x + 0.5, state.player.y + 0.5);
    if (sdf !== null) return sdf < -0.1;
    return t === TILES.WATER;
  }

  // Gotinhas 3D que espirram e caem de volta na água
  function spawnWaterSplash(count) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.35 + Math.random() * 0.55;
      runtime.particles3D.push({
        x: state.player.x + 0.5 + Math.cos(a) * 0.22,
        y: -0.1,
        z: state.player.y + 0.5 + Math.sin(a) * 0.22,
        vx: Math.cos(a) * sp,
        vy: 1.1 + Math.random() * 0.9,
        vz: Math.sin(a) * sp,
        gravity: 5.2,
        life: 0.55,
        maxLife: 0.55,
        color: [0.82, 0.93, 1.0],
        size: 0.045 + Math.random() * 0.03
      });
    }
  }

  // -------------------- CARROÇA DE MÃO --------------------
  // [E] mirando na carroça (perto dos varais) segura; [E] de novo solta. Segurando: W empurra, S puxa e o
  // olhar vira a carroça (com peso). Solta, ela é empurrada pelo corpo e rola no embalo até parar.

  function cartGroundY(wx, wz) {
    return renderer3d && renderer3d.groundHeightAt ? renderer3d.groundHeightAt(state, wx, wz) : 0;
  }

  function isPlayerNearCart(maxDist = 3.0) {
    const cart = state.cart;
    if (!CART || !cart) return false;
    const [bx, by] = CART.toWorld(cart.x, cart.y, cart.rot, 0, (CART.GEOM.bedZ0 + CART.GEOM.bedZ1) * 0.5);
    const [gx, gy] = CART.gripPoint(cart);
    const px = state.player.x, py = state.player.y;
    return Math.min(Math.hypot(px - cart.x, py - cart.y), Math.hypot(px - bx, py - by), Math.hypot(px - gx, py - gy)) <= maxDist;
  }

  function loadSelectedItemToCart() {
    if (!CART || !state.cart) return false;
    const slot = state.inventory[state.selectedSlot];
    if (!slot) return false;
    const res = CART.loadFromInventorySlot(state, state.selectedSlot);
    if (!res.ok) {
      showToast(res.message);
      return true;
    }
    runtime.swingTimer = 0.22;
    AUDIO.playCartLoad();
    spawnFloatingText(state.cart.x, state.cart.y, `+${res.qty}x ${ITEMS[res.itemId].name}`, '#ffe49e');
    showToast(`🛒 Guardado na caçamba: ${res.qty}x ${ITEMS[res.itemId].name}`);
    renderHotbar();
    return true;
  }

  function deliverCartToShippingBin(tx, ty) {
    if (!CART || !state.cart) return { ok: false };
    const res = CART.shipCargo(state);
    if (!res.ok) return res;
    const binTx = res.bin ? res.bin.tx : tx;
    const binTy = res.bin ? res.bin.ty : ty;
    runtime.swingTimer = 0.22;
    AUDIO.playCartLoad();
    AUDIO.playCoin();
    spawnFloatingText(binTx, binTy, `+${res.totalGold}g (noite)`, '#ffd85c');
    spawnParticles(binTx, binTy, '#ffd85c', 10);
    spawnParticles(state.cart.x, state.cart.y, '#ffe49e', 8);
    const extra = res.keptCount > 0 ? ` (${res.keptCount} item não vendável ficou na caçamba)` : '';
    showToast(`🛒📦 Descarregado: ${res.itemCount} item(ns) (${res.totalGold}g) para venda noturna!${extra}`);
    renderHotbar();
    return res;
  }

  function grabCart() {
    const cart = state.cart;
    if (!CART || !cart || runtime.cartHeld) return false;
    if (HORSE && state.horse && state.horse.hitched) {
      HORSE.unhitchCart(state.horse, cart);
      if (AUDIO.playHorseHitch) AUDIO.playHorseHitch(false);
    }
    const res = CART.grab(state, cart, state.player.x, state.player.y);
    if (!res.ok) {
      showToast(res.reason === 'far'
        ? '🛒 Segure a carroça pelos varais: vá até a frente dela.'
        : '🛒 Não há espaço para segurar os varais aqui.');
      return true;
    }
    runtime.cartHeld = true;
    // Desliza até os varais e alinha o olhar com a carroça (sem tranco de câmera)
    runtime.cartGlide = { t: 0, dur: 0.16, fromX: state.player.x, fromY: state.player.y, toX: res.x, toY: res.y };
    runtime.cartAlign = runtime.cam.mode === '2d' ? 0 : 0.4;
    runtime.cartSteerYaw = cart.rot;
    runtime.cartRamp = 0.45;
    runtime.cartDropPending = false;
    runtime.swingTimer = 0;
    runtime.equipDip = 1;
    AUDIO.playCartGrab();
    return true;
  }

  function releaseCart(silent = false) {
    if (!runtime.cartHeld) return;
    runtime.cartHeld = false;
    runtime.cartGlide = null;
    runtime.cartAlign = 0;
    runtime.cartEffort = 0;
    if (CART && state.cart) CART.release(state.cart);
    runtime.equipDip = 1;
    if (silent) {
      runtime.cartLift = 0;
      runtime.cartDropPending = false;
    } else {
      runtime.cartDropPending = true; // "toc" quando a ponteira encostar no chão
    }
  }

  function heldCartStep(dt, px, py) {
    const yaw = runtime.cam.mode === '2d' ? runtime.cartSteerYaw : runtime.cam.yaw;
    const res = CART.stepHeld(state, state.cart, px, py, yaw, dt);
    state.player.x = res.px;
    state.player.y = res.py;
    runtime.cartStepped = true;
    onCartMotion(res, dt);
    if (res.impact > 1.2) cartBump(res.impact);
  }

  function freeCartStep(dt) {
    const res = CART.stepFree(state, state.cart, dt, { player: { x: state.player.x, y: state.player.y } });
    runtime.cartStepped = true;
    onCartMotion(res, dt);
    if (res.impact > 0.8) cartBump(res.impact);
  }

  function cartDustColor(wx, wz) {
    const tx = Math.floor(wx), ty = Math.floor(wz);
    const t = inBounds(tx, ty) ? state.tiles[ty][tx] : null;
    if (STATE.getSeasonName(state) === 'Inverno' && t !== TILES.PATH && t !== TILES.DIRT) return [0.92, 0.95, 0.98];
    if (t === TILES.DIRT || t === TILES.PATH || t === TILES.BRIDGE || t === TILES.PIER) return [0.74, 0.62, 0.46];
    return [0.58, 0.66, 0.40];
  }

  // Poeira (ou lascas de grama) saindo do chão em (wx, wz) do mundo 3D
  function spawnCartDust(wx, wz, count, power) {
    if (!renderer3d || runtime.cam.mode === '2d') return;
    const room = 150 - runtime.particles3D.length;
    const n = Math.min(count, room);
    if (n <= 0) return;
    const gy = cartGroundY(wx, wz) + 0.03;
    const col = cartDustColor(wx, wz);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.12 + Math.random() * 0.35) * power;
      const shade = 0.9 + Math.random() * 0.15;
      runtime.particles3D.push({
        x: wx + Math.cos(a) * 0.06,
        y: gy,
        z: wz + Math.sin(a) * 0.06,
        vx: Math.cos(a) * sp,
        vy: 0.25 + Math.random() * 0.4 * power,
        vz: Math.sin(a) * sp,
        gravity: 1.4,
        life: 0.45 + Math.random() * 0.3,
        maxLife: 0.75,
        color: [col[0] * shade, col[1] * shade, col[2] * shade],
        size: 0.03 + Math.random() * 0.03
      });
    }
  }

  // Pontos onde cada roda toca o chão (mundo 3D)
  function cartWheelContacts() {
    const cart = state.cart;
    const G = CART.GEOM;
    const l = CART.toWorld(cart.x, cart.y, cart.rot, -G.track, 0);
    const r = CART.toWorld(cart.x, cart.y, cart.rot, G.track, 0);
    return [[l[0] + 0.5, l[1] + 0.5], [r[0] + 0.5, r[1] + 0.5]];
  }

  // Barulho das rodas, poeira ao embalar e na derrapagem
  function onCartMotion(res, dt) {
    if (!res || !(dt > 0)) return;
    const speed = CART.speedOf(state.cart);
    runtime.cartRattle += Math.abs(res.roll || 0);
    const rattleStep = 0.34 + Math.random() * 0.12;
    if (runtime.cartRattle > rattleStep) {
      runtime.cartRattle = 0;
      if (speed > 0.25) AUDIO.playCartRattle(speed / 3);
    }
    const skidSpeed = (res.skid || 0) / dt;
    const dustRate = Math.max(0, speed - 1.6) * 2.2 + Math.max(0, skidSpeed - 0.5) * 6;
    if (dustRate > 0) {
      for (const [wx, wz] of cartWheelContacts()) {
        if (Math.random() < dustRate * dt) spawnCartDust(wx, wz, 1 + (skidSpeed > 0.8 ? 1 : 0), 0.6 + Math.min(1, speed / 3));
      }
    }
  }

  function cartBump(impact) {
    if (runtime.cartBumpCd > 0) return;
    runtime.cartBumpCd = 0.4;
    const k = Math.min(1, impact / 3.2);
    AUDIO.playCartBump(k);
    for (const [wx, wz] of cartWheelContacts()) spawnCartDust(wx, wz, 3 + Math.round(k * 5), 0.8 + k);
    if (runtime.cartHeld) {
      // O tranco chega nos braços: a câmera afunda um tiquinho
      runtime.cam.landDip = Math.max(runtime.cam.landDip || 0, 0.012 + 0.03 * k);
      runtime.cartEffort = 1;
    }
  }

  function updateCart(dt) {
    const cart = state.cart;
    if (!CART || !cart) return;
    runtime.cartBumpCd = Math.max(0, runtime.cartBumpCd - dt);

    if (runtime.cartHeld && runtime.cartGlide) {
      // Indo até os varais
      const g = runtime.cartGlide;
      g.t = Math.min(g.dur, g.t + dt);
      const k = g.t / g.dur;
      const e = k * k * (3 - 2 * k);
      state.player.x = g.fromX + (g.toX - g.fromX) * e;
      state.player.y = g.fromY + (g.toY - g.fromY) * e;
      if (g.t >= g.dur) runtime.cartGlide = null;
      runtime.cartStepped = true;
    }
    const cartHitched = !!(HORSE && state.horse && state.horse.hitched);
    if (!runtime.cartStepped) {
      // Ninguém mexeu neste quadro: segurando, ela ainda vira com o olhar; atrelada, o cavalo segura; solta, segue no embalo
      if (runtime.cartHeld) heldCartStep(dt, state.player.x, state.player.y);
      else if (!cartHitched) freeCartStep(dt);
    }
    runtime.cartStepped = false;

    // Jogador separado da carroça (teleporte, desmaio...): solta
    if (runtime.cartHeld && !runtime.cartGlide) {
      const [gx, gy] = CART.gripPoint(cart);
      if (Math.hypot(state.player.x - gx, state.player.y - gy) > 0.6) releaseCart(true);
    }

    // Olhar alinhando com a carroça logo depois de pegar
    if (runtime.cartAlign > 0) {
      runtime.cartAlign = Math.max(0, runtime.cartAlign - dt);
      const diff = CART.wrapAngle(cart.rot - runtime.cam.yaw);
      runtime.cam.yaw += diff * (1 - Math.exp(-dt * 12));
    }

    // Varais sobem (segurando) e descem (soltou) com um "toc" no chão
    const liftTarget = runtime.cartHeld ? 1 : 0;
    runtime.cartLift += (liftTarget - runtime.cartLift) * (1 - Math.exp(-dt * (runtime.cartHeld ? 12 : 8)));
    if (runtime.cartDropPending && runtime.cartLift < 0.08) {
      runtime.cartDropPending = false;
      runtime.cartLift = 0;
      AUDIO.playCartDrop();
      const tip = CART.toWorld(cart.x, cart.y, cart.rot, 0, CART.GEOM.tipZ);
      spawnCartDust(tip[0] + 0.5, tip[1] + 0.5, 6, 0.7);
    }
    runtime.cartHandBob = runtime.cartHeld && runtime.walkPhase > 0 ? Math.sin(runtime.walkPhase * 0.42) * 0.014 : 0;
    const effortTarget = runtime.cartHeld ? Math.min(1, CART.speedOf(cart) / 2.4) : 0;
    runtime.cartEffort += (effortTarget - runtime.cartEffort) * (1 - Math.exp(-dt * 6));

    // De vez em quando: se algo foi construído em cima dela (ou o save trouxe ela presa), ela sai dali
    runtime.cartSettleTimer -= dt;
    if (runtime.cartSettleTimer <= 0) {
      runtime.cartSettleTimer = 2;
      if (!runtime.cartHeld && !cartHitched && !CART.isMoving(cart)) CART.settleCart(state, cart);
    }
  }

  // -------------------- CAVALO (MONTARIA + ATRELAGEM DA CARROÇA) --------------------

  function mountHorse() {
    if (!HORSE || !state.horse || runtime.horseMounted) return false;
    if (!HORSE.canMount(state.horse, state.player.x, state.player.y)) {
      showToast(`🐎 Chegue mais perto de ${state.horse.name || 'Alazão'} para montar.`);
      return true;
    }
    releaseCart(true);
    runtime.horseMounted = true;
    runtime.cam.horseMounted = true;
    state.player.x = state.horse.x;
    state.player.y = state.horse.y;
    runtime.swingTimer = 0;
    runtime.equipDip = 1;
    runtime.horseHoofAcc = 0;
    if (AUDIO.playHorseNeigh) AUDIO.playHorseNeigh();
    showToast(`🐎 Montado em ${state.horse.name || 'Alazão'}! Shift galopa • [R] atrela carroça • [E] desmonta`);
    return true;
  }

  function dismountHorse(silent = false) {
    if (!runtime.horseMounted) return;
    runtime.horseMounted = false;
    runtime.cam.horseMounted = false;
    if (HORSE && state.horse) {
      const spot = HORSE.findDismountSpot(state, state.horse);
      state.player.x = spot.x;
      state.player.y = spot.y;
    }
    runtime.equipDip = 1;
    if (!silent) AUDIO.playClick();
  }

  function toggleHitchCart() {
    if (!HORSE || !CART || !state.horse || !state.cart) return false;
    if (state.horse.hitched) {
      HORSE.unhitchCart(state.horse, state.cart);
      if (AUDIO.playHorseHitch) AUDIO.playHorseHitch(false);
      showToast('🛒 Carroça desatrelada do cavalo.');
      return true;
    }
    if (!runtime.horseMounted) {
      const distPlayerHorse = Math.hypot(state.player.x - state.horse.x, state.player.y - state.horse.y);
      if (distPlayerHorse > 4.2 && !isPlayerNearCart(3.4)) return false;
    }
    releaseCart(true);
    const res = HORSE.hitchCart(state, state.horse, state.cart);
    if (!res.ok) {
      showToast(`🐎 ${res.message || 'Aproxime o cavalo da carroça para atrelar.'}`);
      return true;
    }
    if (AUDIO.playHorseHitch) AUDIO.playHorseHitch(true);
    if (AUDIO.playHorseNeigh) AUDIO.playHorseNeigh();
    spawnParticles(state.cart.x, state.cart.y, '#ffe49e', 6);
    showToast('🐎🛒 Carroça atrelada ao cavalo! Segure Shift para galopar com a carga.');
    return true;
  }

  function updateHorse(dt) {
    if (!HORSE || !state.horse) return;
    if (!runtime.horseStepped) {
      HORSE.stepIdle(state.horse, dt);
    }
    runtime.horseStepped = false;
    runtime.horseSettleTimer -= dt;
    if (runtime.horseSettleTimer <= 0) {
      runtime.horseSettleTimer = 2.5;
      if (!runtime.horseMounted && state.horse.speed < 0.05) {
        HORSE.settleHorse(state, state.horse);
        if (state.horse.hitched && CART && state.cart) {
          HORSE.stepHitchedCart(state, state.horse, state.cart, 0);
        }
      }
    }
  }

  function isInHorse(x, y, pad = 0) {
    return !!(HORSE && state.horse && HORSE.isPointInHorse(state.horse, x, y, pad));
  }

  // Rotina dos moradores: cada um anda (de verdade, desviando de tudo) até o ponto do horário atual
  // (DATA.NPC_SCHEDULES). Chegando lá, fica de frente para o que está fazendo e dá uns passinhos em volta.
  const NPC_WALK_SPEED = 1.75; // blocos por segundo
  // A carroça e o cavalo não moram na grade: o caminho dos moradores desvia deles à parte
  const NPC_PATH_OPTS = { npc: true, avoid: (x, y) => isInCart(x, y, 0.3) || isInHorse(x, y, 0.3) };
  function npcFaceDir(pos, dir) {
    pos.dir = dir || 'down';
    pos.rotY = { down: 0, right: -Math.PI / 2, up: Math.PI, left: Math.PI / 2 }[pos.dir] || 0;
  }
  // Estações internas por onde o Pedro circula atendendo e organizando a Vendinha
  const PEDRO_SHOP_WAYPOINTS = [
    { x: VX + 31, y: VY + 4, dir: 'up', label: 'Atendendo no Balcão da Vendinha' },
    { x: VX + 32, y: VY + 4, dir: 'up', label: 'Atendendo no Balcão da Vendinha' },
    { x: VX + 29, y: VY + 3, dir: 'up', label: 'Organizando as Gavetas de Sementes' },
    { x: VX + 29, y: VY + 5, dir: 'left', label: 'Arrumando as Prateleiras' },
    { x: VX + 30, y: VY + 6, dir: 'down', label: 'Cuidando da Vitrine da Vendinha' },
    { x: VX + 32, y: VY + 5, dir: 'down', label: 'Recebendo Clientes na Entrada' }
  ];

  function updateNpcs(dt) {
    if (!runtime.npcNav) runtime.npcNav = {};
    for (const [id, npc] of Object.entries(NPCS)) {
      const pos = state.npcStates[id];
      if (!pos) continue;
      const nav = runtime.npcNav[id] || (runtime.npcNav[id] = { goal: null, path: null, wait: 0, idle: 2 + Math.random() * 3, home: null, patrolIdx: 0 });
      const slot = STATE.getNpcScheduleTarget(state, id);
      const gk = `${slot.x},${slot.y}`;
      if (nav.goal !== gk) {
        nav.goal = gk;
        nav.path = null;
        nav.home = { x: slot.x, y: slot.y, dir: slot.dir, label: slot.label };
        nav.wait = 0;
      }
      const activeHome = nav.home || slot;
      pos.activity = activeHome.label || slot.label || npc.role || '';
      // Caminho até o ponto da rotina (refeito se travar)
      if (!nav.path) {
        const atGoal = Math.abs(pos.x - activeHome.x) < 0.06 && Math.abs(pos.y - activeHome.y) < 0.06;
        if (!atGoal && !nav.arrived) {
          nav.path = STATE.findWalkPath(state, pos.x, pos.y, activeHome.x, activeHome.y, NPC_PATH_OPTS);
          if (!nav.path) {
            // Sem caminho (algo do jogador fechou a passagem): longe da vista ele "chega" sozinho
            const far = Math.hypot(pos.x - state.player.x, pos.y - state.player.y) > 16;
            if (far) { pos.x = activeHome.x; pos.y = activeHome.y; }
            nav.arrived = true;
            npcFaceDir(pos, activeHome.dir);
          }
        }
      }
      if (nav.path && nav.path.length) {
        nav.arrived = false;
        const next = nav.path[0];
        // Não atropela o jogador nem entra na carroça (ela pode ter sido empurrada para o caminho):
        // espera um pouco e procura outro caminho
        const pRound = [Math.round(state.player.x), Math.round(state.player.y)];
        if ((pRound[0] === next.x && pRound[1] === next.y) || isInCart(next.x, next.y, 0.3) || isInHorse(next.x, next.y, 0.3)) {
          nav.wait += dt;
          pos.moving = false;
          if (nav.wait > 1.6) { nav.wait = 0; nav.path = null; }
          continue;
        }
        nav.wait = 0;
        const dx = next.x - pos.x, dy = next.y - pos.y;
        const d = Math.hypot(dx, dy);
        const step = NPC_WALK_SPEED * dt;
        if (d <= step) {
          pos.x = next.x; pos.y = next.y;
          nav.path.shift();
        } else {
          pos.x += (dx / d) * step;
          pos.y += (dy / d) * step;
        }
        if (d > 0.001) {
          const target = Math.atan2(-dx, dy);
          let diff = target - (pos.rotY || 0);
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          pos.rotY = (pos.rotY || 0) + diff * Math.min(1, dt * 10);
          pos.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
        }
        pos.moving = true;
        pos.walkPhase = (pos.walkPhase || 0) + dt * 13;
        if (!nav.path.length) {
          nav.path = null;
          if (Math.abs(pos.x - activeHome.x) < 0.06 && Math.abs(pos.y - activeHome.y) < 0.06) {
            nav.arrived = true;
            npcFaceDir(pos, activeHome.dir);
          }
        }
        continue;
      }
      pos.moving = false;
      // Parado no ponto: Pedro circula pelas estações internas da Vendinha; outros NPCs dão um passo para o lado e voltam
      nav.idle -= dt;
      if (nav.idle <= 0 && nav.arrived) {
        if (id === 'pedro') {
          nav.idle = 2.6 + Math.random() * 2.2;
          const candidates = PEDRO_SHOP_WAYPOINTS.filter((wp) =>
            (Math.abs(wp.x - pos.x) > 0.4 || Math.abs(wp.y - pos.y) > 0.4) &&
            !STATE.isTileBlockedForMovement(state, wp.x, wp.y, { npc: true }) &&
            !STATE.isTileOccupiedByEntity(state, wp.x, wp.y) &&
            !isInCart(wp.x, wp.y, 0.3)
          );
          if (candidates.length) {
            nav.patrolIdx = ((nav.patrolIdx || 0) + 1) % candidates.length;
            const pick = Math.random() < 0.65
              ? candidates[nav.patrolIdx % candidates.length]
              : candidates[Math.floor(Math.random() * candidates.length)];
            const p = STATE.findWalkPath(state, pos.x, pos.y, pick.x, pick.y, NPC_PATH_OPTS);
            if (p && p.length) {
              nav.home = { x: pick.x, y: pick.y, dir: pick.dir, label: pick.label };
              nav.path = p;
              nav.arrived = false;
            }
          }
        } else {
          nav.idle = 4 + Math.random() * 6;
          const h = nav.home || slot;
          const offHome = Math.abs(pos.x - h.x) > 0.06 || Math.abs(pos.y - h.y) > 0.06;
          if (offHome) {
            nav.path = STATE.findWalkPath(state, pos.x, pos.y, h.x, h.y, NPC_PATH_OPTS);
            nav.arrived = false;
          } else if (Math.random() < 0.55) {
            const opts = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([ox, oy]) => ({ x: h.x + ox, y: h.y + oy }))
              .filter((t) => !STATE.isTileBlockedForMovement(state, t.x, t.y, { npc: true }) && !STATE.isTileOccupiedByEntity(state, t.x, t.y) && !isInCart(t.x, t.y, 0.3));
            if (opts.length) {
              nav.path = [opts[Math.floor(Math.random() * opts.length)]];
              nav.arrived = false;
            }
          }
        }
      }
      if (nav.arrived && nav.path === null && !pos.moving) {
        const h = nav.home || slot;
        if (Math.abs(pos.x - h.x) < 0.06 && Math.abs(pos.y - h.y) < 0.06 && pos.dir !== h.dir) npcFaceDir(pos, h.dir);
      }
    }
  }

  // -------------------- IA DOS FAZENDEIROS CONTRATADOS (RITMO CALMO) --------------------
  function getHelperHomeSpot(index) {
    const spots = [
      { x: VX + 7, y: VY + 10 },
      { x: VX + 9, y: VY + 10 },
      { x: VX + 6, y: VY + 11 }
    ];
    return spots[index % spots.length];
  }

  function helperFacePoint(h, tx, ty, dt) {
    const dx = tx - h.x;
    const dy = ty - h.y;
    if (Math.hypot(dx, dy) > 0.01) {
      const target = Math.atan2(-dx, dy);
      let diff = target - (h.rotY || 0);
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      h.rotY = (h.rotY || 0) + diff * Math.min(1, dt * 8);
      h.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    }
  }

  function updateHelpers(dt) {
    const helpers = state.helpers;
    if (!Array.isArray(helpers) || !helpers.length) return;
    if (!runtime.helperNav) runtime.helperNav = {};

    const nowSec = runtime.animTick / 60;
    const claimed = new Set();
    for (const h of helpers) {
      const n = runtime.helperNav[h.id];
      if (h.active && n && n.targetKey) claimed.add(n.targetKey);
    }

    const helperDefs = FARM_HELPERS || [];
    for (let idx = 0; idx < helpers.length; idx++) {
      const h = helpers[idx];
      const def = helperDefs.find((d) => d.id === h.id) || { walkSpeed: 1.15, harvestTime: 3.4, plantTime: 3.8, restTime: 2.2 };
      const nav = runtime.helperNav[h.id] || (runtime.helperNav[h.id] = {
        targetKey: null,
        tx: 0,
        ty: 0,
        kind: null,
        path: null,
        workTimer: 0,
        restTimer: 0,
        wait: 0,
        swingPulse: 0,
        blockedUntil: {}
      });

      if (h.swingTimer > 0) h.swingTimer = Math.max(0, h.swingTimer - dt);

      if (!h.active) {
        h.moving = false;
        h.taskKind = null;
        h.activity = 'Descansando (pausado)';
        if (nav.targetKey) {
          claimed.delete(nav.targetKey);
          nav.targetKey = null;
          nav.kind = null;
          nav.path = null;
          nav.workTimer = 0;
        }
        continue;
      }

      // 1. Pausa calma entre um canteiro e outro
      if (nav.restTimer > 0) {
        nav.restTimer = Math.max(0, nav.restTimer - dt);
        h.moving = false;
        h.taskKind = null;
        h.activity = 'Recuperando o fôlego...';
        continue;
      }

      // 2. Executando colheita ou plantio no canteiro alvo
      if (nav.workTimer > 0 && nav.targetKey) {
        const plot = state.tilled[nav.targetKey];
        if (plot && plot.crop && !plot.crop.ready && STATE.growPlot) STATE.growPlot(state, plot);
        const stillValid = nav.kind === 'harvest'
          ? !!(plot && plot.crop && plot.crop.ready)
          : !!(plot && !plot.crop && STATE.findHelperSeed(state));

        if (!stillValid) {
          claimed.delete(nav.targetKey);
          nav.targetKey = null;
          nav.kind = null;
          nav.path = null;
          nav.workTimer = 0;
          h.taskKind = null;
          continue;
        }

        h.moving = false;
        h.taskKind = nav.kind;
        helperFacePoint(h, nav.tx, nav.ty, dt);
        const cropName = nav.kind === 'harvest' && plot && plot.crop && ITEMS[plot.crop.id]
          ? ITEMS[plot.crop.id].name
          : '';
        h.activity = nav.kind === 'harvest'
          ? (cropName ? `Colhendo ${cropName}...` : 'Colhendo lavoura...')
          : 'Plantando sementes...';

        nav.swingPulse -= dt;
        if (nav.swingPulse <= 0) {
          nav.swingPulse = 0.95;
          h.swingTimer = 0.42;
        }

        nav.workTimer -= dt;
        if (nav.workTimer <= 0) {
          const isHostAuth = !mp || !mp.isOnline() || mp.isHost();
          const distPlayer = Math.hypot(h.x - state.player.x, h.y - state.player.y);
          if (isHostAuth && nav.kind === 'harvest') {
            const res = STATE.helperHarvestPlot(state, h, nav.tx, nav.ty);
            if (res.ok) {
              const itemDef = ITEMS[res.itemId];
              spawnParticles(nav.tx, nav.ty, '#9ff26b', 8);
              if (distPlayer < 18) {
                const destIcon = res.deliveredTo === 'storage' ? '🏠' : '📦';
                spawnFloatingText(nav.tx, nav.ty, `🧑‍🌾 +${res.qty} ${itemDef ? itemDef.name : ''} ${destIcon}`, '#c8ff8c');
              }
              if (distPlayer < 14) AUDIO.playHarvest();
              markMpDirty('helper_harvest');
              renderHud();
            }
          } else if (isHostAuth && nav.kind === 'plant') {
            const res = STATE.helperPlantPlot(state, h, nav.tx, nav.ty);
            if (res.ok) {
              const cropItem = ITEMS[res.cropId];
              spawnParticles(nav.tx, nav.ty, '#e8d08e', 6);
              if (distPlayer < 18) {
                spawnFloatingText(nav.tx, nav.ty, `🌱 ${cropItem ? cropItem.name : 'Plantado'}`, '#ffe89e');
              }
              if (distPlayer < 14) AUDIO.playPlant();
              markMpDirty('helper_plant');
              renderHotbar();
            }
          }
          claimed.delete(nav.targetKey);
          nav.targetKey = null;
          nav.kind = null;
          nav.path = null;
          nav.workTimer = 0;
          nav.restTimer = def.restTime;
          h.taskKind = null;
        }
        continue;
      }

      // 3. Se já tem alvo, valida e caminha devagar até ele
      if (nav.targetKey) {
        const plot = state.tilled[nav.targetKey];
        if (plot && plot.crop && !plot.crop.ready && STATE.growPlot) STATE.growPlot(state, plot);
        const stillValid = nav.kind === 'harvest'
          ? !!(plot && plot.crop && plot.crop.ready)
          : !!(plot && !plot.crop && STATE.findHelperSeed(state));

        if (!stillValid) {
          claimed.delete(nav.targetKey);
          nav.targetKey = null;
          nav.kind = null;
          nav.path = null;
          h.taskKind = null;
        } else {
          const distGoal = Math.hypot(h.x - nav.tx, h.y - nav.ty);
          if (distGoal <= 1.25) {
            nav.path = null;
            nav.workTimer = nav.kind === 'harvest' ? def.harvestTime : def.plantTime;
            nav.swingPulse = 0.15;
            h.moving = false;
            h.taskKind = nav.kind;
            helperFacePoint(h, nav.tx, nav.ty, dt);
            continue;
          }
          if (!nav.path) {
            nav.path = STATE.findWalkPath(state, h.x, h.y, nav.tx, nav.ty, NPC_PATH_OPTS);
            if (!nav.path) {
              nav.blockedUntil[nav.targetKey] = nowSec + 8;
              claimed.delete(nav.targetKey);
              nav.targetKey = null;
              nav.kind = null;
              h.moving = false;
              continue;
            }
          }
        }
      }

      // 4. Sem alvo: procura primeiro plantas prontas para colher, depois canteiros vazios para plantar
      if (!nav.targetKey) {
        let bestHarvest = null;
        let bestHarvestDist = Infinity;
        let bestPlant = null;
        let bestPlantDist = Infinity;
        let hasEmptyPlots = false;
        const canPlantNow = !!STATE.findHelperSeed(state);

        for (const [key, plot] of Object.entries(state.tilled || {})) {
          if (!plot) continue;
          if (claimed.has(key)) continue;
          if (nav.blockedUntil[key] && nav.blockedUntil[key] > nowSec) continue;
          const parts = key.split(',');
          const tx = Number(parts[0]);
          const ty = Number(parts[1]);
          if (!Number.isFinite(tx) || !Number.isFinite(ty)) continue;

          if (plot.crop) {
            if (!plot.crop.ready && STATE.growPlot) STATE.growPlot(state, plot);
            if (plot.crop.ready) {
              const d = Math.hypot(tx - h.x, ty - h.y);
              if (d < bestHarvestDist) {
                bestHarvestDist = d;
                bestHarvest = { key, tx, ty };
              }
            }
          } else {
            hasEmptyPlots = true;
            if (canPlantNow) {
              const d = Math.hypot(tx - h.x, ty - h.y);
              if (d < bestPlantDist) {
                bestPlantDist = d;
                bestPlant = { key, tx, ty };
              }
            }
          }
        }

        const chosen = bestHarvest
          ? { key: bestHarvest.key, tx: bestHarvest.tx, ty: bestHarvest.ty, kind: 'harvest' }
          : (bestPlant ? { key: bestPlant.key, tx: bestPlant.tx, ty: bestPlant.ty, kind: 'plant' } : null);

        if (chosen) {
          const path = Math.hypot(h.x - chosen.tx, h.y - chosen.ty) <= 1.25
            ? []
            : STATE.findWalkPath(state, h.x, h.y, chosen.tx, chosen.ty, NPC_PATH_OPTS);
          if (path) {
            nav.targetKey = chosen.key;
            nav.tx = chosen.tx;
            nav.ty = chosen.ty;
            nav.kind = chosen.kind;
            nav.path = path.length ? path : null;
            claimed.add(chosen.key);
            h.taskKind = chosen.kind;
            h.activity = chosen.kind === 'harvest' ? 'Indo colher' : 'Indo plantar';
            if (!path.length) {
              nav.workTimer = chosen.kind === 'harvest' ? def.harvestTime : def.plantTime;
              nav.swingPulse = 0.15;
              h.moving = false;
              continue;
            }
          } else {
            nav.blockedUntil[chosen.key] = nowSec + 8;
          }
        } else {
          // Sem trabalho imediato: volta calmamente perto da varanda
          h.taskKind = null;
          h.activity = (hasEmptyPlots && !canPlantNow) ? 'Sem sementes (Baú/Mochila)' : 'Aguardando lavoura';
          const home = getHelperHomeSpot(idx);
          const distHome = Math.hypot(h.x - home.x, h.y - home.y);
          if (distHome > 2.2) {
            if (!nav.path) {
              nav.path = STATE.findWalkPath(state, h.x, h.y, home.x, home.y, NPC_PATH_OPTS);
            }
          } else {
            nav.path = null;
            h.moving = false;
            continue;
          }
        }
      }

      // 5. Caminhada em velocidade baixa (ritmo calmo)
      if (nav.path && nav.path.length) {
        const next = nav.path[0];
        const pRound = [Math.round(state.player.x), Math.round(state.player.y)];
        if ((pRound[0] === next.x && pRound[1] === next.y) || isInCart(next.x, next.y, 0.3) || isInHorse(next.x, next.y, 0.3)) {
          nav.wait += dt;
          h.moving = false;
          if (nav.wait > 1.8) {
            nav.wait = 0;
            nav.path = null;
          }
          continue;
        }
        nav.wait = 0;
        const dx = next.x - h.x;
        const dy = next.y - h.y;
        const d = Math.hypot(dx, dy);
        const step = def.walkSpeed * dt;
        if (d <= step) {
          h.x = next.x;
          h.y = next.y;
          nav.path.shift();
        } else {
          h.x += (dx / d) * step;
          h.y += (dy / d) * step;
        }
        if (d > 0.001) {
          const target = Math.atan2(-dx, dy);
          let diff = target - (h.rotY || 0);
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          h.rotY = (h.rotY || 0) + diff * Math.min(1, dt * 8);
          h.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
        }
        h.moving = true;
        h.walkPhase = (h.walkPhase || 0) + dt * 9;
        if (nav.targetKey) {
          h.activity = nav.kind === 'harvest' ? 'Indo colher' : 'Indo plantar';
        }
        if (!nav.path.length) {
          nav.path = null;
        }
      } else {
        h.moving = false;
      }
    }
  }

  // Animais do jogador: saem do abrigo de manhã (sol), voltam à tarde ou quando chove e passeiam na frente da porta
  function updateOwnedAnimalShelter(ani, def, dt, outsideTime, geoById) {
    const geo = geoById.get(ani.buildingId);
    if (!geo) return true;
    if (ani.inside) {
      // Saem um de cada vez pela porta
      if (outsideTime && Math.random() < dt * 0.7) {
        const f = WORLD.DOOR_FACING[geo.facing] || WORLD.DOOR_FACING.S;
        ani.inside = false;
        ani.x = geo.door.x;
        ani.y = geo.door.y;
        ani.rotY = Math.atan2(-f.fx, f.fy) + (Math.random() - 0.5) * 0.8;
        ani.moving = true;
        ani.pauseTimer = 1.2 + Math.random();
        ani.returnTimer = 0;
      }
      return true;
    }
    if (outsideTime) return false;
    // Hora de recolher: anda até a porta e entra (se travar no caminho, entra mesmo assim)
    const dx = geo.door.x - ani.x, dy = geo.door.y - ani.y;
    const d = Math.hypot(dx, dy);
    ani.returnTimer = (ani.returnTimer || 0) + dt;
    if (d < 0.45 || ani.returnTimer > 25) {
      ani.inside = true;
      ani.moving = false;
      return true;
    }
    const step = Math.min(d, (def.speed || 0.6) * 1.35 * dt);
    const nx = ani.x + (dx / d) * step, ny = ani.y + (dy / d) * step;
    ani.rotY = Math.atan2(-dx, dy);
    ani.moving = true;
    const blockedAt = (x, y) => STATE.isTileBlockedForMovement(state, Math.round(x), Math.round(y), { npc: true }) || isInCart(x, y, 0.2);
    if (!blockedAt(nx, ny)) {
      ani.x = nx;
      ani.y = ny;
    } else {
      // Contorna pelo eixo livre
      const sx = ani.x + Math.sign(dx) * step;
      const sy = ani.y + Math.sign(dy) * step;
      if (Math.abs(dx) > 0.05 && !blockedAt(sx, ani.y)) ani.x = sx;
      else if (Math.abs(dy) > 0.05 && !blockedAt(ani.x, sy)) ani.y = sy;
    }
    ani.walkPhase = (ani.walkPhase || 0) + dt * 2.6;
    return true;
  }

  function isInCart(x, y, pad = 0) {
    return !!(CART && state.cart && CART.isPointInCart(state.cart, x, y, pad));
  }

  // A carroça chegou em cima do bicho: ele sai da frente (para longe do meio da carroça)
  function nudgeAnimalOutOfCart(ani, dt) {
    if (!isInCart(ani.x, ani.y, 0.15)) return;
    const cart = state.cart;
    const [lx, lz] = CART.toLocal(cart, ani.x, ani.y);
    // Sai pelo lado mais perto (de lado ou pela frente/trás)
    const side = Math.abs(lx) / 0.5 > Math.abs(lz - 0.3) / 0.9;
    const dir = side
      ? CART.toWorld(0, 0, cart.rot, lx >= 0 ? 1 : -1, 0)
      : CART.toWorld(0, 0, cart.rot, 0, lz >= 0.3 ? 1 : -1);
    const step = 2.4 * dt;
    const nx = ani.x + dir[0] * step, ny = ani.y + dir[1] * step;
    if (!STATE.isTileBlockedForMovement(state, Math.round(nx), Math.round(ny), { npc: true })) {
      ani.x = nx;
      ani.y = ny;
      ani.rotY = Math.atan2(-dir[0], dir[1]);
      ani.moving = true;
      ani.walkPhase = (ani.walkPhase || 0) + dt * 5;
    }
  }

  function updateAnimals(dt) {
    const outsideTime = RANCH ? RANCH.isAnimalOutsideTime(state) : true;
    const geoById = new Map();
    if (WORLD.getPlacedBuildings) {
      WORLD.syncPlacedBuildings(state);
      for (const b of WORLD.getPlacedBuildings()) geoById.set(b.uid, b);
    }
    for (const ani of Object.values(state.animalStates || {})) {
      const def = (ANIMALS && ANIMALS[ani.species]) || { speed: 0.6, canSwim: false };
      if (!ani.inside) nudgeAnimalOutOfCart(ani, dt);
      if (ani.owned && updateOwnedAnimalShelter(ani, def, dt, outsideTime, geoById)) continue;

      // Sons espontâneos dos animais soltos (com volume proporcional à distância até o jogador)
      if (ani.voiceTimer === undefined) {
        ani.voiceTimer = 3.5 + Math.random() * 14.0;
      } else {
        ani.voiceTimer -= dt;
        if (ani.voiceTimer <= 0) {
          ani.voiceTimer = 7.0 + Math.random() * 16.0;
          const distToPlayer = Math.hypot(ani.x - state.player.x, ani.y - state.player.y);
          const maxHearDist = 18.0;
          const nowMs = performance.now();
          if (distToPlayer < maxHearDist && nowMs - (runtime.lastAmbientAnimalSoundAt || 0) > 1800) {
            runtime.lastAmbientAnimalSoundAt = nowMs;
            const prox = Math.max(0.18, 1 - (distToPlayer / maxHearDist) * 0.82);
            AUDIO.playAnimalSound(ani.species, prox * 0.85);
          }
        }
      }

      ani.pauseTimer = (ani.pauseTimer || 0) - dt;
      if (ani.pauseTimer <= 0) {
        if (ani.moving) {
          ani.moving = false;
          ani.pauseTimer = 1.6 + Math.random() * 2.8;
        } else {
          ani.moving = true;
          ani.pauseTimer = 1.2 + Math.random() * 2.2;
          const distHome = Math.hypot(ani.x - ani.homeX, ani.y - ani.homeY);
          if (distHome > (ani.radius || 3.2) * 0.78) {
            // Volta suavemente para perto do pasto/galinheiro
            const toHomeX = ani.homeX - ani.x;
            const toHomeY = ani.homeY - ani.y;
            ani.rotY = Math.atan2(-toHomeX, toHomeY) + (Math.random() - 0.5) * 0.5;
          } else {
            ani.rotY = Math.random() * Math.PI * 2;
          }
        }
      }
      if (!ani.moving) continue;

      const rotY = ani.rotY || 0;
      const vx = -Math.sin(rotY);
      const vz = Math.cos(rotY);
      const step = (def.speed || 0.6) * dt;
      const nx = ani.x + vx * step;
      const ny = ani.y + vz * step;
      const tx = Math.round(nx);
      const ty = Math.round(ny);
      const blocked = STATE.isTileBlockedForMovement(state, tx, ty, { npc: !def.canSwim });
      const distNext = Math.hypot(nx - ani.homeX, ny - ani.homeY);
      const nearPlayer = Math.hypot(nx - state.player.x, ny - state.player.y) < 0.75;
      const intoCart = isInCart(nx, ny, 0.25) || isInHorse(nx, ny, 0.25);

      if (blocked || distNext > (ani.radius || 3.2) || nearPlayer || intoCart) {
        ani.rotY = rotY + Math.PI * (0.65 + Math.random() * 0.7);
        ani.pauseTimer = Math.min(ani.pauseTimer, 0.5);
        ani.moving = false;
      } else {
        ani.x = nx;
        ani.y = ny;
        ani.walkPhase = (ani.walkPhase || 0) + dt * 2.6;
        ani.dir = Math.abs(vx) > Math.abs(vz) ? (vx > 0 ? 'right' : 'left') : (vz > 0 ? 'down' : 'up');
      }
    }
  }

  // -------------------- VAGALUMES 3D (modelo gerado na Tripo AI) --------------------
  // Só visual (não vai no save): ~10 vagalumes voam em volta de você nas noites sem chuva (menos no inverno),
  // escolhendo para onde ir, fugindo quando você chega perto, batendo as asas e piscando a lanterna.
  const FIREFLY_COUNT = 10;
  function fireflyNightActive() {
    if (!renderer3d || runtime.cam.mode === '2d' || !renderer3d.hasFireflyModel || !renderer3d.hasFireflyModel()) return false;
    if (state.weather === 'rainy' || STATE.getSeasonName(state) === 'Inverno') return false;
    if (state.timeMinutes < 1130) return false; // a partir das 18:50
    if (WORLD.isInsideAnyInterior && WORLD.isInsideAnyInterior(state.player.x, state.player.y)) return false;
    if (WORLD.isInsideHouse(state.player.x, state.player.y)) return false;
    if (WORLD.isInsideShop && WORLD.isInsideShop(state.player.x, state.player.y)) return false;
    if (WORLD.isInsideCave && WORLD.isInsideCave(state.player.x, state.player.y)) return false;
    return true;
  }
  function placeFirefly(f, nearPlayer) {
    const a = Math.random() * Math.PI * 2, r = nearPlayer ? 2.5 + Math.random() * 7.5 : 3 + Math.random() * 8;
    f.x = state.player.x + 0.5 + Math.cos(a) * r;
    f.z = state.player.y + 0.5 + Math.sin(a) * r;
    f.y = groundY(f.x, f.z) + 0.5 + Math.random() * 1.3;
    f.vx = 0; f.vy = 0; f.vz = 0;
    f.goal = null;
    f.goalTimer = 0;
    return f;
  }
  function updateFireflies(dt) {
    const list = runtime.fireflies || (runtime.fireflies = []);
    const active = fireflyNightActive();
    if (active) {
      while (list.length < FIREFLY_COUNT) {
        list.push(placeFirefly({ size: 0.24 + Math.random() * 0.08, fade: 0, t: 0, phase: Math.random() * 6.28, wing: Math.random() * 6.28, rotY: Math.random() * 6.28, tilt: 0, glow: 1, speed: 0.55 + Math.random() * 0.45 }, true));
      }
    }
    const px = state.player.x + 0.5, pz = state.player.y + 0.5;
    for (let i = list.length - 1; i >= 0; i--) {
      const f = list[i];
      f.t += dt;
      f.fade += ((active ? 1 : 0) - f.fade) * Math.min(1, dt * 1.2);
      if (!active && f.fade < 0.02) { list.splice(i, 1); continue; }
      if (Math.hypot(f.x - px, f.z - pz) > 16) { placeFirefly(f, true); f.fade = 0; continue; }
      // Novo destino de tempos em tempos (perto de onde está e sem se afastar demais de você)
      f.goalTimer -= dt;
      const toGoal = f.goal ? Math.hypot(f.goal[0] - f.x, f.goal[2] - f.z) : 0;
      if (!f.goal || f.goalTimer <= 0 || toGoal < 0.3) {
        let gx = f.x + (Math.random() - 0.5) * 5, gz = f.z + (Math.random() - 0.5) * 5;
        const dp = Math.hypot(gx - px, gz - pz);
        if (dp > 10) { gx = px + (gx - px) * (8 / dp); gz = pz + (gz - pz) * (8 / dp); }
        f.goal = [gx, groundY(gx, gz) + 0.45 + Math.random() * 1.5, gz];
        f.goalTimer = 2.5 + Math.random() * 4;
      }
      // Foge quando você chega perto
      const dx = f.x - px, dz = f.z - pz, dpl = Math.hypot(dx, dz);
      if (dpl < 1.7) {
        const k = 2.8 / Math.max(0.2, dpl);
        f.goal = [f.x + dx * k, groundY(f.x, f.z) + 1.2 + Math.random() * 0.8, f.z + dz * k];
        f.goalTimer = 2;
      }
      const gx = f.goal[0] - f.x, gy = f.goal[1] - f.y, gz = f.goal[2] - f.z;
      const gl = Math.hypot(gx, gy, gz) || 1;
      const sp = f.speed * (dpl < 1.7 ? 2.2 : 1);
      const k = Math.min(1, dt * 1.6);
      f.vx += ((gx / gl) * sp - f.vx) * k;
      f.vy += ((gy / gl) * sp * 0.6 - f.vy) * k;
      f.vz += ((gz / gl) * sp - f.vz) * k;
      f.x += f.vx * dt;
      f.z += f.vz * dt;
      f.y += f.vy * dt + Math.sin(f.t * 3.1 + f.phase) * 0.12 * dt; // leve sobe-e-desce
      f.y = Math.max(f.y, groundY(f.x, f.z) + 0.3);
      // Vira para onde voa e inclina para a frente quando acelera
      const hs = Math.hypot(f.vx, f.vz);
      if (hs > 0.05) {
        let diff = Math.atan2(-f.vx, f.vz) - f.rotY;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        f.rotY += diff * Math.min(1, dt * 5);
      }
      f.tilt += (Math.min(0.5, hs * 0.4) - f.tilt) * Math.min(1, dt * 4);
      f.wing += dt * 42;
      f.glow = 0.5 + 0.5 * Math.sin(f.t * 2.3 + f.phase); // lanterna piscando devagar
    }
  }

  function updateAmbientEffects(dt) {
    updateFireflies(dt);
    // Fumaça da chaminé da casa (2D e 3D)
    if (Math.random() < dt * 2.2) {
      runtime.particles.push({
        x: (VX + 7.5) * TILE_SIZE,
        y: (VY + 0.1) * TILE_SIZE,
        vx: 10 + Math.random() * 10,
        vy: -30 - Math.random() * 14,
        life: 1.6,
        maxLife: 1.6,
        color: 'rgba(240, 240, 240, 0.58)',
        size: 6
      });
      runtime.particles3D.push({
        x: VX + 7.5 + (Math.random() - 0.5) * 0.18,
        y: 5.2,
        z: VY + 0.15 + (Math.random() - 0.5) * 0.14,
        vx: 0.24 + Math.random() * 0.18,
        vy: 0.78 + Math.random() * 0.32,
        vz: (Math.random() - 0.5) * 0.18,
        life: 1.9,
        maxLife: 1.9,
        color: [0.95, 0.94, 0.92],
        size: 0.12
      });
    }

    // Névoa e respingos subindo do poço da cachoeira (só quando o jogador está por perto)
    const WF = WORLD.WATERFALL;
    const fallX = (WF.x0 + WF.x1) / 2;
    if (runtime.cam.mode !== '2d' && Math.hypot(state.player.x + 0.5 - fallX, state.player.y + 0.5 - WF.baseZ) < 34) {
      let spray = 0;
      for (const p of runtime.particles3D) if (p.spray) spray++;
      if (spray < 70 && Math.random() < dt * 34) {
        runtime.particles3D.push({
          x: WF.x0 + Math.random() * (WF.x1 - WF.x0),
          y: -0.05 + Math.random() * 0.2,
          z: WF.baseZ + 0.05 + Math.random() * 0.55,
          vx: (Math.random() - 0.5) * 0.5,
          vy: 0.45 + Math.random() * 0.85,
          vz: 0.15 + Math.random() * 0.6,
          gravity: 0.22,
          life: 1.5,
          maxLife: 1.5,
          color: [0.9, 0.95, 1.0],
          size: 0.025 + Math.random() * 0.04,
          alphaScale: 0.5,
          spray: true
        });
      }
    }

    // Partículas atmosféricas 3D ao redor do jogador (pétalas, pólen dourado, folhas de outono, neve ou vagalumes)
    if (runtime.cam.mode !== '2d' && state.weather !== 'rainy' && runtime.particles3D.length < 110 && Math.random() < dt * 8.5) {
      const season = STATE.getSeasonName(state);
      const isNight = state.timeMinutes >= 1120;
      const rx = state.player.x + (Math.random() - 0.5) * 19;
      const ambY = groundY(rx + 0.5, state.player.y + 0.5); // vagalumes, pólen e folhas acompanham o relevo
      const rz = state.player.y + (Math.random() - 0.5) * 19;

      if (isNight && season !== 'Inverno') {
        runtime.particles3D.push({
          x: rx,
          y: ambY + 0.35 + Math.random() * 1.3,
          z: rz,
          vx: (Math.random() - 0.5) * 0.45,
          vy: (Math.random() - 0.5) * 0.25,
          vz: (Math.random() - 0.5) * 0.45,
          life: 2.4,
          maxLife: 2.4,
          color: [0.84, 1.0, 0.42],
          size: 0.055,
          flutter: 1.2
        });
      } else if (season === 'Verão') {
        runtime.particles3D.push({
          x: rx,
          y: ambY + 0.55 + Math.random() * 2.4,
          z: rz,
          vx: 0.18 + (Math.random() - 0.5) * 0.25,
          vy: 0.08 + (Math.random() - 0.5) * 0.18,
          vz: (Math.random() - 0.5) * 0.25,
          life: 2.8,
          maxLife: 2.8,
          color: [1.0, 0.92, 0.62],
          size: 0.04,
          flutter: 0.8
        });
      } else {
        const pCol = season === 'Primavera'
          ? (Math.random() < 0.65 ? [1.0, 0.76, 0.88] : [1.0, 0.95, 0.75])
          : season === 'Outono'
            ? (Math.random() < 0.5 ? [0.94, 0.48, 0.18] : [0.95, 0.74, 0.22])
            : [0.96, 0.98, 1.0];
        runtime.particles3D.push({
          x: rx,
          y: ambY + 3.3 + Math.random() * 2.4,
          z: rz,
          vx: 0.42 + (Math.random() - 0.5) * 0.38,
          vy: -0.58 - Math.random() * 0.32,
          vz: (Math.random() - 0.5) * 0.38,
          life: 3.6,
          maxLife: 3.6,
          color: pCol,
          size: season === 'Inverno' ? 0.045 : 0.055,
          flutter: 1.0
        });
      }
    }

    for (let i = runtime.particles.length - 1; i >= 0; i--) {
      const p = runtime.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) runtime.particles.splice(i, 1);
    }

    for (let i = runtime.particles3D.length - 1; i >= 0; i--) {
      const p = runtime.particles3D[i];
      const sway = p.flutter ? Math.sin(runtime.animTick * 0.065 + i * 1.7) * 0.28 * p.flutter : 0;
      if (p.gravity) p.vy -= p.gravity * dt;
      p.x += (p.vx + sway) * dt;
      p.y += p.vy * dt;
      p.z += (p.vz + sway * 0.6) * dt;
      p.life -= dt;
      if (p.life <= 0) runtime.particles3D.splice(i, 1);
    }

    for (let i = runtime.floatingTexts.length - 1; i >= 0; i--) {
      const ft = runtime.floatingTexts[i];
      ft.y -= 36 * dt;
      ft.rise3d += 0.85 * dt;
      ft.life -= dt;
      if (ft.life <= 0) runtime.floatingTexts.splice(i, 1);
    }
  }

  function updateCameraSmoothing(dt) {
    const cam = runtime.cam;
    if (runtime.photo) updatePhotoCamera(dt);
    const focusX = state.player.x + (runtime.photo ? runtime.photo.offX : 0);
    const focusZ = state.player.y + (runtime.photo ? runtime.photo.offZ : 0);
    const distJump = Math.hypot(focusX - cam.smoothX, focusZ - cam.smoothZ);
    if ((distJump > 6.0 && !runtime.photo) || cam.mode === 'first') {
      cam.smoothX = focusX;
      cam.smoothZ = focusZ;
    } else {
      const kp = 1 - Math.exp(-dt * (runtime.photo ? 6 : 10.5));
      cam.smoothX += (focusX - cam.smoothX) * kp;
      cam.smoothZ += (focusZ - cam.smoothZ) * kp;
    }

    // Em 1ª pessoa com Pointer Lock, resposta 1:1 instantânea igual ao Minecraft (sem atraso nem saltos!)
    if (cam.mode === 'first') {
      cam.smoothYaw = cam.yaw;
      cam.smoothPitch = cam.pitch;
    } else {
      const kr = 1 - Math.exp(-dt * 14.0);
      // Na caverna (vista em corte) a câmera olha mais de cima para as paredes não taparem o personagem
      const inCave = !runtime.photo && WORLD.isInsideCave && WORLD.isInsideCave(state.player.x, state.player.y);
      const wantPitch = inCave ? Math.min(cam.pitch, -1.0) : cam.pitch;
      cam.smoothYaw += (cam.yaw - cam.smoothYaw) * kr;
      cam.smoothPitch += (wantPitch - cam.smoothPitch) * (inCave ? 1 - Math.exp(-dt * 5) : kr);
      cam.smoothDist += (cam.dist - cam.smoothDist) * kr;
    }

    const sprinting = isGameplayActive() &&
      (runtime.keys.has('ShiftLeft') || runtime.keys.has('ShiftRight')) &&
      (runtime.keys.has('KeyW') || runtime.keys.has('ArrowUp'));
    const targetFovBoost = sprinting ? 0.11 : 0.0;
    cam.fovBoost = (cam.fovBoost || 0) + (targetFovBoost - (cam.fovBoost || 0)) * (1 - Math.exp(-dt * 10.0));

    const swDecay = Math.exp(-dt * 12.0);
    cam.swayX = (cam.swayX || 0) * swDecay;
    cam.swayY = (cam.swayY || 0) * swDecay;
  }

  function updateJumpAndViewmodel(dt) {
    if (!runtime.onGround || runtime.cam.jumpY > 0) {
      runtime.jumpVy -= 14.0 * dt;
      runtime.cam.jumpY += runtime.jumpVy * dt;
      if (runtime.cam.jumpY <= 0) {
        runtime.cam.jumpY = 0;
        runtime.jumpVy = 0;
        runtime.onGround = true;
        runtime.cam.landDip = 0.055;
      }
    }
    if (runtime.cam.landDip > 0) {
      runtime.cam.landDip = Math.max(0, runtime.cam.landDip - dt * 0.35);
    }
    if (runtime.equipDip > 0) {
      runtime.equipDip = Math.max(0, runtime.equipDip - dt * 6.5);
    }
  }

  function update(dt) {
    runtime.animTick += dt * 60;
    if (runtime.swingTimer > 0) {
      runtime.swingTimer = Math.max(0, runtime.swingTimer - dt);
    }

    updateAmbientEffects(dt);
    if (runtime.titleScreen) {
      // Animação cinematográfica de abertura: câmera orbita suavemente a fazenda 3D ao vivo
      runtime.titleAngle = (runtime.titleAngle || 2.35) + dt * 0.11;
      return;
    }
    updateJumpAndViewmodel(dt);
    updateCameraSmoothing(dt);

    // Multijogador: interpola jogadores remotos continuamente mesmo com menus abertos
    if (mp && mp.isOnline()) {
      mp.stepInterpolation(dt);
      runtime.remotePlayers = mp.getRemotePlayers();
      const heldSlotMp = state.inventory[state.selectedSlot];
      const movingNow = !isUiBlocked() && (
        runtime.keys.has('KeyW') || runtime.keys.has('KeyS') ||
        runtime.keys.has('KeyA') || runtime.keys.has('KeyD') ||
        runtime.keys.has('ArrowUp') || runtime.keys.has('ArrowDown') ||
        runtime.keys.has('ArrowLeft') || runtime.keys.has('ArrowRight') ||
        runtime.touchDir.x !== 0 || runtime.touchDir.y !== 0
      );
      mp.publishPose({
        x: state.player.x,
        y: state.player.y,
        rotY: is3DView() ? (Math.PI - runtime.cam.yaw) : (state.player.dir === 'left' ? Math.PI / 2 : state.player.dir === 'right' ? -Math.PI / 2 : state.player.dir === 'up' ? Math.PI : 0),
        dir: state.player.dir,
        moving: movingNow,
        walkPhase: runtime.walkPhase,
        swingTimer: runtime.swingTimer,
        heldItem: heldSlotMp ? heldSlotMp.id : null,
        shirtColor: state.player.shirtColor,
        ridingHorse: !!runtime.horseMounted,
        pushingCart: !!runtime.cartHeld
      });
    } else if (runtime.remotePlayers.length) {
      runtime.remotePlayers = [];
    }

    if (runtime.fishing) {
      updateFishing(dt);
      return;
    }

    // Pausa o mundo e desativa controles sempre que um menu estiver aberto ou o jogo não estiver ativo!
    if (!isGameplayActive() && runtime.cam.mode !== '2d' && runtime.touchDir.x === 0 && runtime.touchDir.y === 0) {
      return;
    }
    if (isUiBlocked()) return;

    // Com as mãos nos varais não dá para pular
    if (runtime.keys.has('Space') && runtime.onGround && !runtime.cartHeld) {
      runtime.jumpVy = runtime.horseMounted ? 5.1 : 4.35;
      runtime.onGround = false;
    }

    if (runtime.mouseHeldLeft && isGameplayActive()) {
      runtime.holdActionCooldown -= dt;
      if (runtime.holdActionCooldown <= 0) {
        runtime.holdActionCooldown = 0.27;
        performPrimaryAction();
      }
    }

    movePlayer(dt);
    updateCart(dt);
    updateHorse(dt);
    // Primeira visita à Caverna Cristalina
    if (state.cave && !state.cave.discovered && WORLD.isInsideCave && WORLD.isInsideCave(state.player.x, state.player.y)) {
      state.cave.discovered = true;
      AUDIO.playFishCatch();
      spawnFloatingText(state.player.x, state.player.y, '✨ Caverna Cristalina!', '#d8b8ff');
      showToast('✨ Você descobriu a Caverna Cristalina! Minere a ametista com a picareta, colha os cogumelos que brilham e pesque no lago escondido.');
    }
    updateNpcs(dt);
    updateHelpers(dt);
    updateAnimals(dt);

    // Relógio do jogo: 10 min a cada 4.2 segundos (no multijogador, apenas o anfitrião avança e transmite o relógio)
    if (!mp || !mp.isOnline() || mp.isHost()) {
      runtime.timeAccumulator += dt;
      if (runtime.timeAccumulator >= 4.2) {
        runtime.timeAccumulator -= 4.2;
        state.timeMinutes += 10;
        // Plantas molhadas crescem com o relógio (a rega vale até o próximo amanhecer)
        const readyNow = STATE.tickCrops(state);
        if (readyNow.length) announceReadyCrops(readyNow);
        if (mp && mp.isOnline()) mp.pushClockTick(state);
        renderHud();

        // Aviso às 00:00 e desmaio às 02:00 (1560 min)
        if (state.timeMinutes === 1440) {
          showToast('Está ficando bem tarde... Melhor ir dormir!');
        } else if (state.timeMinutes >= 1560) {
          runtime.passingOut = true;
          showToast('02:00 — Você caiu no sono de cansaço!');
          setTimeout(() => {
            runtime.passingOut = false;
            performNewDay(true);
          }, 900);
        }
      }
    }
  }

  // -------------------- RENDERIZAÇÃO NO CANVAS --------------------

  function getSunState() {
    const mins = state.timeMinutes;
    const frac = Math.max(0, Math.min(1, (mins - 360) / (1170 - 360)));
    const dx = -0.85 + frac * 1.7;
    const dy = 0.24 + Math.abs(frac - 0.5) * 0.24;
    const isDay = mins >= 360 && mins <= 1185;
    const shadowAlpha = state.weather === 'rainy' ? 0.11 : (isDay ? 0.26 : 0.06);
    return { dx, dy, shadowAlpha };
  }

  function renderBuildingShadows(sun) {
    if (sun.shadowAlpha <= 0.03) return;
    ctx.fillStyle = `rgba(16, 20, 38, ${(sun.shadowAlpha * 0.85).toFixed(3)})`;
    const ox = sun.dx * 20;
    const oy = sun.dy * 18;
    // Sombra da Casa (x: 5..9, y: 4..7)
    ctx.fillRect((VX + 5) * TILE_SIZE + ox, (VY + 5) * TILE_SIZE + oy, 5 * TILE_SIZE, 3 * TILE_SIZE);
    // Sombra do Armazém (x: 28..33, y: 4..7)
    ctx.fillRect((VX + 28) * TILE_SIZE + ox, (VY + 5) * TILE_SIZE + oy, 6 * TILE_SIZE, 3 * TILE_SIZE);
    // Sombras das construções rurais (inclusive as do jogador)
    for (const b of (WORLD.getFarmBuildings ? WORLD.getFarmBuildings() : WORLD.FARM_BUILDINGS) || []) {
      const fp = b.footprint;
      ctx.fillRect(
        fp.x0 * TILE_SIZE + ox,
        fp.y0 * TILE_SIZE + oy,
        (fp.x1 - fp.x0 + 1) * TILE_SIZE,
        (fp.y1 - fp.y0 + 1) * TILE_SIZE
      );
    }
  }

  function renderCloudShadows(virtW, virtH) {
    if (state.weather === 'rainy' || state.timeMinutes > 1160) return;
    const t = runtime.animTick * 0.22;
    const worldW = MAP_WIDTH * TILE_SIZE + 500;
    const worldH = MAP_HEIGHT * TILE_SIZE + 300;
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const cx = ((i * 390 + t * (1.2 + (i % 3) * 0.3)) % worldW) - 250;
      const cy = ((i * 250 + t * 0.35) % worldH) - 100;
      if (cx + 220 < runtime.camera.x || cx - 220 > runtime.camera.x + virtW) continue;
      if (cy + 140 < runtime.camera.y || cy - 140 > runtime.camera.y + virtH) continue;
      const grad = ctx.createRadialGradient(cx, cy, 20, cx, cy, 190);
      grad.addColorStop(0, 'rgba(18, 28, 48, 0.13)');
      grad.addColorStop(1, 'rgba(18, 28, 48, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 195, 110, 0.15, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function renderButterflies(season) {
    if (state.weather === 'rainy' || season === 'Inverno' || state.timeMinutes > 1110) return;
    const t = runtime.animTick * 0.04;
    const colors = ['#ffe45c', '#ff9ec7', '#8ce3ff'];
    for (let i = 0; i < 7; i++) {
      const bx = (VX + 8 + (i * 5.3) % 27) * TILE_SIZE + Math.sin(t + i * 2.1) * 34;
      const by = (VY + 7 + (i * 3.7) % 14) * TILE_SIZE + Math.cos(t * 1.3 + i) * 24;
      const wing = 2.5 + Math.abs(Math.sin(runtime.animTick * 0.32 + i)) * 3.5;
      ctx.fillStyle = colors[i % colors.length];
      ctx.beginPath();
      ctx.ellipse(bx - wing * 0.5, by, wing * 0.65, 2.8, -0.3, 0, Math.PI * 2);
      ctx.ellipse(bx + wing * 0.5, by, wing * 0.65, 2.8, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawWorldTag(x, y, text) {
    ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText(text).width + 12;
    ctx.fillStyle = 'rgba(34, 18, 8, 0.78)';
    ctx.beginPath();
    const rx = x - w / 2;
    const ry = y - 14;
    const rw = w;
    const rh = 17;
    const rad = 5;
    ctx.moveTo(rx + rad, ry);
    ctx.lineTo(rx + rw - rad, ry);
    ctx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + rad);
    ctx.lineTo(rx + rw, ry + rh - rad);
    ctx.quadraticCurveTo(rx + rw, ry + rh, rx + rw - rad, ry + rh);
    ctx.lineTo(rx + rad, ry + rh);
    ctx.quadraticCurveTo(rx, ry + rh, rx, ry + rh - rad);
    ctx.lineTo(rx, ry + rad);
    ctx.quadraticCurveTo(rx, ry, rx + rad, ry);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff3cf';
    ctx.fillText(text, x, y - 2);
  }

  // Etiqueta do bicho: nome + o que ele precisa/tem pronto (🥛 leite, 🧶 lã, 💬 quer carinho, 🍼 filhote)
  function animalTagText(ani, aimed) {
    let icons = '';
    if (ani.owned && RANCH) {
      if (!RANCH.isAdult(ani)) icons += '🍼';
      if (ani.produceReady === 'milk') icons += '🥛';
      if (ani.produceReady === 'wool') icons += '🧶';
      if (ani.pregnantDays > 0) icons += '💞';
      if (!ani.pettedToday) icons += '💬';
    }
    const name = icons ? `${ani.name} ${icons}` : ani.name;
    if (!aimed) return name;
    const held = state.inventory[state.selectedSlot];
    const hdef = held ? ITEMS[held.id] : null;
    if (hdef && hdef.toolType === 'milk_pail') return `[E] 🪣 Ordenhar ${name}`;
    if (hdef && hdef.toolType === 'shears') return `[E] ✂️ Tosquiar ${name}`;
    if (hdef && hdef.id === 'hay') return `[E] 🌾 Dar feno a ${name}`;
    return `[E] 💕 ${name}`;
  }

  function buildingTagSuffix(b) {
    if (!RANCH) return '';
    if (b.placed) {
      const entry = RANCH.getBuildingEntry(state, b.uid);
      const n = RANCH.getBuildingAnimals(state, b.uid).length;
      const cap = RANCH.getBuildingCapacity(b.ranchType);
      const nest = entry && entry.nest ? entry.nest.reduce((a, it) => a + it.qty, 0) : 0;
      return ` (${n}/${cap})${nest ? ` 🪺${nest}` : ''}`;
    }
    if (b.id === 'silo_house') return ` 🌾${(state.ranch && state.ranch.hay) || 0}`;
    return '';
  }

  // Kit de construção na mão: calcula onde a obra ficaria (verde = dá, vermelho = bloqueado)
  function updateBuildPreview() {
    runtime.buildPreview = null;
    if (!RANCH || isUiBlocked()) return;
    const slot = state.inventory[state.selectedSlot];
    const def = slot ? ITEMS[slot.id] : null;
    if (!def || def.placeType !== 'building') return;
    const hit = is3DView() ? runtime.targetTile3D : getTargetTileForHighlight();
    if (!hit) return;
    const bDef = RANCH_BUILDINGS[def.buildingType];
    const pl = RANCH.computePlacement(state, def.buildingType, hit.x, hit.y);
    runtime.buildPreview = Object.assign(pl, { model: bDef.model, scale: bDef.scale });
  }

  function render3DOverlay() {
    const viewW = runtime.viewW;
    const viewH = runtime.viewH;
    ctx.setTransform(runtime.dpr, 0, 0, runtime.dpr, 0, 0);
    ctx.clearRect(0, 0, viewW, viewH);

    // Bloom atmosférico suave do sol + vinheta cinematográfica sutil Cozy Fantasy
    if (state.weather !== 'rainy' && state.timeMinutes <= 1185) {
      const frac = Math.max(0, Math.min(1, (state.timeMinutes - 360) / (1170 - 360)));
      const sunAngle = frac * Math.PI;
      // O sol acompanha a câmera no mundo aberto
      const sx = state.player.x + 0.5 - Math.cos(sunAngle) * 0.86 * 84;
      const sy = Math.max(7, Math.sin(sunAngle) * 0.92 * 84);
      const sz = state.player.y + 0.5 + 0.44 * 84;
      const sunScreen = renderer3d.projectToScreen(sx, sy, sz);
      if (sunScreen && sunScreen.x > -180 && sunScreen.x < viewW + 180 && sunScreen.y > -180 && sunScreen.y < viewH + 180) {
        const rad = Math.min(viewW, viewH) * 0.42;
        const gSun = ctx.createRadialGradient(sunScreen.x, sunScreen.y, 8, sunScreen.x, sunScreen.y, rad);
        gSun.addColorStop(0, 'rgba(255, 236, 178, 0.22)');
        gSun.addColorStop(0.45, 'rgba(255, 214, 140, 0.08)');
        gSun.addColorStop(1, 'rgba(255, 214, 140, 0)');
        ctx.fillStyle = gSun;
        ctx.fillRect(0, 0, viewW, viewH);
      }
    }
    const vigR = Math.hypot(viewW, viewH) * 0.56;
    const vig = ctx.createRadialGradient(viewW / 2, viewH / 2, vigR * 0.58, viewW / 2, viewH / 2, vigR);
    vig.addColorStop(0, 'rgba(20, 14, 8, 0)');
    vig.addColorStop(1, 'rgba(22, 14, 10, 0.18)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, viewW, viewH);

    // Halo de luz em volta da lanterna de cada vagalume (entra também no cartão-postal do Modo Foto)
    if (runtime.fireflies && runtime.fireflies.length && runtime.firefliesDrawn) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const f of runtime.fireflies) {
        if (f.fade < 0.05) continue;
        const pt = renderer3d.projectToScreen(f.x, f.y + f.size * 0.29, f.z);
        if (!pt || !pt.depth || pt.depth > 40) continue;
        const night = Math.max(0.35, Math.min(1, (state.timeMinutes - 1110) / 120)); // mais forte quando escurece
        const r = Math.max(9, Math.min(110, (f.size * 1500) / pt.depth)) * (0.8 + 0.35 * f.glow);
        const a = (0.3 + 0.35 * f.glow) * f.fade * night;
        const g = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, r);
        g.addColorStop(0, `rgba(225, 255, 140, ${a.toFixed(3)})`);
        g.addColorStop(0.35, `rgba(190, 245, 90, ${(a * 0.45).toFixed(3)})`);
        g.addColorStop(1, 'rgba(160, 230, 60, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(pt.x - r, pt.y - r, r * 2, r * 2);
      }
      ctx.restore();
    }

    if (runtime.photo || runtime.titleScreen) return; // Modo Foto / Tela Inicial: só a cena limpa (sem nomes nem dicas)

    // Nomes de NPCs próximos projetados do 3D para a tela
    for (const [id, pos] of Object.entries(state.npcStates)) {
      if (Math.hypot(pos.x - state.player.x, pos.y - state.player.y) < 7.5) {
        const pt = renderer3d.projectToScreen(pos.x + 0.5, groundY(pos.x + 0.5, pos.y + 0.5) + 1.32, pos.y + 0.5);
        if (pt) drawWorldTag(pt.x, pt.y, pos.activity ? `${NPCS[id].name} • ${pos.activity}` : NPCS[id].name);
      }
    }
    // Fazendeiros contratados
    for (const h of (state.helpers || [])) {
      const distH = Math.hypot(h.x - state.player.x, h.y - state.player.y);
      const aimedH = runtime.targetTile3D && runtime.targetTile3D.kind === 'helper' && runtime.targetTile3D.helperId === h.id;
      if (aimedH || distH < 8) {
        const pt = renderer3d.projectToScreen(h.x + 0.5, groundY(h.x + 0.5, h.y + 0.5) + 1.36, h.y + 0.5);
        if (pt) {
          const prefix = aimedH ? '[E] ' : '';
          drawWorldTag(pt.x, pt.y, `${prefix}🧑‍🌾 ${h.name}${h.activity ? ` • ${h.activity}` : ''}`);
        }
      }
    }
    // Jogadores remotos (Multijogador Online — visíveis de longe para se encontrarem fácil na fazenda!)
    for (const rp of (runtime.remotePlayers || [])) {
      const distR = Math.hypot(rp.x - state.player.x, rp.y - state.player.y);
      if (distR < 45) {
        const pt = renderer3d.projectToScreen(rp.x + 0.5, groundY(rp.x + 0.5, rp.y + 0.5) + (rp.ridingHorse ? 2.05 : 1.45), rp.y + 0.5);
        if (pt) {
          const distTag = distR >= 10 ? ` (${Math.round(distR)}m)` : '';
          drawWorldTag(pt.x, pt.y, `🌐 ${rp.name || 'Amigo'}${distTag}`);
        }
      }
    }
    for (const [id, ani] of Object.entries(state.animalStates || {})) {
      if (ani.inside) continue;
      const dist = Math.hypot(ani.x - state.player.x, ani.y - state.player.y);
      const aimed = runtime.targetTile3D && runtime.targetTile3D.animalId === id;
      if (aimed || dist < 4.2) {
        const def = (ANIMALS && ANIMALS[ani.species]) || { boxH: 0.7 };
        const gs = RANCH ? RANCH.getGrowthScale(ani) : 1;
        const pt = renderer3d.projectToScreen(ani.x + 0.5, (def.boxH || 0.7) * gs + 0.28, ani.y + 0.5);
        if (pt) {
          // [E] só aparece no bichinho que a mira está acertando (é o único que responde)
          drawWorldTag(pt.x, pt.y, animalTagText(ani, aimed));
        }
      }
    }

    // Cavalo: [E] monta; perto da carroça mostra atalho [R] para atrelar/desatrelar
    if (HORSE && state.horse && !runtime.horseMounted) {
      const horse = state.horse;
      const distH = Math.hypot(horse.x - state.player.x, horse.y - state.player.y);
      const aimedH = runtime.targetTile3D && runtime.targetTile3D.kind === 'horse';
      if (aimedH || distH < 4.5) {
        const pt = renderer3d.projectToScreen(horse.x + 0.5, groundY(horse.x + 0.5, horse.y + 0.5) + 2.05, horse.y + 0.5);
        if (pt) {
          const hName = horse.name || 'Alazão';
          const canHitch = CART && state.cart && HORSE.canHitchCart(horse, state.cart);
          const extra = horse.hitched
            ? ' • 🛒 Carroça atrelada ([R] solta)'
            : canHitch
              ? ' • [R] Atrelar carroça'
              : '';
          drawWorldTag(pt.x, pt.y, `[E] 🐎 Montar em ${hName}${extra}`);
        }
      }
    }

    // Carroça: montado atrela/desatrela; a pé [E] nos varais segura, na lateral/traseira abre a caçamba
    if (CART && state.cart && runtime.targetTile3D && runtime.targetTile3D.kind === 'cart') {
      const cart = state.cart;
      const stats = CART.getCargoStats(state, cart);
      const pt = renderer3d.projectToScreen(cart.x + 0.5, 1.05, cart.y + 0.5);
      if (pt) {
        const capTag = `${stats.slotsUsed}/${CART.CARGO_SLOTS}`;
        if (runtime.horseMounted && HORSE && state.horse) {
          drawWorldTag(pt.x, pt.y, state.horse.hitched
            ? `[E / R] 🐎 Desatrelar carroça • [F] Caçamba (${capTag})`
            : `[E / R] 🐎 Atrelar carroça ao cavalo (${capTag})`);
        } else {
          const heldSlot = state.inventory[state.selectedSlot];
          const canLoad = !!(heldSlot && CART.canCarryItem(heldSlot.id));
          if (CART.canGrab(cart, state.player.x, state.player.y)) {
            drawWorldTag(pt.x, pt.y, canLoad
              ? `[E] 🛒 Segurar • [Clique Esq] Guardar • [F] Caçamba (${capTag})`
              : `[E] 🛒 Segurar • [F] Caçamba (${capTag})`);
          } else {
            drawWorldTag(pt.x, pt.y, canLoad
              ? `[Clique Esq] Guardar na caçamba • [E/F] Caçamba (${capTag})`
              : `[E / F] 🛒 Caçamba (${capTag}) • Segurar: vá aos varais`);
          }
        }
      }
    }

    // Dicas contextuais [E] projetadas sobre pontos principais
    for (const f of getNearbyFurniture(2.4)) {
      const pt = renderer3d.projectToScreen(f.x + 0.5, f.h, f.y + 0.5);
      if (pt) drawWorldTag(pt.x, pt.y, f.label);
    }
    // Canteiro na mira: quanto falta para a planta ficar pronta
    const aim = runtime.targetTile3D;
    const aimPlot = aim && state.tilled[`${aim.x},${aim.y}`];
    if (aimPlot && aimPlot.crop && isWithinReach(aim.x, aim.y, 5)) {
      const pt = renderer3d.projectToScreen(aim.x + 0.5, groundY(aim.x + 0.5, aim.y + 0.5) + 0.95, aim.y + 0.5);
      if (pt) drawWorldTag(pt.x, pt.y, cropStatusText(aimPlot));
    }
    if (Math.hypot(state.player.x - (VX + 10), state.player.y - (VY + 7)) < 3.2) {
      const pt = renderer3d.projectToScreen(VX + 10.5, 1.18, VY + 7.5);
      if (pt) {
        const binStats = CART && state.cart && CART.isCartNearShippingBin(state) ? CART.getCargoStats(state) : null;
        if (binStats && binStats.shippableQty > 0) {
          drawWorldTag(pt.x, pt.y, (runtime.cartHeld || (runtime.horseMounted && state.horse && state.horse.hitched))
            ? `[F] 📦 Descarregar carroça (+${binStats.totalGold}g)`
            : `[E / F] 📦 Descarregar carroça (+${binStats.totalGold}g)`);
        } else {
          drawWorldTag(pt.x, pt.y, '[E] Caixa de Entregas');
        }
      }
    }
    if (WORLD.isInsideShop && WORLD.isInsideShop(state.player.x, state.player.y)) {
      if (Math.hypot(state.player.x - (VX + 31.5), state.player.y - (VY + 3.5)) < 2.6) {
        const pt = renderer3d.projectToScreen(VX + 32.0, 1.15, VY + 3.7);
        if (pt) drawWorldTag(pt.x, pt.y, '[E] Balcão da Vendinha');
      }
    } else if (Math.hypot(state.player.x - (VX + 32), state.player.y - (VY + 7.5)) < 3.6) {
      const pt = renderer3d.projectToScreen(VX + 32.5, 2.0, VY + 7.5);
      if (pt) drawWorldTag(pt.x, pt.y, 'Vendinha do Pedro');
    }
    const insideBldOverlay = WORLD.getInsideBuilding ? WORLD.getInsideBuilding(state.player.x, state.player.y) : null;
    const nearBuilding = runtime.buildPreview || insideBldOverlay ? null : getNearbyBuilding(1.8);
    if (nearBuilding) {
      const b = nearBuilding.building;
      const pt = renderer3d.projectToScreen(nearBuilding.x, Math.min(2.4, b.interactY || 1.6), nearBuilding.y);
      if (pt) {
        const enterHint = WORLD.getBuildingInterior && WORLD.getBuildingInterior(b) ? ' • Porta aberta' : '';
        drawWorldTag(pt.x, pt.y, `[E] ${b.name}${buildingTagSuffix(b)}${enterHint}`);
      }
    } else if (insideBldOverlay && !isUiBlocked()) {
      drawWorldTag(viewW / 2, viewH - 132, `🏠 ${insideBldOverlay.name}${buildingTagSuffix(insideBldOverlay)} • [E] Gerenciar`);
    }
    // Prévia da construção: o que acontece no clique direito
    const bp = runtime.buildPreview;
    if (bp && bp.footprint) {
      const pt = renderer3d.projectToScreen(bp.x, 1.2, bp.z);
      if (pt) drawWorldTag(pt.x, pt.y, bp.ok ? `✔ [Botão direito] Construir ${bp.name} aqui` : `✖ ${bp.reason}`);
    }

    // Textos flutuantes projetados do mundo 3D
    ctx.font = 'bold 15px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    for (const ft of runtime.floatingTexts) {
      const pt = renderer3d.projectToScreen((ft.tx ?? state.player.x) + 0.5, (ft.baseY || 0) + 1.05 + (ft.rise3d || 0), (ft.ty ?? state.player.y) + 0.5);
      if (!pt) continue;
      ctx.globalAlpha = Math.min(1, ft.life * 1.4);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#241206';
      ctx.strokeText(ft.text, pt.x, pt.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, pt.x, pt.y);
    }
    ctx.globalAlpha = 1;

    // Mira pequena e discreta no centro da tela (exclusivamente durante o gameplay ativo!)
    if (isGameplayActive()) {
      const cx = Math.round(viewW / 2);
      const cy = Math.round(viewH / 2);
      ctx.strokeStyle = 'rgba(18, 12, 6, 0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx - 6, cy); ctx.lineTo(cx - 2, cy);
      ctx.moveTo(cx + 2, cy); ctx.lineTo(cx + 6, cy);
      ctx.moveTo(cx, cy - 6); ctx.lineTo(cx, cy - 2);
      ctx.moveTo(cx, cy + 2); ctx.lineTo(cx, cy + 6);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 252, 242, 0.85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx - 6, cy); ctx.lineTo(cx - 2, cy);
      ctx.moveTo(cx + 2, cy); ctx.lineTo(cx + 6, cy);
      ctx.moveTo(cx, cy - 6); ctx.lineTo(cx, cy - 2);
      ctx.moveTo(cx, cy + 2); ctx.lineTo(cx, cy + 6);
      ctx.stroke();
    } else if (!isUiBlocked()) {
      drawWorldTag(viewW / 2, viewH / 2 + 8, '🖱️ Clique na tela para jogar em 1ª Pessoa (ESC abre Pausa)');
    }

    // Segurando a carroça ou montado no cavalo: lembrete dos controles (e atalho de descarga perto da Caixa de Entregas)
    if (runtime.horseMounted && !isUiBlocked() && HORSE && state.horse) {
      const cStats = CART && state.cart ? CART.getCargoStats(state) : null;
      const nearBin = CART && state.cart ? CART.isCartNearShippingBin(state) : null;
      const canHitch = CART && state.cart && HORSE.canHitchCart(state.horse, state.cart);
      let hint;
      if (state.horse.hitched && nearBin && cStats && cStats.shippableQty > 0) {
        hint = `🐎🛒 Shift galopa • [F] 📦 Descarregar na Caixa (+${cStats.totalGold}g) • [R] desatrelar • [E] desmontar`;
      } else if (state.horse.hitched) {
        hint = cStats && cStats.totalQty > 0
          ? `🐎🛒 Carroça atrelada (${cStats.totalQty}) • Shift galopa • [F] caçamba • [R] desatrelar • [E] desmontar`
          : '🐎🛒 Carroça atrelada • Shift galopa • [R] desatrelar • [E] desmontar';
      } else if (canHitch) {
        hint = '🐎 WASD cavalgar • Shift galopar • [R] 🛒 Atrelar carroça • [E] desmontar';
      } else {
        hint = '🐎 WASD cavalgar • Shift galopar • Espaço pular • [E] desmontar';
      }
      drawWorldTag(viewW / 2, viewH - 132, hint);
    } else if (runtime.cartHeld && !isUiBlocked()) {
      const cStats = CART && state.cart ? CART.getCargoStats(state) : null;
      const nearBin = CART && state.cart ? CART.isCartNearShippingBin(state) : null;
      const hint = nearBin && cStats && cStats.shippableQty > 0
        ? `🛒 W empurra • S puxa • Mouse vira • [F] 📦 Descarregar na Caixa (+${cStats.totalGold}g) • [E] solta`
        : cStats && cStats.totalQty > 0
          ? `🛒 W empurra • S puxa • Mouse vira • [F] Caçamba (${cStats.totalQty}) • [E] solta`
          : '🛒 W empurra • S puxa • Mouse vira • [F] Caçamba • [E] solta';
      drawWorldTag(viewW / 2, viewH - 132, hint);
    }

    // Chuva leve na tela em dias chuvosos
    if (state.weather === 'rainy') {
      ctx.strokeStyle = 'rgba(180, 226, 255, 0.42)';
      ctx.lineWidth = 1.6;
      const t = runtime.animTick * 6;
      for (let i = 0; i < 48; i++) {
        const rx = ((i * 157 + t * 1.4) % (viewW + 40)) - 20;
        const ry = ((i * 89 + t * 3.2) % (viewH + 40)) - 20;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 8, ry + 20);
        ctx.stroke();
      }
    }
  }

  function render() {
    runtime.cam.horseMounted = !!runtime.horseMounted;
    if (renderer3d && runtime.cam.mode !== '2d') {
      if (runtime.titleScreen) {
        const ang = runtime.titleAngle || 2.35;
        const pitch = -0.34 + Math.sin(ang * 1.4) * 0.035;
        const dist = 15.2 + Math.cos(ang * 0.9) * 1.3;
        const fx = VX + 11.5;
        const fz = VY + 10.5;
        const titleCam = {
          mode: 'orbit',
          yaw: ang,
          pitch,
          dist,
          smoothX: fx,
          smoothZ: fz,
          smoothYaw: ang,
          smoothPitch: pitch,
          smoothDist: dist,
          fovBoost: 0,
          jumpY: 0,
          landDip: 0,
          swayX: 0,
          swayY: 0,
          horseMounted: false
        };
        runtime.targetTile3D = null;
        renderer3d.renderScene(state, runtime, titleCam);
        render3DOverlay();
        return;
      }
      runtime.targetTile3D = !isUiBlocked() && !runtime.cartHeld ? getTargetTileForHighlight() : null;
      updateBuildPreview();
      renderer3d.renderScene(state, runtime, runtime.cam);
      render3DOverlay();
      if (runtime.photo && runtime.photo.capture) {
        runtime.photo.capture = false;
        capturePhoto(); // no mesmo quadro: o buffer do WebGL ainda tem a imagem
      }
      return;
    }

    const viewW = runtime.viewW;
    const viewH = runtime.viewH;
    const worldPxW = MAP_WIDTH * TILE_SIZE;
    const worldPxH = MAP_HEIGHT * TILE_SIZE;
    const virtW = viewW / RENDER_SCALE;
    const virtH = viewH / RENDER_SCALE;

    const targetCamX = (state.player.x + 0.5) * TILE_SIZE - virtW / 2;
    const targetCamY = (state.player.y + 0.5) * TILE_SIZE - virtH / 2;

    if (virtW >= worldPxW) {
      runtime.camera.x = -(virtW - worldPxW) / 2;
    } else {
      runtime.camera.x = Math.max(0, Math.min(worldPxW - virtW, targetCamX));
    }

    if (virtH >= worldPxH) {
      runtime.camera.y = -(virtH - worldPxH) / 2;
    } else {
      runtime.camera.y = Math.max(0, Math.min(worldPxH - virtH, targetCamY));
    }

    ctx.setTransform(runtime.dpr, 0, 0, runtime.dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.fillStyle = '#1b1611';
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.save();
    ctx.scale(RENDER_SCALE, RENDER_SCALE);
    ctx.translate(-Math.round(runtime.camera.x), -Math.round(runtime.camera.y));

    const season = STATE.getSeasonName(state);
    const sun = getSunState();
    const startX = Math.max(0, Math.floor(runtime.camera.x / TILE_SIZE) - 1);
    const endX = Math.min(MAP_WIDTH - 1, Math.ceil((runtime.camera.x + virtW) / TILE_SIZE) + 1);
    const startY = Math.max(0, Math.floor(runtime.camera.y / TILE_SIZE) - 1);
    const endY = Math.min(MAP_HEIGHT - 1, Math.ceil((runtime.camera.y + virtH) / TILE_SIZE) + 1);

    // 1. Mapa base com margens orgânicas + Terra arada
    for (let y = startY; y <= endY; y++) {
      for (let x = startX; x <= endX; x++) {
        const neighbors = {
          top: y > 0 ? state.tiles[y - 1][x] : undefined,
          bottom: y < MAP_HEIGHT - 1 ? state.tiles[y + 1][x] : undefined,
          left: x > 0 ? state.tiles[y][x - 1] : undefined,
          right: x < MAP_WIDTH - 1 ? state.tiles[y][x + 1] : undefined
        };
        SPRITES.drawTile(ctx, state.tiles[y][x], x, y, season, runtime.animTick, neighbors);
        const plot = state.tilled[tileKey(x, y)];
        if (plot) {
          SPRITES.drawTilledAndCrop(ctx, x, y, plot, runtime.animTick);
        }
      }
    }

    renderBuildingShadows(sun);

    // 2. Mira de seleção no chão
    if (!isUiBlocked()) {
      const target = getTargetTileForHighlight();
      if (target && inBounds(target.x, target.y)) {
        ctx.strokeStyle = 'rgba(255, 240, 120, 0.85)';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(target.x * TILE_SIZE + 2, target.y * TILE_SIZE + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        // Kit de construção: pegada verde/vermelha + porta em amarelo
        updateBuildPreview();
        const bp = runtime.buildPreview;
        if (bp && bp.footprint) {
          for (const t of bp.tiles) {
            ctx.fillStyle = t.ok ? 'rgba(90, 220, 110, 0.32)' : 'rgba(240, 80, 60, 0.38)';
            ctx.fillRect(t.x * TILE_SIZE + 2, t.y * TILE_SIZE + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          }
          ctx.fillStyle = bp.doorBlocked ? 'rgba(240, 80, 60, 0.45)' : 'rgba(255, 215, 80, 0.45)';
          ctx.fillRect(bp.door.x * TILE_SIZE + 6, bp.door.y * TILE_SIZE + 6, TILE_SIZE - 12, TILE_SIZE - 12);
          drawWorldTag((bp.x) * TILE_SIZE, (bp.footprint.y0) * TILE_SIZE - 8, bp.ok ? `✔ Construir ${bp.name} [botão direito]` : `✖ ${bp.reason}`);
        }
        // Regador de Cobre: mostra os canteiros que entram na área 3x3
        const held = state.inventory[state.selectedSlot];
        if (held && held.id === 'watering_can') {
          ctx.strokeStyle = 'rgba(120, 210, 255, 0.7)';
          ctx.lineWidth = 2;
          for (const pos of STATE.getWateringArea(state, target.x, target.y)) {
            if ((pos.x === target.x && pos.y === target.y) || !state.tilled[tileKey(pos.x, pos.y)]) continue;
            ctx.strokeRect(pos.x * TILE_SIZE + 4, pos.y * TILE_SIZE + 4, TILE_SIZE - 8, TILE_SIZE - 8);
          }
        }
      }
    }

    // 3. Entidades ordenadas por Y (objetos + NPCs + jogador)
    const drawQueue = [];
    for (let y = Math.max(0, startY - 1); y <= Math.min(MAP_HEIGHT - 1, endY + 1); y++) {
      for (let x = startX; x <= endX; x++) {
        const obj = state.objects[tileKey(x, y)];
        if (obj) {
          drawQueue.push({
            sortY: (y + 1) * TILE_SIZE,
            draw: () => SPRITES.drawWorldObject(
              ctx, x, y,
              obj.type === 'wood_fence'
                ? Object.assign({}, obj, { _conns: WORLD.getFenceConnections(state.tiles, state.objects, x, y) })
                : obj,
              season, sun, runtime.animTick
            )
          });
        }
      }
    }

    const insideBld2d = WORLD.getInsideBuilding ? WORLD.getInsideBuilding(state.player.x, state.player.y) : null;
    for (const b of (WORLD.getFarmBuildings ? WORLD.getFarmBuildings() : WORLD.FARM_BUILDINGS) || []) {
      const fp = b.footprint;
      if (fp.x1 < startX - 1 || fp.x0 > endX + 1 || fp.y1 < startY - 1 || fp.y0 > endY + 1) continue;
      const showInterior2d = !!(insideBld2d && insideBld2d.id === b.id && WORLD.getBuildingInterior && WORLD.getBuildingInterior(b));
      drawQueue.push({
        sortY: showInterior2d ? (fp.y0 - 0.5) * TILE_SIZE : (fp.y1 + 1) * TILE_SIZE,
        draw: () => {
          const bx = fp.x0 * TILE_SIZE;
          const by = fp.y0 * TILE_SIZE;
          const bw = (fp.x1 - fp.x0 + 1) * TILE_SIZE;
          const bh = (fp.y1 - fp.y0 + 1) * TILE_SIZE;
          ctx.save();
          if (showInterior2d) {
            ctx.fillStyle = b.kind === 'windmill' || b.kind === 'silo' ? '#7b746a' : '#8d6641';
            ctx.fillRect(bx + 4, by + 4, bw - 8, bh - 8);
            ctx.fillStyle = '#4a2b14';
            for (const wb of WORLD.getBuildingWallBoxes(b)) {
              ctx.fillRect(
                (wb.x0 + 0.5) * TILE_SIZE,
                (wb.y0 + 0.5) * TILE_SIZE,
                (wb.x1 - wb.x0) * TILE_SIZE,
                (wb.y1 - wb.y0) * TILE_SIZE
              );
            }
          } else if (b.kind === 'well') {
            ctx.fillStyle = '#8b8a86';
            ctx.beginPath();
            ctx.arc(bx + bw / 2, by + bh / 2, bw * 0.38, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#387fb8';
            ctx.beginPath();
            ctx.arc(bx + bw / 2, by + bh / 2, bw * 0.24, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#9e4736';
            ctx.fillRect(bx + 6, by + 4, bw - 12, bh * 0.32);
          } else {
            const wallCol = b.kind === 'windmill' || b.kind === 'water_tower' ? '#8c8a85' : '#9c4033';
            const roofCol = b.kind === 'coop' ? '#7a4d2b' : b.kind === 'silo' ? '#7c8187' : '#55524f';
            ctx.fillStyle = wallCol;
            ctx.fillRect(bx + 4, by + bh * 0.35, bw - 8, bh * 0.62);
            ctx.strokeStyle = '#3a2312';
            ctx.lineWidth = 2;
            ctx.strokeRect(bx + 4, by + bh * 0.35, bw - 8, bh * 0.62);
            ctx.fillStyle = roofCol;
            ctx.fillRect(bx + 2, by + 4, bw - 4, bh * 0.52);
            ctx.strokeRect(bx + 2, by + 4, bw - 4, bh * 0.52);
            if (b.spinSpeed) {
              const cxm = bx + bw / 2;
              const cym = by + bh * 0.45;
              const ang = runtime.animTick * 0.025 * b.spinSpeed;
              ctx.strokeStyle = '#d9be8c';
              ctx.lineWidth = 3;
              for (let k = 0; k < 4; k++) {
                const a = ang + k * (Math.PI / 2);
                ctx.beginPath();
                ctx.moveTo(cxm, cym);
                ctx.lineTo(cxm + Math.cos(a) * Math.min(bw, bh) * 0.48, cym + Math.sin(a) * Math.min(bw, bh) * 0.48);
                ctx.stroke();
              }
            }
          }
          ctx.restore();
        }
      });
    }

    for (const f of WORLD.FARM_FENCES || []) {
      const fp = f.footprint;
      if (fp.x1 < startX - 1 || fp.x0 > endX + 1 || fp.y1 < startY - 1 || fp.y0 > endY + 1) continue;
      drawQueue.push({
        sortY: (fp.y1 + 0.9) * TILE_SIZE,
        draw: () => {
          ctx.fillStyle = '#8b5732';
          ctx.strokeStyle = '#3b210e';
          ctx.lineWidth = 1.5;
          if (fp.x1 > fp.x0) {
            const ry = fp.y0 * TILE_SIZE + TILE_SIZE * 0.42;
            ctx.fillRect(fp.x0 * TILE_SIZE + 2, ry, (fp.x1 - fp.x0 + 1) * TILE_SIZE - 4, 8);
            ctx.strokeRect(fp.x0 * TILE_SIZE + 2, ry, (fp.x1 - fp.x0 + 1) * TILE_SIZE - 4, 8);
          } else {
            const rx = fp.x0 * TILE_SIZE + TILE_SIZE * 0.42;
            ctx.fillRect(rx, fp.y0 * TILE_SIZE + 2, 8, (fp.y1 - fp.y0 + 1) * TILE_SIZE - 4);
            ctx.strokeRect(rx, fp.y0 * TILE_SIZE + 2, 8, (fp.y1 - fp.y0 + 1) * TILE_SIZE - 4);
          }
        }
      });
    }

    for (const [id, pos] of Object.entries(state.npcStates)) {
      const npc = NPCS[id];
      const nearNpc = Math.hypot(pos.x - state.player.x, pos.y - state.player.y) < 7;
      drawQueue.push({
        sortY: (pos.y + 0.88) * TILE_SIZE,
        draw: () => {
          const cx = (pos.x + 0.5) * TILE_SIZE;
          const cy = (pos.y + 0.88) * TILE_SIZE;
          SPRITES.drawCharacter(ctx, cx, cy, {
            dir: pos.dir,
            shirtColor: npc.shirtColor,
            hairColor: npc.hairColor,
            skinColor: npc.skinColor,
            sun
          });
          if (nearNpc) drawWorldTag(cx, cy - 56, npc.name);
        }
      });
    }

    for (const h of (state.helpers || [])) {
      const nearHelper = Math.hypot(h.x - state.player.x, h.y - state.player.y) < 8;
      drawQueue.push({
        sortY: (h.y + 0.88) * TILE_SIZE,
        draw: () => {
          const cx = (h.x + 0.5) * TILE_SIZE;
          const cy = (h.y + 0.88) * TILE_SIZE;
          SPRITES.drawCharacter(ctx, cx, cy, {
            dir: h.dir || 'down',
            walkPhase: h.moving ? (h.walkPhase || 0) : 0,
            swingPhase: h.swingTimer || 0,
            shirtColor: h.shirtColor || '#4b8646',
            hairColor: h.hairColor || '#5c3b1e',
            skinColor: h.skinColor || '#e8b88a',
            hasHat: true,
            hatColor: '#d9aa4b',
            sun
          });
          if (nearHelper) drawWorldTag(cx, cy - 56, `🧑‍🌾 ${h.name}${h.activity ? ` • ${h.activity}` : ''}`);
        }
      });
    }

    for (const rp of (runtime.remotePlayers || [])) {
      drawQueue.push({
        sortY: (rp.y + 0.88) * TILE_SIZE,
        draw: () => {
          const cx = (rp.x + 0.5) * TILE_SIZE;
          const cy = (rp.y + 0.88) * TILE_SIZE;
          SPRITES.drawCharacter(ctx, cx, cy, {
            dir: rp.dir || 'down',
            walkPhase: rp.moving ? (rp.walkPhase || 0) : 0,
            swingPhase: rp.swingTimer || 0,
            shirtColor: rp.shirtColor || '#3c77b8',
            hairColor: rp.hairColor || '#5e391b',
            skinColor: rp.skinColor || '#f5c79e',
            hasHat: true,
            hatColor: '#e3b256',
            sun
          });
          drawWorldTag(cx, cy - 58, `🌐 ${rp.name || 'Amigo'}`);
        }
      });
    }

    for (const ani of Object.values(state.animalStates || {})) {
      if (ani.inside) continue;
      const def = (ANIMALS && ANIMALS[ani.species]) || { color2d: '#fff', accent2d: '#333' };
      const nearAni = Math.hypot(ani.x - state.player.x, ani.y - state.player.y) < 4.5;
      const isBird = ani.species === 'chicken' || ani.species === 'duck';
      const gs = RANCH ? RANCH.getGrowthScale(ani) : 1;
      const rw = (isBird ? 9 : ani.species === 'cow' ? 16 : 13) * gs;
      const rh = (isBird ? 8 : ani.species === 'cow' ? 12 : 10) * gs;
      drawQueue.push({
        sortY: (ani.y + 0.85) * TILE_SIZE,
        draw: () => {
          const cx = (ani.x + 0.5) * TILE_SIZE;
          const cy = (ani.y + 0.72) * TILE_SIZE;
          ctx.save();
          ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
          ctx.beginPath();
          ctx.ellipse(cx, cy + rh * 0.55, rw * 0.9, rh * 0.45, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = def.color2d;
          ctx.strokeStyle = '#362110';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = def.accent2d;
          ctx.beginPath();
          ctx.arc(cx + (ani.dir === 'left' ? -rw * 0.5 : ani.dir === 'right' ? rw * 0.5 : 0), cy - rh * 0.35, isBird ? 3.5 : 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          if (nearAni) drawWorldTag(cx, cy - rh - 10, `💕 ${animalTagText(ani, false)}`);
        }
      });
    }

    // Carroça de mão vista de cima (girada no próprio eixo)
    if (CART && state.cart) {
      const cart = state.cart;
      drawQueue.push({
        sortY: (cart.y + 0.6) * TILE_SIZE,
        draw: () => {
          const G = CART.GEOM;
          const T = TILE_SIZE;
          ctx.save();
          ctx.translate((cart.x + 0.5) * T, (cart.y + 0.5) * T);
          ctx.rotate(cart.rot);
          ctx.fillStyle = 'rgba(30, 20, 10, 0.22)';
          ctx.beginPath();
          ctx.ellipse(0, 0.25 * T, 0.6 * T, 0.95 * T, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#4a2a14';
          for (const sx of [-1, 1]) ctx.fillRect((sx * G.shaftX - 0.03) * T, G.bedZ1 * T, 0.06 * T, (G.tipZ - G.bedZ1) * T);
          ctx.fillStyle = '#3a3b3e';
          for (const sx of [-1, 1]) ctx.fillRect((sx * G.track - 0.045) * T, -G.wheelR * T, 0.09 * T, G.wheelR * 2 * T);
          ctx.fillStyle = '#6b4020';
          ctx.fillRect(-G.bedHalfW * T, G.bedZ0 * T, G.bedHalfW * 2 * T, (G.bedZ1 - G.bedZ0) * T);
          ctx.fillStyle = '#a26a3a';
          ctx.fillRect((-G.bedHalfW + 0.05) * T, (G.bedZ0 + 0.05) * T, (G.bedHalfW - 0.05) * 2 * T, (G.bedZ1 - G.bedZ0 - 0.1) * T);
          ctx.strokeStyle = 'rgba(70, 40, 18, 0.55)';
          ctx.lineWidth = 1;
          for (let i = 1; i < 5; i++) {
            const x = (-G.bedHalfW + 0.05 + ((G.bedHalfW - 0.05) * 2 * i) / 5) * T;
            ctx.beginPath();
            ctx.moveTo(x, (G.bedZ0 + 0.05) * T);
            ctx.lineTo(x, (G.bedZ1 - 0.05) * T);
            ctx.stroke();
          }
          const cargo2d = Array.isArray(cart.cargo) ? cart.cargo : [];
          const bays2d = [[-0.155, 0.24], [0.155, 0.24], [-0.155, -0.04], [0.155, -0.04], [-0.155, -0.31], [0.155, -0.31]];
          const catCol = { resource: '#9c7852', forage: '#8cd45a', fish: '#58a8e2', feed: '#e8cc5e', fertilizer: '#d9a452', ingredient: '#f3ebd8', consumable: '#ef8f4f', seed: '#d5b970', gift: '#f06a8a', placeable: '#b88248' };
          for (let i = 0; i < bays2d.length && i < cargo2d.length; i++) {
            const slot = cargo2d[i];
            if (!slot || !slot.qty) continue;
            const def = ITEMS[slot.id];
            const col = (CROPS[slot.id] && CROPS[slot.id].color) || (def && catCol[def.category]) || '#d89b4c';
            const [bx, bz] = bays2d[i];
            const sz = (slot.qty > 1 ? 0.22 : 0.17) * T;
            ctx.fillStyle = col;
            ctx.strokeStyle = slot.quality > 0 ? '#ffd85c' : '#3b210e';
            ctx.lineWidth = slot.quality > 0 ? 1.8 : 1.1;
            ctx.fillRect(bx * T - sz * 0.5, bz * T - sz * 0.5, sz, sz);
            ctx.strokeRect(bx * T - sz * 0.5, bz * T - sz * 0.5, sz, sz);
          }
          ctx.restore();
          const near = Math.hypot(cart.x - state.player.x, cart.y - state.player.y) < 2.2;
          if (near && !runtime.cartHeld) {
            const st = CART.getCargoStats(state, cart);
            drawWorldTag((cart.x + 0.5) * T, (cart.y - 0.4) * T, `[E] 🛒 Carroça • [F] Caçamba (${st.slotsUsed}/${CART.CARGO_SLOTS})`);
          }
        }
      });
    }

    // Cavalo (Alazão) visto de cima (com manta oliva, sela western e arreios se atrelado)
    if (HORSE && state.horse) {
      const horse = state.horse;
      drawQueue.push({
        sortY: (horse.y + 0.72) * TILE_SIZE,
        draw: () => {
          const T = TILE_SIZE;
          // Tirantes de couro conectando o cavalo à carroça quando atrelado
          if (horse.hitched && CART && state.cart) {
            const cart = state.cart;
            ctx.save();
            ctx.strokeStyle = '#4e2912';
            ctx.lineWidth = 3;
            for (const sx of [-1, 1]) {
              const hp = HORSE.toWorld(horse.x, horse.y, horse.rot, sx * 0.28, -0.68);
              const cp = CART.toWorld(cart.x, cart.y, cart.rot, sx * CART.GEOM.shaftX, CART.GEOM.handleZ);
              ctx.beginPath();
              ctx.moveTo((hp[0] + 0.5) * T, (hp[1] + 0.5) * T);
              ctx.lineTo((cp[0] + 0.5) * T, (cp[1] + 0.5) * T);
              ctx.stroke();
            }
            ctx.restore();
          }
          ctx.save();
          ctx.translate((horse.x + 0.5) * T, (horse.y + 0.5) * T);
          ctx.rotate(horse.rot);
          // Sombra
          ctx.fillStyle = 'rgba(30, 20, 10, 0.24)';
          ctx.beginPath();
          ctx.ellipse(0, 0.08 * T, 0.42 * T, 0.92 * T, 0, 0, Math.PI * 2);
          ctx.fill();
          // Cauda preta
          ctx.fillStyle = '#1b1a1c';
          ctx.beginPath();
          ctx.ellipse(0, -0.84 * T, 0.11 * T, 0.26 * T, 0, 0, Math.PI * 2);
          ctx.fill();
          // Corpo dourado-caramelo
          ctx.fillStyle = '#c88c43';
          ctx.strokeStyle = '#4a2b12';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.ellipse(0, 0, 0.34 * T, 0.76 * T, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          // Manta oliva com barra creme
          ctx.fillStyle = '#4d6548';
          ctx.strokeStyle = '#e6dec4';
          ctx.lineWidth = 1.4;
          ctx.fillRect(-0.32 * T, -0.34 * T, 0.64 * T, 0.62 * T);
          ctx.strokeRect(-0.32 * T, -0.34 * T, 0.64 * T, 0.62 * T);
          // Sela western castanha
          ctx.fillStyle = '#6b371b';
          ctx.beginPath();
          ctx.ellipse(0, -0.02 * T, 0.24 * T, 0.26 * T, 0, 0, Math.PI * 2);
          ctx.fill();
          // Cabeça + crina preta + estrela branca na testa
          ctx.fillStyle = '#d39a4e';
          ctx.beginPath();
          ctx.ellipse(0, 0.80 * T, 0.17 * T, 0.28 * T, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#19191b';
          ctx.fillRect(-0.06 * T, 0.28 * T, 0.12 * T, 0.44 * T);
          ctx.fillStyle = '#f6f3ea';
          ctx.beginPath();
          ctx.arc(0, 0.82 * T, 0.06 * T, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          const nearH = Math.hypot(horse.x - state.player.x, horse.y - state.player.y) < 2.8;
          if (nearH && !runtime.horseMounted) {
            drawWorldTag((horse.x + 0.5) * T, (horse.y - 0.55) * T, `[E] 🐎 ${horse.name || 'Alazão'}`);
          }
        }
      });
    }

    drawQueue.push({
      sortY: (state.player.y + 0.88) * TILE_SIZE,
      draw: () => {
        const cx = (state.player.x + 0.5) * TILE_SIZE;
        const cy = (state.player.y + 0.88) * TILE_SIZE;
        SPRITES.drawCharacter(ctx, cx, cy, {
          dir: state.player.dir,
          walkPhase: runtime.walkPhase,
          swingPhase: runtime.swingTimer,
          shirtColor: '#c94c38',
          hairColor: '#4e2e14',
          skinColor: '#f5c79e',
          hasHat: true,
          sun
        });
        if (runtime.swingTimer > 0 && runtime.swingTool) {
          const facing = getFacingTile();
          const icon = SPRITES.getItemIconCanvas(runtime.swingTool);
          ctx.drawImage(icon, facing.x * TILE_SIZE + 8, facing.y * TILE_SIZE + 8, 32, 32);
        }
      }
    });

    drawQueue.sort((a, b) => a.sortY - b.sortY);
    for (const item of drawQueue) item.draw();

    // Etiquetas contextuais discretas quando o jogador está perto
    for (const f of getNearbyFurniture(2.4)) {
      drawWorldTag((f.x + 0.5) * TILE_SIZE, (f.y + 0.1) * TILE_SIZE, f.label);
    }
    if (Math.hypot(state.player.x - (VX + 10), state.player.y - (VY + 7)) < 3.2) {
      const binStats = CART && state.cart && CART.isCartNearShippingBin(state) ? CART.getCargoStats(state) : null;
      const binLabel = binStats && binStats.shippableQty > 0
        ? `[E / F] 📦 Descarregar carroça (+${binStats.totalGold}g)`
        : '[E] Caixa de Entregas';
      drawWorldTag((VX + 10.5) * TILE_SIZE, (VY + 6.7) * TILE_SIZE, binLabel);
    }
    if (Math.hypot(state.player.x - (VX + 31.5), state.player.y - (VY + 3.5)) < 2.8) {
      drawWorldTag((VX + 31.5) * TILE_SIZE, (VY + 3.1) * TILE_SIZE, '[E] Balcão da Vendinha');
    } else if (Math.hypot(state.player.x - (VX + 32), state.player.y - (VY + 7.5)) < 3.6) {
      drawWorldTag((VX + 31.5) * TILE_SIZE, (VY + 6.8) * TILE_SIZE, 'Vendinha do Pedro');
    }
    const nearBuilding2d = getNearbyBuilding(1.8);
    if (nearBuilding2d) {
      drawWorldTag(nearBuilding2d.x * TILE_SIZE, (nearBuilding2d.building.footprint.y0 + 0.1) * TILE_SIZE, `[E] ${nearBuilding2d.building.name}`);
    }

    // 4. Bóia da pesca com ondas concêntricas na água
    if (runtime.fishing) {
      const fx = (runtime.fishing.tileX + 0.5) * TILE_SIZE;
      const fy = (runtime.fishing.tileY + 0.5) * TILE_SIZE + Math.sin(runtime.animTick * 0.2) * 3;
      const rippleR = 6 + ((runtime.animTick * 0.45) % 14);
      ctx.strokeStyle = `rgba(225, 248, 255, ${(1 - (rippleR - 6) / 14) * 0.65})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(fx, fy + 2, rippleR, rippleR * 0.55, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo((state.player.x + 0.5) * TILE_SIZE, (state.player.y + 0.35) * TILE_SIZE);
      ctx.lineTo(fx, fy);
      ctx.stroke();
      ctx.fillStyle = runtime.fishing.phase === 'catching' ? '#ffe047' : '#e64238';
      ctx.beginPath();
      ctx.arc(fx, fy, 4.8, 0, Math.PI * 2);
      ctx.fill();
    }

    renderButterflies(season);

    // 5. Partículas e textos flutuantes
    for (const p of runtime.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.font = 'bold 14px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    for (const ft of runtime.floatingTexts) {
      ctx.globalAlpha = Math.min(1, ft.life * 1.4);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#241206';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;

    // 6. Sombras de nuvens + Iluminação noturna + Luzes de janelas/lampiões + Vinheta
    renderCloudShadows(virtW, virtH);
    renderDayNightAndWeather(startX, endX, startY, endY, virtW, virtH, season);

    ctx.restore();
  }

  function renderDayNightAndWeather(startX, endX, startY, endY, virtW, virtH, season) {
    const mins = state.timeMinutes;
    let tint = null;
    let nightStrength = 0;

    if (mins < 460) {
      const t = 1 - (mins - 360) / 100;
      tint = `rgba(215, 225, 245, ${(t * 0.20).toFixed(3)})`;
    } else if (mins >= 1020 && mins < 1180) {
      const t = (mins - 1020) / 160;
      tint = `rgba(245, 115, 45, ${(t * 0.28).toFixed(3)})`;
      nightStrength = t * 0.38;
    } else if (mins >= 1180) {
      const t = Math.min(1, (mins - 1180) / 120);
      nightStrength = 0.38 + t * 0.38;
      tint = `rgba(14, 22, 58, ${(0.26 + t * 0.34).toFixed(3)})`;
    }

    if (tint) {
      ctx.fillStyle = tint;
      ctx.fillRect(runtime.camera.x - 32, runtime.camera.y - 32, virtW + 64, virtH + 64);
    }

    if (nightStrength > 0.16) {
      for (let y = startY; y <= endY; y++) {
        for (let x = startX; x <= endX; x++) {
          const t = state.tiles[y][x];
          if (t === TILES.LAMP || t === TILES.HOUSE_WALL || t === TILES.SHOP_WALL) {
            const lx = (x + 0.5) * TILE_SIZE;
            const ly = (y + (t === TILES.LAMP ? 0.3 : 0.45)) * TILE_SIZE;
            const radius = t === TILES.LAMP ? 140 : 85;
            const alpha = (t === TILES.LAMP ? 0.48 : 0.28) * nightStrength;
            const grad = ctx.createRadialGradient(lx, ly, 6, lx, ly, radius);
            grad.addColorStop(0, `rgba(255, 214, 110, ${alpha.toFixed(3)})`);
            grad.addColorStop(1, 'rgba(255, 190, 75, 0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(lx, ly, radius, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Vagalumes à noite
      if (state.weather !== 'rainy') {
        const ft = runtime.animTick * 0.03;
        for (let i = 0; i < 14; i++) {
          const fx = runtime.camera.x + ((i * 173 + Math.sin(ft + i * 1.7) * 45) % virtW);
          const fy = runtime.camera.y + ((i * 119 + Math.cos(ft * 1.2 + i) * 35) % virtH);
          const pulse = 0.35 + 0.65 * Math.abs(Math.sin(runtime.animTick * 0.08 + i * 2));
          ctx.fillStyle = `rgba(215, 255, 120, ${(pulse * nightStrength).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(fx, fy, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    if (state.weather === 'rainy') {
      ctx.strokeStyle = 'rgba(175, 222, 255, 0.42)';
      ctx.lineWidth = 1.8;
      const t = runtime.animTick * 6;
      for (let i = 0; i < 56; i++) {
        const rx = runtime.camera.x + ((i * 157 + t * 1.4) % (virtW + 40)) - 20;
        const ry = runtime.camera.y + ((i * 89 + t * 3.2) % (virtH + 40)) - 20;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 8, ry + 20);
        ctx.stroke();
      }
    } else if (season === 'Inverno' || season === 'Primavera' || season === 'Outono') {
      const color = season === 'Inverno'
        ? 'rgba(255, 255, 255, 0.7)'
        : season === 'Primavera'
          ? 'rgba(255, 185, 215, 0.62)'
          : 'rgba(235, 130, 52, 0.62)';
      ctx.fillStyle = color;
      const t = runtime.animTick * 1.1;
      for (let i = 0; i < 18; i++) {
        const fx = runtime.camera.x + ((i * 197 + Math.sin(t * 0.04 + i) * 32 + t * 0.7) % virtW);
        const fy = runtime.camera.y + ((i * 131 + t * 0.9) % virtH);
        ctx.beginPath();
        ctx.arc(fx, fy, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Vinheta cinematográfica sutil nas bordas
    const cx = runtime.camera.x + virtW / 2;
    const cy = runtime.camera.y + virtH / 2;
    const vigR = Math.hypot(virtW, virtH) * 0.56;
    const vig = ctx.createRadialGradient(cx, cy, vigR * 0.55, cx, cy, vigR);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(8, 12, 18, 0.24)');
    ctx.fillStyle = vig;
    ctx.fillRect(runtime.camera.x - 10, runtime.camera.y - 10, virtW + 20, virtH + 20);
  }

  function is3DView() {
    return !!renderer3d && runtime.cam.mode !== '2d';
  }

  // Alvo da mira. Na 3D o raio testa o próprio modelo do objeto e o alcance é medido até o ponto exato
  // acertado (INTERACT_REACH a partir do olho do jogador): fora do modelo ou longe demais não seleciona nada.
  function getTargetTileForHighlight() {
    if (is3DView()) {
      const hit = renderer3d.raycastTarget(runtime.viewW / 2, runtime.viewH / 2, state, INTERACT_REACH);
      return hit && inBounds(hit.x, hit.y) ? hit : null;
    }
    if (runtime.mouse.active) {
      const tx = Math.floor((runtime.mouse.screenX / RENDER_SCALE + runtime.camera.x) / TILE_SIZE);
      const ty = Math.floor((runtime.mouse.screenY / RENDER_SCALE + runtime.camera.y) / TILE_SIZE);
      if (isWithinReach(tx, ty, 1.95)) {
        return { x: tx, y: ty };
      }
    }
    return getFacingTile();
  }

  // -------------------- POINTER LOCK & ENTRADAS (ESTILO MINECRAFT) --------------------

  function onPointerLockChange() {
    if (isPointerLocked()) {
      runtime.unlockingForMenu = false;
      runtime.pointerLockBlockedByHost = false;
      runtime.gameplayEngaged = true;
      runtime.lockAcquiredAt = performance.now();
      syncCameraAngles();
      if (runtime.activeModal === 'pause') {
        runtime.activeModal = null;
        elModalOverlay.classList.remove('modal-fullscreen-menu');
        elModalOverlay.classList.add('hidden');
      }
    } else {
      runtime.gameplayEngaged = false;
      clearControlInputs();
      syncCameraAngles();
      if (runtime.unlockingForMenu) {
        runtime.unlockingForMenu = false;
      } else if (!runtime.activeModal && !runtime.activeNpcId && !runtime.fishing && !runtime.passingOut) {
        // ESC pressionado durante o gameplay: abre automaticamente o Menu de Pausa!
        openPauseMenu();
      }
    }
    updateCameraHud();
  }

  document.addEventListener('pointerlockchange', onPointerLockChange);
  document.addEventListener('webkitpointerlockchange', onPointerLockChange);
  document.addEventListener('mozpointerlockchange', onPointerLockChange);

  function onPointerLockError() {
    runtime.unlockingForMenu = false;
    runtime.pointerLockBlockedByHost = true;
  }
  document.addEventListener('pointerlockerror', onPointerLockError);
  document.addEventListener('webkitpointerlockerror', onPointerLockError);
  document.addEventListener('mozpointerlockerror', onPointerLockError);

  window.addEventListener('keydown', (e) => {
    if (runtime.photo) {
      handlePhotoKey(e, true);
      return;
    }
    if (e.code === 'KeyP' && !e.metaKey && !e.ctrlKey && !isUiBlocked() && renderer3d && runtime.cam.mode !== '2d') {
      e.preventDefault();
      enterPhotoMode();
      return;
    }
    if (e.code === 'Escape') {
      if (runtime.titleScreen) {
        if (runtime.activeModal) closeModal(false);
        return;
      }
      if (runtime.fishing) {
        endFishing();
        showToast('Pesca cancelada.');
        openPauseMenu();
      } else if (runtime.activeNpcId) {
        closeDialogue(false);
        openPauseMenu();
      } else if (runtime.mpChatOpen) {
        closeMpChat(true);
      } else if (runtime.activeModal === 'pause') {
        closeModal(true);
      } else if (runtime.activeModal) {
        closeModal(true);
      } else {
        openPauseMenu();
      }
      return;
    }

    if (e.metaKey || e.ctrlKey) return;

    // Se o usuário estiver digitando ou colando JSON num campo de texto, não dispara atalhos globais
    const tgtTag = e.target && e.target.tagName ? String(e.target.tagName).toUpperCase() : '';
    if (tgtTag === 'TEXTAREA' || (tgtTag === 'INPUT' && e.target.type !== 'range')) return;

    if (runtime.activeModal === 'pause') {
      const pauseTabKeys = {
        Digit1: 'geral',
        Digit2: 'controles',
        Digit3: 'som',
        Digit4: 'graficos',
        Digit5: 'save',
        Digit6: 'multiplayer'
      };
      if (pauseTabKeys[e.code]) {
        e.preventDefault();
        AUDIO.playClick();
        openPauseMenu(pauseTabKeys[e.code]);
        return;
      }
    }

    if (runtime.activeModal === 'shop') {
      const shopTabKeys = {
        Digit1: 'buy',
        Digit2: 'animals',
        Digit3: 'upgrades',
        Digit4: 'sell',
        Digit5: 'helpers'
      };
      if (shopTabKeys[e.code]) {
        e.preventDefault();
        AUDIO.playClick();
        openShopModal(shopTabKeys[e.code]);
        return;
      }
    }

    if (runtime.fishing && runtime.fishing.phase === 'catching' && e.code === 'Space') {
      e.preventDefault();
      runtime.fishing.holding = true;
      return;
    }

    if (e.code === 'F3') {
      e.preventDefault();
      toggleFpsCounter();
      return;
    }

    if (e.code === 'KeyT' && mp && mp.isOnline() && !isUiBlocked()) {
      e.preventDefault();
      openMpChat();
      return;
    }

    if (runtime.titleScreen) return;

    if (e.code === 'KeyM') {
      AUDIO.toggleMute();
      renderHud();
      return;
    }

    if (e.code === 'KeyH') {
      if (runtime.activeModal === 'help') closeModal(true);
      else if (!runtime.fishing && !runtime.passingOut) openHelpModal();
      return;
    }

    if (e.code === 'KeyI') {
      if (runtime.activeModal === 'bag') closeModal(true);
      else if (!runtime.fishing && !runtime.passingOut) openBagModal();
      return;
    }

    if (e.code === 'KeyJ') {
      if (runtime.activeModal === 'news') closeModal(true);
      else if (!runtime.fishing && !runtime.passingOut) openNewsModal();
      return;
    }

    if (e.code === 'KeyC') {
      if (runtime.activeModal === 'craft') closeModal(true);
      else if (!runtime.fishing && !runtime.passingOut) openCraftModal();
      return;
    }

    if (e.code === 'F5' || e.code === 'KeyV') {
      e.preventDefault();
      if (!isUiBlocked()) cycleCameraMode();
      return;
    }

    if (e.code === 'KeyG') {
      if (runtime.activeModal === 'studio') closeModal(true);
      else if (!runtime.fishing && !runtime.passingOut) openStudioModal();
      return;
    }

    if (e.code === 'Tab') {
      e.preventDefault();
      if (runtime.activeModal === 'journal') closeModal(true);
      else if (!runtime.fishing && !runtime.passingOut) openJournalModal();
      return;
    }

    if (!isGameplayActive()) return;

    // Impede menu de acentuação por segurar tecla no macOS (ex: segurar A/S/E/W) e rolagem por setas/espaço
    if (
      e.code === 'KeyW' || e.code === 'KeyA' || e.code === 'KeyS' || e.code === 'KeyD' ||
      e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.code === 'ArrowRight' ||
      e.code === 'Space' || e.code === 'KeyE' || e.code === 'KeyF' || e.code === 'KeyR'
    ) {
      e.preventDefault();
    }

    runtime.keys.add(e.code);

    const slotKeys = {
      Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4,
      Digit6: 5, Digit7: 6, Digit8: 7, Digit9: 8, Digit0: 9,
      Minus: 10, Equal: 11
    };
    if (slotKeys[e.code] !== undefined) {
      selectSlot(slotKeys[e.code]);
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
    } else if (e.code === 'KeyE') {
      e.preventDefault();
      performSecondaryAction();
    } else if (e.code === 'KeyF') {
      e.preventDefault();
      triggerCargoKey();
    } else if (e.code === 'KeyR') {
      e.preventDefault();
      toggleHitchCart();
    }
  });

  window.addEventListener('keyup', (e) => {
    runtime.keys.delete(e.code);
    if (runtime.photo) runtime.photo.keys.delete(e.code);
    if (runtime.fishing && e.code === 'Space') {
      runtime.fishing.holding = false;
    }
  });

  window.addEventListener('blur', () => {
    clearControlInputs();
  });

  window.addEventListener('mousemove', (e) => {
    if (!isGameplayActive()) return;

    let rawX = 0;
    let rawY = 0;

    if (isPointerLocked()) {
      rawX = e.movementX ?? e.webkitMovementX ?? e.mozMovementX ?? 0;
      rawY = e.movementY ?? e.webkitMovementY ?? e.mozMovementY ?? 0;
      // Filtra apenas saltos bruscos de centralização do SO nos primeiros 55ms após travar o cursor
      if (performance.now() - runtime.lockAcquiredAt < 55 && Math.hypot(rawX, rawY) > 95) {
        return;
      }
    } else if (runtime.pointerLockBlockedByHost && typeof e.clientX === 'number' && typeof e.clientY === 'number') {
      // Fallback caso aberto em um painel/iframe de IDE que bloqueie Pointer Lock
      if (runtime.lastFallbackMouseX !== null && runtime.lastFallbackMouseY !== null) {
        rawX = e.clientX - runtime.lastFallbackMouseX;
        rawY = e.clientY - runtime.lastFallbackMouseY;
      }
      runtime.lastFallbackMouseX = e.clientX;
      runtime.lastFallbackMouseY = e.clientY;
    }

    if (rawX === 0 && rawY === 0) return;

    const dx = Math.max(-180, Math.min(180, rawX));
    const dy = Math.max(-180, Math.min(180, rawY));
    const sens = 0.0024 * settings.mouseSensitivity;

    // Rotação horizontal 360° contínua sem limites + inclinação vertical completa
    runtime.cam.yaw += dx * sens;
    const minP = runtime.cam.mode === 'first' ? -1.52 : -1.28;
    const maxP = runtime.cam.mode === 'first' ? 1.52 : -0.18;
    const pitchDir = settings.invertY ? 1 : -1;
    runtime.cam.pitch = Math.max(minP, Math.min(maxP, runtime.cam.pitch + dy * sens * pitchDir));

    runtime.cam.swayX = Math.max(-0.04, Math.min(0.04, (runtime.cam.swayX || 0) - dx * 0.00028 * settings.mouseSensitivity));
    runtime.cam.swayY = Math.max(-0.032, Math.min(0.032, (runtime.cam.swayY || 0) + dy * 0.00024 * settings.mouseSensitivity));

    if (runtime.cam.mode === 'first') {
      syncPlayerDirFromYaw();
    }
    updateCameraHud();
  });

  canvas.addEventListener('mousedown', (e) => {
    AUDIO.ensureContext();
    if (runtime.fishing && runtime.fishing.phase === 'catching') {
      runtime.fishing.holding = true;
      return;
    }
    if (isUiBlocked()) return;

    // Se ainda não estiver em gameplay ativo, captura o Pointer Lock sem ação acidental!
    if (renderer3d && runtime.cam.mode !== '2d' && !isGameplayActive()) {
      requestGameplayPointerLock();
      return;
    }
    if (renderer3d && runtime.cam.mode !== '2d' && !isPointerLocked()) {
      // Tenta promover para Pointer Lock nativo se o cooldown do navegador já tiver passado
      requestGameplayPointerLock();
    }

    if (e.button === 0) {
      runtime.mouseHeldLeft = true;
      runtime.holdActionCooldown = 0.28;
      performPrimaryAction();
    } else if (e.button === 2) {
      performSecondaryAction();
    }
  });

  window.addEventListener('mouseup', (e) => {
    if (runtime.fishing) runtime.fishing.holding = false;
    if (e.button === 0) {
      runtime.mouseHeldLeft = false;
    }
  });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('wheel', (e) => {
    if (isUiBlocked()) return;
    if (runtime.cam.mode === 'orbit' && e.ctrlKey) {
      runtime.cam.dist = Math.max(4.2, Math.min(18.0, runtime.cam.dist + (e.deltaY > 0 ? 0.85 : -0.85)));
      return;
    }
    const dir = e.deltaY > 0 ? 1 : -1;
    const next = (state.selectedSlot + dir + HOTBAR_SIZE) % HOTBAR_SIZE;
    selectSlot(next);
  }, { passive: true });

  // Botões da HUD
  if (btnMultiplayer) {
    btnMultiplayer.addEventListener('click', () => {
      AUDIO.playClick();
      if (runtime.activeModal === 'pause' && runtime.pauseTab === 'multiplayer') closeModal(true);
      else openPauseMenu('multiplayer');
    });
  }
  if (elMpPill) {
    elMpPill.addEventListener('click', () => {
      AUDIO.playClick();
      openPauseMenu('multiplayer');
    });
  }
  if (elMpChatForm && elMpChatInput) {
    elMpChatForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = elMpChatInput.value.trim();
      closeMpChat(true);
      if (text && mp && mp.isOnline()) {
        await mp.sendChat(text);
      }
    });
  }
  if (btnPause) {
    btnPause.addEventListener('click', () => {
      AUDIO.playClick();
      if (runtime.activeModal === 'pause') closeModal(true);
      else openPauseMenu();
    });
  }
  if (btnStudio) btnStudio.addEventListener('click', () => {
    AUDIO.playClick();
    if (runtime.activeModal === 'studio') closeModal(true);
    else if (!isUiBlocked()) openStudioModal();
  });
  btnBag.addEventListener('click', () => {
    AUDIO.playClick();
    if (runtime.activeModal === 'bag') closeModal(true);
    else if (!isUiBlocked()) openBagModal();
  });
  if (elNews) elNews.addEventListener('click', () => {
    AUDIO.playClick();
    if (runtime.activeModal === 'news') closeModal(true);
    else if (!isUiBlocked()) openNewsModal();
  });
  btnCraft.addEventListener('click', () => {
    AUDIO.playClick();
    if (runtime.activeModal === 'craft') closeModal(true);
    else if (!isUiBlocked()) openCraftModal();
  });
  btnMapInfo.addEventListener('click', () => {
    AUDIO.playClick();
    if (runtime.activeModal === 'journal') closeModal(true);
    else if (!isUiBlocked()) openJournalModal();
  });

  btnModalClose.addEventListener('click', () => {
    AUDIO.playClick();
    closeModal(true);
  });
  elModalOverlay.addEventListener('click', (e) => {
    if (e.target === elModalOverlay) {
      AUDIO.playClick();
      closeModal(true);
    }
  });

  // Controles touch
  document.querySelectorAll('#touch-controls [data-dir]').forEach((btn) => {
    const dir = btn.dataset.dir;
    const setDir = (active) => {
      if (!active) {
        runtime.touchDir.x = 0;
        runtime.touchDir.y = 0;
        return;
      }
      runtime.touchDir.x = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
      runtime.touchDir.y = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
    };
    btn.addEventListener('pointerdown', (e) => { e.preventDefault(); setDir(true); });
    btn.addEventListener('pointerup', () => setDir(false));
    btn.addEventListener('pointercancel', () => setDir(false));
    btn.addEventListener('pointerleave', () => setDir(false));
  });

  const touchUse = document.getElementById('touch-use');
  const touchInteract = document.getElementById('touch-interact');
  if (touchUse) {
    touchUse.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (runtime.fishing && runtime.fishing.phase === 'catching') {
        runtime.fishing.holding = true;
      } else if (is3DView()) {
        // Na 3D o botão usa o mesmo alvo exato da mira
        const hit = getTargetTileForHighlight();
        if (hit) triggerUseAction(hit.x, hit.y, true);
        else runtime.swingTimer = 0.22;
      } else {
        const f = getFacingTile();
        triggerUseAction(f.x, f.y, true);
      }
    });
    touchUse.addEventListener('pointerup', () => {
      if (runtime.fishing) runtime.fishing.holding = false;
    });
  }
  if (touchInteract) {
    touchInteract.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      triggerInteractKey();
    });
  }

  // -------------------- INICIALIZAÇÃO E LOOP --------------------

  window.addEventListener('resize', resizeCanvas);
  window.addEventListener('pagehide', () => {
    saveGame(true);
    if (mp && mp.isOnline()) mp.flushWorldSync('pagehide');
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      saveGame(true);
      if (mp && mp.isOnline()) mp.flushWorldSync('hidden');
    }
  });
  resizeCanvas();
  renderHud();
  renderHotbar();

  // -------------------- TELA INICIAL ANIMADA (SINGLEPLAYER / MULTIJOGADOR) --------------------
  function hasSavedSoloFarm() {
    try {
      return Boolean(localStorage.getItem(STATE.SAVE_KEY));
    } catch (_) {
      return false;
    }
  }

  function setTitleMpStatus(msg, isOk = false) {
    if (!elTitleMpStatus) return;
    if (!msg) {
      elTitleMpStatus.classList.add('hidden');
      elTitleMpStatus.textContent = '';
      return;
    }
    elTitleMpStatus.classList.remove('hidden');
    elTitleMpStatus.classList.toggle('ok', !!isOk);
    elTitleMpStatus.textContent = msg;
  }

  function renderTitleMpColors() {
    if (!elTitleMpColors) return;
    elTitleMpColors.innerHTML = '';
    const prof = mp ? mp.getProfile() : { shirtColor: SHIRT_COLORS[0] };
    const currentShirt = (state.player && state.player.shirtColor) || prof.shirtColor || SHIRT_COLORS[0];
    for (const col of SHIRT_COLORS) {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = `mp-color-swatch${currentShirt === col ? ' active' : ''}`;
      sw.style.background = col;
      sw.title = 'Escolher cor da camisa';
      sw.addEventListener('click', () => {
        AUDIO.playClick();
        STATE.setShirtColor(state, col);
        if (mp) mp.updateProfile({ shirtColor: col });
        renderTitleMpColors();
      });
      elTitleMpColors.appendChild(sw);
    }
  }

  function refreshTitleScreen() {
    if (!elTitleScreen) return;
    const savedExists = hasSavedSoloFarm();
    if (btnTitleSolo) {
      btnTitleSolo.textContent = savedExists ? '▶ Continuar Fazenda Solo' : '▶ Iniciar Fazenda Solo';
    }
    if (elTitleSoloMeta) {
      elTitleSoloMeta.textContent = savedExists
        ? `${STATE.getSeasonName(state)}, Dia ${state.dayOfSeason} • Ano ${state.year} • 🪙 ${state.gold}g`
        : 'Comece sua nova fazenda em Vale Dourado (salva automaticamente neste navegador).';
    }
    if (btnTitleNewSolo) {
      btnTitleNewSolo.dataset.confirm = '';
      btnTitleNewSolo.textContent = '✨ Novo Mundo';
    }
    if (mp) {
      const prof = mp.getProfile();
      if (elTitleMpName && !elTitleMpName.value && prof.name) {
        elTitleMpName.value = prof.name;
      }
      renderTitleMpColors();
      if (elTitleMpRecent) {
        elTitleMpRecent.innerHTML = '';
        if (prof.recentRooms && prof.recentRooms.length) {
          elTitleMpRecent.classList.remove('hidden');
          for (const r of prof.recentRooms.slice(0, 4)) {
            const rb = document.createElement('button');
            rb.type = 'button';
            rb.className = 'game-btn secondary';
            rb.style.fontSize = '12px';
            rb.textContent = `🌾 ${r.code}`;
            rb.addEventListener('click', () => {
              if (elTitleMpCode) elTitleMpCode.value = r.code;
              if (btnTitleMpJoin) btnTitleMpJoin.click();
            });
            elTitleMpRecent.appendChild(rb);
          }
        } else {
          elTitleMpRecent.classList.add('hidden');
        }
      }
    }
  }

  function enterGameFromTitle(opts = {}) {
    if (!runtime.titleScreen) return;
    runtime.titleScreen = false;
    runtime.cam.smoothX = state.player.x;
    runtime.cam.smoothZ = state.player.y;
    if (document.body) document.body.classList.remove('title-active');
    if (elTitleScreen) {
      elTitleScreen.classList.add('leaving');
      setTimeout(() => {
        if (!runtime.titleScreen && elTitleScreen) {
          elTitleScreen.classList.add('hidden');
          elTitleScreen.classList.remove('leaving');
        }
      }, 440);
    }
    renderHud();
    renderHotbar();
    if (opts.welcomeToast) {
      showToast(opts.welcomeToast);
    } else if (state.dayTotal === 1 && state.timeMinutes === 360) {
      showToast('Bem-vindo a Vale Dourado! Pressione H para ver o guia.');
    }
    if (opts.lockPointer !== false) {
      requestGameplayPointerLock();
    }
  }

  function returnToTitleScreen() {
    closeModal(false);
    releasePointerLock();
    saveGame(true);
    if (mp && mp.isOnline()) {
      mp.leaveRoom();
      runtime.remotePlayers = [];
    }
    runtime.titleScreen = true;
    if (document.body) document.body.classList.add('title-active');
    if (elTitleScreen) {
      elTitleScreen.classList.remove('hidden');
      elTitleScreen.classList.remove('leaving');
    }
    setTitleMpStatus('');
    refreshTitleScreen();
  }

  if (btnTitleSolo) {
    btnTitleSolo.addEventListener('click', () => {
      AUDIO.playClick();
      enterGameFromTitle({ lockPointer: true });
    });
  }

  if (btnTitleNewSolo) {
    btnTitleNewSolo.addEventListener('click', () => {
      AUDIO.playClick();
      if (hasSavedSoloFarm() && btnTitleNewSolo.dataset.confirm !== '1') {
        btnTitleNewSolo.dataset.confirm = '1';
        btnTitleNewSolo.textContent = '⚠️ Confirmar Novo Mundo?';
        return;
      }
      dismountHorse(true);
      releaseCart(true);
      state = withCart(STATE.createNewGameState());
      runtime.helperNav = {};
      saveGame(true);
      enterGameFromTitle({
        lockPointer: true,
        welcomeToast: '✨ Nova fazenda criada em Vale Dourado!'
      });
    });
  }

  if (btnTitleImportSolo) {
    btnTitleImportSolo.addEventListener('click', () => {
      AUDIO.playClick();
      promptImportSaveFile((res) => {
        if (res && res.ok) {
          refreshTitleScreen();
          enterGameFromTitle({ lockPointer: true });
        }
      });
    });
  }

  if (btnTitleSettings) {
    btnTitleSettings.addEventListener('click', () => {
      AUDIO.playClick();
      openPauseMenu('geral');
    });
  }

  if (elTitleMpName) {
    elTitleMpName.addEventListener('change', () => {
      if (mp) mp.updateProfile({ name: elTitleMpName.value });
    });
  }

  if (btnTitleMpJoin) {
    btnTitleMpJoin.addEventListener('click', async () => {
      if (!mp) return;
      AUDIO.playClick();
      const code = elTitleMpCode ? elTitleMpCode.value.trim() : '';
      const nm = (elTitleMpName && elTitleMpName.value.trim()) || 'Fazendeiro';
      if (!code) {
        setTitleMpStatus('Digite o código da sala (ex.: VALE-4829) ou clique em "Criar Fazenda na Nuvem".');
        return;
      }
      btnTitleMpJoin.disabled = true;
      if (btnTitleMpCreate) btnTitleMpCreate.disabled = true;
      setTitleMpStatus('⏳ Conectando à fazenda na nuvem...', true);
      const res = await mp.joinRoom(code, {
        name: nm,
        shirtColor: (state.player && state.player.shirtColor) || mp.getProfile().shirtColor,
        state
      });
      btnTitleMpJoin.disabled = false;
      if (btnTitleMpCreate) btnTitleMpCreate.disabled = false;
      if (res && res.ok) {
        setTitleMpStatus('');
        AUDIO.playFishCatch();
        enterGameFromTitle({
          lockPointer: true,
          welcomeToast: `🌐 Conectado à fazenda compartilhada ${res.roomCode}! (Tecla T abre o chat)`
        });
      } else {
        setTitleMpStatus((res && res.message) || 'Não foi possível entrar nessa sala.');
      }
    });
  }

  if (btnTitleMpCreate) {
    btnTitleMpCreate.addEventListener('click', async () => {
      if (!mp) return;
      AUDIO.playClick();
      const desiredCode = elTitleMpCode ? elTitleMpCode.value.trim() : '';
      const nm = (elTitleMpName && elTitleMpName.value.trim()) || 'Fazendeiro';
      btnTitleMpCreate.disabled = true;
      if (btnTitleMpJoin) btnTitleMpJoin.disabled = true;
      setTitleMpStatus('⏳ Criando fazenda compartilhada na nuvem...', true);
      const res = await mp.createRoom({
        code: desiredCode,
        name: nm,
        shirtColor: (state.player && state.player.shirtColor) || mp.getProfile().shirtColor,
        state
      });
      btnTitleMpCreate.disabled = false;
      if (btnTitleMpJoin) btnTitleMpJoin.disabled = false;
      if (res && res.ok) {
        setTitleMpStatus('');
        AUDIO.playFishCatch();
        copyTextToClipboard(res.inviteUrl, `🔗 Fazenda ${res.roomCode} criada! Link de convite copiado!`);
        enterGameFromTitle({
          lockPointer: true,
          welcomeToast: `🌱 Fazenda ${res.roomCode} online na nuvem! Mande o link copiado para seus amigos.`
        });
      } else {
        setTitleMpStatus((res && res.message) || 'Erro ao criar fazenda online.');
      }
    });
  }

  // Convite por link (?sala=VALE-1234): destaca o card Multijogador na Tela Inicial já preenchido com o código!
  if (MULTIPLAYER && mp) {
    const inviteCode = MULTIPLAYER.getInviteCodeFromUrl();
    if (inviteCode) {
      runtime.mpPendingInviteCode = inviteCode;
      if (elTitleMpCode) elTitleMpCode.value = inviteCode;
      if (elTitleInviteBanner) {
        elTitleInviteBanner.textContent = `✨ Você foi convidado para a fazenda "${inviteCode}"! Coloque seu nome e clique em Entrar.`;
        elTitleInviteBanner.classList.remove('hidden');
      }
      const mpCard = document.querySelector && document.querySelector('.title-card-mp');
      if (mpCard && mpCard.classList) mpCard.classList.add('highlight');
    }
  }
  refreshTitleScreen();

  // Avisos da atualização do mundo (itens devolvidos ao baú etc.)
  if (Array.isArray(state.migrationNotes) && state.migrationNotes.length) {
    for (const note of state.migrationNotes) showToast(note);
    delete state.migrationNotes;
  }

  // -------------------- LOOP COM LIMITE DE FPS + CONTADOR --------------------
  const elFps = document.getElementById('hud-fps');
  const fpsMeter = { frames: 0, since: performance.now(), workMs: 0 };

  function applyFpsCounterVisibility() {
    if (elFps) elFps.classList.toggle('hidden', !settings.showFps);
  }

  function toggleFpsCounter() {
    settings.showFps = !settings.showFps;
    applyFpsCounterVisibility();
    saveSettings();
  }
  applyFpsCounterVisibility();

  function updateFpsCounter(now, workMs) {
    fpsMeter.frames++;
    fpsMeter.workMs += workMs;
    const elapsed = now - fpsMeter.since;
    if (elapsed < 500) return;
    const fps = (fpsMeter.frames * 1000) / elapsed;
    const ms = fpsMeter.workMs / fpsMeter.frames;
    if (elFps && settings.showFps) {
      elFps.textContent = `${Math.round(fps)} FPS`;
      elFps.title = `Quadros por segundo (F3) • ${ms.toFixed(1)} ms de CPU por quadro • limite ${settings.fpsLimit}`;
      elFps.classList.toggle('fps-low', fps < 40);
      elFps.classList.toggle('fps-mid', fps >= 40 && fps < 55);
    }
    fpsMeter.frames = 0;
    fpsMeter.workMs = 0;
    fpsMeter.since = now;
  }

  let lastTs = performance.now();   // último quadro realmente desenhado (dt real)
  let pacingTs = lastTs;            // relógio de ritmo do limitador de FPS
  function frame(ts) {
    requestAnimationFrame(frame);
    // Pula quadros acima do limite escolhido (compensa o resto para manter o ritmo exato, ex.: 180 em monitor 240Hz)
    const interval = 1000 / (settings.fpsLimit || DEFAULT_FPS_LIMIT);
    const sincePace = ts - pacingTs;
    if (sincePace < interval - 1.0) return;
    pacingTs = sincePace >= interval && sincePace < interval * 3 ? ts - (sincePace % interval) : ts;
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    const workStart = performance.now();
    update(dt);
    render();
    if (runtime.activeModal === 'studio' && runtime.studioState && runtime.studioState.turntable) {
      const st = runtime.studioState;
      if (st.autoSpin) st.yaw += dt * 0.65;
      st.turntable.renderAsset(st.assetId, st.yaw, st.pitch, st.dist, st.matOverride, st.sunAzimuth);
    }
    updateFpsCounter(ts, performance.now() - workStart);
  }
  requestAnimationFrame(frame);
})(window);
