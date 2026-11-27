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
    DAYS_PER_SEASON,
    INVENTORY_SIZE,
    SEASONS,
    WEEKDAYS,
    TILES,
    SOLID_TILES,
    CROPS,
    ITEMS,
    CRAFTING_RECIPES,
    SHOP_UPGRADES,
    NPCS,
    getMixedCropForSeason
  } = DATA;

  const {
    tileKey,
    inBounds,
    isFarmArea,
    createBaseMap,
    generateInitialObjects,
    isAdjacentToWater
  } = WORLD;

  const SAVE_KEY = 'vale_dourado_save_v1';

  function createEmptyInventory() {
    return new Array(INVENTORY_SIZE).fill(null);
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

    return {
      version: 1,
      dayTotal: 1,
      dayOfSeason: 1,
      seasonIndex: 0,
      year: 1,
      timeMinutes: 360, // 06:00
      weather: 'sunny',
      gold: 150,
      totalGoldEarned: 0,
      energy: 100,
      maxEnergy: 100,
      selectedSlot: 0,
      inventory,
      toolsLevel: {
        hoe: 1,
        watering_can: 1
      },
      upgradesPurchased: [],
      player: {
        x: 7,
        y: 8.2,
        dir: 'down',
        speedBoostUntil: 0
      },
      tiles,
      tilled: {}, // key -> { watered: bool, crop: { id, stageDays, ready, isRegrow } | null }
      objects, // key -> { type, hp?, itemId? }
      shippingBin: [], // [{ id, qty, quality, unitPrice }]
      relationships,
      npcStates,
      stats: {
        cropsHarvested: 0,
        fishCaught: 0,
        daysPlayed: 1
      },
      lastDaySummary: null
    };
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

  function isTileBlockedForMovement(state, tx, ty) {
    if (!inBounds(tx, ty)) return true;
    const tile = state.tiles[ty][tx];
    if (SOLID_TILES.has(tile)) return true;
    const obj = state.objects[tileKey(tx, ty)];
    if (obj && (obj.type === 'tree' || obj.type === 'rock' || obj.type === 'wood_fence' || obj.type === 'sprinkler' || obj.type === 'scarecrow')) {
      return true;
    }
    return false;
  }

  function isTileOccupiedByEntity(state, tx, ty) {
    const px = Math.round(state.player.x);
    const py = Math.round(state.player.y);
    if (px === tx && py === ty) return true;
    for (const npc of Object.values(state.npcStates)) {
      if (Math.round(npc.x) === tx && Math.round(npc.y) === ty) return true;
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

  function canTillTile(state, tx, ty) {
    if (!inBounds(tx, ty) || !isFarmArea(tx, ty)) return false;
    const t = state.tiles[ty][tx];
    if (t !== TILES.DIRT && t !== TILES.GRASS && t !== TILES.GRASS_FLOWER) return false;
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

    const quality = hasScarecrowBonus(state, tx, ty) && rng() < 0.45 ? 1 : 0;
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
    }

    return { ok: true, itemId: cropDef.id, qty, quality };
  }

  function useSelectedItemAt(state, tx, ty, rng = Math.random) {
    const slot = state.inventory[state.selectedSlot];
    if (!slot) return { ok: false, message: 'Nada selecionado na barra.' };
    const def = ITEMS[slot.id];
    if (!def) return { ok: false };

    const key = tileKey(tx, ty);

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
    if (def.energyRestore && (def.category === 'forage' || def.category === 'crop' || def.category === 'fish')) {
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
      if (!inBounds(tx, ty) || isTileBlockedForMovement(state, tx, ty) || isTileOccupiedByEntity(state, tx, ty)) {
        return { ok: false, message: 'Não é possível colocar aqui.' };
      }
      if (!isFarmArea(tx, ty)) {
        return { ok: false, message: 'Só é possível construir na fazenda.' };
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
      if (!consumeEnergy(state, 2)) return { ok: false, message: 'Sem energia! Coma algo ou durma em casa.' };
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
        state.energy = Math.min(state.maxEnergy, state.energy + 2); // reembolsa se não atingiu nada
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
      if (!consumeEnergy(state, 2)) {
        return { ok: false, message: 'Sem energia! Coma algo ou durma em casa.' };
      }

      const reach = state.toolsLevel.watering_can >= 2 ? 3 : 1;
      const targets = getFrontTiles(tx, ty, state.player.dir, reach);
      const wateredPositions = [];
      for (const pos of targets) {
        if (!inBounds(pos.x, pos.y)) continue;
        const pKey = tileKey(pos.x, pos.y);
        const plot = state.tilled[pKey];
        if (plot && !plot.watered) {
          plot.watered = true;
          wateredPositions.push(pos);
        }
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
        return { ok: true, action: 'cut_weed', drops, x: tx, y: ty };
      }
      return { ok: false, action: 'swing', tool: 'scythe' };
    }

    if (def.toolType === 'axe') {
      if (!inBounds(tx, ty)) return { ok: false };
      const obj = state.objects[key];
      if (obj && (obj.type === 'tree' || obj.type === 'wood_fence' || obj.type === 'scarecrow')) {
        if (!consumeEnergy(state, 3)) return { ok: false, message: 'Sem energia! Coma algo ou durma em casa.' };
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
        if (!consumeEnergy(state, 3)) return { ok: false, message: 'Sem energia!' };
        obj.hp = (obj.hp || 1) - 1;
        if (obj.hp <= 0) {
          delete state.objects[key];
          if (obj.type === 'rock') {
            const stoneQty = 2 + Math.floor(rng() * 2);
            addItem(state, 'stone', stoneQty);
            const bonus = [];
            if (rng() < 0.38) {
              addItem(state, 'copper_ore', 1);
              bonus.push('copper_ore');
            } else if (rng() < 0.14) {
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
      if (!consumeEnergy(state, 4)) {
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
      state.maxEnergy += 25;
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
    if (npc.lovedGifts.includes(slot.id)) {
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

  function collectForageAt(state, tx, ty) {
    const key = tileKey(tx, ty);
    const obj = state.objects[key];
    if (!obj || obj.type !== 'forage') return null;
    if (!addItem(state, obj.itemId, 1, 0)) {
      return { ok: false, reason: 'inventory_full' };
    }
    delete state.objects[key];
    return { ok: true, itemId: obj.itemId };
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
          cropsWithered += 1;
        } else if (plot.watered && !plot.crop.ready) {
          plot.crop.stageDays += 1;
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

    // 6. Respawn leve de coleta silvestre no bosque sul & ocasional mato
    const forageSpots = [
      [28, 19], [34, 20], [26, 22], [36, 23], [32, 24], [29, 24], [37, 19]
    ];
    const foragePool = ['wild_berry', 'golden_flower', 'mushroom'];
    for (const [fx, fy] of forageSpots) {
      const k = tileKey(fx, fy);
      if (!state.objects[k] && rng() < 0.35) {
        const picked = foragePool[Math.floor(rng() * foragePool.length)];
        state.objects[k] = { type: 'forage', itemId: picked };
      }
    }

    // 7. Reset diário do jogador e NPCs
    state.timeMinutes = 360;
    state.energy = passedOut ? Math.round(state.maxEnergy * 0.7) : state.maxEnergy;
    state.player.x = 7;
    state.player.y = 8.2;
    state.player.dir = 'down';
    state.stats.daysPlayed += 1;

    for (const rel of Object.values(state.relationships)) {
      rel.talkedToday = false;
      rel.giftedToday = false;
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
      shippingTotal
    };
    state.lastDaySummary = summary;
    return summary;
  }

  function serializeState(state) {
    return JSON.stringify(state);
  }

  function deserializeState(raw) {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.inventory)) return null;
      // Garantir que o mapa base e objetos existam intactos
      if (!Array.isArray(parsed.tiles) || parsed.tiles.length !== MAP_HEIGHT) {
        parsed.tiles = createBaseMap();
      }
      return parsed;
    } catch (_) {
      return null;
    }
  }

  const exportsObj = {
    SAVE_KEY,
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
    isTileOccupiedByEntity,
    canTillTile,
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
