'use strict';

// Carroça de mão: física (segurando e solta), colisão com o mundo e save
const assert = require('assert');
const DATA = require('../src/data');
const WORLD = require('../src/world');
const STATE = require('../src/state');
const CART = require('../src/cart');

const DT = 1 / 60;
const R = STATE.PLAYER_RADIUS;

function freshState() {
  const state = STATE.createNewGameState(() => 0.5);
  state.npcStates = {};
  CART.ensureCart(state);
  return state;
}

// Limpa árvores/pedras de uma faixa para o teste não depender do sorteio do mapa
function clearObjects(state, x0, x1, y0, y1) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) delete state.objects[WORLD.tileKey(x, y)];
}

// Segura a carroça e anda `secs` segundos na direção do olhar (`yaw`), como o game.js faz
function holdAndWalk(state, player, yaw, secs, dir = 1, onFrame = null) {
  const speed = 4.6 * CART.HELD_SPEED_MUL;
  let maxImpact = 0;
  for (let i = 0; i < Math.round(secs * 60); i++) {
    const dx = Math.sin(yaw) * speed * DT * dir;
    const dy = -Math.cos(yaw) * speed * DT * dir;
    const m = STATE.moveCircle(state, player.x, player.y, dx, dy, R, { npcs: true });
    const res = CART.stepHeld(state, state.cart, m.x, m.y, yaw, DT);
    player.x = res.px;
    player.y = res.py;
    maxImpact = Math.max(maxImpact, res.impact);
    if (onFrame) onFrame(i);
  }
  return maxImpact;
}

// Corpo andando contra a carroça solta (lx, lz = ponto de partida local; dir = direção local)
function bodyPush(state, lx, lz, dirLocal, frames) {
  const cart = state.cart;
  const start = CART.toWorld(cart.x, cart.y, cart.rot, lx, lz);
  const d = CART.toWorld(0, 0, cart.rot, dirLocal[0], dirLocal[1]);
  const body = { x: start[0], y: start[1] };
  const x0 = cart.x, y0 = cart.y, r0 = cart.rot;
  for (let i = 0; i < frames; i++) {
    const dx = d[0] * 4.6 * DT, dy = d[1] * 4.6 * DT;
    CART.pushByBody(state, cart, body.x, body.y, R, dx, dy, DT);
    CART.stepFree(state, cart, DT, { player: body });
    const m = STATE.moveCircle(state, body.x, body.y, dx, dy, R, { npcs: true, extraShapes: CART.getBlockShapes(cart) });
    body.x = m.x;
    body.y = m.y;
    // O corpo nunca fica dentro da carroça
    assert.ok(!STATE.isCircleBlocked(state, body.x, body.y, R - 0.01, { extraShapes: CART.getBlockShapes(cart) }), 'Body overlaps the cart');
  }
  return { moved: Math.hypot(cart.x - x0, cart.y - y0), turned: Math.abs(CART.wrapAngle(cart.rot - r0)), body };
}

