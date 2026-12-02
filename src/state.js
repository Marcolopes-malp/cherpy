(function (root) {
  'use strict';

  const DATA = typeof module !== 'undefined' && module.exports
    ? require('./data')
    : root.ValeDourado.DATA;
  const WORLD = typeof module !== 'undefined' && module.exports
    ? require('./world')
    : root.ValeDourado.WORLD;

  const {
    MAP_WIDTH,
    MAP_HEIGHT,
    LEGACY_MAP_WIDTH,
    LEGACY_MAP_HEIGHT,
    VILLAGE_OFFSET_X,
    VILLAGE_OFFSET_Y,
    DAYS_PER_SEASON,
    INVENTORY_SIZE,
    SEASONS,
    WEEKDAYS,
    TILES,
    SOLID_TILES,
    CROPS,
    ITEMS,
    CRAFTING_RECIPES,
    COOKING_RECIPES,
    SHIRT_COLORS,
    SHOP_UPGRADES,
    NPCS,
    ANIMALS,
    FARM_ANIMALS_SPAWNS,
    MARKET_EVENTS,
    NPC_SCHEDULES,
    INGREDIENT_GROUPS,
    getMixedCropForSeason
  } = DATA;

  const {
    tileKey,
    inBounds,
    createBaseMap,
    generateInitialObjects,
    getForageSpots,
    isInLegacyValley,
    isInsideHouse,
    isNearRiver,
    isNearWaterfall,
    isAdjacentToWater,
    isStructureTile
  } = WORLD;

  // Rancho (src/ranch.js) depende deste módulo: carregado sob demanda para evitar ciclo de require
  let ranchModule = null;
  function getRanch() {
    if (ranchModule) return ranchModule;
    if (typeof module !== 'undefined' && module.exports) {
      try { ranchModule = require('./ranch'); } catch (_) { ranchModule = null; }
    } else {
      ranchModule = (root.ValeDourado && root.ValeDourado.RANCH) || null;
    }
    return ranchModule;
  }

  const SAVE_KEY = 'vale_dourado_save_v1';
  const SAVE_VERSION = 2;
  // Revisão do layout do mundo (2 = natureza sem estradas de pedra; 3 = casa ampliada com interior;
  // 4 = rio nascendo na cachoeira e fazendo curvas pelo vale; 5 = construções rurais no vale;
  // 6 = biomas, relevo, bosques com clareiras e árvores do Stylized Nature MegaKit;
  // 7 = Caverna Cristalina atrás da cachoeira + caixa de correio ao lado da casa)
  const WORLD_VERSION = 7;
  const STORAGE_SIZE = 36;
  const BASE_MAX_ENERGY = 250;
  const STAMINA_BOOST_AMOUNT = 50;
  // Ponto de despertar: dentro de casa, ao lado da cama
  const PLAYER_SPAWN = { x: VILLAGE_OFFSET_X + 5, y: VILLAGE_OFFSET_Y + 2 };

  function createEmptyInventory() {
    return new Array(INVENTORY_SIZE).fill(null);
  }

  function createInitialAnimalStates() {
    const out = {};
    let idx = 0;
    for (const sp of FARM_ANIMALS_SPAWNS || []) {
      const ang = ((idx * 1.9) % (Math.PI * 2));
      out[sp.id] = {
        id: sp.id,
        species: sp.species,
        name: sp.name,
        x: sp.x,
        y: sp.y,
        homeX: sp.x,
        homeY: sp.y,
        radius: sp.radius || 3.2,
        rotY: ang,
        dir: 'down',
        pauseTimer: 0.8 + (idx % 4) * 0.6,
        walkPhase: idx * 0.7,
        pettedToday: false,
        hearts: 0
      };
      idx++;
    }
    return out;
  }

  function ensureAnimalStates(state) {
    if (!state.animalStates || typeof state.animalStates !== 'object') {
      state.animalStates = createInitialAnimalStates();
      return state.animalStates;
    }
    const defaults = createInitialAnimalStates();
    for (const [id, def] of Object.entries(defaults)) {
      if (!state.animalStates[id]) state.animalStates[id] = def;
    }
    // Bichos antigos que não são do jogador nem do vale (o pasto agora começa vazio: você compra os seus)
    for (const [id, ani] of Object.entries(state.animalStates)) {
      if (!ani || (!ani.owned && !defaults[id])) delete state.animalStates[id];
    }
    return state.animalStates;
  }

  function createRanchState() {
    return { buildings: [], hay: 0, nextId: 1, rev: 0 };
  }

  // Campos do rancho (saves antigos) + registro das construções do jogador no mundo
  function ensureRanchState(state) {
    if (!state.ranch || typeof state.ranch !== 'object') state.ranch = createRanchState();
    const r = state.ranch;
    if (!Array.isArray(r.buildings)) r.buildings = [];
    if (typeof r.hay !== 'number') r.hay = 0;
    if (typeof r.nextId !== 'number') r.nextId = 1;
    if (typeof r.rev !== 'number') r.rev = 0;
    for (const b of r.buildings) {
      if (!Array.isArray(b.nest)) b.nest = [];
      if (b.breeding === undefined) b.breeding = true;
    }
    if (WORLD.syncPlacedBuildings) WORLD.syncPlacedBuildings(state);
    return r;
  }

  function syncBuildings(state) {
    if (state && WORLD.syncPlacedBuildings) WORLD.syncPlacedBuildings(state);
  }

  function createNewGameState(rng = Math.random) {
    const tiles = createBaseMap();
    const objects = generateInitialObjects(tiles);
    const inventory = createEmptyInventory();

    // Ferramentas iniciais (slots 0..5) + Sementes de Chirívia iniciais (slot 6)
    inventory[0] = { id: 'hoe', qty: 1 };
    inventory[1] = { id: 'watering_can', qty: 1, water: 20, maxWater: 20 };
    inventory[2] = { id: 'scythe', qty: 1 };
    inventory[3] = { id: 'axe', qty: 1 };
    inventory[4] = { id: 'pickaxe', qty: 1 };
    inventory[5] = { id: 'fishing_rod', qty: 1 };
    inventory[6] = { id: 'parsnip_seed', qty: 12 };

    const relationships = {};
    const npcStates = {};
    for (const npc of Object.values(NPCS)) {
      relationships[npc.id] = { points: 0, talkedToday: false, giftedToday: false };
      npcStates[npc.id] = {
        x: npc.homeX,
        y: npc.homeY,
        dir: 'down'
      };
    }

    const newState = {
      version: SAVE_VERSION,
      worldVersion: WORLD_VERSION,
      dayTotal: 1,
      dayOfSeason: 1,
      seasonIndex: 0,
      year: 1,
      timeMinutes: 360, // 06:00
      weather: 'sunny',
      gold: 150,
      totalGoldEarned: 0,
      energy: BASE_MAX_ENERGY,
      maxEnergy: BASE_MAX_ENERGY,
      selectedSlot: 0,
      inventory,
      toolsLevel: {
        hoe: 1,
        watering_can: 1
      },
      upgradesPurchased: [],
      player: {
        x: PLAYER_SPAWN.x,
        y: PLAYER_SPAWN.y,
        dir: 'down',
        speedBoostUntil: 0,
        shirtColor: SHIRT_COLORS[0]
      },
      tiles,
      tilled: {}, // key -> { watered: bool, crop: { id, stageDays, ready, isRegrow } | null }
      objects, // key -> { type, hp?, itemId? }
      shippingBin: [], // [{ id, qty, quality, unitPrice }]
      relationships,
      npcStates,
      animalStates: createInitialAnimalStates(),
      helpers: [], // Fazendeiros contratados na Vendinha do Pedro
      ranch: createRanchState(),
      stats: {
        cropsHarvested: 0,
        fishCaught: 0,
        daysPlayed: 1
      },
      lastDaySummary: null,
      storage: new Array(STORAGE_SIZE).fill(null), // Baú da casa
      house: { fireOn: true, warmedToday: false },
      marketEventId: 'steady',
      mailbox: [],
      sentLetters: [],
      knownRecipes: [],
      cave: { discovered: false }
    };
    syncBuildings(newState);
    ensureMailboxAndCave(newState);
    respawnCaveNodes(newState);
    return newState;
  }

  function getSeasonName(state) {
    return SEASONS[state.seasonIndex % SEASONS.length];
  }

  function getWeekdayName(state) {
    return WEEKDAYS[(state.dayTotal - 1) % WEEKDAYS.length];
  }

  function formatTime(minutes) {
    const clamped = Math.max(0, Math.floor(minutes));
    const h = Math.floor(clamped / 60) % 24;
    const m = Math.floor((clamped % 60) / 10) * 10;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  function getItemCount(state, itemId, quality = null) {
    let total = 0;
    for (const slot of state.inventory) {
      if (slot && slot.id === itemId && (quality === null || (slot.quality || 0) === quality)) {
        total += slot.qty;
      }
    }
    return total;
  }

  // Ingrediente de receita: 'egg' aceita ovo de galinha ou de pata
  function getIngredientIds(itemId) {
    return (INGREDIENT_GROUPS && INGREDIENT_GROUPS[itemId]) || [itemId];
  }

  function getIngredientCount(state, itemId) {
    let total = 0;
    for (const id of getIngredientIds(itemId)) total += getItemCount(state, id);
    return total;
  }

  function removeIngredient(state, itemId, qty) {
    if (getIngredientCount(state, itemId) < qty) return false;
    let left = qty;
    for (const id of getIngredientIds(itemId)) {
      const take = Math.min(left, getItemCount(state, id));
      if (take > 0) removeItemById(state, id, take);
      left -= take;
      if (left <= 0) break;
    }
    return true;
  }

  function addItem(state, itemId, qty = 1, quality = 0) {
    const def = ITEMS[itemId];
    if (!def || qty <= 0) return false;

    const stackable = def.category !== 'tool';
    if (stackable) {
      for (const slot of state.inventory) {
        if (slot && slot.id === itemId && (slot.quality || 0) === quality) {
          slot.qty += qty;
          return true;
        }
      }
    }

    for (let i = 0; i < state.inventory.length; i++) {
      if (!state.inventory[i]) {
        const entry = { id: itemId, qty };
        if (quality > 0) entry.quality = quality;
        if (itemId === 'watering_can') {
          const maxWater = state.toolsLevel.watering_can >= 2 ? 40 : 20;
          entry.water = maxWater;
          entry.maxWater = maxWater;
        }
        state.inventory[i] = entry;
        return true;
      }
    }
    return false;
  }

  function removeItemFromSlot(state, slotIndex, qty = 1) {
    const slot = state.inventory[slotIndex];
    if (!slot || slot.qty < qty) return false;
    slot.qty -= qty;
    if (slot.qty <= 0) {
      state.inventory[slotIndex] = null;
    }
    return true;
  }

  function removeItemById(state, itemId, qty = 1) {
    if (getItemCount(state, itemId) < qty) return false;
    let remaining = qty;
    for (let i = 0; i < state.inventory.length && remaining > 0; i++) {
      const slot = state.inventory[i];
      if (slot && slot.id === itemId) {
        const take = Math.min(remaining, slot.qty);
        slot.qty -= take;
        remaining -= take;
        if (slot.qty <= 0) state.inventory[i] = null;
      }
    }
    return true;
  }

  function swapSlots(state, idxA, idxB) {
    if (idxA < 0 || idxB < 0 || idxA >= INVENTORY_SIZE || idxB >= INVENTORY_SIZE) return false;
    const tmp = state.inventory[idxA];
    state.inventory[idxA] = state.inventory[idxB];
    state.inventory[idxB] = tmp;
    return true;
  }

  // opts.npc: moradores não entram na água (o jogador entra e atravessa nadando)
  function isTileBlockedForMovement(state, tx, ty, opts = null) {
    if (!inBounds(tx, ty)) return true;
    syncBuildings(state);
    // Borda do mundo nunca é atravessável (inclusive onde o rio sai do mapa)
    if (tx === 0 || ty === 0 || tx === MAP_WIDTH - 1 || ty === MAP_HEIGHT - 1) return true;
    const tile = state.tiles[ty][tx];
    if (tile === TILES.WATER) return !!(opts && opts.npc);
    if (SOLID_TILES.has(tile)) return true;
    if (isStructureTile && isStructureTile(tx, ty)) return true;
    const obj = state.objects[tileKey(tx, ty)];
    if (obj && (obj.type === 'tree' || obj.type === 'rock' || obj.type === 'crystal' || obj.type === 'wood_fence' || obj.type === 'sprinkler' || obj.type === 'scarecrow' || obj.type === 'garden_lamp' || obj.type === 'wooden_bench')) {
      return true;
    }
    return false;
  }

  // -------------------- COLISÃO NO TAMANHO REAL DOS OBJETOS --------------------
  // Coordenadas do jogador: o centro do tile (tx, ty) fica em (tx, ty) (o modelo 3D é desenhado em tx + 0.5).
  // Formas: círculos { x, y, r }, retângulos { x0, y0, x1, y1 } e polígonos convexos { poly: [x0, y0, x1, y1, ...] }.
  //
  // Hitbox dinâmica: com o 3D ligado, o renderer corta os próprios modelos na altura do corpo do jogador e
  // registra o contorno de cada objeto (árvores, pedras...) e de cada tile sólido (paredes, móveis, armazém,
  // construções). Se um modelo muda, a colisão muda junto. Sem 3D (testes, modo 2D puro) valem as medidas fixas.
  const PLAYER_RADIUS = 0.24;
  let objectColliderProfiles = null; // { tree_0: [x, z, ...] contorno no espaço do protótipo, ... }
  let tileColliderMap = null;        // Map 'x,y' -> [{ poly }] já em coordenadas do jogador
  // Construções do jogador: contorno cortado dos modelos, válido só para a versão atual do registro
  let placedColliderMap = null;
  let placedColliderVersion = -1;
  const objectPolyCache = new WeakMap();

  function registerColliderGeometry(geometry) {
    if (!geometry) return;
    if (geometry.objects) objectColliderProfiles = geometry.objects;
    if (geometry.tiles) tileColliderMap = geometry.tiles;
  }

  function clearColliderGeometry() {
    objectColliderProfiles = null;
    tileColliderMap = null;
    placedColliderMap = null;
    placedColliderVersion = -1;
  }

  function registerPlacedColliders(map, version) {
    placedColliderMap = map || null;
    placedColliderVersion = version;
  }

  function modelCollidersAt(key) {
    const base = tileColliderMap ? tileColliderMap.get(key) : null;
    const placed = placedColliderMap && WORLD.getPlacedVersion && placedColliderVersion === WORLD.getPlacedVersion()
      ? placedColliderMap.get(key)
      : null;
    if (base && placed) return base.concat(placed);
    return base || placed || null;
  }

  // Resumo das formas geradas: raio externo (ponto mais longe) e interno (borda mais perto) de cada contorno
  function getColliderGeometryInfo() {
    const extents = {};
    for (const [id, prof] of Object.entries(objectColliderProfiles || {})) {
      let maxR = 0, minR = Infinity;
      const n = prof.length / 2;
      for (let i = 0; i < n; i++) {
        const ax = prof[i * 2], ay = prof[i * 2 + 1];
        const bx = prof[((i + 1) % n) * 2], by = prof[((i + 1) % n) * 2 + 1];
        maxR = Math.max(maxR, Math.hypot(ax, ay));
        const ex = bx - ax, ey = by - ay;
        const len = Math.hypot(ex, ey);
        if (len > 1e-9) minR = Math.min(minR, Math.abs(ex * ay - ey * ax) / len);
      }
      extents[id] = { maxR: +maxR.toFixed(3), minR: +(minR === Infinity ? 0 : minR).toFixed(3), points: n };
    }
    return {
      objectProfiles: Object.keys(objectColliderProfiles || {}),
      extents,
      tileCount: tileColliderMap ? tileColliderMap.size : 0,
      placedTileCount: placedColliderMap ? placedColliderMap.size : 0
    };
  }

  // Contorno do protótipo posicionado no tile, com a mesma escala/giro do lote de objetos do renderer
  function placedProfile(profileId, obj, tx, ty, scale, rot) {
    const prof = objectColliderProfiles && objectColliderProfiles[profileId];
    if (!prof || prof.length < 2) return null;
    const cached = objectPolyCache.get(obj);
    if (cached && cached.tx === tx && cached.ty === ty && cached.id === profileId) return cached.shapes;
    const c = Math.cos(rot), s = Math.sin(rot);
    const poly = new Array(prof.length);
    for (let i = 0; i < prof.length; i += 2) {
      const lx = prof[i] * scale, lz = prof[i + 1] * scale;
      poly[i] = lx * c - lz * s + tx;
      poly[i + 1] = lx * s + lz * c + ty;
    }
    const shapes = [{ poly }];
    objectPolyCache.set(obj, { tx, ty, id: profileId, shapes });
    return shapes;
  }
  // Reserva sem 3D (o 3D mede nos modelos). Folhagem é macia: só o tronco bloqueia.
  const TREE_COLLIDER_RADIUS = (WORLD.TREE_MODELS || []).map((m) => m.trunk);
  const ROCK_COLLIDER_RADIUS = [0.36, 0.36, 0.30];
  const FENCE_POST_HALF = 0.11;
  const FENCE_RAIL_HALF = 0.06;
  const NO_SHAPES = [];

  function fullTileShape(tx, ty) {
    return [{ x0: tx - 0.5, y0: ty - 0.5, x1: tx + 0.5, y1: ty + 0.5 }];
  }

  function fenceShapes(state, tx, ty) {
    const c = WORLD.getFenceConnections(state.tiles, state.objects, tx, ty);
    const p = FENCE_POST_HALF, w = FENCE_RAIL_HALF;
    const shapes = [{ x0: tx - p, y0: ty - p, x1: tx + p, y1: ty + p }];
    if (c.n) shapes.push({ x0: tx - w, y0: ty - 0.5, x1: tx + w, y1: ty });
    if (c.s) shapes.push({ x0: tx - w, y0: ty, x1: tx + w, y1: ty + 0.5 });
    if (c.w) shapes.push({ x0: tx - 0.5, y0: ty - w, x1: tx, y1: ty + w });
    if (c.e) shapes.push({ x0: tx, y0: ty - w, x1: tx + 0.5, y1: ty + w });
    return shapes;
  }

  // Formas fixas de reserva (sem 3D) para tiles sólidos e construções
  function fallbackSolidShapes(tile, tx, ty) {
    if (tile === TILES.LAMP) return [{ x: tx, y: ty, r: 0.2 }];
    if (SOLID_TILES.has(tile)) return fullTileShape(tx, ty);
    if (WORLD.getBuildingAtTile(tx, ty)) return fullTileShape(tx, ty);
    // Cercas do pasto (Quaternius): tábua fina ao longo do trecho, não o tile inteiro
    const fence = (WORLD.FARM_FENCES || []).find((f) => tx >= f.footprint.x0 && tx <= f.footprint.x1 && ty >= f.footprint.y0 && ty <= f.footprint.y1);
    if (!fence) return fullTileShape(tx, ty);
    const fp = fence.footprint;
    const half = 0.12;
    if (fp.x1 > fp.x0) {
      const cy = (fp.y0 + fp.y1) / 2;
      return [{ x0: tx - 0.5, y0: cy - half, x1: tx + 0.5, y1: cy + half }];
    }
    const cx = (fp.x0 + fp.x1) / 2;
    return [{ x0: cx - half, y0: ty - 0.5, x1: cx + half, y1: ty + 0.5 }];
  }

  // Giro (múltiplo de 90°) que deixa a frente do modelo (+z) virada para o jogador
  function facingRotation(state, tx, ty) {
    let lx = tx - state.player.x, ly = ty - state.player.y;
    if (Math.abs(lx) < 0.01 && Math.abs(ly) < 0.01) {
      const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[state.player.dir] || [0, 1];
      lx = d[0]; ly = d[1];
    }
    const raw = Math.atan2(lx, -ly);
    return Math.round(raw / (Math.PI / 2)) * (Math.PI / 2);
  }

  function objectShapes(state, obj, tx, ty) {
    if (!obj) return NO_SHAPES;
    if (obj.type === 'tree') {
      const v = WORLD.getObjectVariant(tx, ty);
      // A árvore é desenhada levemente deslocada no bloco (sem grade): o tronco colide onde aparece
      const ax = tx + (v.treeDx || 0), ay = ty + (v.treeDy || 0);
      return placedProfile(`tree_${v.treeSpecies}`, obj, ax, ay, v.treeScale, v.rot) ||
        [{ x: ax, y: ay, r: (TREE_COLLIDER_RADIUS[v.treeSpecies] || 0.2) * v.treeScale }];
    }
    if (obj.type === 'rock') {
      const v = WORLD.getObjectVariant(tx, ty);
      const sc = obj.rich ? 1.12 : 1.0;
      return placedProfile(`rock_${v.rockShape}`, obj, tx, ty, sc, v.rot) ||
        [{ x: tx, y: ty, r: ROCK_COLLIDER_RADIUS[v.rockShape] * sc }];
    }
    if (obj.type === 'wood_fence') return fenceShapes(state, tx, ty);
    if (obj.type === 'sprinkler') {
      return placedProfile('sprinkler', obj, tx, ty, 1, 0) || [{ x: tx, y: ty, r: 0.24 }];
    }
    if (obj.type === 'scarecrow') {
      // Corpo de palha + braços abertos na altura do peito
      return placedProfile('scarecrow', obj, tx, ty, 1, 0) ||
        [{ x: tx, y: ty, r: 0.25 }, { x0: tx - 0.43, y0: ty - 0.05, x1: tx + 0.43, y1: ty + 0.05 }];
    }
    if (obj.type === 'garden_lamp') {
      return placedProfile('garden_lamp', obj, tx, ty, 1, 0) || [{ x: tx, y: ty, r: 0.18 }];
    }
    if (obj.type === 'wooden_bench') {
      const r = obj.rot || 0;
      if (placedProfile('wooden_bench', obj, tx, ty, 1, r)) return placedProfile('wooden_bench', obj, tx, ty, 1, r);
      const along = Math.abs(Math.sin(r)) > 0.5; // girado 90°: o banco fica no eixo y
      return along ? [{ x0: tx - 0.24, y0: ty - 0.58, x1: tx + 0.24, y1: ty + 0.58 }] : [{ x0: tx - 0.58, y0: ty - 0.24, x1: tx + 0.58, y1: ty + 0.24 }];
    }
    if (obj.type === 'crystal') return [{ x: tx, y: ty, r: 0.3 }];
    if (obj.type === 'flower_arch') {
      // Só os dois postes batem: o vão do meio é passagem
      const r = obj.rot || 0, c = Math.cos(r), sn = Math.sin(r);
      return [{ x: tx + 0.5 * c, y: ty + 0.5 * sn, r: 0.09 }, { x: tx - 0.5 * c, y: ty - 0.5 * sn, r: 0.09 }];
    }
    return NO_SHAPES;
  }

  function getTileColliders(state, tx, ty, opts = null) {
    if (!inBounds(tx, ty)) return fullTileShape(tx, ty);
    if (tx === 0 || ty === 0 || tx === MAP_WIDTH - 1 || ty === MAP_HEIGHT - 1) return fullTileShape(tx, ty);
    const tile = state.tiles[ty][tx];
    if (tile === TILES.WATER) return opts && opts.npc ? fullTileShape(tx, ty) : NO_SHAPES;
    // Contorno real cortado dos modelos 3D (paredes, móveis, armazém, poço, postes, construções e
    // o que avança para o tile vizinho, como o balcão do armazém)
    const fromModel = modelCollidersAt(tileKey(tx, ty));

    let shapes;
    if (tile === TILES.FENCE) {
      shapes = fenceShapes(state, tx, ty);
      if (WORLD.fenceHasShrub(tx, ty)) shapes.push({ x: tx, y: ty, r: 0.34 });
    } else if (SOLID_TILES.has(tile) || (isStructureTile && isStructureTile(tx, ty))) {
      const b = WORLD.getBuildingAtTile && WORLD.getBuildingAtTile(tx, ty);
      if (b && WORLD.getBuildingInterior && WORLD.getBuildingInterior(b)) {
        return fromModel || WORLD.getBuildingWallShapesAtTile(b, tx, ty);
      }
      // Tile sólido: o modelo manda; sem nada na altura do corpo (estrutura maciça) bloqueia inteiro
      return fromModel || fallbackSolidShapes(tile, tx, ty);
    } else {
      shapes = objectShapes(state, state.objects[tileKey(tx, ty)], tx, ty);
    }
    if (!fromModel) return shapes;
    return shapes.length ? fromModel.concat(shapes) : fromModel;
  }

  // Quanto o círculo (cx, cy, r) entra na forma e para onde empurrar para sair (null se não encosta)
  // Círculo contra polígono convexo (ou segmento/ponto, quando o corte do modelo é bem fino)
  function polygonPenetration(poly, cx, cy, r) {
    const n = poly.length / 2;
    let bestD = Infinity, bx = 0, by = 0;
    let inside = n >= 3;
    let sign = 0;
    for (let i = 0; i < n; i++) {
      const ax = poly[i * 2], ay = poly[i * 2 + 1];
      const j = (i + 1) % n;
      const ex = poly[j * 2] - ax, ey = poly[j * 2 + 1] - ay;
      const len2 = ex * ex + ey * ey;
      let t = len2 > 1e-12 ? ((cx - ax) * ex + (cy - ay) * ey) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const qx = ax + ex * t, qy = ay + ey * t;
      const d = Math.hypot(cx - qx, cy - qy);
      if (d < bestD) { bestD = d; bx = qx; by = qy; }
      if (inside) {
        const cross = ex * (cy - ay) - ey * (cx - ax);
        if (Math.abs(cross) > 1e-12) {
          const sg = cross > 0 ? 1 : -1;
          if (sign === 0) sign = sg;
          else if (sg !== sign) inside = false;
        }
      }
      if (n <= 2) break; // segmento: só a primeira aresta
    }
    if (inside) {
      // Centro dentro do contorno: sai pela borda mais próxima
      const dx = bx - cx, dy = by - cy;
      const d = Math.hypot(dx, dy);
      if (d < 1e-9) return { depth: r, nx: 0, ny: 1 };
      return { depth: d + r, nx: dx / d, ny: dy / d };
    }
    if (bestD >= r) return null;
    if (bestD < 1e-9) return { depth: r, nx: 0, ny: 1 };
    return { depth: r - bestD, nx: (cx - bx) / bestD, ny: (cy - by) / bestD };
  }

  function shapePenetration(shape, cx, cy, r) {
    if (shape.poly) return polygonPenetration(shape.poly, cx, cy, r);
    if (shape.r !== undefined) {
      const dx = cx - shape.x, dy = cy - shape.y;
      const d = Math.hypot(dx, dy);
      const minD = r + shape.r;
      if (d >= minD) return null;
      if (d < 1e-6) return { depth: minD, nx: 0, ny: 1 };
      return { depth: minD - d, nx: dx / d, ny: dy / d };
    }
    const qx = Math.max(shape.x0, Math.min(shape.x1, cx));
    const qy = Math.max(shape.y0, Math.min(shape.y1, cy));
    const dx = cx - qx, dy = cy - qy;
    const d = Math.hypot(dx, dy);
    if (d >= r) return null;
    if (d > 1e-6) return { depth: r - d, nx: dx / d, ny: dy / d };
    // Centro dentro do retângulo: sai pelo lado mais próximo
    const left = cx - shape.x0, right = shape.x1 - cx, up = cy - shape.y0, down = shape.y1 - cy;
    const m = Math.min(left, right, up, down);
    if (m === left) return { depth: left + r, nx: -1, ny: 0 };
    if (m === right) return { depth: right + r, nx: 1, ny: 0 };
    if (m === up) return { depth: up + r, nx: 0, ny: -1 };
    return { depth: down + r, nx: 0, ny: 1 };
  }

  // Maior penetração do círculo contra o mapa (e moradores, se opts.npcs); null se está livre
  function deepestPenetration(state, cx, cy, r, opts = null) {
    syncBuildings(state);
    let best = null;
    const reach = r + 0.95; // formas podem passar do próprio tile (saia do pinheiro, cama de 2 tiles...)
    const x0 = Math.round(cx - reach), x1 = Math.round(cx + reach);
    const y0 = Math.round(cy - reach), y1 = Math.round(cy + reach);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        for (const shape of getTileColliders(state, tx, ty, opts)) {
          const p = shapePenetration(shape, cx, cy, r);
          if (p && (!best || p.depth > best.depth)) best = p;
        }
      }
    }
    if (opts && opts.npcs) {
      for (const npc of Object.values(state.npcStates || {})) {
        const p = shapePenetration({ x: npc.x, y: npc.y, r: 0.24 }, cx, cy, r);
        if (p && (!best || p.depth > best.depth)) best = p;
      }
    }
    // Corpos que se mexem e não moram na grade (ex.: a carroça): formas já em coordenadas do jogador
    if (opts && opts.extraShapes) {
      for (const shape of opts.extraShapes) {
        const p = shapePenetration(shape, cx, cy, r);
        if (p && (!best || p.depth > best.depth)) best = p;
      }
    }
    return best;
  }

  function isCircleBlocked(state, cx, cy, r = PLAYER_RADIUS, opts = null) {
    return !!deepestPenetration(state, cx, cy, r, opts);
  }

  // Move um círculo deslizando em volta de troncos, pedras e quinas (sem atravessar nada).
  // Devolve a posição final { x, y }.
  function moveCircle(state, x, y, dx, dy, r = PLAYER_RADIUS, opts = null) {
    const dist = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.ceil(dist / 0.15));
    let px = x, py = y;
    for (let s = 0; s < steps; s++) {
      let qx = px + dx / steps;
      let qy = py + dy / steps;
      for (let iter = 0; iter < 6; iter++) {
        const p = deepestPenetration(state, qx, qy, r, opts);
        if (!p) break;
        qx += p.nx * (p.depth + 1e-4);
        qy += p.ny * (p.depth + 1e-4);
      }
      const after = deepestPenetration(state, qx, qy, r, opts);
      if (!after) {
        px = qx;
        py = qy;
        continue;
      }
      // Já começou encostado (save antigo, objeto novo): aceita o passo que o tira de dentro
      const before = deepestPenetration(state, px, py, r, opts);
      if (before && after.depth < before.depth - 1e-6) {
        px = qx;
        py = qy;
        continue;
      }
      // Canto apertado: tenta cada eixo separado e, se nada der, fica parado
      const sx = px + dx / steps, sy = py + dy / steps;
      if (!isCircleBlocked(state, sx, py, r, opts)) px = sx;
      else if (!isCircleBlocked(state, px, sy, r, opts)) py = sy;
      else break;
    }
    return { x: px, y: py };
  }

  function isTileOccupiedByEntity(state, tx, ty) {
    const px = Math.round(state.player.x);
    const py = Math.round(state.player.y);
    if (px === tx && py === ty) return true;
    for (const npc of Object.values(state.npcStates)) {
      if (Math.round(npc.x) === tx && Math.round(npc.y) === ty) return true;
    }
    for (const ani of Object.values(state.animalStates || {})) {
      if (ani.inside) continue;
      if (Math.round(ani.x) === tx && Math.round(ani.y) === ty) return true;
    }
    return false;
  }

  function getFrontTiles(tx, ty, dir, count = 1) {
    const deltas = {
      up: [0, -1],
      down: [0, 1],
      left: [-1, 0],
      right: [1, 0]
    };
    const [dx, dy] = deltas[dir] || [0, 1];
    const list = [];
    for (let i = 0; i < count; i++) {
      list.push({ x: tx + dx * i, y: ty + dy * i });
    }
    return list;
  }

  // Área que o regador molha a partir do bloco mirado: nível 1 = só ele; Regador de Cobre = quadrado 3x3 em volta dele.
  function getWateringArea(state, tx, ty) {
    if (!(state.toolsLevel && state.toolsLevel.watering_can >= 2)) return [{ x: tx, y: ty }];
    const list = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        list.push({ x: tx + dx, y: ty + dy });
      }
    }
    return list;
  }

  // Blocos que um aspersor em (tx, ty) rega toda manhã: a área 3x3 em volta (os 8 vizinhos; o centro é o
  // próprio aspersor). Usado na rega da manhã e na prévia azul do alcance, então os dois sempre batem.
  function getSprinklerArea(tx, ty) {
    const list = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx || dy) list.push({ x: tx + dx, y: ty + dy });
      }
    }
    return list;
  }

  function canTillTile(state, tx, ty) {
    // Mundo aberto: dá para arar qualquer grama ou terra livre do mapa (não só a fazenda original)
    if (!inBounds(tx, ty)) return false;
    syncBuildings(state);
    const t = state.tiles[ty][tx];
    if (t !== TILES.DIRT && t !== TILES.GRASS && t !== TILES.GRASS_FLOWER) return false;
    if (isStructureTile && isStructureTile(tx, ty)) return false;
    const key = tileKey(tx, ty);
    if (state.objects[key]) return false;
    if (state.tilled[key]) return false;
    return true;
  }

  function hasScarecrowBonus(state, tx, ty) {
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const obj = state.objects[tileKey(tx + dx, ty + dy)];
        if (obj && obj.type === 'scarecrow') return true;
      }
    }
    return false;
  }

  function consumeEnergy(state, amount) {
    if (state.energy < amount) return false;
    state.energy = Math.max(0, state.energy - amount);
    return true;
  }

  // -------------------- CRESCIMENTO PELO RELÓGIO DO JOGO --------------------
  // A planta cresce enquanto o canteiro está molhado (a rega vale até o próximo amanhecer, inclusive dormindo).
  // `crop.stageDays` conta "dias de cultivo" em frações: 1 dia de cultivo = CROP_DAY_MINUTES minutos do jogo.
  // Tudo sai do relógio absoluto do mundo (dia + hora), sem sorteio: qualquer máquina chega no mesmo estágio
  // a partir dos mesmos eventos (arar, plantar, regar, adubar, colher). Base para o multiplayer.
  const CROP_DAY_MINUTES = DATA.CROP_DAY_MINUTES || 240;
  const SPEED_FERTILIZER_RATE = 1.5; // Adubo Rápido: cresce 50% mais rápido

  // Minuto absoluto do mundo (o dia vai até 26:00; o próximo amanhecer é sempre maior)
  function worldMinute(state) {
    return (state.dayTotal || 1) * 1440 + (typeof state.timeMinutes === 'number' ? state.timeMinutes : 360);
  }
  function dayStartMinute(state) { return (state.dayTotal || 1) * 1440 + 360; }
  function nextDawnMinute(state) { return ((state.dayTotal || 1) + 1) * 1440 + 360; }

  function cropDaysNeeded(crop) {
    const def = crop && CROPS[crop.id];
    if (!def) return Infinity;
    return Math.max(1, crop.isRegrow ? def.regrowDays : def.days);
  }
  function cropGrowthRate(plot) {
    return plot && plot.fertilizer === 'speed' ? SPEED_FERTILIZER_RATE : 1;
  }
  // Canteiro de save antigo / marcado à mão como regado: vale até o próximo amanhecer
  function normalizePlotTiming(state, plot) {
    if (plot.watered && typeof plot.wetUntil !== 'number') plot.wetUntil = nextDawnMinute(state);
    if (plot.crop && typeof plot.crop.lastTick !== 'number') plot.crop.lastTick = dayStartMinute(state);
  }
  function isPlotWet(state, plot, now = worldMinute(state)) {
    if (!plot) return false;
    if (typeof plot.wetUntil !== 'number') return !!plot.watered;
    return plot.wetUntil > now;
  }

  // Quanto a planta cresceu até `now` (dias de cultivo), sem alterar nada: o desenho e a rede podem usar
  function getCropStageDaysAt(plot, now) {
    const crop = plot && plot.crop;
    if (!crop) return 0;
    const needed = cropDaysNeeded(crop);
    if (crop.ready) return needed;
    const from = typeof crop.lastTick === 'number' ? crop.lastTick : now;
    const wetEnd = Math.min(now, typeof plot.wetUntil === 'number' ? plot.wetUntil : (plot.watered ? now : from));
    const wetMinutes = Math.max(0, wetEnd - from);
    return Math.min(needed, (crop.stageDays || 0) + (wetMinutes * cropGrowthRate(plot)) / CROP_DAY_MINUTES);
  }
  // Minutos do jogo que faltam (molhado o tempo todo); 0 = pronta
  function getCropMinutesLeft(state, plot, now = worldMinute(state)) {
    if (!plot || !plot.crop) return null;
    const left = cropDaysNeeded(plot.crop) - getCropStageDaysAt(plot, now);
    return Math.max(0, Math.ceil((left * CROP_DAY_MINUTES) / cropGrowthRate(plot)));
  }

  // Aplica o crescimento até `now`. Devolve true se a planta acabou de ficar pronta.
  function growPlot(state, plot, now = worldMinute(state)) {
    normalizePlotTiming(state, plot);
    const crop = plot.crop;
    let justReady = false;
    if (crop && !crop.ready && CROPS[crop.id]) {
      crop.stageDays = getCropStageDaysAt(plot, now);
      if (crop.stageDays >= cropDaysNeeded(crop) - 1e-9) {
        crop.stageDays = cropDaysNeeded(crop);
        crop.ready = true;
        justReady = true;
      }
    }
    if (crop) crop.lastTick = now;
    plot.watered = isPlotWet(state, plot, now);
    return justReady;
  }
  // Rega (regador, chuva, aspersor): molhado até o próximo amanhecer
  function waterPlot(state, plot, now = worldMinute(state)) {
    growPlot(state, plot, now);
    plot.wetUntil = nextDawnMinute(state);
    plot.watered = true;
  }
  // Chamado a cada 10 minutos do jogo: devolve os canteiros cujas plantas ficaram prontas agora
  function tickCrops(state, now = worldMinute(state)) {
    const ready = [];
    for (const [key, plot] of Object.entries(state.tilled || {})) {
      if (growPlot(state, plot, now)) ready.push(key);
    }
    return ready;
  }

  function harvestCropAt(state, tx, ty, rng = Math.random) {
    const key = tileKey(tx, ty);
    const plot = state.tilled[key];
    if (plot && plot.crop && !plot.crop.ready) growPlot(state, plot);
    if (!plot || !plot.crop || !plot.crop.ready) return null;

    const cropDef = CROPS[plot.crop.id];
    if (!cropDef) return null;

    let qty = cropDef.yieldMin;
    if (cropDef.yieldMax > cropDef.yieldMin) {
      if (cropDef.bonusChance) {
        if (rng() < cropDef.bonusChance) qty += 1;
      } else {
        qty = cropDef.yieldMax;
      }
    }

    // Espantalho por perto e/ou Adubo de Qualidade no canteiro aumentam a chance de Estrela ★
    const starChance = (hasScarecrowBonus(state, tx, ty) ? 0.45 : 0) + (plot.fertilizer === 'quality' ? 0.4 : 0);
    const quality = starChance > 0 && rng() < Math.min(0.85, starChance) ? 1 : 0;
    if (!addItem(state, cropDef.id, qty, quality)) {
      return { ok: false, reason: 'inventory_full' };
    }

    state.stats.cropsHarvested += qty;
    if (cropDef.regrowDays > 0) {
      plot.crop.ready = false;
      plot.crop.stageDays = 0;
      plot.crop.isRegrow = true;
      plot.crop.lastTick = worldMinute(state); // rebrota a partir de agora (se ainda estiver molhado)
    } else {
      plot.crop = null;
      delete plot.fertilizer; // o adubo vai embora com a planta
    }

    return { ok: true, itemId: cropDef.id, qty, quality };
  }

  // Animal do jogador ou da vila mais perto do tile (modo 2D / sem mira exata)
  function findAnimalNear(state, tx, ty, maxDist = 1.05) {
    let best = null;
    let bestD = maxDist;
    for (const [id, ani] of Object.entries(state.animalStates || {})) {
      if (!ani || ani.inside) continue;
      const d = Math.hypot(ani.x - tx, ani.y - ty);
      if (d <= bestD) { bestD = d; best = id; }
    }
    return best;
  }

  // opts.animalId: animal acertado pela mira 3D (balde, tesoura e feno agem nele)
  function useSelectedItemAt(state, tx, ty, rng = Math.random, opts = null) {
    const slot = state.inventory[state.selectedSlot];
    if (!slot) return { ok: false, message: 'Nada selecionado na barra.' };
    const def = ITEMS[slot.id];
    if (!def) return { ok: false };
    syncBuildings(state);

    const key = tileKey(tx, ty);
    const RANCH = getRanch();

    // Balde de Ordenha / Tesoura de Tosa / Feno na mão: agem no animal mirado
    if (RANCH && (def.toolType === 'milk_pail' || def.toolType === 'shears' || def.id === 'hay')) {
      const animalId = (opts && opts.animalId) || findAnimalNear(state, tx, ty);
      if (!animalId) {
        return {
          ok: false,
          action: def.category === 'tool' ? 'swing' : undefined,
          message: def.id === 'hay'
            ? 'Mire num animal para dar feno (ou guarde no Silo).'
            : (def.toolType === 'milk_pail' ? 'Mire numa vaca para tirar o leite.' : 'Mire numa ovelha para tosquiar.')
        };
      }
      if (def.id === 'hay') {
        const res = RANCH.feedAnimalByHand(state, animalId);
        return res.ok ? { ok: true, action: 'feed_animal', animalId, name: res.name } : res;
      }
      const res = RANCH.collectWithTool(state, animalId, def.toolType);
      return res.ok
        ? { ok: true, action: def.toolType === 'milk_pail' ? 'milk' : 'shear', animalId, itemId: res.itemId, qty: 1, quality: res.quality, name: res.name }
        : res;
    }

    // Kit de construção: Galinheiro / Estábulo / Celeiro Grande
    if (def.placeType === 'building') {
      if (!RANCH) return { ok: false, message: 'Construções indisponíveis.' };
      return RANCH.placeBuildingFromSelected(state, tx, ty);
    }

    // Adubo na terra arada (com ou sem planta, desde que não esteja madura)
    if (def.category === 'fertilizer') {
      const plot = state.tilled[key];
      if (!plot) return { ok: false, message: 'Espalhe o adubo na terra arada.' };
      if (plot.fertilizer) return { ok: false, message: 'Esse canteiro já está adubado.' };
      if (plot.crop && plot.crop.ready) return { ok: false, message: 'Colha a planta madura antes de adubar.' };
      growPlot(state, plot); // o adubo vale daqui para frente
      plot.fertilizer = def.fertilizer;
      removeItemFromSlot(state, state.selectedSlot, 1);
      return { ok: true, action: 'fertilize', fertilizer: def.fertilizer, x: tx, y: ty };
    }

    // Consumíveis podem ser usados em qualquer lugar
    if (def.category === 'consumable' || (def.energyRestore && def.category !== 'crop' && def.category !== 'fish' && def.category !== 'forage')) {
      // Consumíveis dedicados (café, torta)
      if (def.category === 'consumable') {
        state.energy = Math.min(state.maxEnergy, state.energy + (def.energyRestore || 0));
        removeItemFromSlot(state, state.selectedSlot, 1);
        return { ok: true, action: 'eat', itemId: def.id, energyGain: def.energyRestore || 0, speedBoostMs: def.speedBoostMs || 0 };
      }
    }

    // Comer colheitas, peixes ou frutas silvestres se clicar em si mesmo ou pressionar usar fora do solo
    if (def.energyRestore && (def.category === 'forage' || def.category === 'crop' || def.category === 'fish' || def.category === 'animal')) {
      const px = Math.round(state.player.x);
      const py = Math.round(state.player.y);
      if (tx === px && ty === py) {
        state.energy = Math.min(state.maxEnergy, state.energy + def.energyRestore);
        removeItemFromSlot(state, state.selectedSlot, 1);
        return { ok: true, action: 'eat', itemId: def.id, energyGain: def.energyRestore };
      }
    }

    // Colocar objetos (Aspersor, Espantalho, Cerca)
    if (def.category === 'placeable') {
      if (inBounds(tx, ty) && state.tiles[ty][tx] === TILES.WATER) {
        return { ok: false, message: 'Não dá para construir na água.' };
      }
      if (inBounds(tx, ty) && (state.tiles[ty][tx] === TILES.HOUSE_FLOOR || state.tiles[ty][tx] === TILES.DOOR)) {
        return { ok: false, message: 'Não dá para construir dentro de casa.' };
      }
      if (!inBounds(tx, ty) || isTileBlockedForMovement(state, tx, ty) || isTileOccupiedByEntity(state, tx, ty)) {
        return { ok: false, message: 'Não é possível colocar aqui.' };
      }
      const existingPlot = state.tilled[key];
      if (existingPlot && existingPlot.crop) {
        return { ok: false, message: 'Há uma planta crescendo aqui.' };
      }
      delete state.tilled[key];
      const placed = { type: def.placeType, hp: 1 };
      // Banco e arco ficam de frente para quem colocou (alinhados à grade); a lajota gira ao acaso
      if (def.placeType === 'wooden_bench' || def.placeType === 'flower_arch') placed.rot = facingRotation(state, tx, ty);
      state.objects[key] = placed;
      removeItemFromSlot(state, state.selectedSlot, 1);
      return { ok: true, action: 'place', placeType: def.placeType, x: tx, y: ty };
    }

    // Plantar sementes
    if (def.category === 'seed') {
      if (!inBounds(tx, ty)) return { ok: false };
      const plot = state.tilled[key];
      if (!plot) return { ok: false, message: 'Use a Enxada para arar a terra antes de plantar!' };
      if (plot.crop) return { ok: false, message: 'Já existe um cultivo aqui.' };

      const season = getSeasonName(state);
      let cropId = def.cropId;
      if (cropId === 'mixed') {
        cropId = getMixedCropForSeason(season, rng);
      }
      const cropDef = CROPS[cropId];
      if (!cropDef || !cropDef.seasons.includes(season)) {
        return {
          ok: false,
          message: `${cropDef ? cropDef.name : 'Esta semente'} não cresce no ${season}!`
        };
      }

      growPlot(state, plot);
      plot.crop = { id: cropId, stageDays: 0, ready: false, isRegrow: false, lastTick: worldMinute(state) };
      removeItemFromSlot(state, state.selectedSlot, 1);
      return { ok: true, action: 'plant', cropId, x: tx, y: ty };
    }

    // Ferramentas
    if (def.category !== 'tool') {
      return { ok: false };
    }

    if (def.toolType === 'hoe') {
      if (!consumeEnergy(state, 1)) return { ok: false, message: 'Sem energia! Coma algo ou durma em casa.' };
      const reach = state.toolsLevel.hoe >= 2 ? 3 : 1;
      const targets = getFrontTiles(tx, ty, state.player.dir, reach);
      const tilledPositions = [];
      for (const pos of targets) {
        if (canTillTile(state, pos.x, pos.y)) {
          const fresh = { watered: false, crop: null };
          state.tilled[tileKey(pos.x, pos.y)] = fresh;
          if (state.weather === 'rainy') waterPlot(state, fresh); // na chuva a terra já nasce molhada
          tilledPositions.push(pos);
        }
      }
      if (tilledPositions.length === 0) {
        state.energy = Math.min(state.maxEnergy, state.energy + 1); // reembolsa se não atingiu nada
        return { ok: false, action: 'swing', tool: 'hoe', message: 'Não é possível arar aqui.' };
      }
      return { ok: true, action: 'till', positions: tilledPositions };
    }

    if (def.toolType === 'watering_can') {
      const maxWater = state.toolsLevel.watering_can >= 2 ? 40 : 20;
      slot.maxWater = maxWater;
      if (typeof slot.water !== 'number') slot.water = maxWater;

      if (isAdjacentToWater(state.tiles, tx, ty)) {
        slot.water = maxWater;
        return { ok: true, action: 'refill', water: slot.water, maxWater };
      }

      if (slot.water <= 0) {
        return { ok: false, message: 'Regador vazio! Encha no poço, lagoa ou rio.' };
      }

      const targets = getWateringArea(state, tx, ty);
      const dryPlots = [];
      for (const pos of targets) {
        if (!inBounds(pos.x, pos.y)) continue;
        const pKey = tileKey(pos.x, pos.y);
        const plot = state.tilled[pKey];
        if (plot && !isPlotWet(state, plot)) {
          dryPlots.push({ pos, plot });
        }
      }
      if (dryPlots.length === 0) {
        return { ok: false, action: 'swing', tool: 'watering_can' };
      }
      if (!consumeEnergy(state, 1)) {
        return { ok: false, message: 'Sem energia! Coma algo ou durma em casa.' };
      }

      const wateredPositions = [];
      for (const entry of dryPlots) {
        waterPlot(state, entry.plot);
        wateredPositions.push(entry.pos);
      }
      slot.water = Math.max(0, slot.water - 1);
      return { ok: true, action: 'water', positions: wateredPositions, water: slot.water };
    }

    if (def.toolType === 'scythe') {
      if (!inBounds(tx, ty)) return { ok: false };
      const plot = state.tilled[key];
      if (plot && plot.crop && plot.crop.ready) {
        return harvestCropAt(state, tx, ty, rng);
      }
      const obj = state.objects[key];
      if (obj && obj.type === 'weed') {
        delete state.objects[key];
        const drops = [];
        if (rng() < 0.75) {
          addItem(state, 'fiber', 1);
          drops.push('fiber');
        }
        if (rng() < 0.18) {
          addItem(state, 'mixed_seed', 1);
          drops.push('mixed_seed');
        }
        // Mato cortado vira feno guardado direto no Silo & Paiol
        const RANCH_H = getRanch();
        if (RANCH_H && rng() < 0.5 && RANCH_H.addHayToSilo(state, 1) > 0) drops.push('hay_silo');
        return { ok: true, action: 'cut_weed', drops, x: tx, y: ty };
      }
      return { ok: false, action: 'swing', tool: 'scythe' };
    }

    if (def.toolType === 'axe') {
      if (!inBounds(tx, ty)) return { ok: false };
      const obj = state.objects[key];
      if (obj && (obj.type === 'tree' || obj.type === 'wood_fence' || obj.type === 'scarecrow' || obj.type === 'garden_lamp' || obj.type === 'wooden_bench' || obj.type === 'flower_arch' || obj.type === 'stone_path_item')) {
        if (!consumeEnergy(state, 1)) return { ok: false, message: 'Sem energia! Coma algo ou durma em casa.' };
        obj.hp = (obj.hp || 1) - 1;
        if (obj.hp <= 0) {
          delete state.objects[key];
          if (obj.type === 'tree') {
            const woodQty = 4 + Math.floor(rng() * 3);
            addItem(state, 'wood', woodQty);
            return { ok: true, action: 'chop_down', itemId: 'wood', qty: woodQty, x: tx, y: ty };
          }
          addItem(state, obj.type, 1);
          return { ok: true, action: 'pickup_placeable', itemId: obj.type, x: tx, y: ty };
        }
        return { ok: true, action: 'chop_hit', hp: obj.hp, x: tx, y: ty };
      }
      return { ok: false, action: 'swing', tool: 'axe' };
    }

    if (def.toolType === 'pickaxe') {
      if (!inBounds(tx, ty)) return { ok: false };
      const obj = state.objects[key];
      // Cristais da Caverna Cristalina: 3 golpes, ametista garantida (renascem de manhã)
      if (obj && obj.type === 'crystal') {
        if (!consumeEnergy(state, 2)) return { ok: false, message: 'Sem energia!' };
        obj.hp = (obj.hp || 3) - 1;
        if (obj.hp > 0) return { ok: true, action: 'mine_hit', hp: obj.hp, x: tx, y: ty, crystal: true };
        delete state.objects[key];
        const drops = [];
        const aq = rng() < 0.3 ? 2 : 1;
        addItem(state, 'amethyst', aq);
        drops.push({ id: 'amethyst', qty: aq });
        if (rng() < 0.45) { addItem(state, 'quartz', 1); drops.push({ id: 'quartz', qty: 1 }); }
        if (rng() < 0.4) { addItem(state, 'copper_ore', 2); drops.push({ id: 'copper_ore', qty: 2 }); }
        return { ok: true, action: 'mine_crystal', drops, x: tx, y: ty };
      }
      if (obj && (obj.type === 'rock' || obj.type === 'sprinkler' || obj.type === 'scarecrow' || obj.type === 'wood_fence' || obj.type === 'garden_lamp' || obj.type === 'wooden_bench' || obj.type === 'flower_arch' || obj.type === 'stone_path_item')) {
        if (!consumeEnergy(state, 1)) return { ok: false, message: 'Sem energia!' };
        obj.hp = (obj.hp || 1) - 1;
        if (obj.hp <= 0) {
          delete state.objects[key];
          if (obj.type === 'rock') {
            const stoneQty = 2 + Math.floor(rng() * 2);
            addItem(state, 'stone', stoneQty);
            const bonus = [];
            // Pedras da Pedreira da Montanha são ricas em minério
            const copperChance = obj.rich ? 0.68 : 0.38;
            const quartzChance = obj.rich ? 0.30 : 0.14;
            if (rng() < copperChance) {
              const copperQty = obj.rich && rng() < 0.35 ? 2 : 1;
              addItem(state, 'copper_ore', copperQty);
              bonus.push('copper_ore');
            } else if (rng() < quartzChance) {
              addItem(state, 'quartz', 1);
              bonus.push('quartz');
            }
            return { ok: true, action: 'mine_break', stoneQty, bonus, x: tx, y: ty };
          }
          addItem(state, obj.type, 1);
          return { ok: true, action: 'pickup_placeable', itemId: obj.type, x: tx, y: ty };
        }
        return { ok: true, action: 'mine_hit', hp: obj.hp, x: tx, y: ty };
      }

      const plot = state.tilled[key];
      if (plot && !plot.crop) {
        if (!consumeEnergy(state, 1)) return { ok: false, message: 'Sem energia!' };
        delete state.tilled[key];
        return { ok: true, action: 'untill', x: tx, y: ty };
      }
      return { ok: false, action: 'swing', tool: 'pickaxe' };
    }

    if (def.toolType === 'fishing_rod') {
      if (!inBounds(tx, ty)) return { ok: false };
      if (state.tiles[ty][tx] !== TILES.WATER) {
        return { ok: false, message: 'Aponte para a água do rio ou lagoa para pescar!' };
      }
      if (!consumeEnergy(state, 2)) {
        return { ok: false, message: 'Sem energia para pescar!' };
      }
      const fishId = rollFishForState(state, rng, tx, ty);
      return { ok: true, action: 'start_fishing', fishId, x: tx, y: ty };
    }

    return { ok: false };
  }

  function rollFishForState(state, rng = Math.random, tx = null, ty = null) {
    // Lago subterrâneo da Caverna Cristalina: lar do raro Peixe-Fantasma
    if (tx !== null && ty !== null && WORLD.isInCavePool && WORLD.isInCavePool(tx, ty)) {
      if (rng() < 0.55) return 'ghost_fish';
    }
    const r = rng();
    if (r < 0.12) return 'old_boot';
    if (state.weather === 'rainy' && r < 0.44) return 'catfish';
    if (r < 0.25) return 'golden_carp';
    if (r < 0.56) return 'trout';
    return 'sardine';
  }

  function getActiveMarketEvent(state) {
    const list = MARKET_EVENTS || [];
    const id = state && state.marketEventId;
    return list.find((e) => e.id === id) || list[0] || {
      id: 'steady',
      title: 'Mercado Estável',
      headline: 'Preços habituais no vale.',
      bonusText: 'Preços padrão',
      multiplier: 1.0,
      items: [],
      categories: []
    };
  }

  function getEffectiveSellPrice(state, itemId, quality = 0) {
    const def = ITEMS[itemId];
    if (!def || !def.sellPrice) return 0;
    const base = def.sellPrice * (quality > 0 ? 1.5 : 1);
    const ev = getActiveMarketEvent(state);
    let mult = 1.0;
    if (ev && ev.multiplier > 1.0) {
      if ((ev.items && ev.items.includes(itemId)) || (ev.categories && ev.categories.includes(def.category))) {
        mult = ev.multiplier;
      }
    }
    return Math.round(base * mult);
  }

  function isShippableItem(itemId) {
    const def = ITEMS[itemId];
    return !!(def && def.sellPrice && def.category !== 'tool');
  }

  function shipItemEntry(state, entry) {
    if (!entry || entry.qty <= 0 || !isShippableItem(entry.id)) {
      return { ok: false, message: 'Este item não pode ser colocado na Caixa de Entregas.' };
    }
    const quality = entry.quality > 0 ? 1 : 0;
    const unitPrice = getEffectiveSellPrice(state, entry.id, quality);
    state.shippingBin.push({
      id: entry.id,
      qty: entry.qty,
      quality,
      unitPrice
    });
    return { ok: true, itemId: entry.id, qty: entry.qty, total: unitPrice * entry.qty };
  }

  function shipSlot(state, slotIndex) {
    const slot = state.inventory[slotIndex];
    if (!slot) return { ok: false, message: 'Selecione um item na barra para enviar.' };
    const res = shipItemEntry(state, slot);
    if (!res.ok) return res;
    state.inventory[slotIndex] = null;
    return res;
  }

  function buyItem(state, itemId, qty = 1) {
    const def = ITEMS[itemId];
    if (!def || !def.buyPrice || qty <= 0) return { ok: false, message: 'Item indisponível.' };
    const totalCost = def.buyPrice * qty;
    if (state.gold < totalCost) return { ok: false, message: 'Ouro insuficiente!' };
    if (!addItem(state, itemId, qty, 0)) {
      return { ok: false, message: 'Mochila cheia!' };
    }
    state.gold -= totalCost;
    return { ok: true, itemId, qty, totalCost };
  }

  function sellSlotDirect(state, slotIndex, qty = 1) {
    const slot = state.inventory[slotIndex];
    if (!slot) return { ok: false };
    const def = ITEMS[slot.id];
    if (!def || !def.sellPrice || def.category === 'tool') {
      return { ok: false, message: 'Não é possível vender ferramentas.' };
    }
    const sellQty = Math.min(qty, slot.qty);
    const quality = slot.quality || 0;
    const unitPrice = getEffectiveSellPrice(state, slot.id, quality);
    const earned = unitPrice * sellQty;
    removeItemFromSlot(state, slotIndex, sellQty);
    state.gold += earned;
    state.totalGoldEarned += earned;
    return { ok: true, itemId: def.id, qty: sellQty, earned };
  }

  function canPurchaseUpgrade(state, upgradeId) {
    const upg = SHOP_UPGRADES.find((u) => u.id === upgradeId);
    if (!upg) return { ok: false, reason: 'not_found' };
    if (upg.id !== 'stamina_boost' && state.upgradesPurchased.includes(upg.id)) {
      return { ok: false, reason: 'already_owned' };
    }
    if (upg.id === 'stamina_boost') {
      const count = state.upgradesPurchased.filter((x) => x === 'stamina_boost').length;
      if (count >= 2) return { ok: false, reason: 'max_reached' };
    }
    if (state.gold < upg.costGold) return { ok: false, reason: 'no_gold' };
    for (const req of upg.costItems) {
      if (getItemCount(state, req.id) < req.qty) {
        return { ok: false, reason: 'no_materials' };
      }
    }
    return { ok: true, upg };
  }

  function purchaseUpgrade(state, upgradeId) {
    const check = canPurchaseUpgrade(state, upgradeId);
    if (!check.ok) return check;
    const { upg } = check;
    state.gold -= upg.costGold;
    for (const req of upg.costItems) {
      removeItemById(state, req.id, req.qty);
    }
    state.upgradesPurchased.push(upg.id);

    if (upg.id === 'watering_can_lv2') {
      state.toolsLevel.watering_can = 2;
      for (const slot of state.inventory) {
        if (slot && slot.id === 'watering_can') {
          slot.maxWater = 40;
          slot.water = 40;
        }
      }
    } else if (upg.id === 'hoe_lv2') {
      state.toolsLevel.hoe = 2;
    } else if (upg.id === 'stamina_boost') {
      state.maxEnergy += STAMINA_BOOST_AMOUNT;
      state.energy = state.maxEnergy;
    }
    return { ok: true, upgrade: upg };
  }

  function craftRecipe(state, recipeId) {
    const recipe = CRAFTING_RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return { ok: false, message: 'Receita desconhecida.' };
    for (const ing of recipe.ingredients) {
      if (getItemCount(state, ing.id) < ing.qty) {
        return { ok: false, message: 'Faltam materiais!' };
      }
    }
    if (!addItem(state, recipe.outputId, recipe.outputQty, 0)) {
      return { ok: false, message: 'Mochila cheia!' };
    }
    for (const ing of recipe.ingredients) {
      removeItemById(state, ing.id, ing.qty);
    }
    return { ok: true, itemId: recipe.outputId, qty: recipe.outputQty };
  }

  // -------------------- CASA: FOGÃO, BAÚ, LAREIRA, GUARDA-ROUPA --------------------

  function cookRecipe(state, recipeId) {
    const recipe = COOKING_RECIPES.find((r) => r.id === recipeId);
    if (!recipe || !isRecipeKnown(state, recipe)) return { ok: false, message: 'Receita desconhecida.' };
    for (const ing of recipe.ingredients) {
      if (getIngredientCount(state, ing.id) < ing.qty) {
        return { ok: false, message: 'Faltam ingredientes!' };
      }
    }
    // Guarda a mochila para devolver tudo igualzinho se o prato não couber
    const backup = state.inventory.map((s) => (s ? Object.assign({}, s) : null));
    for (const ing of recipe.ingredients) removeIngredient(state, ing.id, ing.qty);
    if (!addItem(state, recipe.outputId, recipe.outputQty, 0)) {
      state.inventory = backup;
      return { ok: false, message: 'Mochila cheia!' };
    }
    return { ok: true, itemId: recipe.outputId, qty: recipe.outputQty };
  }

  function ensureStorage(state) {
    if (!Array.isArray(state.storage)) state.storage = [];
    while (state.storage.length < STORAGE_SIZE) state.storage.push(null);
    return state.storage;
  }

  // Mochila -> Baú (pilha inteira; junta com pilhas iguais)
  function moveToStorage(state, slotIndex) {
    const slot = state.inventory[slotIndex];
    if (!slot) return { ok: false };
    const def = ITEMS[slot.id];
    if (def && def.category === 'tool') return { ok: false, message: 'Ferramentas ficam com você!' };
    const storage = ensureStorage(state);
    const quality = slot.quality || 0;
    let target = storage.findIndex((st) => st && st.id === slot.id && (st.quality || 0) === quality);
    if (target < 0) target = storage.findIndex((st) => !st);
    if (target < 0) return { ok: false, message: 'O baú está cheio!' };
    if (storage[target]) storage[target].qty += slot.qty;
    else storage[target] = { id: slot.id, qty: slot.qty, quality };
    state.inventory[slotIndex] = null;
    return { ok: true, itemId: slot.id, qty: slot.qty };
  }

  // Baú -> Mochila
  function moveFromStorage(state, storageIndex) {
    const storage = ensureStorage(state);
    const st = storage[storageIndex];
    if (!st) return { ok: false };
    if (!addItem(state, st.id, st.qty, st.quality || 0)) return { ok: false, message: 'Mochila cheia!' };
    storage[storageIndex] = null;
    return { ok: true, itemId: st.id, qty: st.qty };
  }

  function addItemToStorage(state, itemId, qty = 1, quality = 0) {
    if (!itemId || qty <= 0) return false;
    const storage = ensureStorage(state);
    const q = quality > 0 ? 1 : 0;
    let target = storage.findIndex((st) => st && st.id === itemId && (st.quality || 0) === q);
    if (target < 0) target = storage.findIndex((st) => !st);
    if (target < 0) return false;
    if (storage[target]) storage[target].qty += qty;
    else storage[target] = { id: itemId, qty, quality: q };
    return true;
  }

  // -------------------- FAZENDEIROS CONTRATÁVEIS (COLHEM E PLANTAM EM RITMO CALMO) --------------------
  const HELPER_DEFS = Array.isArray(DATA.FARM_HELPERS) ? DATA.FARM_HELPERS : [];

  function getHelperDef(helperId) {
    return HELPER_DEFS.find((d) => d.id === helperId) || null;
  }

  function helperHomePos(index) {
    const spots = [
      { x: VILLAGE_OFFSET_X + 7, y: VILLAGE_OFFSET_Y + 10 },
      { x: VILLAGE_OFFSET_X + 9, y: VILLAGE_OFFSET_Y + 10 },
      { x: VILLAGE_OFFSET_X + 6, y: VILLAGE_OFFSET_Y + 11 }
    ];
    return spots[index % spots.length];
  }

  function ensureHelpers(state) {
    if (!Array.isArray(state.helpers)) state.helpers = [];
    const seen = new Set();
    let writeIdx = 0;
    for (let i = 0; i < state.helpers.length; i++) {
      const h = state.helpers[i];
      if (!h || !h.id || seen.has(h.id)) continue;
      const def = getHelperDef(h.id);
      if (!def) continue;
      seen.add(h.id);
      const home = helperHomePos(writeIdx);
      h.id = def.id;
      h.name = def.name;
      h.shirtColor = def.shirtColor;
      h.hairColor = def.hairColor;
      h.skinColor = def.skinColor;
      if (!Number.isFinite(h.x)) h.x = home.x;
      if (!Number.isFinite(h.y)) h.y = home.y;
      if (!h.dir) h.dir = 'down';
      if (!Number.isFinite(h.rotY)) h.rotY = 0;
      h.active = h.active !== false;
      h.delivery = h.delivery === 'storage' ? 'storage' : 'shipping';
      if (!Number.isFinite(h.harvestedToday)) h.harvestedToday = 0;
      if (!Number.isFinite(h.plantedToday)) h.plantedToday = 0;
      if (!Number.isFinite(h.totalHarvested)) h.totalHarvested = 0;
      if (!Number.isFinite(h.totalPlanted)) h.totalPlanted = 0;
      if (typeof h.moving !== 'boolean') h.moving = false;
      if (!Number.isFinite(h.walkPhase)) h.walkPhase = 0;
      if (!Number.isFinite(h.swingTimer)) h.swingTimer = 0;
      if (h.taskKind === undefined) h.taskKind = null;
      if (!h.activity) h.activity = h.active === false ? 'Descansando (pausado)' : 'Aguardando lavoura';
      state.helpers[writeIdx++] = h;
    }
    state.helpers.length = writeIdx;
    return state.helpers;
  }

  function hireHelper(state, helperId) {
    const def = getHelperDef(helperId);
    if (!def) return { ok: false, message: 'Fazendeiro não encontrado.' };
    const list = ensureHelpers(state);
    if (list.some((h) => h.id === def.id)) {
      return { ok: false, message: `${def.name} já trabalha na sua fazenda!` };
    }
    if (state.gold < def.cost) {
      return { ok: false, message: `Ouro insuficiente! Precisa de ${def.cost}g.` };
    }
    state.gold -= def.cost;
    const home = helperHomePos(list.length);
    const helper = {
      id: def.id,
      name: def.name,
      shirtColor: def.shirtColor,
      hairColor: def.hairColor,
      skinColor: def.skinColor,
      x: home.x,
      y: home.y,
      dir: 'down',
      rotY: 0,
      active: true,
      delivery: 'shipping',
      harvestedToday: 0,
      plantedToday: 0,
      totalHarvested: 0,
      totalPlanted: 0,
      moving: false,
      walkPhase: 0,
      swingTimer: 0,
      taskKind: null,
      activity: 'Pronto para a lavoura!'
    };
    list.push(helper);
    return { ok: true, helper, cost: def.cost };
  }

  function toggleHelperActive(state, helperId) {
    const list = ensureHelpers(state);
    const h = list.find((it) => it.id === helperId);
    if (!h) return { ok: false };
    h.active = !h.active;
    h.moving = false;
    h.swingTimer = 0;
    h.taskKind = null;
    h.activity = h.active ? 'Voltando ao trabalho...' : 'Descansando (pausado)';
    return { ok: true, active: h.active, helper: h };
  }

  function setHelperDelivery(state, helperId, mode) {
    const list = ensureHelpers(state);
    const h = list.find((it) => it.id === helperId);
    if (!h) return { ok: false };
    h.delivery = mode === 'storage' ? 'storage' : 'shipping';
    return { ok: true, delivery: h.delivery, helper: h };
  }

  // Procura uma semente válida para a estação atual (primeiro no Baú da Casa, depois na Mochila)
  function findHelperSeed(state, season = getSeasonName(state)) {
    const isSeasonSeed = (slot) => {
      if (!slot || slot.qty <= 0) return null;
      const def = ITEMS[slot.id];
      if (!def || def.category !== 'seed') return null;
      if (def.cropId === 'mixed') return season !== 'Inverno' ? 'mixed' : null;
      const crop = CROPS[def.cropId];
      return crop && crop.seasons.includes(season) ? def.cropId : null;
    };
    const storage = ensureStorage(state);
    for (let i = 0; i < storage.length; i++) {
      const cropId = isSeasonSeed(storage[i]);
      if (cropId) return { source: 'storage', index: i, itemId: storage[i].id, cropId };
    }
    for (let i = 0; i < state.inventory.length; i++) {
      const cropId = isSeasonSeed(state.inventory[i]);
      if (cropId) return { source: 'inventory', index: i, itemId: state.inventory[i].id, cropId };
    }
    return null;
  }

  function helperHarvestPlot(state, helper, tx, ty, rng = Math.random) {
    const key = tileKey(tx, ty);
    const plot = state.tilled[key];
    if (plot && plot.crop && !plot.crop.ready) growPlot(state, plot);
    if (!plot || !plot.crop || !plot.crop.ready) return { ok: false, reason: 'not_ready' };

    const cropDef = CROPS[plot.crop.id];
    if (!cropDef) return { ok: false, reason: 'invalid_crop' };

    let qty = cropDef.yieldMin;
    if (cropDef.yieldMax > cropDef.yieldMin) {
      if (cropDef.bonusChance) {
        if (rng() < cropDef.bonusChance) qty += 1;
      } else {
        qty = cropDef.yieldMax;
      }
    }
    const starChance = (hasScarecrowBonus(state, tx, ty) ? 0.45 : 0) + (plot.fertilizer === 'quality' ? 0.4 : 0);
    const quality = starChance > 0 && rng() < Math.min(0.85, starChance) ? 1 : 0;

    let deliveredTo = helper && helper.delivery === 'storage' ? 'storage' : 'shipping';
    let gold = 0;
    if (deliveredTo === 'storage') {
      if (!addItemToStorage(state, cropDef.id, qty, quality)) {
        deliveredTo = 'shipping';
      }
    }
    if (deliveredTo === 'shipping') {
      const shipped = shipItemEntry(state, { id: cropDef.id, qty, quality });
      gold = shipped.ok ? shipped.total : 0;
    }

    state.stats.cropsHarvested += qty;
    if (helper) {
      helper.harvestedToday = (helper.harvestedToday || 0) + qty;
      helper.totalHarvested = (helper.totalHarvested || 0) + qty;
    }

    if (cropDef.regrowDays > 0) {
      plot.crop.ready = false;
      plot.crop.stageDays = 0;
      plot.crop.isRegrow = true;
      plot.crop.lastTick = worldMinute(state);
    } else {
      plot.crop = null;
      delete plot.fertilizer;
    }

    return { ok: true, itemId: cropDef.id, qty, quality, deliveredTo, gold };
  }

  function helperPlantPlot(state, helper, tx, ty, rng = Math.random) {
    if (!inBounds(tx, ty)) return { ok: false, reason: 'bounds' };
    const key = tileKey(tx, ty);
    const plot = state.tilled[key];
    if (!plot || plot.crop) return { ok: false, reason: 'occupied' };

    const season = getSeasonName(state);
    const found = findHelperSeed(state, season);
    if (!found) return { ok: false, reason: 'no_seeds' };

    let cropId = found.cropId;
    if (cropId === 'mixed') cropId = getMixedCropForSeason(season, rng);
    const cropDef = CROPS[cropId];
    if (!cropDef || !cropDef.seasons.includes(season)) return { ok: false, reason: 'wrong_season' };

    if (found.source === 'storage') {
      const storage = ensureStorage(state);
      const sl = storage[found.index];
      if (!sl || sl.qty <= 0) return { ok: false, reason: 'no_seeds' };
      sl.qty -= 1;
      if (sl.qty <= 0) storage[found.index] = null;
    } else {
      removeItemFromSlot(state, found.index, 1);
    }

    growPlot(state, plot);
    plot.crop = { id: cropId, stageDays: 0, ready: false, isRegrow: false, lastTick: worldMinute(state) };
    if (helper) {
      helper.plantedToday = (helper.plantedToday || 0) + 1;
      helper.totalPlanted = (helper.totalPlanted || 0) + 1;
    }
    return { ok: true, itemId: found.itemId, cropId, source: found.source };
  }

  function toggleFireplace(state) {
    state.house = state.house || { fireOn: true, warmedToday: false };
    state.house.fireOn = !state.house.fireOn;
    let energyGain = 0;
    if (state.house.fireOn && !state.house.warmedToday) {
      state.house.warmedToday = true;
      energyGain = Math.min(40, state.maxEnergy - state.energy);
      state.energy += energyGain;
    }
    return { ok: true, fireOn: state.house.fireOn, energyGain };
  }

  function setShirtColor(state, color) {
    if (!SHIRT_COLORS.includes(color)) return { ok: false };
    state.player.shirtColor = color;
    return { ok: true, color };
  }

  function giveGiftToNpc(state, npcId, slotIndex) {
    const npc = NPCS[npcId];
    const rel = state.relationships[npcId];
    const slot = state.inventory[slotIndex];
    if (!npc || !rel || !slot) return { ok: false, message: 'Nada para presentear.' };
    if (rel.giftedToday) return { ok: false, message: `${npc.name} já recebeu um presente hoje.` };
    const def = ITEMS[slot.id];
    if (!def || def.category === 'tool') {
      return { ok: false, message: 'Você não pode presentear ferramentas!' };
    }

    let delta = 15;
    let reaction = 'normal';
    if (npc.lovedGifts.includes(slot.id) || slot.id === 'bouquet') {
      delta = 45;
      reaction = 'love';
    } else if (npc.likedGifts.includes(slot.id)) {
      delta = 25;
      reaction = 'like';
    }

    rel.points = Math.min(500, rel.points + delta);
    rel.giftedToday = true;
    removeItemFromSlot(state, slotIndex, 1);
    checkAndDeliverNpcLetters(state);

    return { ok: true, reaction, points: rel.points, hearts: Math.floor(rel.points / 100) };
  }

  function talkToNpc(state, npcId, rng = Math.random) {
    const npc = NPCS[npcId];
    const rel = state.relationships[npcId];
    if (!npc || !rel) return null;
    if (!rel.talkedToday) {
      rel.talkedToday = true;
      rel.points = Math.min(500, rel.points + 12);
      checkAndDeliverNpcLetters(state);
    }
    const season = getSeasonName(state);
    const pool = npc.dialogues[season] || npc.dialogues.Primavera || ['Olá!'];
    const line = pool[Math.floor(rng() * pool.length) % pool.length];
    return {
      npc,
      line,
      points: rel.points,
      hearts: Math.floor(rel.points / 100)
    };
  }

  function petAnimal(state, animalId) {
    ensureAnimalStates(state);
    const ani = state.animalStates[animalId];
    const def = ani && ANIMALS ? ANIMALS[ani.species] : null;
    if (!ani || !def) return { ok: false };
    const firstPetToday = !ani.pettedToday;
    let energyGain = 0;
    if (firstPetToday) {
      ani.pettedToday = true;
      const RANCH = getRanch();
      if (ani.owned && RANCH) RANCH.onPetted(ani);
      else ani.hearts = Math.min(10, (ani.hearts || 0) + 1);
      energyGain = Math.min(3, Math.max(0, state.maxEnergy - state.energy));
      state.energy = Math.min(state.maxEnergy, state.energy + energyGain);
    }
    return {
      ok: true,
      firstPetToday,
      species: ani.species,
      name: ani.name,
      soundText: def.soundText,
      hearts: ani.hearts,
      owned: !!ani.owned,
      energyGain
    };
  }

  function collectForageAt(state, tx, ty) {
    const key = tileKey(tx, ty);
    const obj = state.objects[key];
    if (!obj || obj.type !== 'forage') return null;
    if (!addItem(state, obj.itemId, 1, obj.quality || 0)) {
      return { ok: false, reason: 'inventory_full' };
    }
    delete state.objects[key];
    return { ok: true, itemId: obj.itemId, quality: obj.quality || 0, product: !!obj.product };
  }

  function eatSelectedItem(state) {
    const slot = state.inventory[state.selectedSlot];
    if (!slot) return { ok: false };
    const def = ITEMS[slot.id];
    if (!def || !def.energyRestore) return { ok: false };
    if (state.energy >= state.maxEnergy && !def.speedBoostMs) {
      return { ok: false, message: 'Sua energia já está cheia!' };
    }
    state.energy = Math.min(state.maxEnergy, state.energy + def.energyRestore);
    removeItemFromSlot(state, state.selectedSlot, 1);
    return {
      ok: true,
      itemId: def.id,
      energyGain: def.energyRestore,
      speedBoostMs: def.speedBoostMs || 0
    };
  }

  function advanceToNextDay(state, options = {}) {
    const { passedOut = false, rng = Math.random } = options;
    ensureRanchState(state);
    // Como foi o dia que terminou (decide se os animais pastaram ou comeram feno)
    const endedWeather = state.weather;
    const endedSeason = getSeasonName(state);

    // 1. Liquidar Caixa de Entregas
    const helpers = ensureHelpers(state);
    for (let i = 0; i < helpers.length; i++) {
      const h = helpers[i];
      const home = helperHomePos(i);
      h.x = home.x;
      h.y = home.y;
      h.dir = 'down';
      h.rotY = 0;
      h.moving = false;
      h.swingTimer = 0;
      h.taskKind = null;
      h.harvestedToday = 0;
      h.plantedToday = 0;
      h.activity = h.active ? 'Aguardando lavoura' : 'Descansando (pausado)';
    }
    const grouped = {};
    let shippingTotal = 0;
    for (const entry of state.shippingBin) {
      const k = `${entry.id}:${entry.quality || 0}`;
      if (!grouped[k]) {
        grouped[k] = { id: entry.id, quality: entry.quality || 0, qty: 0, gold: 0 };
      }
      grouped[k].qty += entry.qty;
      grouped[k].gold += entry.qty * entry.unitPrice;
      shippingTotal += entry.qty * entry.unitPrice;
    }
    state.shippingBin = [];
    state.gold += shippingTotal;
    state.totalGoldEarned += shippingTotal;

    // 1b. A noite passa: as plantas molhadas continuam crescendo até o amanhecer
    const dawn = nextDawnMinute(state);
    let cropsGrown = 0;
    for (const plot of Object.values(state.tilled)) {
      const before = plot.crop ? plot.crop.stageDays || 0 : 0;
      growPlot(state, plot, dawn);
      if (plot.crop && (plot.crop.stageDays || 0) > before) cropsGrown += 1;
    }

    // 2. Avançar calendário
    state.dayTotal += 1;
    state.dayOfSeason += 1;
    let seasonChanged = false;
    if (state.dayOfSeason > DAYS_PER_SEASON) {
      state.dayOfSeason = 1;
      state.seasonIndex = (state.seasonIndex + 1) % SEASONS.length;
      if (state.seasonIndex === 0) state.year += 1;
      seasonChanged = true;
    }

    const newSeason = getSeasonName(state);

    // 3. Novo dia: planta fora de estação seca; a terra amanhece seca (a rega de ontem acabou)
    let cropsWithered = 0;
    for (const plot of Object.values(state.tilled)) {
      if (plot.crop) {
        const cropDef = CROPS[plot.crop.id];
        if (!cropDef || !cropDef.seasons.includes(newSeason)) {
          plot.crop = null;
          delete plot.fertilizer;
          cropsWithered += 1;
        }
      }
      delete plot.growTick;
      plot.wetUntil = Math.min(typeof plot.wetUntil === 'number' ? plot.wetUntil : dawn, dawn);
      plot.watered = false;
    }

    // 4. Novo clima (Inverno = neve/ensolarado, outras estações 28% chuva)
    const isRainy = newSeason !== 'Inverno' && rng() < 0.28;
    state.weather = isRainy ? 'rainy' : 'sunny';

    // 5. Chuva rega tudo automaticamente; caso contrário aspersores regam a área 3x3 em volta
    if (isRainy) {
      for (const plot of Object.values(state.tilled)) waterPlot(state, plot);
    } else {
      for (const [key, obj] of Object.entries(state.objects)) {
        if (obj.type === 'sprinkler') {
          const [sx, sy] = key.split(',').map(Number);
          for (const pos of getSprinklerArea(sx, sy)) {
            const neighbor = state.tilled[tileKey(pos.x, pos.y)];
            if (neighbor) waterPlot(state, neighbor);
          }
        }
      }
    }

    // 6. Respawn de coleta silvestre pelas florestas, bosque e prado do mundo aberto
    for (const spot of getForageSpots()) {
      const k = tileKey(spot.x, spot.y);
      const t = state.tiles[spot.y] && state.tiles[spot.y][spot.x];
      if (t !== TILES.GRASS && t !== TILES.GRASS_FLOWER) continue;
      if (state.objects[k] || state.tilled[k]) continue;
      if (isStructureTile && isStructureTile(spot.x, spot.y)) continue; // embaixo de uma construção do jogador
      if (rng() < 0.35) {
        const picked = spot.pool[Math.floor(rng() * spot.pool.length) % spot.pool.length];
        state.objects[k] = { type: 'forage', itemId: picked };
      }
    }

    // 6a. Caverna Cristalina: cristais e cogumelos luminescentes renascem
    respawnCaveNodes(state);

    // 6b. Rancho: comida, crescimento, filhotes e produtos (antes de zerar o carinho do dia)
    const RANCH = getRanch();
    const ranchReport = RANCH
      ? RANCH.processNight(state, { rng, endedWeather, endedSeason, newSeason, newWeather: state.weather })
      : null;

    // 7. Reset diário do jogador e NPCs
    state.timeMinutes = 360;
    state.energy = passedOut ? Math.round(state.maxEnergy * 0.7) : state.maxEnergy;
    state.player.x = PLAYER_SPAWN.x;
    state.player.y = PLAYER_SPAWN.y;
    state.player.dir = 'down';
    state.stats.daysPlayed += 1;

    if (state.house) state.house.warmedToday = false;
    for (const rel of Object.values(state.relationships)) {
      rel.talkedToday = false;
      rel.giftedToday = false;
    }
    for (const ani of Object.values(state.animalStates || {})) {
      ani.pettedToday = false;
    }

    // 8. Economia Viva ("Jornal do Vale"): sorteio determinístico por dia para nunca alterar a sequência de rng() dos testes!
    const evList = MARKET_EVENTS || [];
    if (evList.length > 1) {
      const evIdx = ((state.dayTotal * 2654435761) >>> 0) % evList.length;
      state.marketEventId = evList[evIdx].id;
    }
    const marketEvent = getActiveMarketEvent(state);

    // 9. Caixa de correio: cartas novas dos moradores e do Jornal
    checkAndDeliverNpcLetters(state);

    // Posiciona os NPCs no ponto inicial da rotina da manhã (06:00)
    for (const [id, npc] of Object.entries(NPCS)) {
      const wp = getNpcScheduleTarget(state, id);
      if (state.npcStates && state.npcStates[id]) {
        state.npcStates[id].x = wp.x;
        state.npcStates[id].y = wp.y;
        state.npcStates[id].dir = wp.dir || 'down';
        delete state.npcStates[id].rotY;
        state.npcStates[id].moving = false;
      }
    }

    const summary = {
      dayTotal: state.dayTotal,
      season: newSeason,
      dayOfSeason: state.dayOfSeason,
      weather: state.weather,
      passedOut,
      seasonChanged,
      cropsGrown,
      cropsWithered,
      itemsSold: Object.values(grouped),
      shippingTotal,
      ranch: ranchReport,
      marketEvent,
      unreadMailCount: getUnreadMailCount(state)
    };
    state.lastDaySummary = summary;
    return summary;
  }

  // -------------------- CAIXA DE CORREIO: CARTAS DOS MORADORES E JORNAL DO VALE --------------------
  // Cada carta chega uma vez só. `when` decide o dia em que ela aparece na caixa (ao amanhecer).
  // Presentes: um item (`attachment`) e/ou uma receita secreta (`recipeId`, aprendida ao abrir a carta).
  const LETTERS = [
    {
      id: 'welcome_grandpa',
      sender: 'Pedro do Armazém',
      title: 'Bem-vindo ao Vale Dourado!',
      body: 'Que alegria ver a Fazenda Sol Nascente ganhar vida de novo! Esta é a sua caixa de correio: os moradores mandam cartas por aqui e, toda manhã, o Jornal do Vale traz as notícias do mercado (às vezes um produto vale o dobro!). Deixei um Lampião de Jardim de presente para iluminar sua varanda à noite.',
      attachment: { id: 'garden_lamp', qty: 1 },
      when: () => true
    },
    {
      id: 'day2_explorer_note',
      sender: 'Jornal do Vale',
      title: 'Rumores na Cachoeira & Cartões-Postais',
      body: 'Pescadores juram ter visto um brilho violeta atrás da cortina da Cachoeira do Vale, ao norte... Se for explorar, leve energia! E já que o vale está tão bonito: aperte [P] para o Modo Foto e guarde seu cartão-postal da fazenda.',
      attachment: { id: 'coffee', qty: 1 },
      when: (state) => state.dayTotal >= 2
    },
    {
      id: 'pedro_friend_1', npcId: 'pedro', hearts: 1,
      sender: 'Pedro do Armazém',
      title: 'Do meu estoque pessoal',
      body: 'Olá, vizinho! Gostei muito das nossas conversas no balcão. Separei umas Sementes de Morango que nem vão para a prateleira: plante na primavera e me conte!',
      attachment: { id: 'strawberry_seed', qty: 4 }
    },
    {
      id: 'pedro_friend_2', npcId: 'pedro', hearts: 2,
      sender: 'Pedro do Armazém',
      title: 'A receita da minha avó',
      body: 'Você já é de casa, então vou contar um segredo de família: o Doce de Abóbora da Vovó. Abóbora, açúcar e leite no fogão, mexendo devagar. Quando a Confeitaria Real aparece no Jornal, ele vale ouro! Mandei açúcar para começar.',
      attachment: { id: 'sugar', qty: 2 },
      recipeId: 'cook_doce_de_abobora'
    },
    {
      id: 'pedro_friend_3', npcId: 'pedro', hearts: 3,
      sender: 'Pedro do Armazém',
      title: 'Um banco para o pôr do sol',
      body: 'Fiz este banco com a madeira que sobrou da reforma do armazém. Coloque num cantinho com vista: o pôr do sol do vale merece.',
      attachment: { id: 'wooden_bench', qty: 1 }
    },
    {
      id: 'marina_friend_1', npcId: 'marina', hearts: 1,
      sender: 'Marina (Pescadora)',
      title: 'O segredo atrás da Cachoeira',
      body: 'Ei! Você já foi até a queda d’água no norte do vale? Atrás da cortina d’água tem uma passagem para uma caverna de cristais, com um lago onde vive o raro Peixe-Fantasma! Mandei uma sopa quentinha para a exploração.',
      attachment: { id: 'veggie_soup', qty: 2 }
    },
    {
      id: 'marina_friend_2', npcId: 'marina', hearts: 2,
      sender: 'Marina (Pescadora)',
      title: 'Moqueca do Rio',
      body: 'Meu pai fazia isto toda sexta: Moqueca do Rio! Uma truta, uma sardinha e uma batata no fogão, e o cheiro chega até a ponte. Toma umas sardinhas fresquinhas para testar.',
      attachment: { id: 'sardine', qty: 2 },
      recipeId: 'cook_moqueca'
    },
    {
      id: 'marina_friend_3', npcId: 'marina', hearts: 3,
      sender: 'Marina (Pescadora)',
      title: 'Luz para o píer',
      body: 'Os lampiões me ajudam a voltar do píer quando escurece. Estes dois são para você iluminar os caminhos da sua fazenda!',
      attachment: { id: 'garden_lamp', qty: 2 }
    },
    {
      id: 'luna_friend_1', npcId: 'luna', hearts: 1,
      sender: 'Luna (Botânica)',
      title: 'Flores na entrada',
      body: 'Sua fazenda está ficando linda! Fiz este Arco de Flores para a entrada da sua horta: dá para passar por baixo. Fica perfeito no Modo Foto [P] ao pôr do sol.',
      attachment: { id: 'flower_arch', qty: 1 }
    },
    {
      id: 'luna_friend_2', npcId: 'luna', hearts: 2,
      sender: 'Luna (Botânica)',
      title: 'Chá Luminoso',
      body: 'Estudei os cogumelos azuis da caverna da Cachoeira: com uma amora silvestre viram um chá que brilha no escuro e dá muita energia! Anotei a receita e mandei um cogumelo para você experimentar.',
      attachment: { id: 'glow_mushroom', qty: 1 },
      recipeId: 'cook_cha_luminoso'
    },
    {
      id: 'luna_friend_3', npcId: 'luna', hearts: 3,
      sender: 'Luna (Botânica)',
      title: 'Sementes raras do herbário',
      body: 'Guardei estas Sementes de Flor de Gelo do meu herbário: são raras e só brotam no frio. Plante no inverno e a sua fazenda vai brilhar no meio da neve.',
      attachment: { id: 'frost_bloom_seed', qty: 4 }
    }
  ];
  const LETTER_BY_ID = Object.fromEntries(LETTERS.map((l) => [l.id, l]));

  function ensureMailboxAndCave(state) {
    if (!Array.isArray(state.mailbox)) state.mailbox = [];
    if (!Array.isArray(state.sentLetters)) state.sentLetters = [];
    if (!Array.isArray(state.knownRecipes)) state.knownRecipes = [];
    if (!state.cave || typeof state.cave !== 'object') {
      state.cave = { discovered: false };
    }
    if (!state.marketEventId) state.marketEventId = 'steady';
    // Saves de antes da caixa de correio também ganham a carta de boas-vindas
    if (!state.sentLetters.includes('welcome_grandpa')) deliverLetter(state, LETTER_BY_ID.welcome_grandpa);
  }

  function deliverLetter(state, tpl) {
    if (!tpl || state.sentLetters.includes(tpl.id)) return false;
    state.sentLetters.push(tpl.id);
    state.mailbox.unshift({
      id: tpl.id,
      sender: tpl.sender,
      title: tpl.title,
      body: tpl.body,
      attachment: tpl.attachment ? { id: tpl.attachment.id, qty: tpl.attachment.qty } : null,
      recipeId: tpl.recipeId || null,
      read: false,
      claimed: false,
      day: state.dayTotal || 1
    });
    return true;
  }

  // Cartas pendentes: dia certo ou amizade (corações = pontos / 100) com o morador
  function checkAndDeliverNpcLetters(state) {
    ensureMailboxAndCave(state);
    let delivered = 0;
    for (const tpl of LETTERS) {
      if (state.sentLetters.includes(tpl.id)) continue;
      let ok = false;
      if (tpl.npcId) {
        const rel = state.relationships && state.relationships[tpl.npcId];
        ok = !!rel && Math.floor((rel.points || 0) / 100) >= tpl.hearts;
      } else if (tpl.when) ok = tpl.when(state);
      if (ok && deliverLetter(state, tpl)) delivered++;
    }
    return delivered;
  }

  // Carta nova = não lida ou com presente ainda na caixa
  function getUnreadMailCount(state) {
    if (!state || !Array.isArray(state.mailbox)) return 0;
    return state.mailbox.filter((m) => !m.read || (m.attachment && !m.claimed)).length;
  }

  // Abrir a carta: marca como lida e ensina a receita secreta (se tiver)
  function readMail(state, mailId) {
    ensureMailboxAndCave(state);
    const mail = state.mailbox.find((m) => m.id === mailId);
    if (!mail) return { ok: false, message: 'Carta não encontrada.' };
    mail.read = true;
    let learned = null;
    if (mail.recipeId && !state.knownRecipes.includes(mail.recipeId)) {
      state.knownRecipes.push(mail.recipeId);
      learned = mail.recipeId;
    }
    return { ok: true, learnedRecipe: learned };
  }

  function claimMailAttachment(state, mailId) {
    const r = readMail(state, mailId);
    if (!r.ok) return r;
    const mail = state.mailbox.find((m) => m.id === mailId);
    if (!mail.attachment || mail.claimed) return { ok: true, alreadyClaimed: true, learnedRecipe: r.learnedRecipe };
    if (!addItem(state, mail.attachment.id, mail.attachment.qty, 0)) {
      return { ok: false, message: 'Mochila cheia! Libere espaço para pegar o presente.' };
    }
    mail.claimed = true;
    return { ok: true, itemId: mail.attachment.id, qty: mail.attachment.qty, learnedRecipe: r.learnedRecipe };
  }

  // Receitas secretas só aparecem no fogão depois que alguém ensina
  function isRecipeKnown(state, recipe) {
    if (!recipe) return false;
    if (!recipe.secret) return true;
    return Array.isArray(state.knownRecipes) && state.knownRecipes.includes(recipe.id);
  }

  // Caminho a pé entre dois blocos (busca em largura na grade, 8 direções sem cortar quina).
  // NPCs não entram na água e desviam de cercas, árvores, móveis e construções. null = sem caminho.
  // opts.avoid(x, y): bloqueios extras que não moram na grade (ex.: a carroça de mão).
  const WALK_DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  function findWalkPath(state, sx, sy, gx, gy, opts = { npc: true }) {
    sx = Math.round(sx); sy = Math.round(sy); gx = Math.round(gx); gy = Math.round(gy);
    if (!inBounds(sx, sy) || !inBounds(gx, gy)) return null;
    if (sx === gx && sy === gy) return [];
    const avoid = typeof opts.avoid === 'function' ? opts.avoid : null;
    const blockedCache = new Int8Array(MAP_WIDTH * MAP_HEIGHT); // 0 = ?, 1 = livre, 2 = bloqueado
    const blocked = (x, y) => {
      const i = y * MAP_WIDTH + x;
      if (!blockedCache[i]) blockedCache[i] = (isTileBlockedForMovement(state, x, y, opts) || (avoid && avoid(x, y))) ? 2 : 1;
      return blockedCache[i] === 2;
    };
    if (blocked(gx, gy)) return null;
    const prev = new Int32Array(MAP_WIDTH * MAP_HEIGHT).fill(-1);
    const queue = new Int32Array(MAP_WIDTH * MAP_HEIGHT);
    const start = sy * MAP_WIDTH + sx, goal = gy * MAP_WIDTH + gx;
    let qh = 0, qt = 0;
    queue[qt++] = start;
    prev[start] = start;
    while (qh < qt) {
      const cur = queue[qh++];
      if (cur === goal) break;
      const cx = cur % MAP_WIDTH, cy = (cur - cx) / MAP_WIDTH;
      for (const [dx, dy] of WALK_DIRS) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= MAP_WIDTH || ny >= MAP_HEIGHT) continue;
        const ni = ny * MAP_WIDTH + nx;
        if (prev[ni] !== -1 || blocked(nx, ny)) continue;
        if (dx && dy && (blocked(cx + dx, cy) || blocked(cx, cy + dy))) continue; // sem cortar quina
        prev[ni] = cur;
        queue[qt++] = ni;
      }
    }
    if (prev[goal] === -1) return null;
    const path = [];
    for (let c = goal; c !== start; c = prev[c]) path.push({ x: c % MAP_WIDTH, y: (c - (c % MAP_WIDTH)) / MAP_WIDTH });
    return path.reverse();
  }

  function getNpcScheduleTarget(state, npcId) {
    const npc = NPCS[npcId];
    const sched = (NPC_SCHEDULES && NPC_SCHEDULES[npcId]) || [];
    const mins = state ? state.timeMinutes : 360;
    for (const slot of sched) {
      if (mins >= slot.from && mins < slot.to) {
        return slot;
      }
    }
    return {
      x: npc ? npc.homeX : 57,
      y: npc ? npc.homeY : 31,
      dir: 'down',
      label: npc ? npc.role : ''
    };
  }

  // Cristais e cogumelos da Caverna Cristalina (pontos fixos; só voltam onde estiver livre)
  function respawnCaveNodes(state) {
    if (!WORLD.CAVE_CRYSTAL_SPOTS) return;
    const place = (spots, make) => {
      for (const [x, y] of spots) {
        const k = tileKey(x, y);
        if (!inBounds(x, y) || state.tiles[y][x] !== TILES.CAVE_FLOOR) continue;
        if (state.objects[k] || state.tilled[k]) continue;
        if (Math.round(state.player.x) === x && Math.round(state.player.y) === y) continue;
        state.objects[k] = make();
      }
    };
    place(WORLD.CAVE_CRYSTAL_SPOTS, () => ({ type: 'crystal', hp: 3 }));
    place(WORLD.CAVE_MUSHROOM_SPOTS, () => ({ type: 'forage', itemId: 'glow_mushroom' }));
  }

  function serializeState(state, opts) {
    if (opts && opts.compact && state && state.worldVersion === WORLD_VERSION) {
      const copy = Object.assign({}, state);
      delete copy.tiles;
      return JSON.stringify(copy);
    }
    return JSON.stringify(state);
  }

  function shiftKeyedMap(map, dx, dy) {
    const out = {};
    for (const [k, v] of Object.entries(map || {})) {
      const [x, y] = k.split(',').map(Number);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      out[tileKey(x + dx, y + dy)] = v;
    }
    return out;
  }

  // Converte saves do vale antigo (42x28) para o mundo aberto (vila deslocada para o centro)
  function migrateLegacySave(parsed) {
    const dx = VILLAGE_OFFSET_X;
    const dy = VILLAGE_OFFSET_Y;
    const tiles = createBaseMap();
    const isOpen = (x, y) => {
      const t = tiles[y] && tiles[y][x];
      return t === TILES.GRASS || t === TILES.GRASS_FLOWER || t === TILES.DIRT;
    };

    const objects = {};
    for (const [k, obj] of Object.entries(shiftKeyedMap(parsed.objects, dx, dy))) {
      const [x, y] = k.split(',').map(Number);
      if (isOpen(x, y)) objects[k] = obj;
    }
    // Regiões novas do mundo recebem árvores, pedras e coletas próprias
    for (const [k, obj] of Object.entries(generateInitialObjects(tiles))) {
      const [x, y] = k.split(',').map(Number);
      if (!isInLegacyValley(x, y) && !objects[k]) objects[k] = obj;
    }

    const tilled = {};
    for (const [k, plot] of Object.entries(shiftKeyedMap(parsed.tilled, dx, dy))) {
      const [x, y] = k.split(',').map(Number);
      if (isOpen(x, y) && !objects[k]) tilled[k] = plot;
    }

    parsed.tiles = tiles;
    parsed.objects = objects;
    parsed.tilled = tilled;
    if (parsed.player) {
      parsed.player.x = (Number(parsed.player.x) || 7) + dx;
      parsed.player.y = (Number(parsed.player.y) || 8.2) + dy;
    }
    for (const [id, npc] of Object.entries(NPCS)) {
      const pos = parsed.npcStates && parsed.npcStates[id];
      if (pos) {
        pos.x = (Number(pos.x) || npc.homeX - dx) + dx;
        pos.y = (Number(pos.y) || npc.homeY - dy) + dy;
      }
    }
    parsed.version = SAVE_VERSION;
    parsed.worldVersion = WORLD_VERSION;
    return parsed;
  }

  // Atualiza saves feitos com um layout de mundo antigo (ex.: com estradas de pedra nas regiões novas):
  // as estradas somem e a natureza (árvores, pedras, mato) volta a ocupar os corredores onde elas passavam.
  // Objetos feitos pelo jogador (devolvidos ao baú se o lugar deixar de existir) e objetos da natureza
  const PLAYER_PLACED_TYPES = new Set(['sprinkler', 'scarecrow', 'wood_fence', 'garden_lamp', 'wooden_bench', 'flower_arch', 'stone_path_item']);
  const NATURAL_TYPES = new Set(['tree', 'rock', 'weed', 'forage']);

  // Guarda no baú da casa (ou na mochila, se o baú estiver cheio)
  function stashForPlayer(state, itemId, qty) {
    const storage = ensureStorage(state);
    let idx = storage.findIndex((st) => st && st.id === itemId && (st.quality || 0) === 0);
    if (idx < 0) idx = storage.findIndex((st) => !st);
    if (idx >= 0) {
      if (storage[idx]) storage[idx].qty += qty;
      else storage[idx] = { id: itemId, qty, quality: 0 };
      return true;
    }
    return addItem(state, itemId, qty, 0);
  }

  function refreshWorldLayout(parsed, oldTiles, newTiles) {
    const fromVersion = parsed.worldVersion || 1;
    const isOpen = (t) => t === TILES.GRASS || t === TILES.GRASS_FLOWER || t === TILES.DIRT;
    // Onde nenhum objeto pode ficar: água, pedra/paredes/móveis (sólidos), interior da casa e construções rurais
    const blocksObjects = (t, x, y) => t === undefined || t === TILES.WATER || SOLID_TILES.has(t) ||
      t === TILES.HOUSE_FLOOR || t === TILES.DOOR || t === TILES.CAVE_FLOOR || WORLD.isStaticStructureTile(x, y);
    // Estradas, pontes e trechos de rio antigo que viraram terra recebem natureza de volta
    const wasRoad = (t) => t === TILES.PATH || t === TILES.BRIDGE || t === TILES.LAMP || t === TILES.FLOWER_BED || t === TILES.WATER;
    const sameSize = Array.isArray(oldTiles) && oldTiles.length === MAP_HEIGHT &&
      Array.isArray(oldTiles[0]) && oldTiles[0].length === MAP_WIDTH;
    parsed.objects = parsed.objects || {};
    parsed.tilled = parsed.tilled || {};
    const refunds = {};
    const refund = (id) => { refunds[id] = (refunds[id] || 0) + 1; };

    // Só sai o que ficou em cima de água/pedra/parede (cercas em caminho, ponte e píer continuam no lugar)
    for (const k of Object.keys(parsed.objects)) {
      const [x, y] = k.split(',').map(Number);
      const nt = newTiles[y] ? newTiles[y][x] : undefined;
      if (!blocksObjects(nt, x, y)) continue;
      const obj = parsed.objects[k];
      if (obj && PLAYER_PLACED_TYPES.has(obj.type) && ITEMS[obj.type]) refund(obj.type);
      delete parsed.objects[k];
    }
    // Canteiros só existem em terra arável; a planta que estava lá volta como colheita (se pronta) ou semente
    for (const k of Object.keys(parsed.tilled)) {
      const [x, y] = k.split(',').map(Number);
      const nt = newTiles[y] ? newTiles[y][x] : undefined;
      if (nt !== undefined && isOpen(nt) && !WORLD.isStaticStructureTile(x, y)) continue;
      const plot = parsed.tilled[k];
      const cropDef = plot && plot.crop ? CROPS[plot.crop.id] : null;
      if (cropDef) refund(plot.crop.ready && ITEMS[plot.crop.id] ? plot.crop.id : cropDef.seedId);
      delete parsed.tilled[k];
    }
    // Rio novo (v4): clareira da cachoeira e margens livres, igual a um mundo novo (só objetos da natureza)
    if (fromVersion < 4) {
      for (const k of Object.keys(parsed.objects)) {
        const [x, y] = k.split(',').map(Number);
        if (isInLegacyValley(x, y)) continue;
        const obj = parsed.objects[k];
        if (!obj || !NATURAL_TYPES.has(obj.type)) continue;
        if (isNearWaterfall(x, y) || isNearRiver(x, y, 1)) delete parsed.objects[k];
      }
    }
    const refundIds = Object.keys(refunds);
    if (refundIds.length) {
      for (const id of refundIds) stashForPlayer(parsed, id, refunds[id]);
      const list = refundIds.map((id) => `${refunds[id]}x ${ITEMS[id] ? ITEMS[id].name : id}`).join(', ');
      parsed.migrationNotes = (parsed.migrationNotes || []).concat([
        `O vale mudou! O que ficava onde agora passa o rio ou a casa foi guardado no baú: ${list}.`
      ]);
    }
    if (!sameSize) return;
    if (fromVersion < 7) {
      parsed.migrationNotes = (parsed.migrationNotes || []).concat([
        'Dizem que tem algo brilhando atrás da Cachoeira do Vale... e uma caixa de correio nova apareceu ao lado da sua porta!'
      ]);
    }

    const keepClear = [[Math.round(parsed.player ? parsed.player.x : 0), Math.round(parsed.player ? parsed.player.y : 0)]];
    for (const pos of Object.values(parsed.npcStates || {})) keepClear.push([Math.round(pos.x), Math.round(pos.y)]);

    const fresh = generateInitialObjects(newTiles);

    // Mapa variado (v6): a natureza das regiões selvagens é replantada com os biomas novos.
    // O que o jogador fez fica: plantações, construções, a vila clássica e também o que ele LIMPOU
    // (o mundo v5 é reconstruído para saber onde havia árvore/pedra/mato que já foi cortado).
    if (fromVersion < 6) {
      const original = fromVersion === 5 ? WORLD.generateInitialObjectsV5(WORLD.createBaseMapV5()) : null;
      const cleared = new Set();
      for (const [k, o] of Object.entries(original || {})) {
        const [x, y] = k.split(',').map(Number);
        if (isInLegacyValley(x, y) || o.type === 'forage') continue;
        if (!parsed.objects[k]) cleared.add(k); // havia natureza aqui e o jogador tirou
      }
      const isPlayerThing = (k) => {
        const o = parsed.objects[k];
        return (o && !NATURAL_TYPES.has(o.type)) || !!parsed.tilled[k];
      };
      for (const k of Object.keys(parsed.objects)) {
        const [x, y] = k.split(',').map(Number);
        if (isInLegacyValley(x, y)) continue;
        if (NATURAL_TYPES.has(parsed.objects[k].type)) delete parsed.objects[k];
      }
      // Saves mais antigos que o v5 não dão para reconstruir: protege a fazenda estendida e o entorno do que existe
      const nearRadius = original ? 1 : 3;
      for (const [k, obj] of Object.entries(fresh)) {
        const [x, y] = k.split(',').map(Number);
        if (isInLegacyValley(x, y) || parsed.objects[k] || parsed.tilled[k] || cleared.has(k)) continue;
        if (newTiles[y] && newTiles[y][x] === TILES.CAVE_FLOOR) continue;
        const blocks = obj.type === 'tree' || obj.type === 'rock';
        if (!original && blocks && WORLD.isFarmArea(x, y)) continue;
        let crowded = false;
        for (let dy = -nearRadius; dy <= nearRadius && !crowded; dy++) {
          for (let dx = -nearRadius; dx <= nearRadius; dx++) {
            if ((dx || dy) && isPlayerThing(tileKey(x + dx, y + dy))) { crowded = true; break; }
          }
        }
        if (crowded && obj.type !== 'forage') continue;
        if (blocks && keepClear.some(([cx, cy]) => Math.abs(cx - x) <= 2 && Math.abs(cy - y) <= 2)) continue;
        parsed.objects[k] = obj;
      }
      parsed.migrationNotes = (parsed.migrationNotes || []).concat([
        'O vale ganhou colinas, bosques e campinas novas! Suas plantações, construções e o que você limpou continuam como estavam.'
      ]);
      return;
    }
    for (const [k, obj] of Object.entries(fresh)) {
      const [x, y] = k.split(',').map(Number);
      if (isInLegacyValley(x, y)) continue; // fazenda e vila originais ficam intocadas
      if (parsed.objects[k] || parsed.tilled[k]) continue;
      if (keepClear.some(([cx, cy]) => Math.abs(cx - x) <= 1 && Math.abs(cy - y) <= 1)) continue;
      let nearRemovedRoad = false;
      for (let dy = -1; dy <= 1 && !nearRemovedRoad; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const ox = x + dx, oy = y + dy;
          if (!inBounds(ox, oy)) continue;
          if (wasRoad(oldTiles[oy][ox]) && isOpen(newTiles[oy][ox])) { nearRemovedRoad = true; break; }
        }
      }
      if (nearRemovedRoad) parsed.objects[k] = obj;
    }
  }

  function unwrapSaveObject(raw) {
    if (!raw) return null;
    let parsed = typeof raw === 'string'
      ? JSON.parse(raw.replace(/^\uFEFF/, '').trim())
      : raw;
    // Suporta JSON duplamente serializado (ex.: copiado do DevTools localStorage)
    if (typeof parsed === 'string') {
      parsed = JSON.parse(parsed.replace(/^\uFEFF/, '').trim());
    }
    if (!parsed || typeof parsed !== 'object') return null;
    // Suporta backups embrulhados ({ vale_dourado_save_v1: ..., save: ..., state: ..., data: ... })
    if (!Array.isArray(parsed.inventory)) {
      const wrapped = parsed[SAVE_KEY] || parsed.save || parsed.state || parsed.data;
      if (wrapped) return unwrapSaveObject(wrapped);
    }
    return parsed;
  }

  function deserializeState(raw) {
    if (!raw) return null;
    try {
      const parsed = unwrapSaveObject(raw);
      if (!parsed || !Array.isArray(parsed.inventory)) return null;
      if (typeof parsed.version === 'string' && /^\d+$/.test(parsed.version)) {
        parsed.version = Number(parsed.version);
      }
      if (parsed.version === undefined) {
        parsed.version = SAVE_VERSION;
      }
      if (parsed.version === 1) {
        const legacySize = Array.isArray(parsed.tiles) &&
          parsed.tiles.length === LEGACY_MAP_HEIGHT &&
          Array.isArray(parsed.tiles[0]) && parsed.tiles[0].length === LEGACY_MAP_WIDTH;
        if (legacySize || !Array.isArray(parsed.tiles)) migrateLegacySave(parsed);
        else parsed.version = SAVE_VERSION;
      }
      if (parsed.version !== SAVE_VERSION) return null;
      // Garante campos essenciais caso o JSON importado seja parcial ou editado à mão
      if (typeof parsed.dayTotal !== 'number') parsed.dayTotal = 1;
      if (typeof parsed.dayOfSeason !== 'number') parsed.dayOfSeason = 1;
      if (typeof parsed.seasonIndex !== 'number') parsed.seasonIndex = 0;
      if (typeof parsed.year !== 'number') parsed.year = 1;
      if (typeof parsed.timeMinutes !== 'number') parsed.timeMinutes = 360;
      if (typeof parsed.gold !== 'number') parsed.gold = 150;
      if (typeof parsed.totalGoldEarned !== 'number') parsed.totalGoldEarned = Math.max(0, parsed.gold);
      if (typeof parsed.selectedSlot !== 'number') parsed.selectedSlot = 0;
      if (!parsed.weather) parsed.weather = 'sunny';
      if (!parsed.objects || typeof parsed.objects !== 'object') parsed.objects = {};
      if (!parsed.tilled || typeof parsed.tilled !== 'object') parsed.tilled = {};
      if (!Array.isArray(parsed.shippingBin)) parsed.shippingBin = [];
      if (!Array.isArray(parsed.upgradesPurchased)) parsed.upgradesPurchased = [];
      if (!parsed.toolsLevel || typeof parsed.toolsLevel !== 'object') {
        parsed.toolsLevel = { hoe: 1, watering_can: 1, axe: 1, pickaxe: 1 };
      }
      if (!parsed.stats || typeof parsed.stats !== 'object') {
        parsed.stats = { cropsHarvested: 0, fishCaught: 0, treesChopped: 0, rocksMined: 0, daysPlayed: parsed.dayTotal };
      }
      if (!parsed.relationships || typeof parsed.relationships !== 'object') parsed.relationships = {};
      if (!parsed.player || typeof parsed.player !== 'object') {
        parsed.player = { x: PLAYER_SPAWN.x, y: PLAYER_SPAWN.y, dir: 'down', shirtColor: SHIRT_COLORS[0] };
      }
      if (!Number.isFinite(parsed.player.x) || !Number.isFinite(parsed.player.y)) {
        parsed.player.x = PLAYER_SPAWN.x;
        parsed.player.y = PLAYER_SPAWN.y;
      }
      while (parsed.inventory.length < INVENTORY_SIZE) parsed.inventory.push(null);
      // O mapa base nunca muda durante o jogo: sempre regenerado do layout atual
      const freshTiles = createBaseMap();
      const oldWorldVersion = parsed.worldVersion || 1;
      if (oldWorldVersion < WORLD_VERSION) refreshWorldLayout(parsed, parsed.tiles, freshTiles);
      parsed.tiles = freshTiles;
      parsed.worldVersion = WORLD_VERSION;
      // A caverna nasce com cristais e cogumelos nos saves que ainda não a tinham
      if (oldWorldVersion < 7 && parsed.player) respawnCaveNodes(parsed);
      // Plantas de saves antigos (crescimento por noite) passam a crescer pelo relógio a partir de agora
      const loadNow = worldMinute(parsed);
      for (const plot of Object.values(parsed.tilled || {})) {
        if (plot.crop && typeof plot.crop.lastTick !== 'number') plot.crop.lastTick = loadNow;
        if (plot.watered && typeof plot.wetUntil !== 'number') plot.wetUntil = nextDawnMinute(parsed);
      }
      // Campos novos (saves antigos)
      ensureStorage(parsed);
      ensureAnimalStates(parsed);
      ensureHelpers(parsed);
      ensureRanchState(parsed);
      ensureMailboxAndCave(parsed);
      const boostCount = Array.isArray(parsed.upgradesPurchased)
        ? parsed.upgradesPurchased.filter((x) => x === 'stamina_boost').length
        : 0;
      const minMaxEnergy = BASE_MAX_ENERGY + boostCount * STAMINA_BOOST_AMOUNT;
      if (typeof parsed.maxEnergy !== 'number' || parsed.maxEnergy < minMaxEnergy) {
        const prevMax = typeof parsed.maxEnergy === 'number' ? parsed.maxEnergy : 100;
        const delta = minMaxEnergy - prevMax;
        parsed.maxEnergy = minMaxEnergy;
        parsed.energy = Math.min(parsed.maxEnergy, (typeof parsed.energy === 'number' ? parsed.energy : 0) + delta);
      }
      if (!parsed.house) parsed.house = { fireOn: true, warmedToday: false };
      if (parsed.player && !SHIRT_COLORS.includes(parsed.player.shirtColor)) parsed.player.shirtColor = SHIRT_COLORS[0];
      // Jogador nunca carrega preso dentro de parede/móvel
      if (parsed.player && isTileBlockedForMovement(parsed, Math.round(parsed.player.x), Math.round(parsed.player.y))) {
        parsed.player.x = PLAYER_SPAWN.x;
        parsed.player.y = PLAYER_SPAWN.y;
      }
      if (!parsed.npcStates) parsed.npcStates = {};
      if (parsed.objects && WORLD.SHOP) {
        for (let ly = WORLD.SHOP.y0; ly <= WORLD.SHOP.y1 + 1; ly++) {
          for (let lx = WORLD.SHOP.x0; lx <= WORLD.SHOP.x1; lx++) {
            const k = tileKey(VILLAGE_OFFSET_X + lx, VILLAGE_OFFSET_Y + ly);
            const obj = parsed.objects[k];
            if (obj && NATURAL_TYPES.has(obj.type)) delete parsed.objects[k];
          }
        }
      }
      for (const npc of Object.values(NPCS)) {
        if (!parsed.npcStates[npc.id]) {
          parsed.npcStates[npc.id] = { x: npc.homeX, y: npc.homeY, dir: 'down' };
        } else {
          const ns = parsed.npcStates[npc.id];
          const nx = Math.round(ns.x);
          const ny = Math.round(ns.y);
          if (
            isTileBlockedForMovement(parsed, nx, ny) ||
            (npc.id === 'pedro' && WORLD.isInsideShop && !WORLD.isInsideShop(nx, ny))
          ) {
            ns.x = npc.homeX;
            ns.y = npc.homeY;
            ns.dir = 'down';
          }
        }
        if (parsed.relationships && !parsed.relationships[npc.id]) {
          parsed.relationships[npc.id] = { points: 0, talkedToday: false, giftedToday: false };
        }
      }
      return parsed;
    } catch (_) {
      return null;
    }
  }

  const exportsObj = {
    SAVE_KEY,
    SAVE_VERSION,
    WORLD_VERSION,
    PLAYER_SPAWN,
    STORAGE_SIZE,
    BASE_MAX_ENERGY,
    STAMINA_BOOST_AMOUNT,
    cookRecipe,
    moveToStorage,
    moveFromStorage,
    toggleFireplace,
    setShirtColor,
    isInsideHouse,
    migrateLegacySave,
    createNewGameState,
    getSeasonName,
    getWeekdayName,
    formatTime,
    getItemCount,
    addItem,
    removeItemFromSlot,
    removeItemById,
    swapSlots,
    isTileBlockedForMovement,
    PLAYER_RADIUS,
    registerColliderGeometry,
    registerPlacedColliders,
    clearColliderGeometry,
    getColliderGeometryInfo,
    getTileColliders,
    deepestPenetration,
    shapePenetration,
    isCircleBlocked,
    moveCircle,
    isTileOccupiedByEntity,
    canTillTile,
    getWateringArea,
    getSprinklerArea,
    hasScarecrowBonus,
    harvestCropAt,
    useSelectedItemAt,
    rollFishForState,
    isShippableItem,
    shipItemEntry,
    shipSlot,
    buyItem,
    sellSlotDirect,
    canPurchaseUpgrade,
    purchaseUpgrade,
    craftRecipe,
    giveGiftToNpc,
    talkToNpc,
    petAnimal,
    ensureAnimalStates,
    ensureHelpers,
    hireHelper,
    toggleHelperActive,
    setHelperDelivery,
    findHelperSeed,
    helperHarvestPlot,
    helperPlantPlot,
    ensureRanchState,
    findAnimalNear,
    getIngredientCount,
    removeIngredient,
    collectForageAt,
    eatSelectedItem,
    getActiveMarketEvent,
    getEffectiveSellPrice,
    ensureMailboxAndCave,
    getUnreadMailCount,
    checkAndDeliverNpcLetters,
    claimMailAttachment,
    readMail,
    isRecipeKnown,
    LETTERS,
    getNpcScheduleTarget,
    findWalkPath,
    respawnCaveNodes,
    advanceToNextDay,
    worldMinute,
    tickCrops,
    growPlot,
    waterPlot,
    isPlotWet,
    getCropStageDaysAt,
    getCropMinutesLeft,
    CROP_DAY_MINUTES,
    serializeState,
    deserializeState
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  } else {
    root.ValeDourado = root.ValeDourado || {};
    root.ValeDourado.STATE = exportsObj;
  }
})(typeof window !== 'undefined' ? window : globalThis);
