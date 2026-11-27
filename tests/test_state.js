'use strict';

const assert = require('assert');
const DATA = require('../src/data');
const WORLD = require('../src/world');
const STATE = require('../src/state');

const VX = DATA.VILLAGE_OFFSET_X;
const VY = DATA.VILLAGE_OFFSET_Y;
const REGIONS_LAKE = (x, y) => {
  const L = WORLD.REGIONS.lake;
  const dx = (x + 0.5 - L.cx) / L.rx, dy = (y + 0.5 - L.cy) / L.ry;
  return dx * dx + dy * dy <= 1;
};

function runTests() {
  // 1. Estado inicial e mapa
  const state = STATE.createNewGameState();
  assert.strictEqual(STATE.getSeasonName(state), 'Primavera');
  assert.strictEqual(state.gold, 150);
  assert.strictEqual(state.energy, STATE.BASE_MAX_ENERGY);
  assert.strictEqual(state.maxEnergy, STATE.BASE_MAX_ENERGY);
  assert.strictEqual(state.tiles.length, DATA.MAP_HEIGHT);
  assert.strictEqual(state.tiles[0].length, DATA.MAP_WIDTH);

  // Ponte deve conectar os dois lados do rio sem bloqueio
  for (let x = VX + 20; x <= VX + 24; x++) {
    assert.strictEqual(STATE.isTileBlockedForMovement(state, x, VY + 12), false, `Bridge blocked at x=${x}`);
  }
  // Rio fora da ponte: o jogador entra e atravessa nadando, mas moradores não entram na água
  assert.strictEqual(STATE.isTileBlockedForMovement(state, VX + 22, VY + 5), false, 'Player should be able to swim in the river');
  assert.strictEqual(STATE.isTileBlockedForMovement(state, VX + 22, VY + 5, { npc: true }), true, 'NPCs must not walk into water');
  // A borda do mundo continua fechada em todo o contorno (inclusive na saída do rio)
  for (let x = 0; x < DATA.MAP_WIDTH; x++) {
    for (const y of [0, DATA.MAP_HEIGHT - 1]) assert.strictEqual(STATE.isTileBlockedForMovement(state, x, y), true, `Border open at ${x},${y}`);
  }
  for (let y = 0; y < DATA.MAP_HEIGHT; y++) {
    for (const x of [0, DATA.MAP_WIDTH - 1]) assert.strictEqual(STATE.isTileBlockedForMovement(state, x, y), true, `Border open at ${x},${y}`);
  }

  // 2. Arar, plantar, regar, crescer em 3 dias e colher Chirívia
  const plotX = VX + 8;
  const plotY = VY + 10;
  state.selectedSlot = 0; // Enxada
  const tillRes = STATE.useSelectedItemAt(state, plotX, plotY);
  assert.strictEqual(tillRes.ok, true);
  assert.strictEqual(tillRes.action, 'till');

  state.selectedSlot = 6; // Semente de Chirívia (12x)
  const plantRes = STATE.useSelectedItemAt(state, plotX, plotY);
  assert.strictEqual(plantRes.ok, true);
  assert.strictEqual(plantRes.cropId, 'parsnip');
  assert.strictEqual(state.inventory[6].qty, 11);

  // Não pode plantar semente de verão na primavera
  STATE.addItem(state, 'melon_seed', 1);
  const melonSlot = state.inventory.findIndex((s) => s && s.id === 'melon_seed');
  assert.ok(melonSlot >= 0);
  const till2 = (state.selectedSlot = 0, STATE.useSelectedItemAt(state, VX + 9, VY + 10));
  assert.strictEqual(till2.ok, true);
  state.selectedSlot = melonSlot;
  const badSeasonPlant = STATE.useSelectedItemAt(state, VX + 9, VY + 10);
  assert.strictEqual(badSeasonPlant.ok, false);

  // Regar dia 1, 2, 3 (usando rng fixo sem chuva para testar rega manual)
  const dryRng = () => 0.9;
  for (let d = 0; d < 3; d++) {
    state.selectedSlot = 1; // Regador
    const wRes = STATE.useSelectedItemAt(state, plotX, plotY);
    assert.strictEqual(wRes.ok, true);
    STATE.advanceToNextDay(state, { rng: dryRng });
  }

  const grownPlot = state.tilled[WORLD.tileKey(plotX, plotY)];
  assert.ok(grownPlot && grownPlot.crop);
  assert.strictEqual(grownPlot.crop.ready, true, 'Parsnip should be ready after 3 watered days');

  // Colher
  const harvestRes = STATE.harvestCropAt(state, plotX, plotY, dryRng);
  assert.strictEqual(harvestRes.ok, true);
  assert.strictEqual(harvestRes.itemId, 'parsnip');
  assert.strictEqual(STATE.getItemCount(state, 'parsnip'), 1);

  // 3. Caixa de Entregas & pagamento noturno
  const parsnipSlot = state.inventory.findIndex((s) => s && s.id === 'parsnip');
  const goldBeforeShip = state.gold;
  const shipRes = STATE.shipSlot(state, parsnipSlot);
  assert.strictEqual(shipRes.ok, true);
  const summary = STATE.advanceToNextDay(state, { rng: dryRng });
  assert.strictEqual(summary.shippingTotal, DATA.ITEMS.parsnip.sellPrice);
  assert.strictEqual(state.gold, goldBeforeShip + DATA.ITEMS.parsnip.sellPrice);

  // 4. Aspersor rega os 4 vizinhos automaticamente no amanhecer sem chuva
  STATE.addItem(state, 'copper_ore', 3);
  STATE.addItem(state, 'stone', 8);
  const craftRes = STATE.craftRecipe(state, 'craft_sprinkler');
  assert.strictEqual(craftRes.ok, true);

  const sprSlot = state.inventory.findIndex((s) => s && s.id === 'sprinkler');
  state.selectedSlot = 0;
  STATE.useSelectedItemAt(state, VX + 10, VY + 11); // ara vizinho do aspersor
  state.selectedSlot = sprSlot;
  const placeRes = STATE.useSelectedItemAt(state, VX + 10, VY + 12);
  assert.strictEqual(placeRes.ok, true);
  assert.strictEqual(placeRes.action, 'place');

  STATE.advanceToNextDay(state, { rng: dryRng });
  assert.strictEqual(state.tilled[WORLD.tileKey(VX + 10, VY + 11)].watered, true, 'Sprinkler should water adjacent tilled soil');

  // 5. Chuva rega tudo automaticamente e melhoria do Regador
  STATE.addItem(state, 'copper_ore', 5);
  state.gold = 500;
  const upgRes = STATE.purchaseUpgrade(state, 'watering_can_lv2');
  assert.strictEqual(upgRes.ok, true);
  assert.strictEqual(state.toolsLevel.watering_can, 2);
  assert.strictEqual(state.inventory[1].maxWater, 40);

  // Regador de Cobre rega a área 3x3 em volta do bloco mirado com uma carga só
  assert.strictEqual(STATE.getWateringArea(state, 5, 5).length, 9);
  let areaCenter = null;
  for (let y = 2; y < DATA.MAP_HEIGHT - 2 && !areaCenter; y++) {
    for (let x = 2; x < DATA.MAP_WIDTH - 2 && !areaCenter; x++) {
      if (WORLD.isAdjacentToWater(state.tiles, x, y)) continue;
      if (STATE.getWateringArea(state, x, y).every((p) => STATE.canTillTile(state, p.x, p.y))) areaCenter = { x, y };
    }
  }
  assert.ok(areaCenter, 'Should find a free 3x3 patch to test the copper watering can');
  for (const p of STATE.getWateringArea(state, areaCenter.x, areaCenter.y)) {
    state.tilled[WORLD.tileKey(p.x, p.y)] = { watered: false, crop: null };
  }
  state.selectedSlot = 1;
  const copperWaterBefore = state.inventory[1].water;
  const areaRes = STATE.useSelectedItemAt(state, areaCenter.x, areaCenter.y);
  assert.strictEqual(areaRes.ok, true);
  assert.strictEqual(areaRes.action, 'water');
  assert.strictEqual(areaRes.positions.length, 9, 'Copper watering can should water all 9 plots of the 3x3 area');
  assert.strictEqual(state.inventory[1].water, copperWaterBefore - 1);
  for (const p of STATE.getWateringArea(state, areaCenter.x, areaCenter.y)) {
    assert.strictEqual(state.tilled[WORLD.tileKey(p.x, p.y)].watered, true);
  }

  const rainRng = () => 0.05;
  STATE.advanceToNextDay(state, { rng: rainRng });
  assert.strictEqual(state.weather, 'rainy');
  assert.strictEqual(state.tilled[WORLD.tileKey(VX + 9, VY + 10)].watered, true);

  // 6. Transição de estação ao fim de 10 dias
  while (STATE.getSeasonName(state) === 'Primavera') {
    STATE.advanceToNextDay(state, { rng: dryRng });
  }
  assert.strictEqual(STATE.getSeasonName(state), 'Verão');
  assert.strictEqual(state.dayOfSeason, 1);

  // 7. Presentear NPC & amizade
  STATE.addItem(state, 'golden_flower', 1);
  const flwSlot = state.inventory.findIndex((s) => s && s.id === 'golden_flower');
  const giftRes = STATE.giveGiftToNpc(state, 'pedro', flwSlot);
  assert.strictEqual(giftRes.ok, true);
  assert.strictEqual(giftRes.reaction, 'love');
  assert.strictEqual(giftRes.points, 45);

  // 8. Serialização / Save & Load roundtrip
  const serialized = STATE.serializeState(state);
  const restored = STATE.deserializeState(serialized);
  assert.ok(restored);
  assert.strictEqual(restored.gold, state.gold);
  assert.strictEqual(restored.dayTotal, state.dayTotal);
  assert.strictEqual(restored.toolsLevel.watering_can, 2);


  // 9. Mundo aberto: vale bem maior que o original, rio de ponta a ponta e natureza sem estradas de pedra
  assert.ok(DATA.MAP_WIDTH * DATA.MAP_HEIGHT >= 4 * DATA.LEGACY_MAP_WIDTH * DATA.LEGACY_MAP_HEIGHT, 'World should be much larger');
  const fresh = STATE.createNewGameState();
  assert.strictEqual(fresh.worldVersion, STATE.WORLD_VERSION);
  assert.strictEqual(STATE.isTileBlockedForMovement(fresh, Math.round(fresh.player.x), Math.round(fresh.player.y)), false, 'Spawn must be walkable');
  // Rio Cristalino: nasce na cachoeira do paredão norte, faz curvas e sai pelo sul
  const WF = WORLD.WATERFALL;
  const poolX = Math.floor(WF.pool.cx), poolY = Math.floor(WF.pool.cy);
  assert.strictEqual(fresh.tiles[poolY][poolX], DATA.TILES.WATER, 'Waterfall pool should be water');
  assert.strictEqual(fresh.tiles[1][poolX], DATA.TILES.CLIFF, 'Cliff should frame the waterfall');
  assert.strictEqual(STATE.isTileBlockedForMovement(fresh, poolX, 1), true, 'Cliff must be solid');
  {
    const wet = (x, y) => fresh.tiles[y] && [DATA.TILES.WATER, DATA.TILES.BRIDGE, DATA.TILES.PIER].includes(fresh.tiles[y][x]);
    const seen = new Set([`${poolX},${poolY}`]);
    const queue = [[poolX, poolY]];
    let reachedSouth = false;
    while (queue.length) {
      const [cx, cy] = queue.shift();
      if (cy === DATA.MAP_HEIGHT - 1) reachedSouth = true;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy, k = `${nx},${ny}`;
        if (!seen.has(k) && wet(nx, ny)) { seen.add(k); queue.push([nx, ny]); }
      }
    }
    assert.ok(reachedSouth, 'River must flow continuously from the waterfall pool to the south edge');
  }
  const riverTiles = [...WORLD.getRiver().water].map((k) => k.split(',').map(Number));
  // Curvas de verdade (uma linha reta poço->vila ou vila->borda sul não passaria nestes pontos)
  const channel = riverTiles.filter(([x, y]) => !WORLD.isNearWaterfall(x, y) && !WORLD.isInLegacyValley(x, y));
  assert.ok(channel.some(([x, y]) => x >= 36 && x <= 39 && y <= 9), 'North river should bend up through the forest');
  assert.ok(channel.some(([x, y]) => x >= 26 && x <= 28 && y >= 12), 'North river should dip south near the pool');
  assert.ok(channel.some(([x, y]) => y > VY + 27 && x <= 41), 'South river should swing west');
  assert.ok(channel.some(([x, y]) => y > VY + 27 && x >= 54), 'South river should swing east');
  // Correnteza: seguindo o fluxo a partir do poço chega-se à vila; da vila, à borda sul (não corre para trás)
  const traceFlow = (sx, sz, untilFn) => {
    let x = sx, z = sz;
    for (let i = 0; i < 900; i++) {
      if (untilFn(x, z)) return true;
      const f = WORLD.getRiverFlowAt(Math.floor(x), Math.floor(z));
      if (!f || Math.hypot(f[0], f[1]) < 1e-6) return false;
      const l = Math.hypot(f[0], f[1]);
      x += (f[0] / l) * 0.35;
      z += (f[1] / l) * 0.35;
    }
    return false;
  };
  assert.ok(traceFlow(20.8, 7.2, (x, z) => z >= VY + 0.5), 'North river flow must lead from the pool down to the village');
  assert.ok(traceFlow(WORLD.RIVER_X0 + 1.5, VY + 27.5, (x, z) => z >= DATA.MAP_HEIGHT - 1), 'South river flow must lead to the south edge');
  assert.ok(riverTiles.filter(([, y]) => y === DATA.MAP_HEIGHT - 1).every(([x, y]) => WORLD.getRiverFlowAt(x, y)[1] > 0), 'Exit flows south');
  {
    const hitX = (WF.x0 + WF.x1) / 2;
    const poolOnly = riverTiles.filter(([x, y]) => {
      const f = WORLD.getRiverFlowAt(x, y);
      return Math.abs(Math.hypot(f[0], f[1]) - 0.22) < 1e-6;
    });
    assert.ok(poolOnly.length > 5, 'Pool has its own radial flow');
    assert.ok(poolOnly.every(([x, y]) => {
      const f = WORLD.getRiverFlowAt(x, y);
      return f[0] * (x + 0.5 - hitX) + f[1] * (y + 0.5 - WF.baseZ) > 0;
    }), 'Pool water spreads away from where the waterfall hits');
  }
  // Mundo novo: margens livres e clareira na cachoeira
  for (const k of Object.keys(fresh.objects)) {
    const [x, y] = k.split(',').map(Number);
    if (WORLD.isInLegacyValley(x, y)) continue;
    const near = WORLD.isNearWaterfall(x, y) || [-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => WORLD.isRiverTile(x + dx, y + dy)));
    assert.ok(!near || fresh.objects[k].type === 'forage', `Wild object should not crowd the river/waterfall at ${k}`);
  }
  // Margens suaves (distância contínua até a água)
  for (const [x, y] of riverTiles) assert.ok(WORLD.getWaterSdf(x + 0.5, y + 0.5) <= 0, `SDF must be <= 0 inside river tile ${x},${y}`);
  {
    let landChecked = 0;
    for (let y = 1; y < DATA.MAP_HEIGHT - 1; y++) {
      for (let x = 1; x < DATA.MAP_WIDTH - 1; x++) {
        const sdf = WORLD.getWaterSdf(x + 0.5, y + 0.5);
        if (sdf === null || fresh.tiles[y][x] === DATA.TILES.WATER) continue;
        let farFromWater = true;
        for (let dy = -2; dy <= 2 && farFromWater; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const t = fresh.tiles[y + dy] && fresh.tiles[y + dy][x + dx];
            if (t === DATA.TILES.WATER || t === DATA.TILES.BRIDGE || t === DATA.TILES.PIER) { farFromWater = false; break; }
          }
        }
        if (farFromWater) { assert.ok(sdf > 0, `SDF must be > 0 on dry land ${x},${y}`); landChecked++; }
      }
    }
    assert.ok(landChecked > 50, 'SDF land check should cover real ground');
  }
  assert.strictEqual(WORLD.getWaterSdf(85.5, 30.5), null, 'SDF is null far from the river and lake');
  // Paredão completo (sem cerca por cima) e poço logo à frente da queda
  for (let x = 13; x <= 28; x++) {
    for (let y = 0; y <= WORLD.cliffDepthAt(x); y++) assert.strictEqual(fresh.tiles[y][x], DATA.TILES.CLIFF, `Cliff missing at ${x},${y}`);
  }
  for (let x = Math.floor(WF.x0); x <= Math.ceil(WF.x1) - 1; x++) {
    assert.strictEqual(fresh.tiles[WORLD.cliffDepthAt(x) + 1][x], DATA.TILES.WATER, `Pool must sit right below the waterfall at ${x}`);
  }
  // Grama/flores/terra fora das áreas do rio continuam idênticas ao layout anterior (sequência aleatória preservada)
  {
    const inOldPond = (x, y) => { const dx = (x + 0.5 - 20) / 3.0, dy = (y + 0.5 - 10) / 2.2; return dx * dx + dy * dy <= 1; };
    const changed = (x, y) => {
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx, ny = y + dy;
          if (WORLD.isRiverTile(nx, ny) || (nx >= WORLD.RIVER_X0 && nx <= WORLD.RIVER_X1) || inOldPond(nx, ny) || (fresh.tiles[ny] && fresh.tiles[ny][nx] === DATA.TILES.CLIFF)) return true;
        }
      }
      return x === 0 || y === 0 || x === DATA.MAP_WIDTH - 1 || y === DATA.MAP_HEIGHT - 1;
    };
    let h = 2166136261 >>> 0;
    for (let y = 0; y < DATA.MAP_HEIGHT; y++) {
      for (let x = 0; x < DATA.MAP_WIDTH; x++) {
        if (changed(x, y)) continue;
        const t = fresh.tiles[y][x];
        for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
      }
    }
    assert.strictEqual(h, 3495318478, 'Terrain outside the river areas must match the previous layout');
  }
  for (let y = VY; y < VY + DATA.LEGACY_MAP_HEIGHT; y++) {
    for (let x = WORLD.RIVER_X0; x <= WORLD.RIVER_X1; x++) {
      assert.ok([DATA.TILES.WATER, DATA.TILES.BRIDGE, DATA.TILES.PIER].includes(fresh.tiles[y][x]), `Village river section must stay intact at ${x},${y}`);
    }
  }
  assert.deepStrictEqual(WORLD.getRiverFlowAt(WORLD.RIVER_X0 + 1, VY + 5), [0, 0.55], 'Village river flows south');
  assert.ok(riverTiles.every(([x, y]) => WORLD.getRiverFlowAt(x, y)), 'Every river tile has a flow direction');
  const southRow = riverTiles.filter(([, y]) => y === 60);
  assert.ok(southRow.length >= 2, 'River should cross row 60');
  for (const [x, y] of southRow) {
    assert.strictEqual(STATE.isTileBlockedForMovement(fresh, x, y), false, `Player should swim across the river at ${x},${y}`);
  }
  const exitTiles = riverTiles.filter(([, y]) => y === DATA.MAP_HEIGHT - 1);
  assert.ok(exitTiles.length > 0, 'River leaves the valley through the south edge');
  assert.ok(exitTiles.every(([x, y]) => STATE.isTileBlockedForMovement(fresh, x, y)), 'River exit at the world edge stays closed');
  assert.strictEqual(WORLD.getLocationName(poolX, poolY), 'Cachoeira do Vale');
  assert.strictEqual(WORLD.getLocationName(WORLD.RIVER_X0 + 1, VY + 12), 'Rio Cristalino & Ponte');
  assert.strictEqual(WORLD.getLocationName(southRow[0][0], 60), 'Rio Cristalino');
  let wildRoads = 0;
  for (let y = 0; y < DATA.MAP_HEIGHT; y++) {
    for (let x = 0; x < DATA.MAP_WIDTH; x++) {
      const t = fresh.tiles[y][x];
      if (!WORLD.isInLegacyValley(x, y) && (t === DATA.TILES.PATH || t === DATA.TILES.BRIDGE)) wildRoads++;
    }
  }
  assert.strictEqual(wildRoads, 0, 'Wild regions must have no stone roads or bridges');
  assert.strictEqual(WORLD.getLocationName(VX + 7, VY + 9), 'Fazenda Sol Nascente');
  assert.strictEqual(WORLD.getLocationName(70, 6), 'Floresta do Norte');
  assert.strictEqual(WORLD.getLocationName(85, 30), 'Pedreira da Montanha');
  assert.strictEqual(WORLD.getLocationName(9, 33), 'Lago Espelhado');
  assert.ok(Object.values(fresh.objects).some((o) => o.type === 'rock' && o.rich), 'Quarry should have ore-rich rocks');
  for (const npc of Object.values(DATA.NPCS)) {
    assert.strictEqual(STATE.isTileBlockedForMovement(fresh, npc.homeX, npc.homeY), false, `${npc.name} home must be walkable`);
  }
  assert.ok(WORLD.getForageSpots().length >= 30, 'Open world should have many forage spots');

  // 10. Cercas conectam estilo Minecraft (com vizinhas colocadas e com a cerca da borda)
  const fState = STATE.createNewGameState();
  const fx = VX + 9, fy = VY + 12;
  for (const [x, y] of [[fx, fy], [fx + 1, fy], [fx + 1, fy + 1]]) {
    delete fState.objects[WORLD.tileKey(x, y)];
    fState.objects[WORLD.tileKey(x, y)] = { type: 'wood_fence', hp: 1 };
  }
  assert.deepStrictEqual(WORLD.getFenceConnections(fState.tiles, fState.objects, fx, fy), { n: false, s: false, w: false, e: true });
  assert.deepStrictEqual(WORLD.getFenceConnections(fState.tiles, fState.objects, fx + 1, fy), { n: false, s: true, w: true, e: false });
  assert.deepStrictEqual(WORLD.getFenceConnections(fState.tiles, fState.objects, 5, 0), { n: false, s: false, w: true, e: true }, 'Border fence connects sideways');

  // 11. Save antigo (vale 42x28) é migrado mantendo plantações, objetos e posição
  const legacy = JSON.parse(STATE.serializeState(STATE.createNewGameState()));
  legacy.version = 1;
  legacy.tiles = Array.from({ length: DATA.LEGACY_MAP_HEIGHT }, () => new Array(DATA.LEGACY_MAP_WIDTH).fill('grass'));
  legacy.tilled = { '8,10': { watered: true, crop: { id: 'parsnip', stageDays: 2, ready: false } } };
  legacy.objects = { '12,20': { type: 'scarecrow', hp: 1 }, '15,15': { type: 'tree', hp: 4 } };
  legacy.player = { x: 9, y: 11.5, dir: 'up', speedBoostUntil: 0 };
  legacy.npcStates = { pedro: { x: 30, y: 9, dir: 'down' }, marina: { x: 20, y: 16, dir: 'down' }, luna: { x: 33, y: 14, dir: 'down' } };
  legacy.gold = 41;
  const migrated = STATE.deserializeState(JSON.stringify(legacy));
  assert.ok(migrated, 'Legacy save should load');
  assert.strictEqual(migrated.version, STATE.SAVE_VERSION);
  assert.strictEqual(migrated.tiles.length, DATA.MAP_HEIGHT);
  assert.strictEqual(migrated.gold, 41);
  assert.strictEqual(migrated.tilled[WORLD.tileKey(VX + 8, VY + 10)].crop.stageDays, 2, 'Crops should move with the village');
  assert.strictEqual(migrated.objects[WORLD.tileKey(VX + 12, VY + 20)].type, 'scarecrow');
  assert.strictEqual(migrated.player.x, VX + 9);
  assert.strictEqual(migrated.npcStates.pedro.x, DATA.NPCS.pedro.homeX);
  assert.ok(Object.keys(migrated.objects).length > 500, 'New regions should be populated after migration');
  assert.strictEqual(migrated.worldVersion, STATE.WORLD_VERSION);

  // 12. Não dá para construir na água (lagoa dentro da fazenda)
  const wState = STATE.createNewGameState();
  const pondX = VX + 5, pondY = VY + 19;
  assert.strictEqual(wState.tiles[pondY][pondX], DATA.TILES.WATER);
  assert.ok(WORLD.isFarmArea(pondX, pondY));
  STATE.addItem(wState, 'wood_fence', 1);
  wState.selectedSlot = wState.inventory.findIndex((sl) => sl && sl.id === 'wood_fence');
  const waterPlace = STATE.useSelectedItemAt(wState, pondX, pondY);
  assert.strictEqual(waterPlace.ok, false, 'Placing objects on water must be refused');
  assert.ok(!wState.objects[WORLD.tileKey(pondX, pondY)]);

  // 12b. Mundo aberto: dá para arar e construir fora da fazenda original (ex.: Bosque Sul)
  const oState = STATE.createNewGameState();
  const ox = 30, oy = 60;
  delete oState.objects[WORLD.tileKey(ox, oy)];
  delete oState.objects[WORLD.tileKey(ox + 1, oy)];
  assert.ok(!WORLD.isFarmArea(ox, oy));
  oState.selectedSlot = 0; // Enxada
  const wildTill = STATE.useSelectedItemAt(oState, ox, oy);
  assert.strictEqual(wildTill.ok, true, `Should till in the wild: ${wildTill.message || ''}`);
  STATE.addItem(oState, 'wood_fence', 1);
  oState.selectedSlot = oState.inventory.findIndex((sl) => sl && sl.id === 'wood_fence');
  const wildFence = STATE.useSelectedItemAt(oState, ox + 1, oy);
  assert.strictEqual(wildFence.ok, true, `Should build in the wild: ${wildFence.message || ''}`);

  // 13. Save do mundo com estradas (layout antigo) perde as estradas e a natureza volta aos corredores
  const roadSave = JSON.parse(STATE.serializeState(STATE.createNewGameState()));
  delete roadSave.worldVersion;
  const corridor = [];
  for (let x = 12; x <= 24; x++) {
    for (const y of [58, 59]) {
      roadSave.tiles[y][x] = DATA.TILES.PATH;
      corridor.push([x, y]);
    }
  }
  for (let x = 11; x <= 25; x++) {
    for (let y = 57; y <= 60; y++) delete roadSave.objects[WORLD.tileKey(x, y)];
  }
  roadSave.tilled[WORLD.tileKey(14, 58)] = { watered: false, crop: null };
  roadSave.player.x = 20;
  roadSave.player.y = 58;
  const refreshed = STATE.deserializeState(JSON.stringify(roadSave));
  assert.ok(refreshed, 'Road-era save should load');
  assert.strictEqual(refreshed.worldVersion, STATE.WORLD_VERSION);
  assert.ok(corridor.every(([x, y]) => refreshed.tiles[y][x] !== DATA.TILES.PATH), 'Old stone roads must disappear');
  const regrown = corridor.filter(([x, y]) => refreshed.objects[WORLD.tileKey(x, y)]).length;
  assert.ok(regrown > 0, 'Nature should grow back where the road used to be');
  assert.ok(refreshed.tilled[WORLD.tileKey(14, 58)] && !refreshed.objects[WORLD.tileKey(14, 58)], 'Tilled soil must be preserved');
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      const o = refreshed.objects[WORLD.tileKey(20 + dx, 58 + dy)];
      assert.ok(!o || o.type === 'forage' || o.type === 'weed', 'Player must not get trapped by regrown trees/rocks');
    }
  }
  // Carregar de novo não muda nada (atualização roda uma única vez)
  const again = STATE.deserializeState(STATE.serializeState(refreshed));
  assert.strictEqual(Object.keys(again.objects).length, Object.keys(refreshed.objects).length);

  // 13b. Save com o rio reto antigo: onde era rio vira floresta; nada fica embaixo do rio novo
  {
    const oldRiver = JSON.parse(STATE.serializeState(STATE.createNewGameState()));
    oldRiver.worldVersion = 3;
    for (let y = 1; y < VY; y++) {
      for (let x = WORLD.RIVER_X0; x <= WORLD.RIVER_X1; x++) {
        oldRiver.tiles[y][x] = DATA.TILES.WATER;
        delete oldRiver.objects[WORLD.tileKey(x, y)];
      }
    }
    const [nx, ny] = riverTiles.find(([x, y]) => y < VY && x < 40);
    oldRiver.objects[WORLD.tileKey(nx, ny)] = { type: 'tree', hp: 4 }; // árvore onde agora passa o rio novo
    const upd = STATE.deserializeState(JSON.stringify(oldRiver));
    assert.ok(!upd.objects[WORLD.tileKey(nx, ny)], 'Objects under the new river are removed');
    let regrown = 0;
    for (let y = 1; y < 11; y++) {
      for (let x = WORLD.RIVER_X0; x <= WORLD.RIVER_X1; x++) if (upd.objects[WORLD.tileKey(x, y)]) regrown++;
    }
    assert.ok(regrown > 0, 'Forest grows back where the old straight river used to run');
  }

  // 13c. Save v3 "de verdade": rio reto antigo, lagoa antiga, cerca no topo, floresta colada no rio novo,
  //      itens do jogador em caminho/ponte (ficam) e embaixo do rio/paredão novos (voltam para o baú)
  {
    const v3 = JSON.parse(STATE.serializeState(STATE.createNewGameState()));
    v3.worldVersion = 3;
    const inOldPond = (x, y) => { const dx = (x + 0.5 - 20) / 3.0, dy = (y + 0.5 - 10) / 2.2; return dx * dx + dy * dy <= 1; };
    for (let y = 0; y < DATA.MAP_HEIGHT; y++) {
      for (let x = 0; x < DATA.MAP_WIDTH; x++) {
        const t = v3.tiles[y][x];
        const legacy = WORLD.isInLegacyValley(x, y);
        if (!legacy && (t === DATA.TILES.WATER || t === DATA.TILES.CLIFF) && !REGIONS_LAKE(x, y)) v3.tiles[y][x] = DATA.TILES.GRASS;
        if (x >= WORLD.RIVER_X0 && x <= WORLD.RIVER_X1 && !legacy) v3.tiles[y][x] = DATA.TILES.WATER;
        if (inOldPond(x, y)) v3.tiles[y][x] = DATA.TILES.WATER;
      }
    }
    for (let x = 13; x <= 28; x++) v3.tiles[0][x] = DATA.TILES.FENCE;
    // Floresta de v3 colada no que agora é rio/clareira
    let planted = 0;
    for (let y = 1; y < DATA.MAP_HEIGHT - 1; y++) {
      for (let x = 1; x < DATA.MAP_WIDTH - 1; x++) {
        if (WORLD.isInLegacyValley(x, y) || v3.tiles[y][x] !== DATA.TILES.GRASS) continue;
        const near = WORLD.isNearWaterfall(x, y) || [-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => WORLD.isRiverTile(x + dx, y + dy)));
        if (near && (x * 7 + y * 13) % 3 === 0 && !WORLD.isRiverTile(x, y)) { v3.objects[WORLD.tileKey(x, y)] = { type: 'tree', hp: 4 }; planted++; }
      }
    }
    assert.ok(planted > 20);
    // Itens do jogador
    const pathX = VX + 10, pathY = VY + 12; // caminho da fazenda (igual nos dois layouts)
    const bridgeX = VX + 21, bridgeY = VY + 12;
    v3.objects[WORLD.tileKey(pathX, pathY)] = { type: 'wood_fence', hp: 1 };
    v3.objects[WORLD.tileKey(bridgeX, bridgeY)] = { type: 'sprinkler', hp: 1 };
    const southRiver = riverTiles.filter(([x, y]) => y > VY + 30 && !WORLD.isInLegacyValley(x, y));
    const [sx1, sy1] = southRiver[0];
    const [sx2, sy2] = southRiver[5];
    const [sx3, sy3] = southRiver[10];
    v3.objects[WORLD.tileKey(sx1, sy1)] = { type: 'sprinkler', hp: 1 };
    v3.objects[WORLD.tileKey(14, 1)] = { type: 'scarecrow', hp: 1 }; // agora é paredão
    v3.tilled[WORLD.tileKey(sx2, sy2)] = { watered: true, crop: { id: 'parsnip', stageDays: 2, ready: false } };
    v3.tilled[WORLD.tileKey(sx3, sy3)] = { watered: false, crop: { id: 'potato', stageDays: 6, ready: true } };
    v3.storage = new Array(STATE.STORAGE_SIZE).fill(null);
    const up = STATE.deserializeState(JSON.stringify(v3));
    assert.ok(up, 'Real v3 save should load');
    assert.ok(up.objects[WORLD.tileKey(pathX, pathY)] && up.objects[WORLD.tileKey(pathX, pathY)].type === 'wood_fence', 'Fence on an unchanged path tile is kept');
    assert.ok(up.objects[WORLD.tileKey(bridgeX, bridgeY)] && up.objects[WORLD.tileKey(bridgeX, bridgeY)].type === 'sprinkler', 'Sprinkler on the bridge is kept');
    const inStorage = (id) => up.storage.reduce((acc, st) => acc + (st && st.id === id ? st.qty : 0), 0);
    assert.strictEqual(inStorage('sprinkler'), 1, 'Sprinkler under the new river goes back to the chest');
    assert.strictEqual(inStorage('scarecrow'), 1, 'Scarecrow under the new cliff goes back to the chest');
    assert.strictEqual(inStorage('parsnip_seed'), 1, 'Growing crop under the river is refunded as a seed');
    assert.strictEqual(inStorage('potato'), 1, 'Ready crop under the river is refunded as the harvest');
    assert.ok(Array.isArray(up.migrationNotes) && up.migrationNotes.some((n) => n.includes('baú')), 'Player is told where the items went');
    for (const k of Object.keys(up.objects)) {
      const [x, y] = k.split(',').map(Number);
      const t = up.tiles[y][x];
      assert.ok(t !== DATA.TILES.WATER && t !== DATA.TILES.CLIFF, `No object on water/cliff after upgrade (${k})`);
      if (WORLD.isInLegacyValley(x, y)) continue;
      const near = WORLD.isNearWaterfall(x, y) || [-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => WORLD.isRiverTile(x + dx, y + dy)));
      assert.ok(!near || !['tree', 'rock', 'weed'].includes(up.objects[k].type), `Upgraded forest should not crowd the new river at ${k}`);
    }
    let regrown = 0;
    for (let y = 1; y < 11; y++) {
      for (let x = WORLD.RIVER_X0; x <= WORLD.RIVER_X1; x++) if (up.objects[WORLD.tileKey(x, y)]) regrown++;
    }
    assert.ok(regrown > 0, 'Forest grows back on the old straight river');
  }

  // 14. Casa ampliada com interior: acordar dentro, móveis sólidos, baú, fogão, lareira e guarda-roupa
  const hState = STATE.createNewGameState();
  assert.ok(STATE.isInsideHouse(hState.player.x, hState.player.y), 'Player should wake up inside the house');
  assert.strictEqual(hState.tiles[Math.round(hState.player.y)][Math.round(hState.player.x)], DATA.TILES.HOUSE_FLOOR);
  assert.strictEqual(STATE.isTileBlockedForMovement(hState, VX + 3, VY + 1), true, 'Bed must be solid');
  assert.strictEqual(STATE.isTileBlockedForMovement(hState, VX + 7, VY + 7), false, 'Door must be walkable');
  assert.strictEqual(STATE.isTileBlockedForMovement(hState, VX + 2, VY + 4), true, 'House walls must be solid');
  // Interior conectado à porta (dá para andar da cama até a saída)
  {
    const seen = new Set([`${VX + 5},${VY + 2}`]);
    const queue = [[VX + 5, VY + 2]];
    while (queue.length) {
      const [cx, cy] = queue.shift();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy, k = `${nx},${ny}`;
        if (seen.has(k) || STATE.isTileBlockedForMovement(hState, nx, ny)) continue;
        if (!STATE.isInsideHouse(nx, ny) && !(nx === VX + 7 && ny === VY + 7)) continue;
        seen.add(k);
        queue.push([nx, ny]);
      }
    }
    assert.ok(seen.has(`${VX + 7},${VY + 7}`), 'Door must be reachable from the bed');
  }
  // Baú
  STATE.addItem(hState, 'stone', 7);
  const stoneSlot = hState.inventory.findIndex((sl) => sl && sl.id === 'stone');
  assert.strictEqual(STATE.moveToStorage(hState, stoneSlot).ok, true);
  assert.strictEqual(STATE.getItemCount(hState, 'stone'), 0);
  const chestIdx = hState.storage.findIndex((sl) => sl && sl.id === 'stone');
  assert.strictEqual(hState.storage[chestIdx].qty, 7);
  assert.strictEqual(STATE.moveToStorage(hState, 0).ok, false, 'Tools stay with the player');
  assert.strictEqual(STATE.moveFromStorage(hState, chestIdx).ok, true);
  assert.strictEqual(STATE.getItemCount(hState, 'stone'), 7);
  // Fogão
  assert.strictEqual(STATE.cookRecipe(hState, 'cook_veggie_soup').ok, false, 'Cooking needs ingredients');
  STATE.addItem(hState, 'parsnip', 1);
  STATE.addItem(hState, 'potato', 1);
  const soup = STATE.cookRecipe(hState, 'cook_veggie_soup');
  assert.strictEqual(soup.ok, true);
  assert.strictEqual(STATE.getItemCount(hState, 'veggie_soup'), 1);
  assert.strictEqual(STATE.getItemCount(hState, 'parsnip'), 0);
  // Lareira aquece uma vez por dia
  hState.energy = 50;
  STATE.toggleFireplace(hState); // apaga
  const warm = STATE.toggleFireplace(hState); // acende de novo
  assert.strictEqual(warm.fireOn, true);
  assert.ok(warm.energyGain > 0 && hState.energy > 50);
  STATE.toggleFireplace(hState);
  assert.strictEqual(STATE.toggleFireplace(hState).energyGain, 0, 'Fireplace warms only once a day');
  // Guarda-roupa
  assert.strictEqual(STATE.setShirtColor(hState, DATA.SHIRT_COLORS[2]).ok, true);
  assert.strictEqual(hState.player.shirtColor, DATA.SHIRT_COLORS[2]);
  // Não dá para construir dentro de casa
  STATE.addItem(hState, 'wood_fence', 1);
  hState.selectedSlot = hState.inventory.findIndex((sl) => sl && sl.id === 'wood_fence');
  assert.strictEqual(STATE.useSelectedItemAt(hState, VX + 6, VY + 5).ok, false);
  // Save antigo com o jogador onde agora é parede: volta para dentro de casa
  const stuck = JSON.parse(STATE.serializeState(STATE.createNewGameState()));
  stuck.worldVersion = 2;
  stuck.player.x = VX + 2;
  stuck.player.y = VY + 5;
  stuck.tilled[WORLD.tileKey(VX + 3, VY + 5)] = { watered: false, crop: null };
  delete stuck.storage;
  const unstuck = STATE.deserializeState(JSON.stringify(stuck));
  assert.strictEqual(STATE.isTileBlockedForMovement(unstuck, Math.round(unstuck.player.x), Math.round(unstuck.player.y)), false);
  assert.ok(!unstuck.tilled[WORLD.tileKey(VX + 3, VY + 5)], 'Tilled soil under the new house is removed');
  assert.strictEqual(unstuck.storage.length, STATE.STORAGE_SIZE);

  // 15. Rebalanceamento de estamina
  const eState = STATE.createNewGameState();
  assert.strictEqual(eState.maxEnergy, STATE.BASE_MAX_ENERGY);
  assert.strictEqual(eState.energy, STATE.BASE_MAX_ENERGY);

  // Enxada gasta 1 em solo válido e 0 se não atingir solo arável
  eState.selectedSlot = 0; // Enxada
  const ePlotX = VX + 8;
  const ePlotY = VY + 10;
  const eBeforeTill = eState.energy;
  assert.strictEqual(STATE.useSelectedItemAt(eState, ePlotX, ePlotY).ok, true);
  assert.strictEqual(eState.energy, eBeforeTill - 1, 'Hoe should spend 1 energy on valid till');
  assert.strictEqual(STATE.useSelectedItemAt(eState, VX + 5, VY + 19).ok, false); // água
  assert.strictEqual(eState.energy, eBeforeTill - 1, 'Hoe must refund energy when nothing is tilled');

  // Regador gasta 1 energia e 1 água em solo seco; 0 ao tentar regar solo já molhado ou grama
  eState.selectedSlot = 1; // Regador
  const waterBefore = eState.inventory[1].water;
  const energyBeforeWater = eState.energy;
  assert.strictEqual(STATE.useSelectedItemAt(eState, ePlotX, ePlotY).ok, true);
  assert.strictEqual(eState.energy, energyBeforeWater - 1, 'Watering can should spend 1 energy on dry soil');
  assert.strictEqual(eState.inventory[1].water, waterBefore - 1, 'Watering can should spend 1 water on dry soil');
  assert.strictEqual(STATE.useSelectedItemAt(eState, ePlotX, ePlotY).ok, false);
  assert.strictEqual(eState.energy, energyBeforeWater - 1, 'Watering already-watered soil must spend 0 energy');
  assert.strictEqual(eState.inventory[1].water, waterBefore - 1, 'Watering already-watered soil must spend 0 water');
  assert.strictEqual(STATE.useSelectedItemAt(eState, VX + 9, VY + 10).ok, false);
  assert.strictEqual(eState.energy, energyBeforeWater - 1, 'Watering un-tilled grass must spend 0 energy');
  assert.strictEqual(eState.inventory[1].water, waterBefore - 1, 'Watering un-tilled grass must spend 0 water');

  // Machado (1), Picareta (1) e Vara de Pesca (2)
  const treeKey = Object.keys(eState.objects).find((k) => eState.objects[k].type === 'tree');
  const rockKey = Object.keys(eState.objects).find((k) => eState.objects[k].type === 'rock');
  assert.ok(treeKey && rockKey);
  const [txTree, tyTree] = treeKey.split(',').map(Number);
  const [txRock, tyRock] = rockKey.split(',').map(Number);

  eState.selectedSlot = 3; // Machado
  const eBeforeAxe = eState.energy;
  assert.strictEqual(STATE.useSelectedItemAt(eState, txTree, tyTree).ok, true);
  assert.strictEqual(eState.energy, eBeforeAxe - 1, 'Axe should spend 1 energy per swing');

  eState.selectedSlot = 4; // Picareta
  const eBeforePick = eState.energy;
  assert.strictEqual(STATE.useSelectedItemAt(eState, txRock, tyRock).ok, true);
  assert.strictEqual(eState.energy, eBeforePick - 1, 'Pickaxe should spend 1 energy per swing');

  eState.selectedSlot = 5; // Vara de pesca
  const eBeforeFish = eState.energy;
  assert.strictEqual(STATE.useSelectedItemAt(eState, VX + 5, VY + 19).ok, true);
  assert.strictEqual(eState.energy, eBeforeFish - 2, 'Fishing rod should spend 2 energy');

  // Upgrade Fruta Estelar (+50 energia máxima)
  eState.gold = 500;
  const maxBeforeBoost = eState.maxEnergy;
  assert.strictEqual(STATE.purchaseUpgrade(eState, 'stamina_boost').ok, true);
  assert.strictEqual(eState.maxEnergy, maxBeforeBoost + STATE.STAMINA_BOOST_AMOUNT);
  assert.strictEqual(eState.energy, eState.maxEnergy);

  // Migração de save antigo com maxEnergy=100 (sem e com stamina_boost)
  const oldEnergySave = JSON.parse(STATE.serializeState(STATE.createNewGameState()));
  oldEnergySave.maxEnergy = 100;
  oldEnergySave.energy = 40;
  oldEnergySave.upgradesPurchased = [];
  const upgradedSave = STATE.deserializeState(JSON.stringify(oldEnergySave));
  assert.strictEqual(upgradedSave.maxEnergy, 250);
  assert.strictEqual(upgradedSave.energy, 190);

  const oldBoostSave = JSON.parse(STATE.serializeState(STATE.createNewGameState()));
  oldBoostSave.maxEnergy = 125;
  oldBoostSave.energy = 125;
  oldBoostSave.upgradesPurchased = ['stamina_boost'];
  const upgradedBoostSave = STATE.deserializeState(JSON.stringify(oldBoostSave));
  assert.strictEqual(upgradedBoostSave.maxEnergy, 300);
  assert.strictEqual(upgradedBoostSave.energy, 300);

  // 16. Construções e cercas rurais (Farm Buildings)
  const bState = STATE.createNewGameState();
  assert.ok(Array.isArray(WORLD.FARM_BUILDINGS) && WORLD.FARM_BUILDINGS.length >= 7, 'Farm buildings should be registered');
  assert.ok(Array.isArray(WORLD.FARM_FENCES) && WORLD.FARM_FENCES.length >= 5, 'Pasture fences should be registered');

  // Nenhuma construção pode sobrepor água, caminho, ponte, casa, loja ou morador
  for (const struct of [...WORLD.FARM_BUILDINGS, ...WORLD.FARM_FENCES]) {
    const fp = struct.footprint;
    for (let y = fp.y0; y <= fp.y1; y++) {
      for (let x = fp.x0; x <= fp.x1; x++) {
        const t = bState.tiles[y][x];
        assert.ok(t === DATA.TILES.GRASS || t === DATA.TILES.GRASS_FLOWER, `Structure ${struct.id} overlaps non-grass tile ${t} at ${x},${y}`);
        assert.strictEqual(STATE.isTileBlockedForMovement(bState, x, y), true, `Structure ${struct.id} must block movement at ${x},${y}`);
        assert.strictEqual(bState.objects[WORLD.tileKey(x, y)], undefined, `No initial object allowed inside ${struct.id} at ${x},${y}`);
      }
    }
  }
  for (const npc of Object.values(DATA.NPCS)) {
    assert.strictEqual(WORLD.isStructureTile(npc.homeX, npc.homeY), false, `NPC ${npc.id} cannot spawn inside a structure`);
  }
  // Modelo 3D centralizado na área de colisão (tile x cobre o mundo [x, x+1])
  for (const struct of [...WORLD.FARM_BUILDINGS, ...WORLD.FARM_FENCES]) {
    const fp = struct.footprint;
    const cx = (fp.x0 + fp.x1 + 1) / 2;
    const cz = (fp.y0 + fp.y1 + 1) / 2;
    assert.ok(Math.abs(cx - struct.x) < 0.01 && Math.abs(cz - struct.z) < 0.01, `Structure ${struct.id} model must be centered on its footprint`);
  }

  // Não permite arar dentro de uma construção
  bState.selectedSlot = 0; // Enxada
  assert.strictEqual(STATE.canTillTile(bState, 17, 26), false, 'Cannot till inside the Silo & Paiol');
  assert.strictEqual(STATE.useSelectedItemAt(bState, 17, 26).ok, false);

  // Poço do pasto (26,32) reabastece o regador ao redor
  bState.selectedSlot = 1; // Regador
  bState.inventory[1].water = 3;
  assert.strictEqual(WORLD.isAdjacentToWater(bState.tiles, 26, 33), true, 'Pasture well must count as water source');
  const wellRefill = STATE.useSelectedItemAt(bState, 26, 33);
  assert.strictEqual(wellRefill.ok, true);
  assert.strictEqual(wellRefill.action, 'refill');
  assert.strictEqual(bState.inventory[1].water, bState.inventory[1].maxWater);

  // Save v4 migrado para v5 limpa árvores antigas sob construções e devolve itens do jogador ao baú
  const v4 = JSON.parse(STATE.serializeState(STATE.createNewGameState()));
  v4.worldVersion = 4;
  v4.objects[WORLD.tileKey(17, 26)] = { type: 'tree', hp: 4 };
  v4.objects[WORLD.tileKey(18, 26)] = { type: 'scarecrow', hp: 1 };
  v4.tilled[WORLD.tileKey(16, 27)] = { watered: false, crop: { id: 'parsnip', stageDays: 1, ready: false } };
  v4.storage = new Array(STATE.STORAGE_SIZE).fill(null);
  const v5 = STATE.deserializeState(JSON.stringify(v4));
  assert.strictEqual(v5.worldVersion, STATE.WORLD_VERSION);
  assert.strictEqual(v5.objects[WORLD.tileKey(17, 26)], undefined, 'Natural tree under the silo is cleared');
  assert.strictEqual(v5.objects[WORLD.tileKey(18, 26)], undefined, 'Player scarecrow under the silo is moved');
  assert.strictEqual(v5.tilled[WORLD.tileKey(16, 27)], undefined, 'Tilled crop under the silo is moved');
  const v5Storage = (id) => v5.storage.reduce((acc, st) => acc + (st && st.id === id ? st.qty : 0), 0);
  assert.strictEqual(v5Storage('scarecrow'), 1, 'Moved scarecrow goes to chest');
  assert.strictEqual(v5Storage('parsnip_seed'), 1, 'Moved crop returns as seed in chest');

  // 17. Animais do vale (FarmAnimals_v1): patos selvagens e o Estábulo da Vila; o pasto do jogador começa vazio
  const aState = STATE.createNewGameState();
  const animalList = Object.values(aState.animalStates || {});
  assert.strictEqual(animalList.length, DATA.FARM_ANIMALS_SPAWNS.length, 'All valley animals should spawn in new game');
  assert.ok(animalList.every((a) => !a.owned), 'New game starts without owned animals');
  for (const ani of animalList) {
    const def = DATA.ANIMALS[ani.species];
    assert.ok(def, `Missing species definition for ${ani.species}`);
    assert.strictEqual(STATE.isTileBlockedForMovement(aState, ani.x, ani.y, { npc: !def.canSwim }), false, `Animal ${ani.id} spawned on blocked tile (${ani.x},${ani.y})`);
  }

  // Carinho diário no bichinho (+1 coração, apenas 1 bônus/dia, reseta ao dormir)
  aState.energy = 100;
  const pet1 = STATE.petAnimal(aState, 'cow_3');
  assert.strictEqual(pet1.ok, true);
  assert.strictEqual(pet1.firstPetToday, true);
  assert.strictEqual(pet1.hearts, 1);
  assert.ok(aState.energy > 100, 'First pet of the day restores a little energy');
  const energyAfterPet1 = aState.energy;
  const pet2 = STATE.petAnimal(aState, 'cow_3');
  assert.strictEqual(pet2.ok, true);
  assert.strictEqual(pet2.firstPetToday, false);
  assert.strictEqual(pet2.hearts, 1);
  assert.strictEqual(aState.energy, energyAfterPet1);

  STATE.advanceToNextDay(aState, { rng: () => 0.9 });
  assert.strictEqual(aState.animalStates.cow_3.pettedToday, false, 'Petted flag resets on new day');

  // Save antigo sem animalStates ganha todos os animaizinhos ao carregar
  const oldNoAnimals = JSON.parse(STATE.serializeState(STATE.createNewGameState()));
  delete oldNoAnimals.animalStates;
  const loadedWithAnimals = STATE.deserializeState(JSON.stringify(oldNoAnimals));
  assert.strictEqual(Object.keys(loadedWithAnimals.animalStates).length, DATA.FARM_ANIMALS_SPAWNS.length);

  // 18. Colisão no tamanho real dos objetos (árvores, pedras, cercas)
  const cState = STATE.createNewGameState();
  const R = STATE.PLAYER_RADIUS;
  const isOpenTile = (x, y) => {
    const t = cState.tiles[y] && cState.tiles[y][x];
    return (t === DATA.TILES.GRASS || t === DATA.TILES.GRASS_FLOWER || t === DATA.TILES.DIRT) && !WORLD.isStructureTile(x, y);
  };
  // Área aberta 7x7 (sem água, paredes nem construções), limpa de objetos
  let area = null;
  for (let y = 4; y < DATA.MAP_HEIGHT - 10 && !area; y++) {
    for (let x = 4; x < DATA.MAP_WIDTH - 10 && !area; x++) {
      let ok = true;
      for (let dy = 0; dy < 7 && ok; dy++) for (let dx = 0; dx < 7 && ok; dx++) ok = isOpenTile(x + dx, y + dy);
      if (ok) area = { x, y };
    }
  }
  assert.ok(area, 'Need an open 7x7 area to test collisions');
  const clearArea = () => {
    for (let dy = 0; dy < 7; dy++) for (let dx = 0; dx < 7; dx++) delete cState.objects[WORLD.tileKey(area.x + dx, area.y + dy)];
  };
  // Acha um tile da área cuja árvore seria da espécie pedida (variação vem da posição)
  const spotFor = (species, fromX, fromY) => {
    for (let y = fromY; y < area.y + 7; y++) {
      for (let x = fromX; x < area.x + 7; x++) {
        if (WORLD.getObjectVariant(x, y).treeSpecies === species) return { x, y };
      }
    }
    return null;
  };

  // Ninguém atravessa um tronco: para encostado na casca, não na borda do tile
  clearArea();
  const oak = spotFor(0, area.x + 2, area.y + 2);
  assert.ok(oak, 'Need an oak spot');
  cState.objects[WORLD.tileKey(oak.x, oak.y)] = { type: 'tree', hp: 4 };
  const oakR = STATE.getTileColliders(cState, oak.x, oak.y)[0].r;
  assert.ok(oakR > 0.2 && oakR < 0.4, `Oak trunk collider should match the trunk (${oakR})`);
  const hitOak = STATE.moveCircle(cState, oak.x - 1.6, oak.y, 3.2, 0, R);
  assert.ok(Math.abs((oak.x - hitOak.x) - (oakR + R)) < 0.02, 'Player stops touching the oak trunk');
  assert.ok(oak.x - hitOak.x < 0.5 + R - 0.05, 'Player gets closer to a trunk than the old full-tile box allowed');

  // Desliza em volta do tronco em vez de travar quando vem de raspão
  const slide = STATE.moveCircle(cState, oak.x - 1.6, oak.y + 0.15, 3.2, 0, R);
  assert.ok(slide.x > oak.x + 0.5, 'Player slides around a trunk when brushing past it');

  // Passa entre duas árvores na diagonal (antes cada árvore travava o tile inteiro)
  clearArea();
  let diag = null;
  for (let y = area.y + 1; y < area.y + 5 && !diag; y++) {
    for (let x = area.x + 1; x < area.x + 5 && !diag; x++) {
      const a = WORLD.getObjectVariant(x, y).treeSpecies;
      const b = WORLD.getObjectVariant(x + 1, y + 1).treeSpecies;
      if (a !== 1 && b !== 1) diag = { x, y };
    }
  }
  assert.ok(diag, 'Need two non-pine diagonal spots');
  cState.objects[WORLD.tileKey(diag.x, diag.y)] = { type: 'tree', hp: 4 };
  cState.objects[WORLD.tileKey(diag.x + 1, diag.y + 1)] = { type: 'tree', hp: 4 };
  const through = STATE.moveCircle(cState, diag.x - 0.5, diag.y + 1.5, 2, -2, R);
  assert.ok(Math.abs(through.x - (diag.x + 1.5)) < 0.05 && Math.abs(through.y - (diag.y - 0.5)) < 0.05, 'Player walks between two diagonal trees');

  // Árvores lado a lado: passa se, e só se, o vão real entre os troncos couber o jogador
  let sideChecks = 0;
  for (let y = area.y + 2; y < area.y + 5; y++) {
    for (let x = area.x + 1; x < area.x + 5; x++) {
      clearArea();
      cState.objects[WORLD.tileKey(x, y)] = { type: 'tree', hp: 4 };
      cState.objects[WORLD.tileKey(x + 1, y)] = { type: 'tree', hp: 4 };
      const gapWidth = 1 - STATE.getTileColliders(cState, x, y)[0].r - STATE.getTileColliders(cState, x + 1, y)[0].r;
      const res = STATE.moveCircle(cState, x + 0.5, y - 1.5, 0, 3, R);
      assert.strictEqual(res.y > y + 1.4, gapWidth > 2 * R, `Side-by-side trees at ${x},${y}: gap ${gapWidth.toFixed(2)} vs player ${2 * R}`);
      sideChecks++;
    }
  }
  assert.ok(sideChecks > 0);

  // Pedra: colisão do tamanho da pedra, sem atravessar
  clearArea();
  const rockSpot = { x: area.x + 3, y: area.y + 3 };
  cState.objects[WORLD.tileKey(rockSpot.x, rockSpot.y)] = { type: 'rock', hp: 3 };
  const rockR = STATE.getTileColliders(cState, rockSpot.x, rockSpot.y)[0].r;
  assert.ok(rockR >= 0.28 && rockR <= 0.42, `Rock collider should match the rock (${rockR})`);
  const hitRock = STATE.moveCircle(cState, rockSpot.x, rockSpot.y + 1.6, 0, -3.2, R);
  assert.ok(Math.abs((hitRock.y - rockSpot.y) - (rockR + R)) < 0.02, 'Player stops touching the rock');

  // Cerca de madeira em linha continua bloqueando a passagem
  clearArea();
  for (let dx = 0; dx < 7; dx++) cState.objects[WORLD.tileKey(area.x + dx, area.y + 3)] = { type: 'wood_fence', hp: 1 };
  const fenceStop = STATE.moveCircle(cState, area.x + 3.3, area.y + 1, 0, 4, R);
  assert.ok(fenceStop.y < area.y + 3, 'A line of fences still blocks the player');
  assert.ok(fenceStop.y > area.y + 3 - 0.5 - R + 0.1, 'Fence collider is the thin rail, not the whole tile');
  clearArea();

  // Paredes da casa continuam ocupando o tile inteiro
  const wallTiles = [];
  for (let y = 0; y < DATA.MAP_HEIGHT; y++) for (let x = 0; x < DATA.MAP_WIDTH; x++) if (cState.tiles[y][x] === DATA.TILES.HOUSE_WALL) wallTiles.push({ x, y });
  assert.ok(wallTiles.length > 0);
  assert.strictEqual(STATE.isCircleBlocked(cState, wallTiles[0].x, wallTiles[0].y, R), true, 'House walls block');


  // 19. Rancho: construir abrigos, comprar animais, cuidar, produtos e filhotes
  {
  const RANCH = require('../src/ranch');
  const seq = (vals) => { let i = 0; return () => vals[(i++) % vals.length]; };
  const rs = STATE.createNewGameState();
  rs.gold = 100000;
  for (const [id, q] of [['wood', 400], ['stone', 200], ['fiber', 40], ['copper_ore', 10]]) STATE.addItem(rs, id, q);
  // Lugar livre: o jogador fica 2 tiles ao sul do tile mirado (porta virada para ele)
  const findBuildSpot = (st, type) => {
    for (let y = 20; y < 60; y++) {
      for (let x = 10; x < 80; x++) {
        st.player.x = x; st.player.y = y + 2; st.player.dir = 'up';
        const pl = RANCH.computePlacement(st, type, x, y);
        if (pl.ok) return { x, y, pl };
      }
    }
    return null;
  };
  const kitSlot = (st, id) => st.inventory.findIndex((sl) => sl && sl.id === id);

  // Sem abrigo não dá para comprar animal
  const noHouse = RANCH.buyAnimal(rs, 'chicken', 'F');
  assert.strictEqual(noHouse.ok, false);
  assert.ok(/Galinheiro/.test(noHouse.message), 'Explains that a coop is needed');

  // O kit da obra custa ouro + materiais (e falha sem eles)
  const poor = STATE.createNewGameState();
  assert.strictEqual(RANCH.craftBuildingKit(poor, 'coop').ok, false, 'Cannot build without materials');
  const goldBefore = rs.gold;
  const woodBefore = STATE.getItemCount(rs, 'wood');
  const coopDef = DATA.RANCH_BUILDINGS.coop;
  assert.strictEqual(RANCH.craftBuildingKit(rs, 'coop').ok, true);
  assert.strictEqual(rs.gold, goldBefore - coopDef.cost.gold);
  assert.strictEqual(STATE.getItemCount(rs, 'wood'), woodBefore - coopDef.cost.items.find((i) => i.id === 'wood').qty);
  assert.strictEqual(STATE.getItemCount(rs, 'kit_coop'), 1);

  // Árvore no terreno bloqueia a obra
  const coopSpot = findBuildSpot(rs, 'coop');
  assert.ok(coopSpot, 'There is room on the map for a coop');
  const treeKey = WORLD.tileKey(coopSpot.pl.footprint.x0, coopSpot.pl.footprint.y0);
  rs.objects[treeKey] = { type: 'tree', hp: 4 };
  rs.player.x = coopSpot.x; rs.player.y = coopSpot.y + 2;
  const blockedPl = RANCH.computePlacement(rs, 'coop', coopSpot.x, coopSpot.y);
  assert.strictEqual(blockedPl.ok, false);
  assert.ok(blockedPl.tiles.some((t) => !t.ok), 'Blocked tile is marked red in the preview');
  delete rs.objects[treeKey];
  // Mato e coleta são limpos pela obra
  rs.objects[treeKey] = { type: 'weed', hp: 1 };

  // Construir: porta virada para o jogador, terreno vira estrutura sólida, kit some
  rs.selectedSlot = kitSlot(rs, 'kit_coop');
  const built = STATE.useSelectedItemAt(rs, coopSpot.x, coopSpot.y);
  assert.strictEqual(built.ok, true, built.message);
  assert.strictEqual(built.action, 'build');
  assert.strictEqual(STATE.getItemCount(rs, 'kit_coop'), 0, 'Kit is consumed');
  assert.strictEqual(rs.objects[treeKey], undefined, 'Weeds under the building are cleared');
  const coopUid = built.uid;
  const coopGeo = RANCH.getBuildingGeometry(rs, coopUid);
  assert.strictEqual(coopGeo.facing, 'S', 'Door faces the player (south)');
  assert.strictEqual(coopGeo.door.y, coopGeo.footprint.y1 + 1, 'Door tile is right in front of the building');
  for (let y = coopGeo.footprint.y0; y <= coopGeo.footprint.y1; y++) {
    for (let x = coopGeo.footprint.x0; x <= coopGeo.footprint.x1; x++) {
      assert.strictEqual(WORLD.isStructureTile(x, y), true);
      assert.strictEqual(STATE.isTileBlockedForMovement(rs, x, y), true, `Coop blocks ${x},${y}`);
      assert.strictEqual(STATE.canTillTile(rs, x, y), false);
    }
  }
  assert.strictEqual(STATE.isTileBlockedForMovement(rs, coopGeo.door.x, coopGeo.door.y), false, 'Door stays walkable');
  const walkIn = STATE.moveCircle(rs, coopGeo.door.x, coopGeo.door.y + 0.4, 0, -3, STATE.PLAYER_RADIUS);
  assert.ok(walkIn.y > coopGeo.footprint.y1 + 0.5, 'Player cannot walk into the coop');
  // Não dá para construir em cima de outra construção
  rs.player.x = coopSpot.x; rs.player.y = coopSpot.y + 3;
  assert.strictEqual(RANCH.computePlacement(rs, 'coop', coopSpot.x, coopSpot.y - 1).ok, false, 'Cannot overlap buildings');

  // Registro do mundo acompanha o save certo mesmo com outro jogo carregado no meio
  STATE.createNewGameState();
  assert.strictEqual(STATE.isTileBlockedForMovement(rs, coopGeo.footprint.x0, coopGeo.footprint.y0), true, 'Building registry resyncs per state');

  // Comprar aves: casal + 1 galinha; vaca precisa de Estábulo; capacidade do Galinheiro
  const hen = RANCH.buyAnimal(rs, 'chicken', 'F', () => 0.1);
  const rooster = RANCH.buyAnimal(rs, 'chicken', 'M', () => 0.1);
  assert.strictEqual(hen.ok && rooster.ok, true);
  assert.strictEqual(hen.animal.buildingId, coopUid);
  assert.strictEqual(rooster.animal.sex, 'M');
  assert.ok(DATA.ANIMAL_NAMES.chicken.M.includes(rooster.animal.name), 'Rooster gets a male name');
  assert.strictEqual(rs.gold, goldBefore - coopDef.cost.gold - 2 * DATA.ANIMALS.chicken.buyPrice);
  assert.strictEqual(RANCH.buyAnimal(rs, 'cow', 'F').ok, false, 'Cows need a barn');
  for (let i = 0; i < coopDef.capacity - 2; i++) assert.strictEqual(RANCH.buyAnimal(rs, 'duck', 'F').ok, true);
  const full = RANCH.buyAnimal(rs, 'chicken', 'F');
  assert.strictEqual(full.ok, false, 'Coop capacity is enforced');
  assert.ok(/lotados/.test(full.message));
  // Libera vagas vendendo as patas (preço menor que o de compra)
  const ducks = RANCH.getBuildingAnimals(rs, coopUid).filter((a) => a.species === 'duck');
  const goldPreSale = rs.gold;
  const sale = RANCH.sellAnimal(rs, ducks[0].id);
  assert.strictEqual(sale.ok, true);
  assert.ok(sale.earned > 0 && sale.earned < DATA.ANIMALS.duck.buyPrice);
  assert.strictEqual(rs.gold, goldPreSale + sale.earned);
  assert.strictEqual(rs.animalStates[ducks[0].id], undefined);
  for (const d of ducks.slice(1)) RANCH.sellAnimal(rs, d.id);

  // Estábulo + vaca (já chega com leite) + touro
  RANCH.craftBuildingKit(rs, 'barn');
  const barnSpot = findBuildSpot(rs, 'barn');
  rs.player.x = barnSpot.x; rs.player.y = barnSpot.y + 2;
  rs.selectedSlot = kitSlot(rs, 'kit_barn');
  const barnBuilt = STATE.useSelectedItemAt(rs, barnSpot.x, barnSpot.y);
  assert.strictEqual(barnBuilt.ok, true, barnBuilt.message);
  const cow = RANCH.buyAnimal(rs, 'cow', 'F').animal;
  const bull = RANCH.buyAnimal(rs, 'cow', 'M').animal;
  assert.strictEqual(cow.buildingId, barnBuilt.uid);
  assert.strictEqual(cow.produceReady, 'milk', 'Bought cow comes ready to milk');

  // Balde de Ordenha na vaca mirada
  STATE.addItem(rs, 'milk_pail', 1);
  rs.selectedSlot = kitSlot(rs, 'milk_pail');
  const milked = STATE.useSelectedItemAt(rs, Math.round(cow.x), Math.round(cow.y), undefined, { animalId: cow.id });
  assert.strictEqual(milked.ok, true, milked.message);
  assert.strictEqual(milked.action, 'milk');
  assert.strictEqual(STATE.getItemCount(rs, 'milk'), 1);
  const again = STATE.useSelectedItemAt(rs, 0, 0, undefined, { animalId: cow.id });
  assert.strictEqual(again.ok, false, 'Only one milking per day');
  const bullMilk = STATE.useSelectedItemAt(rs, 0, 0, undefined, { animalId: bull.id });
  assert.strictEqual(bullMilk.ok, false);
  assert.ok(/touro/i.test(bullMilk.message), 'Bulls do not give milk');
  const villageCow = STATE.useSelectedItemAt(rs, 0, 0, undefined, { animalId: 'cow_3' });
  assert.strictEqual(villageCow.ok, false, 'Village cows are not yours');

  // Noite de sol: pastaram, galinha bota ovo no chão perto do abrigo, vaca tem leite de novo
  for (const a of RANCH.getOwnedAnimals(rs)) STATE.petAnimal(rs, a.id);
  rs.weather = 'sunny';
  const sunnyNight = STATE.advanceToNextDay(rs, { rng: seq([0.9, 0.1, 0.5, 0.95]) });
  assert.ok(sunnyNight.ranch, 'Day summary carries the ranch report');
  assert.strictEqual(sunnyNight.ranch.hungry.length, 0, 'Animals graze on sunny days');
  assert.strictEqual(sunnyNight.ranch.products.egg, 1, 'Only the hen lays (the rooster does not)');
  assert.strictEqual(rs.animalStates[cow.id].produceReady, 'milk');
  const egg = Object.entries(rs.objects).find(([, o]) => o.product && o.itemId === 'egg') ||
    (RANCH.getBuildingEntry(rs, coopUid).nest.length ? ['nest'] : null);
  assert.ok(egg, 'The egg is on the ground (or in the nest when it rains)');
  if (egg[0] !== 'nest') {
    const [ex, ey] = egg[0].split(',').map(Number);
    const picked = STATE.collectForageAt(rs, ex, ey);
    assert.strictEqual(picked.ok, true);
    assert.strictEqual(STATE.getItemCount(rs, 'egg') >= 1, true);
  }
  // De manhã todos estão dentro do abrigo e saem quando chega a hora
  assert.ok(RANCH.getOwnedAnimals(rs).every((a) => a.inside), 'Everyone starts the day inside');
  rs.timeMinutes = 600;
  assert.strictEqual(RANCH.isAnimalOutsideTime(rs), rs.weather !== 'rainy');

  // Chuva sem feno: fome e sem produto. Com feno no silo: comem e o estoque cai
  rs.weather = 'rainy';
  const rainyNight = STATE.advanceToNextDay(rs, { rng: () => 0.99 });
  assert.strictEqual(rainyNight.ranch.hungry.length, RANCH.getOwnedAnimals(rs).length, 'Nobody grazes on rainy days without hay');
  assert.ok(!rainyNight.ranch.products.egg, 'Hungry hens do not lay');
  rs.ranch.hay = 0;
  STATE.addItem(rs, 'hay', 20);
  assert.strictEqual(RANCH.depositHay(rs).qty, 20);
  assert.strictEqual(STATE.getItemCount(rs, 'hay'), 0);
  rs.weather = 'rainy';
  const fedNight = STATE.advanceToNextDay(rs, { rng: () => 0.99 });
  assert.strictEqual(fedNight.ranch.hungry.length, 0);
  assert.strictEqual(rs.ranch.hay, 20 - RANCH.getOwnedAnimals(rs).length, 'Each animal eats 1 hay from the silo');
  // Feno na mão também alimenta
  STATE.addItem(rs, 'hay', 1);
  rs.selectedSlot = kitSlot(rs, 'hay');
  const handFed = STATE.useSelectedItemAt(rs, 0, 0, undefined, { animalId: hen.animal.id });
  assert.strictEqual(handFed.ok, true);
  assert.strictEqual(rs.animalStates[hen.animal.id].fedToday, true);

  // Foice no mato guarda feno no silo
  const weedState = STATE.createNewGameState();
  weedState.objects[WORLD.tileKey(40, 40)] = { type: 'weed', hp: 1 };
  weedState.selectedSlot = 2; // Foice
  const cut = STATE.useSelectedItemAt(weedState, 40, 40, () => 0.1);
  assert.ok(cut.drops.includes('hay_silo'));
  assert.strictEqual(weedState.ranch.hay, 1);

  // Namoro: casal feliz e alimentado no mesmo abrigo tem filhote depois da gestação
  const henA = rs.animalStates[hen.animal.id];
  const roosterA = rs.animalStates[rooster.animal.id];
  RANCH.setFriendship(henA, 400);
  RANCH.setFriendship(roosterA, 400);
  const before = RANCH.getBuildingAnimals(rs, coopUid).length;
  rs.weather = 'sunny';
  STATE.advanceToNextDay(rs, { rng: () => 0.05 });
  assert.strictEqual(henA.pregnantDays, DATA.ANIMALS.chicken.gestationDays, 'Hen starts brooding an egg');
  let birth = null;
  for (let d = 0; d < DATA.ANIMALS.chicken.gestationDays && !birth; d++) {
    rs.weather = 'sunny';
    const rep = STATE.advanceToNextDay(rs, { rng: () => 0.05 });
    if (rep.ranch.births.length) birth = rep.ranch.births[0];
  }
  assert.ok(birth, 'A chick is born after the gestation days');
  const chick = rs.animalStates[birth.id];
  assert.strictEqual(RANCH.getBuildingAnimals(rs, coopUid).length, before + 1);
  assert.strictEqual(chick.ageDays, 0);
  assert.strictEqual(RANCH.isAdult(chick), false);
  assert.ok(Math.abs(RANCH.getGrowthScale(chick) - 0.5) < 1e-9, 'Newborns are half size');
  assert.ok(henA.breedRest > 0, 'Mother rests before the next chick');
  for (let d = 0; d < DATA.ANIMALS.chicken.adultDays; d++) {
    rs.weather = 'sunny';
    STATE.advanceToNextDay(rs, { rng: () => 0.99 });
  }
  assert.strictEqual(RANCH.isAdult(chick), true, 'The chick grows up');
  assert.strictEqual(RANCH.getGrowthScale(chick), 1);
  // Filhotes desligados: ninguém namora
  RANCH.setBreeding(rs, coopUid, false);
  henA.breedRest = 0;
  rs.weather = 'sunny';
  STATE.advanceToNextDay(rs, { rng: () => 0.01 });
  assert.ok(!(henA.pregnantDays > 0), 'Breeding can be turned off per building');

  // Salvar e carregar: construções, animais e silo voltam iguais
  const loaded = STATE.deserializeState(STATE.serializeState(rs));
  assert.strictEqual(loaded.ranch.buildings.length, 2);
  assert.strictEqual(Object.values(loaded.animalStates).filter((a) => a.owned).length, RANCH.getOwnedAnimals(rs).length);
  assert.strictEqual(STATE.isTileBlockedForMovement(loaded, coopGeo.footprint.x0, coopGeo.footprint.y0), true);

  // Desmontar só vazio, e o kit volta para a mochila
  assert.strictEqual(RANCH.demolishBuilding(rs, barnBuilt.uid).ok, false, 'Cannot demolish with animals inside');
  RANCH.sellAnimal(rs, cow.id);
  RANCH.sellAnimal(rs, bull.id);
  const demo = RANCH.demolishBuilding(rs, barnBuilt.uid);
  assert.strictEqual(demo.ok, true);
  assert.strictEqual(STATE.getItemCount(rs, 'kit_barn'), 1);
  assert.strictEqual(WORLD.isStructureTile(barnSpot.x, barnSpot.y), false, 'Demolished barn frees the ground');

  // Receitas do rancho: ovo de pata vale como ovo
  const cook = STATE.createNewGameState();
  STATE.addItem(cook, 'egg', 1);
  STATE.addItem(cook, 'duck_egg', 1);
  STATE.addItem(cook, 'milk', 1);
  const omelette = STATE.cookRecipe(cook, 'cook_omelette');
  assert.strictEqual(omelette.ok, true);
  assert.strictEqual(STATE.getItemCount(cook, 'omelette'), 1);
  assert.strictEqual(STATE.getIngredientCount(cook, 'egg'), 0);
  assert.strictEqual(STATE.getItemCount(cook, 'milk'), 0);
  for (const r of DATA.COOKING_RECIPES) {
    assert.ok(DATA.ITEMS[r.outputId], `Recipe ${r.id} outputs a known item`);
    for (const ing of r.ingredients) assert.ok(DATA.ITEMS[ing.id], `Recipe ${r.id} uses known ${ing.id}`);
  }

  // Adubo: Rápido acelera, Qualidade aumenta a chance de Estrela
  const fert = STATE.createNewGameState();
  const fx = 40, fy = 40;
  delete fert.objects[WORLD.tileKey(fx, fy)];
  fert.tilled[WORLD.tileKey(fx, fy)] = { watered: false, crop: { id: 'parsnip', stageDays: 0, ready: false, isRegrow: false } };
  STATE.addItem(fert, 'fertilizer_speed', 1);
  fert.selectedSlot = kitSlot(fert, 'fertilizer_speed');
  assert.strictEqual(STATE.useSelectedItemAt(fert, fx, fy).action, 'fertilize');
  assert.strictEqual(STATE.useSelectedItemAt(fert, fx, fy).ok, false, 'Out of fertilizer / already fertilized');
  let days = 0;
  while (!fert.tilled[WORLD.tileKey(fx, fy)].crop.ready && days < 10) {
    fert.tilled[WORLD.tileKey(fx, fy)].watered = true;
    STATE.advanceToNextDay(fert, { rng: () => 0.99 });
    days++;
  }
  assert.ok(days < DATA.CROPS.parsnip.days, `Speed fertilizer grows faster (${days} < ${DATA.CROPS.parsnip.days} days)`);
  // Todos os itens à venda existem e têm preço
  for (const sec of DATA.SHOP_STOCK) for (const id of sec.items) assert.ok(DATA.ITEMS[id] && DATA.ITEMS[id].buyPrice > 0, `Shop item ${id} has a price`);
  for (const b of Object.values(DATA.RANCH_BUILDINGS)) assert.ok(DATA.ITEMS[b.kitId] && DATA.ITEMS[b.kitId].placeType === 'building');
  }

  console.log('Todos os testes de simulação de Vale Dourado passaram com sucesso!');
}

runTests();
