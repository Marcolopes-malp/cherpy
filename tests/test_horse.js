'use strict';

// Cavalo (Alazão): física de montaria, galope, atrelagem da carroça, colisão e save
const assert = require('assert');
const WORLD = require('../src/world');
const STATE = require('../src/state');
const CART = require('../src/cart');
const HORSE = require('../src/horse');

const DT = 1 / 60;

function freshState() {
  const state = STATE.createNewGameState(() => 0.5);
  state.npcStates = {};
  CART.ensureCart(state);
  CART.settleCart(state, state.cart);
  HORSE.ensureHorse(state);
  HORSE.settleHorse(state, state.horse);
  return state;
}

function clearObjects(state, x0, x1, y0, y1) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      delete state.objects[WORLD.tileKey(x, y)];
    }
  }
}

function runTests() {
  // 1. Spawn livre na fazenda, sem sobrepor objetos ou a carroça
  {
    const state = freshState();
    const horse = state.horse;
    assert.ok(horse && horse.name === 'Alazão', 'Horse spawns with default name');
    assert.strictEqual(horse.hitched, false, 'Horse starts unhitched');
    assert.strictEqual(
      HORSE.posePenetration(state, horse.x, horse.y, horse.rot, CART.getBlockShapes(state.cart)),
      null,
      'Horse spawns in a free spot'
    );
  }

  // 2. Save/load (completo e compacto) preserva o cavalo e saves antigos ganham um cavalo
  {
    const state = freshState();
    state.horse.x += 1.5;
    state.horse.rot = 0.85;
    state.horse.hitched = true;
    const compactRaw = STATE.serializeState(state, { compact: true });
    const loaded = STATE.deserializeState(compactRaw);
    HORSE.ensureHorse(loaded);
    assert.strictEqual(loaded.horse.x, state.horse.x);
    assert.strictEqual(loaded.horse.rot, 0.85);
    assert.strictEqual(loaded.horse.hitched, true);

    const legacy = JSON.parse(STATE.serializeState(state));
    delete legacy.horse;
    const migrated = STATE.deserializeState(JSON.stringify(legacy));
    HORSE.ensureHorse(migrated);
    assert.strictEqual(migrated.horse.x, HORSE.DEFAULT_POSE.x, 'Legacy save receives horse at default pose');
    migrated.horse.vx = NaN;
    HORSE.ensureHorse(migrated);
    assert.strictEqual(migrated.horse.vx, 0, 'NaN velocity repaired by ensureHorse');
  }

  // 3. Montar e desmontar em espaço livre
  {
    const state = freshState();
    const horse = state.horse;
    assert.strictEqual(HORSE.canMount(horse, horse.x + 1.0, horse.y), true, 'Can mount when close');
    assert.strictEqual(HORSE.canMount(horse, horse.x + 8.0, horse.y), false, 'Cannot mount when far');
    const spot = HORSE.findDismountSpot(state, horse);
    assert.ok(Number.isFinite(spot.x) && Number.isFinite(spot.y), 'Dismount returns finite coordinates');
    const dist = Math.hypot(spot.x - horse.x, spot.y - horse.y);
    assert.ok(dist > 0.4 && dist < 2.2, `Dismount places player beside the horse (dist=${dist.toFixed(2)})`);
  }

  // 4. Cavalgada: andar, galopar (mais rápido que andar) e desacelerar parado
  {
    const state = freshState();
    const horse = state.horse;
    clearObjects(state, Math.floor(horse.x) - 3, Math.floor(horse.x) + 14, Math.floor(horse.y) - 3, Math.floor(horse.y) + 12);

    const startX = horse.x;
    const startY = horse.y;
    let walkDist = 0;
    for (let i = 0; i < 60; i++) {
      const r = HORSE.stepMounted(state, horse, { wx: 0, wy: 1, gallop: false, reverse: false }, DT);
      walkDist += r.dist;
    }
    assert.ok(walkDist > 3.5, `Walking 1s covers meaningful distance (got ${walkDist.toFixed(2)})`);
    assert.ok(horse.gaitPhase > 1.0, 'Gait phase advances while walking');

    horse.x = startX;
    horse.y = startY;
    horse.vx = 0;
    horse.vy = 0;
    let gallopDist = 0;
    for (let i = 0; i < 60; i++) {
      const r = HORSE.stepMounted(state, horse, { wx: 0, wy: 1, gallop: true, reverse: false }, DT);
      gallopDist += r.dist;
    }
    assert.ok(gallopDist > walkDist * 1.3, `Galloping (${gallopDist.toFixed(2)}) must be noticeably faster than walking (${walkDist.toFixed(2)})`);

    // Desaceleração em repouso
    for (let i = 0; i < 60; i++) HORSE.stepIdle(horse, DT);
    assert.ok(horse.speed < 0.05, 'Horse settles to rest during stepIdle');
  }

  // 5. Colisão impede o cavalo de atravessar paredes da casa
  {
    const state = freshState();
    const horse = state.horse;
    const vx = state.worldVersion ? (require('../src/data').VILLAGE_OFFSET_X || 0) : 0;
    const vy = state.worldVersion ? (require('../src/data').VILLAGE_OFFSET_Y || 0) : 0;
    horse.x = vx + 8.5;
    horse.y = vy + 7.5;
    horse.rot = Math.PI; // olhando para o norte (parede da casa em y ≈ vy + 5)
    for (let i = 0; i < 90; i++) {
      HORSE.stepMounted(state, horse, { wx: 0, wy: -1, gallop: true, reverse: false }, DT);
    }
    assert.ok(horse.y > vy + 5.2, `Horse cannot clip into the house wall (y=${horse.y.toFixed(2)})`);
  }

  // 6. Atrelar carroça carregada, puxar a galope e descarregar na Caixa de Entregas
  {
    const state = freshState();
    const horse = state.horse;
    const cart = state.cart;
    clearObjects(state, Math.floor(horse.x) - 5, Math.floor(horse.x) + 12, Math.floor(horse.y) - 3, Math.floor(horse.y) + 12);

    // Longe não atrela
    horse.x = cart.x + 8;
    horse.y = cart.y + 8;
    assert.strictEqual(HORSE.canHitchCart(horse, cart), false, 'Cannot hitch cart when far away');
    const farRes = HORSE.hitchCart(state, horse, cart);
    assert.strictEqual(farRes.ok, false, 'hitchCart fails when far');

    // Perto atrela
    horse.x = cart.x;
    horse.y = cart.y + 2.2;
    horse.rot = 0;
    assert.strictEqual(HORSE.canHitchCart(horse, cart), true, 'Can hitch cart when nearby');
    const hitchRes = HORSE.hitchCart(state, horse, cart);
    assert.strictEqual(hitchRes.ok, true, `hitchCart succeeds when near (${hitchRes.message || 'ok'})`);
    assert.strictEqual(horse.hitched, true);

    // Carrega carga na carroça
    assert.strictEqual(CART.addCargoItem(state, 'pumpkin', 4, 1).ok, true);
    assert.strictEqual(CART.addCargoItem(state, 'wood', 6, 0).ok, true);

    const cartStartX = cart.x;
    const cartStartY = cart.y;
    const spin0 = cart.spinL;
    for (let i = 0; i < 75; i++) {
      const r = HORSE.stepMounted(state, horse, { wx: 0.35, wy: 0.94, gallop: true, reverse: false }, DT);
      assert.ok(r.cartRes && r.cartRes.hitched, 'stepMounted returns hitched cart kinematics');
    }
    const cartMoved = Math.hypot(cart.x - cartStartX, cart.y - cartStartY);
    assert.ok(cartMoved > 4.0, `Hitched cart trails behind galloping horse (moved=${cartMoved.toFixed(2)})`);
    assert.ok(Math.abs(cart.spinL - spin0) > 2.0, 'Hitched cart wheels spin while pulled');
    const [hx, hy] = HORSE.hitchPoint(horse);
    const [tipX, tipY] = CART.toWorld(cart.x, cart.y, cart.rot, 0, HORSE.HITCH_ARM);
    assert.ok(Math.hypot(hx - tipX, hy - tipY) < 0.35, 'Cart shafts stay connected to horse hitch point');

    // Desatrela sem perder a carga
    assert.strictEqual(HORSE.unhitchCart(horse, cart), true);
    assert.strictEqual(horse.hitched, false);
    assert.strictEqual(CART.getCargoStats(state).totalQty, 10, 'Cargo remains intact after unhitching');
  }

  console.log('Horse physics, riding, hitching & save tests OK!');
}

runTests();

