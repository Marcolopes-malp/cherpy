'use strict';

const assert = require('assert');
const DATA = require('../src/data');
const WORLD = require('../src/world');
const STATE = require('../src/state');

function runTests() {
  // 1. Estado inicial e mapa
  const state = STATE.createNewGameState();
  assert.strictEqual(STATE.getSeasonName(state), 'Primavera');
  assert.strictEqual(state.gold, 150);
  assert.strictEqual(state.energy, 100);
  assert.strictEqual(state.tiles.length, DATA.MAP_HEIGHT);
  assert.strictEqual(state.tiles[0].length, DATA.MAP_WIDTH);

  // Ponte deve conectar os dois lados do rio sem bloqueio
  for (let x = 20; x <= 24; x++) {
    assert.strictEqual(STATE.isTileBlockedForMovement(state, x, 12), false, `Bridge blocked at x=${x}`);
  }
  // Rio fora da ponte deve bloquear movimento
  assert.strictEqual(STATE.isTileBlockedForMovement(state, 22, 5), true);

  // 2. Arar, plantar, regar, crescer em 3 dias e colher Chirívia
  const plotX = 8;
  const plotY = 10;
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
  const till2 = (state.selectedSlot = 0, STATE.useSelectedItemAt(state, 9, 10));
  assert.strictEqual(till2.ok, true);
  state.selectedSlot = melonSlot;
  const badSeasonPlant = STATE.useSelectedItemAt(state, 9, 10);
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
  STATE.useSelectedItemAt(state, 10, 11); // ara vizinho do aspersor
  state.selectedSlot = sprSlot;
  const placeRes = STATE.useSelectedItemAt(state, 10, 12);
  assert.strictEqual(placeRes.ok, true);
  assert.strictEqual(placeRes.action, 'place');

  STATE.advanceToNextDay(state, { rng: dryRng });
  assert.strictEqual(state.tilled[WORLD.tileKey(10, 11)].watered, true, 'Sprinkler should water adjacent tilled soil');

  // 5. Chuva rega tudo automaticamente e melhoria do Regador
  STATE.addItem(state, 'copper_ore', 5);
  state.gold = 500;
  const upgRes = STATE.purchaseUpgrade(state, 'watering_can_lv2');
  assert.strictEqual(upgRes.ok, true);
  assert.strictEqual(state.toolsLevel.watering_can, 2);
  assert.strictEqual(state.inventory[1].maxWater, 40);

  const rainRng = () => 0.05;
  STATE.advanceToNextDay(state, { rng: rainRng });
  assert.strictEqual(state.weather, 'rainy');
  assert.strictEqual(state.tilled[WORLD.tileKey(9, 10)].watered, true);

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

  console.log('Todos os testes de simulação de Vale Dourado passaram com sucesso!');
}

runTests();
