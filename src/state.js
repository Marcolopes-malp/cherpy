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
  // 4 = rio nascendo na cachoeira e fazendo curvas pelo vale; 5 = construções rurais no vale)
  const WORLD_VERSION = 5;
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
      ranch: createRanchState(),
      stats: {
        cropsHarvested: 0,
        fishCaught: 0,
        daysPlayed: 1
      },
      lastDaySummary: null,
      storage: new Array(STORAGE_SIZE).fill(null), // Baú da casa
      house: { fireOn: true, warmedToday: false }
    };
    syncBuildings(newState);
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
    if (obj && (obj.type === 'tree' || obj.type === 'rock' || obj.type === 'wood_fence' || obj.type === 'sprinkler' || obj.type === 'scarecrow')) {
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
  // Reserva sem 3D (o 3D mede nos modelos). Folhagem é macia: só tronco/raízes bloqueiam.
  // 0 carvalho (tronco + raízes) • 1 pinheiro • 2 bétula
  const TREE_COLLIDER_RADIUS = [0.30, 0.22, 0.19];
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

  function objectShapes(state, obj, tx, ty) {
    if (!obj) return NO_SHAPES;
    if (obj.type === 'tree') {
      const v = WORLD.getObjectVariant(tx, ty);
      return placedProfile(`tree_${v.treeSpecies}`, obj, tx, ty, v.treeScale, v.rot) ||
        [{ x: tx, y: ty, r: TREE_COLLIDER_RADIUS[v.treeSpecies] * v.treeScale }];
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
      // Tile sólido: o modelo manda; sem nada na altura do corpo (miolo de celeiro fechado) bloqueia inteiro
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

  function harvestCropAt(state, tx, ty, rng = Math.random) {
    const key = tileKey(tx, ty);
    const plot = state.tilled[key];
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
    } else {
      plot.crop = null;
      delete plot.fertilizer; // o adubo vai embora com a planta
      delete plot.growTick;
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
      state.objects[key] = { type: def.placeType, hp: 1 };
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

      plot.crop = { id: cropId, stageDays: 0, ready: false, isRegrow: false };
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
          state.tilled[tileKey(pos.x, pos.y)] = {
            watered: state.weather === 'rainy',
            crop: null
          };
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
        if (plot && !plot.watered) {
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
        entry.plot.watered = true;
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
      if (obj && (obj.type === 'tree' || obj.type === 'wood_fence' || obj.type === 'scarecrow')) {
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
      if (obj && (obj.type === 'rock' || obj.type === 'sprinkler' || obj.type === 'scarecrow' || obj.type === 'wood_fence')) {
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
      const fishId = rollFishForState(state, rng);
      return { ok: true, action: 'start_fishing', fishId, x: tx, y: ty };
    }

    return { ok: false };
  }

  function rollFishForState(state, rng = Math.random) {
    const r = rng();
    if (r < 0.12) return 'old_boot';
    if (state.weather === 'rainy' && r < 0.44) return 'catfish';
    if (r < 0.25) return 'golden_carp';
    if (r < 0.56) return 'trout';
    return 'sardine';
  }

  function shipSlot(state, slotIndex) {
    const slot = state.inventory[slotIndex];
    if (!slot) return { ok: false, message: 'Selecione um item na barra para enviar.' };
    const def = ITEMS[slot.id];
    if (!def || !def.sellPrice || def.category === 'tool') {
      return { ok: false, message: 'Este item não pode ser colocado na Caixa de Entregas.' };
    }
    const quality = slot.quality || 0;
    const unitPrice = Math.round(def.sellPrice * (quality > 0 ? 1.5 : 1));
    state.shippingBin.push({
      id: slot.id,
      qty: slot.qty,
      quality,
      unitPrice
    });
    state.inventory[slotIndex] = null;
    return { ok: true, itemId: def.id, qty: slot.qty, total: unitPrice * slot.qty };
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
    const unitPrice = Math.round(def.sellPrice * (quality > 0 ? 1.5 : 1));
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
    if (!recipe) return { ok: false, message: 'Receita desconhecida.' };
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

    return { ok: true, reaction, points: rel.points, hearts: Math.floor(rel.points / 100) };
  }

  function talkToNpc(state, npcId, rng = Math.random) {
    const npc = NPCS[npcId];
    const rel = state.relationships[npcId];
    if (!npc || !rel) return null;
    if (!rel.talkedToday) {
      rel.talkedToday = true;
      rel.points = Math.min(500, rel.points + 12);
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

    // 3. Atualizar cultivos com base na rega do dia anterior
    let cropsGrown = 0;
    let cropsWithered = 0;
    for (const [key, plot] of Object.entries(state.tilled)) {
      if (plot.crop) {
        const cropDef = CROPS[plot.crop.id];
        if (!cropDef || !cropDef.seasons.includes(newSeason)) {
          plot.crop = null;
          delete plot.fertilizer;
          delete plot.growTick;
          cropsWithered += 1;
        } else if (plot.watered && !plot.crop.ready) {
          // Adubo Rápido: a cada 2 dias regados a planta avança 1 dia extra
          let step = 1;
          if (plot.fertilizer === 'speed') {
            plot.growTick = (plot.growTick || 0) + 1;
            if (plot.growTick % 2 === 0) step = 2;
          }
          plot.crop.stageDays += step;
          cropsGrown += 1;
          const needed = plot.crop.isRegrow ? cropDef.regrowDays : cropDef.days;
          if (plot.crop.stageDays >= needed) {
            plot.crop.ready = true;
          }
        }
      }
      plot.watered = false;
    }

    // 4. Novo clima (Inverno = neve/ensolarado, outras estações 28% chuva)
    const isRainy = newSeason !== 'Inverno' && rng() < 0.28;
    state.weather = isRainy ? 'rainy' : 'sunny';

    // 5. Chuva rega tudo automaticamente; caso contrário aspersores regam os 4 vizinhos
    if (isRainy) {
      for (const plot of Object.values(state.tilled)) {
        plot.watered = true;
      }
    } else {
      for (const [key, obj] of Object.entries(state.objects)) {
        if (obj.type === 'sprinkler') {
          const [sx, sy] = key.split(',').map(Number);
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const neighbor = state.tilled[tileKey(sx + dx, sy + dy)];
            if (neighbor) neighbor.watered = true;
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
      ranch: ranchReport
    };
    state.lastDaySummary = summary;
    return summary;
  }

  function serializeState(state) {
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
  const PLAYER_PLACED_TYPES = new Set(['sprinkler', 'scarecrow', 'wood_fence']);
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
      t === TILES.HOUSE_FLOOR || t === TILES.DOOR || WORLD.isStaticStructureTile(x, y);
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

    const keepClear = [[Math.round(parsed.player ? parsed.player.x : 0), Math.round(parsed.player ? parsed.player.y : 0)]];
    for (const pos of Object.values(parsed.npcStates || {})) keepClear.push([Math.round(pos.x), Math.round(pos.y)]);

    const fresh = generateInitialObjects(newTiles);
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

  function deserializeState(raw) {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.inventory)) return null;
      if (parsed.version === 1) {
        const legacySize = Array.isArray(parsed.tiles) &&
          parsed.tiles.length === LEGACY_MAP_HEIGHT &&
          Array.isArray(parsed.tiles[0]) && parsed.tiles[0].length === LEGACY_MAP_WIDTH;
        if (legacySize || !Array.isArray(parsed.tiles)) migrateLegacySave(parsed);
        else parsed.version = SAVE_VERSION;
      }
      if (parsed.version !== SAVE_VERSION) return null;
      // O mapa base nunca muda durante o jogo: sempre regenerado do layout atual
      const freshTiles = createBaseMap();
      if ((parsed.worldVersion || 1) < WORLD_VERSION) refreshWorldLayout(parsed, parsed.tiles, freshTiles);
      parsed.tiles = freshTiles;
      parsed.worldVersion = WORLD_VERSION;
      // Campos novos (saves antigos)
      ensureStorage(parsed);
      ensureAnimalStates(parsed);
      ensureRanchState(parsed);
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
      for (const npc of Object.values(NPCS)) {
        if (!parsed.npcStates[npc.id]) parsed.npcStates[npc.id] = { x: npc.homeX, y: npc.homeY, dir: 'down' };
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
    hasScarecrowBonus,
    harvestCropAt,
    useSelectedItemAt,
    rollFishForState,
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
    ensureRanchState,
    findAnimalNear,
    getIngredientCount,
    removeIngredient,
    collectForageAt,
    eatSelectedItem,
    advanceToNextDay,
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