function runTests() {
  // 1. Todo jogo novo tem a carroça, livre, na frente da casa
  {
    const state = freshState();
    const cart = state.cart;
    assert.strictEqual(cart.x, CART.DEFAULT_POSE.x);
    assert.strictEqual(cart.y, CART.DEFAULT_POSE.y);
    assert.strictEqual(CART.posePenetration(state, cart.x, cart.y, cart.rot), null, 'Cart spawns inside something');
  }

  // 2. Save: a carroça vai e volta igual; save antigo (sem carroça) ganha uma
  {
    const state = freshState();
    state.cart.x += 1.25;
    state.cart.rot = 0.7;
    state.cart.spinL = 1.1;
    const loaded = STATE.deserializeState(STATE.serializeState(state));
    CART.ensureCart(loaded);
    assert.strictEqual(loaded.cart.x, state.cart.x);
    assert.strictEqual(loaded.cart.rot, 0.7);
    assert.strictEqual(loaded.cart.spinL, 1.1);
    const old = JSON.parse(STATE.serializeState(state));
    delete old.cart;
    const migrated = STATE.deserializeState(JSON.stringify(old));
    CART.ensureCart(migrated);
    assert.strictEqual(migrated.cart.x, CART.DEFAULT_POSE.x, 'Old saves get the cart at its default spot');
    migrated.cart.vx = NaN;
    CART.ensureCart(migrated);
    assert.strictEqual(migrated.cart.vx, 0, 'Broken numbers are repaired');
  }

  // 3. Segurar: só pelos varais (perto da frente); o jogador vai para o lugar de segurar
  {
    const state = freshState();
    const cart = state.cart;
    const [gx, gy] = CART.gripPoint(cart);
    const far = CART.toWorld(cart.x, cart.y, cart.rot, 0, -1.0); // atrás da caçamba
    assert.strictEqual(CART.grab(state, cart, far[0], far[1]).reason, 'far');
    const g = CART.grab(state, cart, gx + 0.4, gy - 0.3);
    assert.strictEqual(g.ok, true);
    assert.ok(Math.abs(g.x - gx) < 1e-9 && Math.abs(g.y - gy) < 1e-9);
  }

  // 4. Empurrar: carroça e jogador andam juntos, as rodas giram e o jogador fica sempre nos varais
  {
    const state = freshState();
    clearObjects(state, 35, 43, 29, 32);
    const cart = state.cart;
    const g = CART.grab(state, cart, ...CART.gripPoint(cart));
    const player = { x: g.x, y: g.y };
    const yaw = cart.rot; // olhando para a caçamba
    const x0 = cart.x;
    holdAndWalk(state, player, yaw, 0.8, 1, () => {
      const [gx, gy] = CART.gripPoint(cart);
      assert.ok(Math.hypot(player.x - gx, player.y - gy) < 1e-6, 'Player left the shafts while pushing');
    });
    const pushed = cart.x - x0;
    assert.ok(pushed > 1.6, `Push should move the cart forward (${pushed.toFixed(2)})`);
    assert.ok(Math.abs(cart.spinL) > 1 && Math.abs(cart.spinL - cart.spinR) < 1e-6, 'Both wheels roll the same going straight');
    assert.ok(CART.speedOf(cart) > 2, 'Held cart tracks its speed (for the momentum on release)');
    // Puxar (S): volta
    const x1 = cart.x;
    holdAndWalk(state, player, yaw, 0.5, -1);
    assert.ok(cart.x < x1 - 0.8, 'Pulling brings the cart back');
  }

  // 5. Virar com peso: o giro segue o olhar, mas no máximo TURN_RATE por segundo
  {
    const state = freshState();
    const cart = state.cart;
    const g = CART.grab(state, cart, ...CART.gripPoint(cart));
    const player = { x: g.x, y: g.y };
    const r0 = cart.rot;
    const yaw = r0 + Math.PI / 2;
    for (let i = 0; i < 6; i++) {
      const res = CART.stepHeld(state, cart, player.x, player.y, yaw, DT);
      player.x = res.px;
      player.y = res.py;
    }
    const turned = Math.abs(CART.wrapAngle(cart.rot - r0));
    assert.ok(turned > 0.05 && turned <= CART.TURN_RATE * 0.1 + 1e-6, `Turn is rate-limited (${turned.toFixed(3)})`);
    for (let i = 0; i < 90; i++) {
      const res = CART.stepHeld(state, cart, player.x, player.y, yaw, DT);
      player.x = res.px;
      player.y = res.py;
    }
    assert.ok(Math.abs(CART.wrapAngle(cart.rot - yaw)) < 0.02, 'Cart ends aligned with the view');
    assert.strictEqual(CART.posePenetration(state, cart.x, cart.y, cart.rot), null);
  }

  // 6. Bater de frente numa pedra: a carroça para (nunca atravessa) e o jogador trava junto
  {
    const state = freshState();
    clearObjects(state, 35, 47, 28, 33);
    state.objects[WORLD.tileKey(41, 31)] = { type: 'rock', hp: 3 };
    const cart = state.cart;
    cart.y = 31; // pedra bem no meio do caminho
    const g = CART.grab(state, cart, ...CART.gripPoint(cart));
    const player = { x: g.x, y: g.y };
    const impact = holdAndWalk(state, player, cart.rot, 2.5, 1, () => {
      assert.strictEqual(CART.posePenetration(state, cart.x, cart.y, cart.rot), null, 'Cart went into the rock');
    });
    assert.ok(impact > 1.2, 'Hitting the rock reports an impact (sound/dust)');
    assert.ok(cart.x < 41 - 0.3, `Cart stopped before the rock (x=${cart.x.toFixed(2)})`);
    const [gx, gy] = CART.gripPoint(cart);
    assert.ok(Math.hypot(player.x - gx, player.y - gy) < 1e-6, 'Player is held back by the blocked cart');
  }

  // 7. Rio: segurando, nem a carroça nem o jogador entram na água
  {
    const state = freshState();
    clearObjects(state, 35, 50, 27, 34);
    const cart = state.cart;
    const g = CART.grab(state, cart, ...CART.gripPoint(cart));
    const player = { x: g.x, y: g.y };
    holdAndWalk(state, player, cart.rot, 6, 1, () => {
      assert.strictEqual(CART.posePenetration(state, cart.x, cart.y, cart.rot), null, 'Cart entered the water');
    });
    assert.ok(cart.x > 44, 'Cart reached the riverbank');
    for (const c of CART.bodyCircles(cart.x, cart.y, cart.rot)) {
      const t = state.tiles[Math.round(c.y)][Math.round(c.x)];
      assert.notStrictEqual(t, DATA.TILES.WATER, 'Cart circle over a water tile');
    }
  }

  // 8. Solta: embalo ao soltar empurrando (rola e para sozinha); puxando, o jogador segura
  {
    const state = freshState();
    clearObjects(state, 35, 47, 28, 33);
    const cart = state.cart;
    const g = CART.grab(state, cart, ...CART.gripPoint(cart));
    const player = { x: g.x, y: g.y };
    holdAndWalk(state, player, cart.rot, 0.6);
    CART.release(cart);
    assert.ok(CART.speedOf(cart) > 1.5, 'Released while pushing: keeps rolling');
    const x0 = cart.x;
    let t = 0;
    while (CART.isMoving(cart) && t < 6) {
      CART.stepFree(state, cart, DT, { player });
      t += DT;
    }
    assert.ok(!CART.isMoving(cart), 'Rolling cart comes to a stop by friction');
    assert.ok(cart.x - x0 > 0.5 && cart.x - x0 < 3, `Coasting distance (${(cart.x - x0).toFixed(2)})`);
    // Puxando e soltando: não rola por cima do jogador
    const g2 = CART.grab(state, cart, ...CART.gripPoint(cart));
    player.x = g2.x;
    player.y = g2.y;
    holdAndWalk(state, player, cart.rot, 0.4, -1);
    CART.release(cart);
    assert.ok(CART.speedOf(cart) < 1e-6, 'Released while pulling: the player stops it');
  }

  // 9. Empurrão com o corpo: por trás rola longe, de lado as rodas travam, na ponta dos varais gira
  {
    let state = freshState();
    clearObjects(state, 30, 47, 27, 34);
    const rear = bodyPush(state, 0, -0.85, [0, 1], 60);
    assert.ok(rear.moved > 2.5 && rear.turned < 0.05, `Rear push rolls straight (${rear.moved.toFixed(2)})`);

    state = freshState();
    clearObjects(state, 30, 47, 27, 34);
    const side = bodyPush(state, 0.8, -0.05, [-1, 0], 60);
    assert.ok(side.moved < 0.3, `Side push barely skids the wheels (${side.moved.toFixed(2)})`);

    state = freshState();
    clearObjects(state, 30, 47, 27, 34);
    const tip = bodyPush(state, 0.55, 1.0, [-1, 0], 40);
    assert.ok(tip.turned > 0.4 && tip.moved < 0.2, `Pushing the shaft tip pivots on the axle (${tip.turned.toFixed(2)} rad)`);
  }

  // 10. Encalhada (construção em cima, save antigo): sai para um lugar livre
  {
    const state = freshState();
    const cart = state.cart;
    cart.x = 31; // parede da casa
    cart.y = 29;
    assert.ok(CART.posePenetration(state, cart.x, cart.y, cart.rot), 'Test setup: cart inside the wall');
    assert.strictEqual(CART.settleCart(state, cart), true);
    assert.strictEqual(CART.posePenetration(state, cart.x, cart.y, cart.rot), null, 'Settled cart is free');
    assert.strictEqual(CART.settleCart(state, cart), false, 'Free cart is left alone');
  }

  // 11. Bichos e moradores enxergam a carroça
  {
    const state = freshState();
    const cart = state.cart;
    assert.strictEqual(CART.isPointInCart(cart, cart.x, cart.y), true);
    const tip = CART.toWorld(cart.x, cart.y, cart.rot, 0, 0.9);
    assert.strictEqual(CART.isPointInCart(cart, tip[0], tip[1]), true, 'Shafts are part of the cart');
    const away = CART.toWorld(cart.x, cart.y, cart.rot, 1.5, 0);
    assert.strictEqual(CART.isPointInCart(cart, away[0], away[1]), false);
  }

  // 12. Rotina dos moradores: o caminho a pé contorna a carroça (opts.avoid, como o game.js usa)
  {
    const state = freshState();
    const cart = state.cart;
    const inCart = (x, y) => CART.isPointInCart(cart, x, y, 0.3);
    const a = CART.toWorld(cart.x, cart.y, cart.rot, -2.5, 0.3);
    const b = CART.toWorld(cart.x, cart.y, cart.rot, 2.5, 0.3);
    const straight = STATE.findWalkPath(state, a[0], a[1], b[0], b[1]);
    assert.ok(straight && straight.some((t) => inCart(t.x, t.y)), 'Test setup: plain path crosses the cart');
    const around = STATE.findWalkPath(state, a[0], a[1], b[0], b[1], { npc: true, avoid: inCart });
    assert.ok(around && around.length > 0, 'Villager still finds a way around the cart');
    assert.ok(around.every((t) => !inCart(t.x, t.y)), 'Villager path never steps into the cart');
  }

  // 13. Carga na caçamba: guardar, juntar pilhas, bloquear ferramentas, respeitar limite e save
  {
    const state = freshState();
    const cart = state.cart;
    assert.strictEqual(cart.cargo.length, CART.CARGO_SLOTS);
    assert.strictEqual(CART.getCargoStats(state).totalQty, 0);

    // Ferramentas não entram na caçamba
    const hoeIdx = state.inventory.findIndex((s) => s && s.id === 'hoe');
    assert.ok(hoeIdx >= 0);
    assert.strictEqual(CART.loadFromInventorySlot(state, hoeIdx).reason, 'tool');

    // Carregar itens iguais junta na mesma pilha; qualidade ★ fica separada
    state.inventory.fill(null);
    STATE.addItem(state, 'pumpkin', 2, 0);
    STATE.addItem(state, 'pumpkin', 1, 1);
    assert.strictEqual(CART.loadFromInventorySlot(state, 0).ok, true);
    assert.strictEqual(CART.loadFromInventorySlot(state, 1).ok, true);
    STATE.addItem(state, 'pumpkin', 3, 0);
    assert.strictEqual(CART.loadFromInventorySlot(state, 0).ok, true);
    assert.strictEqual(cart.cargo[0].qty, 5, 'Same id/quality stacks in cargo slot');
    assert.strictEqual(cart.cargo[1].quality, 1, 'Quality stars keep separate cargo slot');

    // Lotar os 6 espaços da caçamba
    for (const id of ['corn', 'egg', 'milk', 'cheese']) {
      STATE.addItem(state, id, 2, 0);
    }
    for (let i = 0; i < 4; i++) assert.strictEqual(CART.loadFromInventorySlot(state, i).ok, true);
    STATE.addItem(state, 'strawberry', 1, 0);
    assert.strictEqual(CART.loadFromInventorySlot(state, 0).reason, 'full', '7th distinct stack rejected');

    // Persistência e migração de save antigo / slot quebrado
    const reloaded = STATE.deserializeState(STATE.serializeState(state));
    CART.ensureCart(reloaded);
    assert.strictEqual(reloaded.cart.cargo[0].qty, 5);
    assert.strictEqual(reloaded.cart.cargo[1].quality, 1);

    const broken = JSON.parse(STATE.serializeState(state));
    broken.cart.cargo[2] = { id: 'hoe', qty: 1 };
    broken.cart.cargo[3] = { id: 'egg', qty: -5 };
    delete broken.cart.cargo[5];
    const fixedState = STATE.deserializeState(JSON.stringify(broken));
    CART.ensureCart(fixedState);
    assert.strictEqual(fixedState.cart.cargo.length, CART.CARGO_SLOTS);
    assert.strictEqual(fixedState.cart.cargo[2], null, 'Tools in broken save cargo are cleaned');
    assert.strictEqual(fixedState.cart.cargo[3], null, 'Negative qty in cargo is cleaned');

    // Peso suave quando carregada
    const emptyState = freshState();
    assert.strictEqual(CART.cargoWeightFactor(emptyState.cart), 0);
    assert.ok(CART.cargoWeightFactor(cart) > 0.5);
    assert.ok(CART.getHeldSpeedMul(cart) < CART.getHeldSpeedMul(emptyState.cart));
    assert.ok(CART.getHeldTurnRate(cart) < CART.getHeldTurnRate(emptyState.cart));
  }

  // 14. Descarregar carga na Caixa de Entregas (alcance, preços e venda noturna) + devolver à mochila
  {
    const state = freshState();
    const cart = state.cart;
    assert.strictEqual(CART.shipCargo(state).reason, 'empty');

    CART.addCargoItem(state, 'pumpkin', 2, 0);
    CART.addCargoItem(state, 'milk', 1, 1);
    CART.addCargoItem(state, 'kit_coop', 1, 0); // não vendável fica na caçamba

    // Leva a carroça para longe da Caixa de Entregas: recusa entrega
    const savedX = cart.x, savedY = cart.y;
    cart.x += 12;
    assert.strictEqual(CART.isCartNearShippingBin(state), null);
    assert.strictEqual(CART.shipCargo(state).reason, 'far');

    // Leva de volta até a Caixa de Entregas: envia vendáveis e preserva o kit na caçamba
    cart.x = savedX;
    cart.y = savedY;
    assert.ok(CART.isCartNearShippingBin(state), 'Default spot is beside the Shipping Bin');
    const goldBefore = state.gold;
    const statsBefore = CART.getCargoStats(state);
    const shipRes = CART.shipCargo(state);
    assert.strictEqual(shipRes.ok, true);
    assert.strictEqual(shipRes.itemCount, 3);
    assert.strictEqual(shipRes.totalGold, statsBefore.totalGold);
    assert.strictEqual(shipRes.keptCount, 1);
    assert.strictEqual(state.shippingBin.length, 2, 'Shipping bin receives both sellable cargo stacks');
    assert.strictEqual(cart.cargo.filter(Boolean).length, 1, 'Non-sellable kit remains on the cart bed');
    assert.strictEqual(cart.cargo.find(Boolean).id, 'kit_coop');

    // Dormir paga o ouro da carga entregue
    const daySummary = STATE.advanceToNextDay(state);
    assert.strictEqual(daySummary.shippingTotal, shipRes.totalGold);
    assert.strictEqual(state.gold, goldBefore + shipRes.totalGold);

    // Recolher tudo de volta para a mochila
    assert.strictEqual(CART.unloadAllCargo(state).ok, true);
    assert.strictEqual(CART.getCargoStats(state).totalQty, 0);
    assert.ok(STATE.getItemCount(state, 'kit_coop') >= 1);

    // Recolher falha se a mochila estiver cheia
    state.inventory = state.inventory.map((s) => s || { id: 'stone', qty: 1 });
    CART.addCargoItem(state, 'wood', 3, 0);
    assert.strictEqual(CART.unloadToInventorySlot(state, 0).reason, 'inventory_full');
    assert.strictEqual(cart.cargo[0].qty, 3, 'Cart cargo preserved when backpack is full');
  }

  console.log('Carroça de mão: todos os testes de física, carga e colisão passaram!');
}

runTests();
